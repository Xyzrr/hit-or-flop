# Flopcast

Guess how many Steam reviews a game got. Six games a day, the same for everyone. Each launch plays out as a party with one guest for each review, and the closer your guess, the more points you get: up to 100 a game, 600 a day.

- `site/` is the website: plain files, hosted anywhere once built.
- `convex/` is the database schema and its functions. `daily:get` gives the day's six games. `games:page` sends a game's page, answer and review history, and the site shows the answer once you've guessed. `guesses:save` stores the guess, one per player and game, and `guesses:histogram` counts all guesses for a game. `games:list` and `guesses:reveal` are there for tabs still open on older versions.

| File in `site/` | What it does |
|---|---|
| `index.html`, `style.css` | The page and its styles |
| `data.js` | Loads today's games and sends guesses |
| `app.js` | Start screen, forecast, launch night, results, recap, dares, saved progress |
| `rules.js` | The scale, the six tiers and their points, dare codes |
| `steam.js`, `about.js` | The Steam page, its trailer and its full description |
| `world.js`, `sound.js` | The drawings and the sounds, all made in code |
| `crowd.js` | The big crowds, in WebGL. Everyone in a launch is one size, and overflow fills the floor and stops: the counter carries the rest |

Progress is saved in the browser under `flopcast`. Progress from before Flopcast stays under `hit-or-flop-site`, and only its player id is reused.

## Game data

The game data isn't in this repository, because it includes the answers. It's stored in the project's Convex database, and the website loads it from there.

Two scripts need local data files that aren't included here:

- `npm run seed` loads the games into Convex. It needs `games.js` (the game list and answers) and `pages.js` (what each store page shows), and includes later batches from `added/` if that folder exists. It replaces the games in Convex, so run it only with the complete data.
- `npm run fetch` writes `pages.js` from Steam's store pages. It needs `games.js`. `npm run fetch -- --about` collects only the full descriptions, for games saved before those were kept.

Without those files, both scripts fail and a new Convex database has no games, so the website shows "Couldn't load the games."

## The daily

Everyone gets the same six games each day, planned ahead. A day starts at each player's own midnight. Without a planned day in Convex, the site has nothing to show.

    node daily.mjs 60 2027-01-01 <data folder>     # plan 60 days, or 60 more if some are planned
    node daily.mjs swap <data folder>              # replace games listed in added/daily-skip.txt
    node load.mjs days added/daily.jsonl <deployment>
    npx convex run --deployment <deployment> daily:tick   # open today now, instead of within the hour

The plan is `added/daily.jsonl` in the data folder. It stays out of Git, because it gives future days away. Load a longer plan the same way: days that have started keep their games.

## Safe to stream

`added/unsafe.jsonl` in the data folder lists games with sexual content or nudity, one `{"app", "why"}` per line. `daily.mjs` doesn't pick them, and `games:list` leaves them out.

## Loading prepared data

`load.mjs` adds data to a named deployment in small batches and touches only the fields in the file. It's safe to run again. Its last argument limits the number of rows, to try a few first.

    node load.mjs <days|unsafe|notes|descriptions|covers|histories|ai> <file> <deployment> [most rows]

`covers` are for games whose Steam header hints at what happened after launch, such as an update banner. Each line is `{ app, replace }`, and the site shows that screenshot instead, with the game's name on the venue's screen.

`histories` are Steam's own review counts over time, one line per game: `{ app, by: "week" or "month", from, end, up: [...], down: [...] }`. Launch night uses them for its two beats, set in `beats()` in `app.js`: "First week" (or "First month", with "of early access" when the history starts before the release date), then "Now". If the first period can't be called the first week, it plays as one beat with no label. Guests walk in from the left. A game without one still works, but its launch night plays as one beat with no label.

`ai` guesses are marked `source: "ai"` and drop out of a game's chart once it has 30 human ones. `npx convex run guesses:removeAi` takes them out.

## Run it

    npm install
    npx convex dev     # connect a Convex deployment; leave running
    npm run build      # point site/ at that deployment
    python3 -m http.server 5190 --bind 127.0.0.1 --directory site

If you have the data files, put them next to `package.json` and run `npm run seed` before opening the site.

## Third-party software

`site/hls.min.js` is the unmodified light build of [hls.js 1.5.17](https://github.com/video-dev/hls.js/tree/v1.5.17), licensed under the Apache License, Version 2.0. Copyright (c) 2017 Dailymotion. Parts are derived from the HLS library for video.js, Copyright (c) 2013-2015 Brightcove, under the same license. See `site/hls.LICENSE.txt` for the full notice.

The page loads the fonts Yeseva One and Albert Sans from Google Fonts.

Not affiliated with Valve or Steam.
