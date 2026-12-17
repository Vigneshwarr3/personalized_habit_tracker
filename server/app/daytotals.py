"""Minutes per category per day over your whole history (for the Overview calendar + frequency), plus each
category's "done" threshold.

Classifying all of history on every request gets slow as history grows, so finished days (up to yesterday) are
saved in `day_totals`. Each saved day carries a fingerprint of everything that can change how it's classified:
  - things on that day or the days next to it: activity, corrections, hidden ranges, phone locations
    (neighbors count because sessions and location fixes can cross midnight);
  - things that can change any day: knowledge-graph classifications, the trained model, categories, places,
    settings, the YAML config and the server code.
A request answers at once from the saved days and, if any day's fingerprint changed, refreshes those days in the
background; the web app asks again until nothing is stale. The numbers are the same ones the heatmap/pie use.
"""
from __future__ import annotations

import bisect
import hashlib
import json
import logging
import sqlite3
import threading
import time
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Callable
from zoneinfo import ZoneInfo

from . import categories as cat_svc
from .config import Config
from .db import connect

log = logging.getLogger("ht.daytotals")

SCHEMA = """
CREATE TABLE IF NOT EXISTS day_totals (
    day         TEXT PRIMARY KEY,      -- local date (tracker timezone), YYYY-MM-DD
    fp          TEXT NOT NULL,         -- fingerprint of everything the day was computed from
    minutes     TEXT NOT NULL,         -- JSON {category_id: minutes}; unclassified blocks are under "none"
    blocks      INTEGER NOT NULL,      -- blocks with any data (0 = nothing tracked that day)
    computed_at REAL NOT NULL
);
-- "Done" rule per category for the calendar: op '>=' (at least) or '<=' (at most), minutes NULL = not set.
CREATE TABLE IF NOT EXISTS category_thresholds (
    category_id INTEGER PRIMARY KEY REFERENCES categories(id),
    op          TEXT NOT NULL CHECK (op IN ('>=', '<=')),
    minutes     REAL,
    updated_at  REAL NOT NULL
);
"""

CHUNK_DAYS = 31  # stale days are classified in runs of at most this many days (plus one day each side)
CODE_DIR = Path(__file__).resolve().parent


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA)


def _h(*parts) -> str:
    return hashlib.sha1(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()


def _code_hash() -> str:
    h = hashlib.sha1()
    for p in sorted(CODE_DIR.rglob("*.py")):
        h.update(p.read_bytes())
    return h.hexdigest()


# ---------------------------------------------------------------- thresholds
def get_threshold(conn: sqlite3.Connection, cid: int) -> dict:
    r = conn.execute("SELECT op, minutes FROM category_thresholds WHERE category_id=?", (cid,)).fetchone()
    return {"op": r["op"], "minutes": r["minutes"]} if r else {"op": ">=", "minutes": None}


def set_threshold(conn: sqlite3.Connection, cid: int, op: str, minutes: float | None) -> dict:
    if op not in (">=", "<="):
        raise ValueError("op must be '>=' or '<='")
    if minutes is not None and not (0 <= minutes <= 1440):
        raise ValueError("minutes must be between 0 and 1440")
    if op == "<=" and minutes is None:
        minutes = 0.0  # "at most" with no number yet = at most 0 min
    conn.execute(
        "INSERT INTO category_thresholds(category_id, op, minutes, updated_at) VALUES(?,?,?,?)"
        " ON CONFLICT(category_id) DO UPDATE SET op=excluded.op, minutes=excluded.minutes,"
        " updated_at=excluded.updated_at", (cid, op, minutes, time.time()))
    cat_svc._event(conn, cid, "threshold", {"op": op, "minutes": minutes})  # history kept
    return {"op": op, "minutes": minutes}


# ---------------------------------------------------------------- the cache
class DayTotals:
    def __init__(self, cfg: Config, classifier, model_fp: Callable[[], object] = lambda: None,
                 clock: Callable[[], float] = time.time):
        self.cfg = cfg
        self.classifier = classifier
        self.model_fp = model_fp
        self.clock = clock
        self.tz = ZoneInfo(cfg.timezone)
        self._static = _h(_code_hash(), cfg.settings, cfg.rules, cfg.routines, cfg.window_s)
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None

    # ---- days
    def today(self) -> date:
        return datetime.fromtimestamp(self.clock(), self.tz).date()

    def _day_start(self, d: date) -> float:
        return datetime.combine(d, datetime.min.time(), self.tz).timestamp()

    def first_day(self, conn: sqlite3.Connection) -> date | None:
        """The first day anything was recorded (activity, a correction or a phone location)."""
        ts = [r[0] for r in conn.execute(
            "SELECT MIN(start_ts) FROM heartbeats UNION ALL SELECT MIN(start_ts) FROM labels WHERE active=1"
            " UNION ALL SELECT MIN(ts) FROM locations") if r[0] is not None]
        return datetime.fromtimestamp(min(ts), self.tz).date() if ts else None

    def finished_days(self, conn: sqlite3.Connection) -> list[date]:
        """Every day from the first record up to yesterday (today isn't over, so it's never saved)."""
        first, today = self.first_day(conn), self.today()
        if first is None or first >= today:
            return []
        return [first + timedelta(days=i) for i in range((today - first).days)]

    # ---- fingerprints
    def global_fp(self, conn: sqlite3.Connection) -> str:
        q = lambda sql: [tuple(r) for r in conn.execute(sql)]  # noqa: E731
        kg = self.classifier.kg
        loc = self.classifier.locator
        learned = None
        if loc is not None and loc.settings_fn(conn).get("autofill_places", True):
            learned = sorted(loc.learned_categories(conn, self.cfg.window_s).items())
        return _h(
            self._static,
            q("SELECT COUNT(*), MAX(updated_at), MAX(created_at) FROM categories"),
            q("SELECT COUNT(*), MAX(created_at) FROM category_aliases"),
            q("SELECT MAX(id) FROM category_events WHERE action != 'threshold'"),
            q("SELECT key, value FROM settings_kv WHERE key != 'paused' ORDER BY key"),
            q("SELECT COUNT(*), MAX(updated_at), MAX(created_at) FROM places"),
            q("SELECT COUNT(*), MAX(id), MAX(last_seen), MAX(deactivated_at), TOTAL(evidence_count), SUM(active)"
              " FROM kg_edges") if kg is not None and kg.enabled else None,
            learned,
            self.model_fp(),
        )

    def day_fps(self, conn: sqlite3.Connection, days: list[date]) -> dict[str, str]:
        """Fingerprint per day: the global one + what was recorded on that day and the days next to it."""
        if not days:
            return {}
        starts = [self._day_start(d) for d in days] + [self._day_start(days[-1] + timedelta(days=1))]
        lo, hi = starts[0], starts[-1]
        sig: dict[int, list] = defaultdict(lambda: [0, 0.0, 0.0])  # day index -> [count, sum of ids, sum of extras]

        def add(a: float, b: float, rid: int, extra: float) -> None:
            i0 = max(0, bisect.bisect_right(starts, a) - 1)
            i1 = min(len(days) - 1, bisect.bisect_left(starts, b) - 1)
            for i in range(i0, i1 + 1):
                s = sig[i]
                s[0] += 1
                s[1] += rid
                s[2] += extra

        for r in conn.execute("SELECT id, start_ts, end_ts, n_samples FROM heartbeats WHERE end_ts > ? AND start_ts < ?",
                              (lo, hi)):
            add(r[1], max(r[2], r[1] + 1e-6), r[0], r[2] + r[3])
        for r in conn.execute("SELECT id, start_ts, end_ts, active FROM labels WHERE end_ts > ? AND start_ts < ?",
                              (lo, hi)):
            add(r[1], r[2], r[0] * 7, 1000.0 + r[3])
        for r in conn.execute("SELECT id, start_ts, end_ts, unhidden_at FROM hidden_ranges WHERE end_ts > ? AND start_ts < ?",
                              (lo, hi)):
            add(r[1], r[2], r[0] * 13, 2000.0 + (r[3] or 0))
        for r in conn.execute("SELECT id, ts FROM locations WHERE ts >= ? AND ts < ?", (lo, hi)):
            add(r[1], r[1] + 1e-6, r[0] * 17, 3000.0)

        g = self.global_fp(conn)
        empty = [0, 0.0, 0.0]
        out = {}
        for i, d in enumerate(days):
            around = [tuple(round(x, 3) for x in sig.get(j, empty)) for j in (i - 1, i, i + 1)]
            out[d.isoformat()] = _h(g, around)
        return out

    # ---- reading + refreshing
    def saved(self, conn: sqlite3.Connection) -> dict[str, sqlite3.Row]:
        return {r["day"]: r for r in conn.execute("SELECT * FROM day_totals")}

    def check(self, conn: sqlite3.Connection) -> tuple[dict[str, sqlite3.Row], list[date]]:
        """(saved days, days whose saved numbers are missing or out of date)."""
        days = self.finished_days(conn)
        fps = self.day_fps(conn, days)
        saved = self.saved(conn)
        stale = [d for d in days if (saved.get(d.isoformat()) is None or saved[d.isoformat()]["fp"] != fps[d.isoformat()])]
        return saved, stale

    @property
    def refreshing(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def refresh_async(self) -> None:
        """Start a background refresh unless one is running."""
        with self._lock:
            if self.refreshing:
                return
            self._thread = threading.Thread(target=self._refresh_thread, name="ht-daytotals", daemon=True)
            self._thread.start()

    def wait(self, timeout: float | None = None) -> None:
        t = self._thread
        if t is not None:
            t.join(timeout)

    def _refresh_thread(self) -> None:
        conn = connect(self.cfg.db_path)
        try:
            self.refresh(conn)
        except Exception:
            log.exception("day totals refresh failed")
        finally:
            conn.close()

    def refresh(self, conn: sqlite3.Connection) -> int:
        """Recompute every stale day. Returns how many days were written."""
        t0 = time.time()
        days = self.finished_days(conn)
        if not days:
            return 0
        fps = self.day_fps(conn, days)
        saved = {r["day"]: r["fp"] for r in conn.execute("SELECT day, fp FROM day_totals")}
        stale = [d for d in days if saved.get(d.isoformat()) != fps[d.isoformat()]]
        runs: list[list[date]] = []
        for d in stale:  # contiguous runs, at most CHUNK_DAYS long
            if runs and (d - runs[-1][-1]).days == 1 and len(runs[-1]) < CHUNK_DAYS:
                runs[-1].append(d)
            else:
                runs.append([d])
        n = 0
        for run in runs:
            # one extra day each side, so sessions / location fixes that cross midnight come out as in a range view
            a = self._day_start(run[0] - timedelta(days=1))
            b = self._day_start(run[-1] + timedelta(days=2))
            windows = self.classifier.classify_range(conn, a, b)
            want = {d.isoformat() for d in run}
            mins: dict[str, dict[str, float]] = {d: defaultdict(float) for d in want}
            blocks: dict[str, int] = defaultdict(int)
            step = self.cfg.window_s / 60
            for w in windows:
                day = datetime.fromtimestamp(w["window_start"], self.tz).date().isoformat()
                if day not in want:
                    continue
                key = str(w["category_id"]) if w["category_id"] is not None else "none"
                mins[day][key] += step
                blocks[day] += 1
            now = time.time()
            conn.execute("BEGIN")
            try:
                for day in sorted(want):
                    conn.execute(
                        "INSERT INTO day_totals(day, fp, minutes, blocks, computed_at) VALUES(?,?,?,?,?)"
                        " ON CONFLICT(day) DO UPDATE SET fp=excluded.fp, minutes=excluded.minutes,"
                        " blocks=excluded.blocks, computed_at=excluded.computed_at",
                        (day, fps[day], json.dumps(mins[day]), blocks[day], now))
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
            n += len(run)
        if n:
            log.info("day totals: refreshed %d day(s) in %.1f s", n, time.time() - t0)
        return n

    # ---- the answer for one category
    def for_category(self, conn: sqlite3.Connection, cid: int) -> dict:
        """Minutes per finished day for a category: an activity counts all its sub-activities; a sub-activity
        (or an old category outside any activity) counts itself. Only days with any data are listed."""
        cats = {c.id: c for c in cat_svc.all_categories(conn)}

        def counts(k: str) -> bool:
            if k == "none":
                return False
            c = int(k)
            if cat_svc.resolve_id(conn, c) == cid:
                return True
            act = cat_svc.activity_of(cats, c)
            return act is not None and act.id == cid

        saved, stale = self.check(conn)
        if stale:
            self.refresh_async()
        memo: dict[str, bool] = {}
        days: dict[str, float] = {}
        for day, r in sorted(saved.items()):
            if r["blocks"] <= 0:
                continue
            total = 0.0
            for k, m in json.loads(r["minutes"]).items():
                if k not in memo:
                    memo[k] = counts(k)
                if memo[k]:
                    total += m
            days[day] = round(total, 2)
        first = self.first_day(conn)
        return {
            "today": self.today().isoformat(),
            "first_day": first.isoformat() if first else None,
            "days": days,
            "stale": bool(stale) or self.refreshing,
        }
