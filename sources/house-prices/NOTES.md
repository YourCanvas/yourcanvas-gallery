# Notes: house prices (CBS)

Read on 26 November 2026, on CBS's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://www.cbs.nl/nl-nl/over-ons/website/copyright): "Tenzij anders vermeld, is op de inhoud van deze
  website de Creative Commons Naamsvermelding (CC BY 4.0) van toepassing." and "Dit betekent dat u verplicht bent te
  vermelden dat de gegevens afkomstig zijn van CBS." No rate limit is stated.
- Table 85773NED, "Bestaande koopwoningen; verkoopprijzen prijsindex 2020=100"
  (https://datasets.cbs.nl/odata/v1/CBS/85773NED), months, quarters and years. Each read filters one measure
  (M001534 average sale price, M005355 change against a year before) and months only (`contains(Perioden,'MM')`),
  the newest 24 (about 1 KB).
- Freshness: an answer is kept a day (new figures once a month).
