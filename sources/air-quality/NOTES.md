# Notes: air quality (Luchtmeetnet)

Read on 26 November 2026, on Luchtmeetnet's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://www.luchtmeetnet.nl/informatie/download-data/open-data, served from
  https://api2020.luchtmeetnet.nl/cms/pages): "Bij hergebruik van de inhoud van de datasets is bronvermelding
  (www.luchtmeetnet.nl) verplicht." and "Op de data beschikbaar gesteld via www.luchtmeetnet.nl is de licentie
  Naamsvermelding-GeenAfgeleideWerken 4.0 Internationaal (CC BY-ND 4.0) van toepassing." So the credit names
  www.luchtmeetnet.nl, and the values are passed on as they come (no decimals cut: no derived work).
- Rate (https://api-docs.luchtmeetnet.nl/): "Data is updated on an hourly basis. Requesting data is limited to a
  maximum of 100 requests per 5 minutes." The service sends no word on freshness, so an answer is kept half an hour.
- Known limit: the engine's one second between reads allows 300 requests in five minutes on one connection, above
  the service's 100. Accepted, as widget runs are spread out and Test all is a handful of reads (owner,
  9 December 2026).
- The answer is unvalidated data ("Ongevalideerde uurgemiddelde data"); the read's description says it is calculated.
- `index.hours`: `/open_api/concentrations?formula=LKI&latitude=…&longitude=…`, the model's value at a place for the
  last hour and the coming day; coordinates cut to three decimals (about 100 m; the model's grid is 125 m).
