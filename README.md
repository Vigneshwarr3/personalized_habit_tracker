# Habit Tracker

**See where your time actually goes, without filling in a spreadsheet.**

Habit Tracker quietly notes what you do on your Mac and Android phone, sorts every 15 minutes of your day into an activity (sleep, work, learning, scrolling…) and turns it into a color-coded picture of your week. Think of a hand-colored spreadsheet with one cell per hour, filled in for you. It runs on your own computer, so your data never goes to someone else's cloud.

<p align="center">
  <img src="docs/images/overview.png" alt="The Overview page: summary cards, an hour-by-day grid colored by activity, and a pie chart of hours per activity" width="900">
</p>

<p align="center"><sub>All screenshots use made-up demo data.</sub></p>

**Contents:** [How it works](#how-it-works) · [Tour](#a-quick-tour) · [Android](#android-app) · [Privacy](#your-privacy) · [Get it running](#get-it-running) · [Built with](#built-with) · [Author](#author) · [License](#license)

---

## How it works

<p align="center">
  <img src="docs/images/how-it-works.svg" alt="1. Collect: small apps on your Mac and Android phone note which app is in front. 2. Sort: your own always-on computer gives every 15 minutes one activity, using your labels, rules, what it learned about sites and videos, routines and a model trained on your fixes. 3. See and fix: a web app on your phone or laptop shows where your hours went and lets you fix anything. Your fixes teach it." width="900">
</p>

In plain words:

1. **Collect.** A small background app on your Mac notes which app is in front, the window title and the browser tab. The Android app notes which app is in front and for how long. Neither one records your screen, what you type, or your messages.
2. **Sort.** Your own always-on computer (a home server, a mini PC or an old laptop) groups that into 15-minute blocks and decides what each block was: *Learning › YT videos*, *Unproductive › Doom scrolling*, *Exercise*…
3. **See and fix.** Open the web app on your phone or laptop to see your day, your week, or your whole history. If a block is wrong, correct it. Your corrections always win, and the app learns from them.

## A quick tour

### Your day at a glance

The **Overview** shows each hour of each day as a colored square, so patterns jump out: late nights, a busy Tuesday, the hour that always disappears into your phone. Next to it, a pie chart shows how many hours went to each activity. Above both, cards sum things up: your top 3 activities, the change from the previous period, time to cut, longest focus stretch and your streak.

Pick a range: the last 7, 14 or 30 days, this month, or any dates you choose.

<p align="center">
  <img src="docs/images/pie-details.png" alt="Hovering a pie slice shows its total hours, hours per day on average and its top sub-activities" width="360">
</p>

Hover over a slice (or tap it on a phone) to see its total hours, its daily average and what it was made of.

### Spotlight one activity

Click an activity in the pie and the grid highlights only its hours, so you can see *when* it happens. Click a sub-activity to see just that part, in four shades: the darker the square, the more of that hour it took.

<p align="center">
  <img src="docs/images/pie-highlight.gif" alt="Animation: clicking Unproductive in the pie fades everything else in the grid; clicking Doom scrolling shows its hours in four shades" width="900">
</p>

<p align="center">
  <img src="docs/images/highlight-pair.png" alt="Left, Activity: the grid with only the hours where Unproductive was the main thing you did. Right, Sub-activity: every hour with any Doom scrolling, darker for more minutes." width="900">
</p>

### Is it going up or down?

**Trend** draws the picked activity's hours per day, with a dashed line showing the overall direction. Long ranges switch to one point per week, so the line stays easy to read.

<p align="center">
  <img src="docs/images/trend.png" alt="Trend chart: hours of Project per day over the last 30 days with a dashed best-fit line" width="900">
</p>

### Did I do it today?

The **Calendar** marks the days you did the picked activity: the darker the day, the more hours. Set your own goal, for example *done at ≥ 180 minutes*, and only days that meet it count. **Frequency** shows which weekdays you usually do it, month by month.

<p align="center">
  <img src="docs/images/calendar.gif" alt="Animation: typing 180 minutes into the goal box; days below the goal turn grey" width="900">
</p>

<p align="center">
  <img src="docs/images/calendar-frequency.png" alt="Calendar with done days shaded in the activity color, and a Frequency chart with dots per weekday and month" width="900">
</p>

### Fix anything in a few taps

**Corrections** lists every 15 minutes of a day with what the app decided, why, and which apps and titles it saw. Tick a few rows, pick the right activity and press **Apply**. Hours with no data (a walk, a meal, a meeting without your laptop) can be filled in the same way. **Confirm this day** marks everything else on the day as correct, which gives the app more examples to learn from.

<p align="center">
  <img src="docs/images/corrections.gif" alt="Animation: ticking three rows, picking Learning › YT videos and pressing Apply" width="900">
</p>

<details>
<summary>Full Corrections page</summary>
<p align="center">
  <img src="docs/images/corrections.png" alt="The Corrections page with the day table" width="900">
</p>
</details>

### Your own activities and colors

Everything is grouped into activities, and each activity can have sub-activities: *Learning › Reading books*, *Learning › YT videos* and so on. On **Categories** you can add, rename, recolor, merge or archive them. Renames and merges never rewrite your history, and a merge can be undone.

<p align="center">
  <img src="docs/images/categories.png" alt="The Categories page listing activities and sub-activities with their colors" width="900">
</p>

### It learns what new sites and videos are

When the app meets a site, app or video it doesn't know, it first checks what it already knows: the same item, the same channel or site, or a similar title. Only if that fails does it ask an AI model, and then it sends **only the title, site and channel name**, never the web address or anything else you did. Every answer is remembered, so it only ever asks once per item. Anything it's unsure about waits on the **Knowledge graph** page for you to check. The AI step is optional, and the app works without it.

<p align="center">
  <img src="docs/images/knowledge-graph.png" alt="The Knowledge graph page: share of lookups answered without AI, how lookups were answered, and a review queue" width="900">
</p>

### It gets better as you correct it

Once you've corrected or confirmed 300 blocks, a small model trains on **your own** labels, right on your server. It's tested on later days than it learned from, compared with the built-in rules, and used only where it does better or is very sure. It retrains every night when your labels change, and the **Model** page shows how each activity is doing.

<p align="center">
  <img src="docs/images/model.png" alt="The Model page: labeled blocks, accuracy with and without the model, and a per-activity comparison chart" width="900">
</p>

### Privacy controls and settings

**Privacy & devices** lets you pause tracking, hide a stretch of time from the charts, add or remove devices, and back up now. **Settings** decides which cards appear on the Overview, which activities count as focus or as time to cut, and what counts as a streak. Settings are saved on the server, so they're the same on every device.

<p align="center">
  <img src="docs/images/privacy.png" alt="The Privacy and devices page: pause tracking, hide a date range, devices, storage and backup" width="900">
</p>

<p align="center">
  <img src="docs/images/settings.png" alt="The Settings page: which Overview cards to show, time to cut, streak rule and focus activities" width="900">
</p>

### Also

- **Works offline.** The app opens straight away with the data you saw last, then refreshes when your server answers.
- **Phone friendly.** The same app fits a phone screen, and you can add it to your home screen.
- **Light and dark** follow your device.
- **Sessions.** Two hours or more of watching in one go counts as *Binge watching*, and 30 minutes or more of social media or short videos counts as *Doom scrolling*.
- **Places.** With location turned on, time at work, commuting and travel can be filled in for you.

## Android app

An **Android app** is available too. It records which app is in front on your phone (app names only, nothing inside them), can add rough location if you allow it, and opens the same dashboard. You install it from your own server's **Privacy & devices** page, and you can update it from there with one tap. iPhone isn't supported yet.

## Your privacy

- **Your data stays on your own computer.** There's no cloud database and no account to sign up for. The only thing that can ever leave is the title, site or channel name sent by the optional AI step.
- **Private network only.** Your devices reach your server through [Tailscale](https://tailscale.com), a private network between your own devices. The app is never on the public internet and only answers you.
- **No screen recording, no keystrokes, no message content.** Private and incognito windows in Chrome, Brave, Edge and Arc are skipped.
- **Sensitive sites are trimmed on the device.** Banks, payments, password managers, health and tax sites keep only the bare site name, and never reach the AI step.
- **Nothing is ever deleted.** Hiding and undoing only set a flag, and a nightly backup is copied to your Mac.

## Get it running

You'll need:

- a **Mac** (Apple Silicon or Intel), to track your computer
- an **always-on Linux computer** with Docker: a home server, a mini PC or an old laptop
- a free **[Tailscale](https://tailscale.com)** account, with the Mac, the server and your phone signed in
- optional: an **Android phone** (Android 8 or newer)
- optional: a free **[Groq](https://console.groq.com)** API key for the AI step

Setup uses the command line. The full step-by-step guide, including how each part works inside, is in **[docs/SETUP.md](docs/SETUP.md)**.

## Built with

| Part | Tools |
|---|---|
| Server | Python, FastAPI, SQLite, Docker |
| Sorting | YAML rules, a knowledge graph with local `all-MiniLM-L6-v2` embeddings, an optional LLM via Groq, LightGBM |
| Web app | React, TypeScript, Vite, Tailwind, shadcn/ui, Recharts, Plotly, TanStack Query (works offline) |
| Mac collector | Python, AppleScript, launchd |
| Android app | Kotlin, WorkManager, UsageStatsManager |
| Network | Tailscale (`tailscale serve`, private to your tailnet) |

## Author

Made by **Vigneshwar R**.

- LinkedIn: [linkedin.com/in/vigneshwarravirao](https://www.linkedin.com/in/vigneshwarravirao/)
- Website: [vigneshwarr.com](https://vigneshwarr.com)

## License

[MIT](LICENSE): free to use, change and share, with no warranty.
