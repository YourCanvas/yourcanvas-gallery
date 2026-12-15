# Notes: the gold price (Gold API)

Read on 7 December 2026, on gold-api.com's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://gold-api.com/terms): "gold-api.com provides a free data API"; "Commercial use of the API is always
  permitted"; a caller who "send[s] multiple requests per second or otherwise abuse[s] the Service" may be banned. The
  home page names "a generous limit of 6 requests per second". No credit is asked. Price history is paid; this
  package reads only the free price now.
- The service: `https://api.gold-api.com/price/XAU/EUR`, no key: `{"currency":"EUR","price":3473.45,...,"updatedAt":
  "2026-12-07T16:38:50Z"}`. A gram is the price per troy ounce divided by 31.1034768.
- Freshness: the service says `max-age=25`, which wins.
