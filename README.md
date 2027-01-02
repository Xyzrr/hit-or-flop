# Flopcast

Guess how many Steam reviews a game got. Daily gives everyone the same six games. Free play lets you pick another six anytime. Each launch plays out as a party with one guest for each review, and the closer your guess, the more points you get: up to 100 a game, 600 per round.

Use the six folder tabs to investigate games in any order. Unanswered tabs stay neutral. Once you submit a guess, its tab gets a checkmark and the same score color as the recap. Next game wraps to the next unanswered game. The final recap and sharing unlock after all six guesses.

- `site/` is the website: plain files, hosted anywhere once built.
- `convex/` is the database schema and its functions. `daily:get` gives the day's six games. `games:page` sends a game's page, answer and review history, and the site shows the answer once you've guessed. `guesses:save` stores the guess, one per player and game, and `guesses:histogram` counts all guesses for a game. `games:catalog` supplies the Free play catalog, and `games:list` still serves tabs open on older versions. `guesses:reveal` serves tabs still open on older versions.

| File in `site/` | What it does |
|---|---|
| `index.html`, `style.css` | The page and its styles |
| `app.js` | Starts everything: today's games, the keyboard, dares, a new day |
| `gameTabs.js` | Switch games and show progress in the original lineup order |
| `state.js` | What's on screen now, and what's remembered between visits |
| `layout.js` | Where everything goes on each screen, and the camera |
| `home.js`, `forecast.js`, `launch.js`, `result.js`, `recap.js` | One file per screen, in the order you see them |
| `history.js` | Calculates review periods, first-week share and reveal timing |
| `facts.js` | Sales estimates, activity, review history and language charts shared by results and recap details |
| `rules.js` | The scale, the six tiers and their points, dare codes |
| `data.js` | Loads today's games and sends guesses |
| `steam.js`, `about.js` | The Steam page, its trailer and its full description |
| `skip.js` | Pictures, clips and passages not to show, because they give the answer away |
| `sound.js` | The sounds, all made in code |
| `dom.js` | Small helpers |

| File in `site/world/` | What it draws |
|---|---|
| `world.js` | The whole scene, and the camera's moves |
| `canvas.js` | The canvas, what's happening in the scene, and ways to draw |
| `venue.js`, `seats.js`, `people.js` | The five venues, who sits where, and the people |
| `street.js`, `crowd.js` | People walking in and overflow. Big crowds are drawn in WebGL |
| `effects.js` | Confetti, fireworks and smoke |

Within a launch everyone is one size. Only the camera may change how big people look, and it moves the whole scene.

Guest progress is saved under `flopcast` in local storage. Signed-in players have separate saves keyed by account ID. On reload, the tab restores the current screen and pending guess only if the account, URL, lineup and submitted guesses still match. Progress from before Flopcast stays under `hit-or-flop-site`, and only its player id is reused.

## Game data

The game data isn't in this repository, because it includes the answers. It's stored in the project's Convex database, and the website loads it from there.

Two scripts need local data files that aren't included here:

- `npm run seed` loads the games into Convex. It needs `games.js` (the game list and answers) and `pages.js` (what each store page shows), and includes later batches from `added/` if that folder exists. It replaces the games in Convex, so use it only to fill an empty database. To add games to one in use, see [Adding new games](#adding-new-games).
- `npm run fetch` writes `pages.js` from Steam's store pages. It needs `games.js`. `npm run fetch -- --about` collects only the full descriptions, for games saved before those were kept.

Without those files, both scripts fail and a new Convex database has no games, so the website shows "Couldn't load the games."

## Free play

Open **Free play** from the header or **Keep playing** from Daily results. **Past Dailies** lists previous rounds, newest first. Choose a date to play, resume or see its results. Archive finishes can be shared as challenges and never extend a streak. The Daily button returns to today.

In **Custom rounds**, free demos are on by default. Choose **Any**, **Windows**, **Mac** or **Linux** under **Platform**. With free demos enabled, both the game and its demo must support the selected platform. Genre, release window and player filters combine. A round always needs six matches. The recap offers another six with the same settings. Open and future Daily games stay out of the catalog.

The browser saves the last lineup, filters and guesses separately from Daily progress. Only Daily counts toward streaks. Free play remembers dealt games across filter changes. Signed-in players sync up to 30,000 Steam IDs in deal order across devices. Filters and unfinished rounds stay on each device. If sync takes longer than 1.5 seconds, the picker uses local history. If fewer than six unseen games match, the least recently dealt matches fill the remaining slots. Each round searches every matching game and aims for the same review bands as Daily. When a band is missing, it fills the gaps by spreading picks over the available review range.

Within each age and review band, the picker draws 85% of candidates from the preferred pool when both pools have matches. A game qualifies automatically with a nonblank marketing note and at least one numeric guess, human or AI. The catalog caches this flag and updates it when notes or guesses change. Resuming and opening challenges bypass the picker.

A genre, player or release choice that matches fewer than six games by itself is left out of the menu, and returns when there are enough.

Free play picks from `games:catalog`, one packed answer of about 25 bytes a game, because every visitor to Free play loads it. `convex/catalog.ts` has the format. It never reads the `games` table, so Convex can keep serving it from cache until the catalog, the days or the unsafe list change. `load.mjs` keeps it up to date for new games. Other code that changes a game's `answers.n`, `pages.genres`, `pages.os` or `pages.out` must copy them to its `games` row with `listed()`, then call `relist()` once per batch. To fill in or repair it all, safely and as often as you like:

    node load.mjs catalog <deployment> --dry   # counts only, writes nothing
    node load.mjs catalog <deployment>

Run it after `seed` too. Until it has run, the site falls back to loading every game's whole row and opening up to 48 pages a round, which costs far more traffic and misses many hits.

## Playing together

**Copy result** copies the Daily number or Free play label, score, six symbols and an anonymous challenge link. **Share…** opens the device share sheet or falls back to copying the same result.

Daily links use the date and Daily number. Dated links reopen past lineups with separate progress and no streak credit. Older links without a date still work on their original day.

Free play links carry six ordered Steam app IDs and the sender’s guesses in the challenge query parameter. Daily challenges also use this parameter, and friend and group links use invite. Both players are scored against the same current review counts, so scores can change if the data is refreshed. If a game leaves the catalog, the challenge is unavailable. The browser keeps up to 20 shared lineups, including completed Free play rounds, separately from the current filters, regular round and Daily. Opening a friend’s reply for a completed lineup goes straight to the comparison.

The per-game comparison counts guesses in strictly lower scoring tiers. Ties don't count as wins. The chart and comparison use the same sample, excluding the current player.

Daily, Free play and friend challenges all estimate the 0–600 score curve from the six games’ individual score histograms. Each game contributes one independent draw, regardless of its sample size. The percentile is the probability of a strictly lower total, rounded to a whole percent. Smoothing only affects the drawing. If any game has no scored guesses, the recap omits the estimate until all six games have data.

## The daily

Everyone gets the same six games each day, planned ahead. A day starts at each player's own midnight. Without a planned day in Convex, the site has nothing to show.

    node daily.mjs 60 2027-01-01 <data folder>     # plan 60 days, or 60 more if some are planned
    node load.mjs days added/daily.jsonl <deployment>
    node daily.mjs swap <data folder>              # replace games listed in added/daily-skip.txt
    node load.mjs change-days added/daily.jsonl <deployment>
    npx convex run --deployment <deployment> daily:tick   # open today now, instead of within the hour

Every Daily pick and replacement requires a free Steam demo with its own app ID and a supported platform. When no eligible demo has 1,000+ reviews for a hit slot, the planner warns and tries one with 500–999. Existing days stay as scheduled. Players can install the demo through the Steam client from the mock store page before guessing.

The plan is `added/daily.jsonl` in the data folder. It stays out of Git, because it gives future days away. `days` only adds days that aren't planned yet, and `change-days` also replaces planned ones. A day that has started always keeps its games.

## Many people at once

One streamer's link can bring thousands of people in a few minutes, so avoid anything they'd all write to or that each of them would make the server add up again.

- Every group and every person's friends have a leaderboard in `convex/groups.ts`. Finishing posts your score to each one you're on. Totals are split over 16 rows, so people joining or finishing together rarely wait for each other. A board lists 100 people and gives exact ranks for everyone. There's no limit on friends or group members. One person can be in 30 groups.
- `guesses:tallyOpen` adds up new guesses for the open dailies every minute. A game's chart reads that total once it has 200 human guesses, and leaves the newest 10 seconds out.
- New guest profiles are limited to about 9,600 a minute across the site. That's `SIGNUPS` in `convex/social.ts`.

## Keeping it going

Three jobs in `convex/crons.ts` run every hour. They need nobody's computer, no key and no paid service.

- **Days** (`daily:tick`) opens and closes the daily.
- **Steam** (`upkeep:start`) does one run a day, in small steps that each save their work:
  1. It refreshes the review count and share of positive reviews of every game and the review history of games that have outgrown theirs. Games in a day that's open keep their numbers until it's over everywhere, so everyone plays against the same ones. It compares Steam's counts with `n` in `games` and only touches games that changed, so run `load.mjs catalog` before the first run on a database.
  2. It picks about 33 games to look at: two thirds came out 7 to 90 days ago, the rest are older. It wants the most hits, because the daily runs out of those first, and at least half with demos when there are enough.
  3. It adds the ones that suit the site. A game is passed over if it lacks a trailer, five pictures, a price or enough English text, if Steam, its own words or its content notes mark it as sexual, if it's about killing ordinary people or rated Adults Only, or if its page hints at what happened after launch (`suits.mjs`). Those go in `skipped` and aren't looked at again.
- **Plan** (`plan:extend`) adds days when fewer than 21 are planned, always after the last one, so days planned by hand come first. It follows the daily's mixes, never uses a game twice, and leaves out `unsafe` and `skipped` games.

When Steam is down or says to slow down, the run waits 5 minutes, then 15, 60 and 360, or as long as Steam asks, and carries on from the same place. The site keeps the last good numbers. A step that dies is picked up within the hour.

New games arrive without marketing notes and AI guesses. The page hides an empty note, and the guess chart fills up as people play. The planner prefers games with notes when it finds some. Notes added later go in with `load.mjs notes`, and guesses with `load.mjs ai`.

The automatic planner and the lineup importer require demos for all six slots. If games run short, the planner may relax the review-count mix or reuse a game after 180 days. If six eligible games are unavailable, it logs the shortage and retries next hour. Free Play still allows games without demos when the player turns off that filter.

    npx convex run --deployment <deployment> upkeep:health                    # when each part last finished, and the last planned day
    npx convex run --deployment <deployment> upkeep:start '{"now":true}'      # run now
    npx convex run --deployment <deployment> plan:extend '{"dry":true}'       # try the planner without saving
    node load.mjs skip added/daily-skip.txt <deployment>                      # games never to add or plan

`npm test` plays all this through against a made-up Steam.

### Draft Behind the game notes locally

The offline researcher uses Claude Code signed in with Sonnet 5.6 and WebSearch. It runs independently of the simulated guesser. Use an unpacked Convex export and the Steam cache in `../hit-or-flop-fill/raw` (override with `--raw`). The first command lists counts without calling Claude. Running research uses up to three workers and a CLI budget setting of $1 per game.

    node marketing/run.mjs <export> --limit 6
    node marketing/run.mjs <export> --limit 6 --run
    node marketing/report.mjs added/marketing

Open `added/marketing/comparison.html`. Check each source, title, date, and claim against the linked material before importing. Web dates and excerpts are model-reported. The URL check only confirms that a link appeared in search output. Prior-game review counts come from the local Steam index at collection time. Inspect for spoilers and misleading omissions. Keep the JSON files to resume without repeating completed requests.

For a before/after comparison of existing notes, use `--sample 123,456 --limit 2 --out added/marketing-sample --run` with actual app IDs outside the export's Daily lineups. Run the report command with that directory. Samples cannot be approved.

To recheck first-pass web clues and compare both versions, add `--previous added/marketing-sample` and choose a different `--out` directory for the same sample IDs. The researcher builds a fresh baseline from the Steam cache. It counts recorded announcements before first release, looks up earlier games and demo dates, and treats keyword matches as leads. Sonnet chooses which facts to prioritize. The script inserts numeric clues from the baseline directly.

Sonnet gets every recorded pre-launch Steam title with a date and ID, plus selected linked excerpts. Spoiler titles are withheld. Sonnet classifies each post by primary topic. The script counts each ID once, keeps unclear or missing labels in the denominator and uses a lower bound for feeds that hit the collection limit. Check the title and topic list in the report before approving.

The researcher also looks for direct pre-release statements about project staffing, studio headcount, time in development and disclosed development budgets. Check the scope and date before approving. A studio headcount does not establish the project team size. Funding goals and estimates are excluded. The `development` field retains supporting details even if the 280-character note cannot fit them. For samples with a matching v2 research record, `--previous` reuses the marketing pass and spends the new searches on development only.

Each JSON record separates `marketing` from `reception`. Third-party attention and uncertain outreach stay in the latter. Coverage carried forward from a prior run without fresh corroboration is marked unverified. Search results can contain spoilers, so keep the audit files and report private.

For new notes, use a fresh export and explicitly select reviewed app IDs with `node marketing/run.mjs <export> --approve 123,456`. This replaces `added/marketing/approved.jsonl` for the existing `load.mjs notes` importer. The researcher never writes to Convex.

## Safe to stream

`added/unsafe.jsonl` in the data folder lists games with sexual content or nudity, one `{"app", "why"}` per line. `daily.mjs` doesn't pick them, and `games:list` leaves them out.

## Adding new games

    node load.mjs games new-games.jsonl <deployment> --dry   # counts only, writes nothing
    node load.mjs games new-games.jsonl <deployment>
    node load.mjs days new-days.jsonl <deployment> --dry
    node load.mjs days new-days.jsonl <deployment>

This only adds. A game we already have, even in part, is skipped and counted as `alreadyHere`. Each batch is saved whole or not at all, and it's safe to run again.

`new-games.jsonl` has one game per line. It's spread out here to read:

```json
{
  "app": "123", "name": "Example", "art": "https://… (Steam's header image)", "price": 14.99,
  "solo": true, "coop": false, "mac": false, "demo": ["windows"],
  "page": {
    "pitch": "The short description", "about": "The full description as plain text", "html": "The same from clean.mjs",
    "dev": "Studio", "pub": "Publisher", "out": "Nov 4, 2026",
    "genres": ["Strategy"], "features": ["Single-player"], "os": ["windows"], "demo": "456",
    "shots": [["https://… (600px)", "https://… (1920px)"]],
    "video": "https://…", "poster": "https://…", "bg": "https://…",
    "marketing": "The marketing notes", "earlier": ""
  },
  "answer": { "n": 222, "pct": 98, "after": "", "langs": [], "play": null, "week": null, "now": null },
  "history": { "by": "week", "from": "2026-11-04", "end": "2026-12-29", "up": [108, 36], "down": [2, 0] },
  "guesses": [{ "player": "ai-…", "reviews": 300 }]
}
```

- Leave nothing out, except these, which are optional: `page.html`, `page.cover` (a screenshot to use when Steam's header gives the answer away) and `unsafe` (why it isn't safe to stream).
- The outer `demo` lists the systems the demo runs on, and `page.demo` is the demo's own app id. With no demo, both are `null`. So are `video`, `poster`, `bg` and `history` when there isn't one.
- `answer.n` is the review count that's scored, and `pct` the share that liked it.
- `guesses` can be `[]`. Each AI player guesses once per game.
- An unknown field, a repeated app or a bad number stops that batch.

`new-days.jsonl` has one day per line: `{ "day": "2027-03-01", "number": 63, "apps": [six app ids] }`. Load the games first. It refuses a game that's in another day, isn't safe to stream or isn't loaded, and it never touches a day that has started.

## Loading prepared data

`load.mjs` adds data to a named deployment in small batches and touches only the fields in the file. It's safe to run again. Its last argument limits the number of rows, to try a few first.

    node load.mjs <days|unsafe|skip|notes|descriptions|covers|histories|free|ai> <file> <deployment> [most rows]

`covers` are for games whose Steam header hints at what happened after launch, such as an update banner. Each line is `{ app, replace }`, and the site shows that screenshot instead, with the game's name on the venue's screen.

`histories` are Steam's own review counts over time, one line per game: `{ app, by: "week" or "month", from, end, up: [...], down: [...] }`. The reveal uses `beats()` in `history.js` to show the first week or month, then “Now”. It labels early access separately and names the calendar month for partial launch months. If history is missing or the opening period is unclear, the reveal shows only “Now” and counts up to the full review total.

`free` lists free games that Steam doesn't tag Free To Play, one `{ app }` per line. The site shows no price for a game at 0 without that genre.

`ai` guesses are marked `source: "ai"` and drop out of a game's chart once it has 30 human ones. `npx convex run guesses:removeAi` takes them out.

## Make a change

    npm install
    npm run preview    # http://127.0.0.1:5190, reloads when you save
    npm run check      # plays the whole game, muted, in about 45 seconds

The preview caches started days in `.preview/`, outside Git. With local game data in `added/`, it keeps games with demos and fills the remaining slots from unscheduled demo games using `node daily.mjs preview .`. Without local data, it shows the original saved day. Interactive previews read the Free Play catalog, current game pages, answers, review histories and guess histograms from production, falling back to saved data when offline. The recap uses sample scores. The automated checks keep using the original days to test both kinds of games. It only reads from the live site, and nothing played in it is saved there. `/dev` has a link to every screen and a reset. `dev/states.js` lists what you can put in the address, such as `/?guess=300&count=30000&show=launch`.

The check needs its test browsers once: `npx playwright install chromium webkit`. Its screenshots go in `.preview/shots/`.

Match the checking to the change:

- **How something looks or sounds:** look at the screens it touches in the preview, run `npm run check`, and push.
- **Rules, scoring, dare links or saved progress:** also try saves and links made before the change. People have both.
- **The database:** try it on a separate Convex deployment first, back up the live one, and load a few rows before the rest.

A push to `main` puts `site/` live in under a minute. Changes in `convex/` need `npx convex deploy` as well.

To run the site against a Convex deployment of your own, use `npx convex dev`, then `npm run build`, and serve `site/`.

## Gameplay analytics and replay

Flopcast uses [US project 858686](https://us.posthog.com/project/858686). The public ingestion token is in the build. No management key is needed. Keep the organization on the free plan without a payment method. If billing changes, confirm zero spend limits for both products first. Check usage under Billing and use the replay sampling control if the monthly recording allowance gets low. A sample is not a billing cap.

The **Privacy** page has two independent choices. Replay and gameplay analytics both default on. An absent preference includes legacy all-off saves, which deleted the key. New all-off saves persist. The browser stores choices for the guest or current account, and suppresses collection for Global Privacy Control or Do Not Track. The SDK loads only if at least one choice is enabled. Replay captures visible content, including typed text, console output, invite links, request timings and game canvases (2 fps at half resolution). Replay allows supported embedded frames and limits network payloads to diagnostic headers and public game lookup fields. Dashboard recording must be on. Canvas capture is enabled in the SDK. Analytics-only sessions disable recording. Replay-only sessions use an anonymous ID for that page and send no gameplay events.

With gameplay analytics enabled, `profile_type` on the PostHog person and `game_opened` is `visitor`, `guest` or `account`. Creating a guest profile records `guest_profile_created` on the same browser ID. A returning guest who turns analytics back on gets the guest property without a retroactive signup event.

Use total events for `replay_opted_out` in PostHog. This best-effort tally uses one shared ID, no person profile and no SDK. It counts the first saved on-to-off change per browser profile, even with gameplay analytics off. Browser privacy signals suppress it. Clearing storage resets the marker.

Run `npm run check:analytics` to exercise the pinned SDK against intercepted requests. It uses a test token and uncompressed replay events for assertions. `npm run preview` keeps PostHog off. `npm run build` produces the configured site, including the SDK and recorder.

Use links like `https://www.flopcast.io/?utm_source=creator_name&utm_medium=video&utm_campaign=launch`. Never put personal details in campaign tags. Group gameplay events by `first_source` for original acquisition, `last_source` for the latest non-direct source, or `entry_link` for challenge, friend and group invites. Source priority is UTM source, shared link type, external hostname, then direct. Automatic page views, exits, clicks, errors, Web Vitals, IP geolocation, flags and surveys are enabled for gameplay analytics, subject to project settings. PostHog stores analytics per browser profile. Opting out removes the profile's SDK store.

Useful PostHog views, restricted to the production hostname to exclude localhost tests

- Daily funnel, same session and `mode = daily` — `round_started` → `game_viewed` → `guess_submitted` → `round_completed` → `recap_viewed` → `share_opened` → `result_shared`. Completion is the sixth saved guess. Sharing measures a successful copy or native share action, not message delivery.
- Inspect drop-offs from a game view to a guess, and from `reveal_viewed` to the next view for turns 1–5 grouped by points or tier. `game_left` is a best-effort page exit and can include reloads. Mobile browsers can omit it.
- Compare `investigation_ms` (foreground time), `watched_trailer` (playback started), `trailer_played`, `reveal_viewed.skipped`, and `game_revisited` by game and turn. Revisited sources are the result or recap.
- For next-day retention use a daily retention insight on `game_opened` or `guess_submitted` by unique person. Guests have a random ID per consenting browser. Signed-in players use a separate stable pseudonymous account ID on each opted-in device. Sign-in and sign-out reload the app without merging guest histories. PostHog sessions restart on reload.

## Third-party software

The build copies the pinned PostHog JS SDK, replay extension and license from the npm package into the static site.

`site/hls.min.js` is the unmodified full build of [hls.js 1.5.17](https://github.com/video-dev/hls.js/tree/v1.5.17), licensed under the Apache License, Version 2.0. Copyright (c) 2017 Dailymotion. Parts are derived from the HLS library for video.js, Copyright (c) 2013-2015 Brightcove, under the same license. See `site/hls.LICENSE.txt` for the full notice.

The page loads the fonts Yeseva One and Albert Sans from Google Fonts.

Not affiliated with Valve or Steam.

### Steam player counts and playtime

The activity job checks up to 45 due games per minute. A missing due date puts newly imported games and older unprocessed rows first. Player counts are snapshots updated daily. Results show the age of the snapshot and hide counts older than 36 hours. A successful zero is distinct from Steam returning no count.

Every two weeks the job reads up to 100 recent Steam reviews across languages and computes median lifetime playtime among reviewers with reported minutes. It requires three usable observations. Only the median, sample size and check time are saved. Failed requests keep previous measurements and retry in an hour. These updates leave scores, review counts and Daily lineups untouched.

Run `CONVEX_DEPLOYMENT=prod:<deployment> node dev/activity-coverage.mjs` to see aggregate coverage. The attempted count includes games with unavailable data. Incomplete counts attempted games still missing a successful response for one or both endpoints.
