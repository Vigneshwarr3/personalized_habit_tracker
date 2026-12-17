"""Calendar data: saved daily totals over the whole history (refreshed when anything that changes a day changes)
and each category's "done" threshold."""
from __future__ import annotations

from datetime import date

import pytest

from server.app.db import connect

from .conftest import DAY, GL, MOVIES, cat_id, local_ts, post, span, synthetic_day

NEXT = "2026-11-04"


@pytest.fixture
def totals(app):
    t = app.state.totals
    t.clock = lambda: local_ts("12:00", "2026-11-06")  # "today" is Nov 6: Nov 3-5 are finished days
    return t


def cal(client, totals, cid: int) -> dict:
    """The calendar answer after any background refresh has finished."""
    r = client.get(f"/calendar/{cid}")
    assert r.status_code == 200, r.text
    if r.json()["stale"]:
        totals.wait(30)
        r = client.get(f"/calendar/{cid}")
    body = r.json()
    assert body["stale"] is False
    return body


def activity_of(client, name: str) -> int:
    c = next(c for c in client.get("/categories").json() if c["name"] == name)
    return c["parent_id"] or c["id"]


def test_first_answer_is_immediate_then_refreshes(client, totals):
    post(client, synthetic_day())
    r = client.get(f"/calendar/{cat_id(client, GL)}").json()
    assert r["stale"] is True and r["days"] == {}  # nothing saved yet: answers at once, refresh in background
    totals.wait(30)
    body = cal(client, totals, cat_id(client, GL))
    assert body["first_day"] == DAY and body["today"] == "2026-11-06"
    assert body["days"][DAY] > 0


def test_minutes_match_the_dashboard(client, totals):
    post(client, synthetic_day())
    summary = client.get("/dashboard", params={"start": DAY, "end": DAY}).json()["summary"]["categories"]
    for row in summary:
        assert cal(client, totals, row["category_id"])["days"][DAY] == pytest.approx(row["hours"] * 60)
    # an activity counts all its sub-activities
    act = activity_of(client, GL)
    want = sum(r["hours"] for r in summary if r["activity_id"] == act) * 60
    assert cal(client, totals, act)["days"][DAY] == pytest.approx(want)


def test_days_without_data_are_left_out_and_today_is_never_saved(client, totals):
    post(client, synthetic_day())
    post(client, span("10:00", 60, "Netflix", "Netflix", day="2026-11-06"))  # today
    body = cal(client, totals, cat_id(client, GL))
    assert set(body["days"]) == {DAY}  # Nov 4-5: nothing tracked; Nov 6 is today
    with connect(totals.cfg.db_path) as conn:
        assert "2026-11-06" not in {r["day"] for r in conn.execute("SELECT day FROM day_totals")}


def test_day_with_data_but_none_of_the_category_is_zero(client, totals):
    post(client, synthetic_day())
    post(client, span("10:00", 60, "Netflix", "Netflix", url="https://www.netflix.com/watch/1", media=True, day=NEXT))
    body = cal(client, totals, cat_id(client, GL))
    assert body["days"][NEXT] == 0  # tracked that day, just not this category


def test_a_correction_refreshes_that_day_and_its_neighbors_only(client, totals):
    post(client, synthetic_day())
    post(client, span("09:00", 60, "Code", "x.py", day="2026-11-05"))
    gl = cat_id(client, GL)
    before = cal(client, totals, gl)["days"][DAY]
    with connect(totals.cfg.db_path) as conn:
        _, stale = totals.check(conn)
        assert stale == []
        stamps = {r["day"]: r["computed_at"] for r in conn.execute("SELECT day, computed_at FROM day_totals")}
    client.post("/labels", json={"start_ts": local_ts("09:00"), "end_ts": local_ts("10:00"), "category": MOVIES})
    with connect(totals.cfg.db_path) as conn:
        _, stale = totals.check(conn)
    assert stale == [date(2026, 11, 3), date(2026, 11, 4)]  # Nov 2 isn't tracked; Nov 5 is two days away
    assert cal(client, totals, gl)["days"][DAY] == pytest.approx(before - 60)
    with connect(totals.cfg.db_path) as conn:
        after = {r["day"]: r["computed_at"] for r in conn.execute("SELECT day, computed_at FROM day_totals")}
    assert after["2026-11-05"] == stamps["2026-11-05"]  # untouched


def test_hiding_a_range_removes_its_data(client, totals):
    post(client, synthetic_day())
    gl = cat_id(client, GL)
    assert DAY in cal(client, totals, gl)["days"]
    client.post("/hidden-ranges", json={"start_ts": local_ts("00:00"), "end_ts": local_ts("23:59")})
    assert DAY not in cal(client, totals, gl)["days"]


def test_late_data_refreshes_the_day(client, totals):
    post(client, synthetic_day())
    gl = cat_id(client, GL)
    before = cal(client, totals, gl)["days"][DAY]
    post(client, span("22:00", 60, "GoodNotes", "Algorithms notes"))  # the phone/Mac syncs late
    assert cal(client, totals, gl)["days"][DAY] > before


def test_category_changes_refresh_every_day(client, totals):
    post(client, synthetic_day())
    post(client, span("09:00", 60, "Code", "x.py", day="2026-11-05"))
    cal(client, totals, cat_id(client, GL))
    client.patch(f"/categories/{cat_id(client, MOVIES)}", json={"color": "#123456"})
    with connect(totals.cfg.db_path) as conn:
        _, stale = totals.check(conn)
    assert len(stale) == 3


def test_threshold_changes_do_not_refresh(client, totals):
    post(client, synthetic_day())
    gl = cat_id(client, GL)
    cal(client, totals, gl)
    client.put(f"/calendar/{gl}/threshold", json={"op": ">=", "minutes": 30})
    with connect(totals.cfg.db_path) as conn:
        _, stale = totals.check(conn)
    assert stale == []


def test_thresholds(client, totals):
    gl = cat_id(client, GL)
    assert client.get(f"/calendar/{gl}").json()["threshold"] == {"op": ">=", "minutes": None}  # default: any time
    assert client.put(f"/calendar/{gl}/threshold", json={"op": ">=", "minutes": 45}).json() == {"op": ">=", "minutes": 45}
    assert client.get(f"/calendar/{gl}").json()["threshold"] == {"op": ">=", "minutes": 45}
    # "at most" with no number yet = at most 0 min
    assert client.put(f"/calendar/{gl}/threshold", json={"op": "<="}).json() == {"op": "<=", "minutes": 0}
    # each activity / sub-activity has its own
    act = activity_of(client, GL)
    assert client.get(f"/calendar/{act}").json()["threshold"] == {"op": ">=", "minutes": None}
    assert client.put(f"/calendar/{gl}/threshold", json={"op": ">", "minutes": 5}).status_code == 422
    assert client.put(f"/calendar/{gl}/threshold", json={"op": ">=", "minutes": 2000}).status_code == 422
    assert client.put("/calendar/99999/threshold", json={"op": ">=", "minutes": 5}).status_code == 404
    hist = client.get("/categories/history", params={"category_id": gl}).json()
    assert [h["action"] for h in hist].count("threshold") == 2  # every change is kept in the history


def test_needs_login(app):
    from fastapi.testclient import TestClient
    with TestClient(app) as c:
        assert c.get("/calendar/1").status_code == 401
        assert c.put("/calendar/1/threshold", json={"op": ">=", "minutes": 5}).status_code == 401


def test_knowledge_graph_learning_refreshes_every_day(client, totals, kg):
    assert kg.enabled
    post(client, synthetic_day())
    cal(client, totals, cat_id(client, GL))
    with connect(totals.cfg.db_path) as conn:
        node = conn.execute("SELECT id FROM kg_nodes LIMIT 1").fetchone()[0]
        kg._write_class(conn, node, "education", 0.9, "llm", "test")
        _, stale = totals.check(conn)
    assert [d.isoformat() for d in stale] == [DAY, NEXT, "2026-11-05"]  # every saved day
