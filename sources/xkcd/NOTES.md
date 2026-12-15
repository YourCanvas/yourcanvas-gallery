# Notes: xkcd

Read on 10 December 2026, on xkcd's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://xkcd.com/license.html): CC BY-NC 2.5. "you are free to copy and reuse any of my drawings
  (noncommercially) as long as you tell people where they're from", and "hotlinking with <img> is fine". The credit line
  names the author and the licence.
- The service (https://xkcd.com/json.html): "If you want to fetch comics and metadata automatically, you can use the
  JSON interface": `https://xkcd.com/info.0.json` (the newest) and `https://xkcd.com/<n>/info.0.json`, about 400 bytes.
  No key, no stated limit. Pictures are on `https://imgs.xkcd.com`.
- The date comes as three texts (`year`, `month`, `day`) the read gives as numbers: a read cannot join them.
- An interactive comic (1608, Hoverboard) has `img` set to the folder `https://imgs.xkcd.com/comics/`, no picture:
  the engine takes none and `image` is null. Comic 404 answers 404 (a joke), which the read gives as `service-error`.
- `link` and `transcript` are empty on new comics and are left out.
- Freshness: the service says `max-age=300`, which wins.
