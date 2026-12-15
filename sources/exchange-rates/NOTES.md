# Notes: euro exchange rates (ECB)

Read on 26 November 2026, on the ECB's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://www.ecb.europa.eu/services/disclaimer/html/index.en.html): "users of this website may make free use
  of the information obtained directly from it subject to the following conditions: When such information is
  distributed or reproduced, it must appear accurately and the ECB must be cited as the source." The rate is passed on
  as the ECB gives it. No rate limit is stated.
- The service (https://data.ecb.europa.eu/help/api/overview), SDMX 2.1 over REST: dataset EXR, series
  `D.<currency>.EUR.SP00.A` (daily, against the euro, spot, average), `lastNObservations=1&format=jsondata`, about
  3 KB. SDMX-JSON keys the one series `0:0:0:0:0`, which a path reaches with the colon allowed since 26 November 2026.
- A code the ECB has no rate for answers 404, which the read gives as `service-error`.
- Freshness: the service says `max-age=30`, which wins.
