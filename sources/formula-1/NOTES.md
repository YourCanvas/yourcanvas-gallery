# Notes: Formula 1 (Jolpica F1 API)

Read on 10 December 2026, on Jolpica's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md, 5 December 2026): "free and open for public use",
  "freely available for non-commercial use", the data under CC BY-NC-SA 4.0, which the credit line names. Reselling or
  wrapping the data for paid access is forbidden; a person reading it on their own canvas does neither.
- Limits (docs/rate_limits.md): without a token 4 requests a second and 500 an hour per address, which one home stays
  far below. A 429 names `Retry-After`.
- The service is Ergast-compatible: `/ergast/f1/current.json` (the calendar), `current/driverStandings.json`,
  `current/constructorStandings.json` and `current/last/results.json`, 10 to 15 KB each, a page of 30 by default,
  which holds a season's races and drivers.
- Each call asks `limit=100`, past the default page of 30.
- `current` is the season of the latest race; in December 2026 it is 2026 while `2027.json` has no races yet.
  Before a season's first race `StandingsLists` is empty, and `Races` of `last/results` may be too. A field with `each` takes
  no default, so the reads give those lists whole (one entry, or none) and a widget flattens them with a list step.
- A race's day and its start time come apart (`date`, `time`): a read cannot join them, so `time` is given as text.
- A driver left out of the championship has `positionText` "-" or "D" and no `position`: its position is null.
- Freshness: the service says `max-age=600`, which wins.
