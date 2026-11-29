# How the video was rendered

The 10-second, 1280x720, 30 fps video (`makefun-post-x-nine-seconds.mp4`)
was rendered deterministically from `storyboard.json`:

- Frames 0–7.5 s: countdown 10 → 0, entries landing (549 → 557, the real
  submission count fetched from make.fun on 2026-11-29), the leaderboard
  settling, then LOCKED. Drawn with Python/PIL in make.fun's colours
  (magenta `#c41c83`, ink `#191419`, white) and encoded with ffmpeg 8.1.2.
- Frames 7.5–10 s: make.fun's press-kit 16:9 referral end card
  (`https://make.fun/press/referral-card/16x9/makefun-card-16x9.mp4`), used
  as-is, with referral code `5pgkmt01` typed into its field.
- No AI video generation, no fake winner names, no invented last entry.
  The stakes are stated plainly: $100 on the line, top 50 share the prize,
  score = views + 10x likes, reposts, quotes, replies.

`main.ts` reproduces the same storyboard as one SVG frame per second into
the output directory, so the render is reproducible from this repository
alone with Node 22 and no network.
