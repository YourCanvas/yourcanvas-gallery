# Notes: certificates (SSLMate's Cert Spotter)

Read on 7 December 2026, on sslmate.com's own pages. Not read by the engine; for the people who keep this package.

- Why not crt.sh, as first planned: on 7 December 2026 it answered 502 or timed out on every try, and a busy domain's
  answer there runs past the fetcher's 2 MB. Cert Spotter reads the same Certificate Transparency logs.
- Terms (https://sslmate.com/help/reference/ct_search_api_v1): "You can make a limited number of unauthenticated
  'List Issuances for a Domain' queries per hour, for personal or evaluation purposes" (`x-ratelimit-limit: 100`, per
  internet address). A widget asks once per domain every few hours.
- The service: `https://api.certspotter.com/v1/issuances?domain=<domain>&expand=issuer`: the issuances that have not
  expired, in the order SSLMate found them, each with `not_before`, `not_after` and `issuer.friendly_name` (about 6 KB
  for wikipedia.org). Without `include_subdomains` only certificates for that exact name.
- Freshness: the service says `max-age=14400`, which wins.
