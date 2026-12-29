# Hit or flop

Guess how many Steam reviews a game has. Shows games with free demos unless you turn that off.

- `site/` is the website: plain files, hosted anywhere once built.
- `convex/` is the database schema and its functions. `games:page` sends a game's answer along with its page, and the site shows it once you've guessed. `guesses:save` stores the guess, one per player and game, and `guesses:histogram` counts all guesses for a game.

## Game data

The game data isn't in this repository, because it includes the answers. It's stored in the project's Convex database, and the website loads it from there.

Two scripts need local data files that aren't included here:

- `npm run seed` loads the games into Convex. It needs `games.js` (the game list and answers) and `pages.js` (what each store page shows), and includes later batches from `added/` if that folder exists. It replaces the games in Convex, so run it only with the complete data.
- `npm run fetch` writes `pages.js` from Steam's store pages. It needs `games.js`.

Without those files, both scripts fail and a new Convex database has no games, so the website shows "Couldn't load the games."

## Run it

    npm install
    npx convex dev     # connect a Convex deployment; leave running
    npm run build      # point site/ at that deployment
    python3 -m http.server 5190 --bind 127.0.0.1 --directory site

If you have the data files, put them next to `package.json` and run `npm run seed` before opening the site.

## Third-party software

`site/hls.min.js` is the unmodified light build of [hls.js 1.5.17](https://github.com/video-dev/hls.js/tree/v1.5.17), licensed under the Apache License, Version 2.0. Copyright (c) 2017 Dailymotion. Parts are derived from the HLS library for video.js, Copyright (c) 2013-2015 Brightcove, under the same license. See `site/hls.LICENSE.txt` for the full notice.

`site/fredoka.woff2` is the Latin part of [Fredoka](https://github.com/hafontia/Fredoka-One), Copyright 2016 The Fredoka Project Authors, licensed under the SIL Open Font License, Version 1.1. See `site/fredoka.LICENSE.txt`.

Not affiliated with Valve or Steam.
