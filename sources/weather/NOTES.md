# Notes: weather (MET Norway)

Read on 26 November 2026, on MET Norway's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://api.met.no/doc/TermsOfService): "Never repeat requests until the time indicated in the `Expires`
  response header"; "include an identifying User Agent-string (UA) in the request with the application/domain name";
  "Keep total traffic below 20 requests per second."; "All open data require attribution as specified in the CC BY 4.0
  license". The contact goes in `contact`, the credit in `credit`.
- `sun.today` (added 26 November 2026): the sunrise service, https://api.met.no/weatherapi/sunrise/3.0/documentation.
  Without `date` it answers for today ("defaults to today"), in UTC without `offset`. Its answer carries `Expires`
  (about seven minutes on), which the cache keeps to. The fixture `fixtures/open/met-sunrise.json` was recorded once
  from the address the engine builds.
- Freshness: what `Expires` says wins.
