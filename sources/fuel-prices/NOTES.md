# Notes: fuel prices (CBS)

Read on 26 November 2026, on CBS's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://www.cbs.nl/nl-nl/over-ons/website/copyright): "Tenzij anders vermeld, is op de inhoud van deze
  website de Creative Commons Naamsvermelding (CC BY 4.0) van toepassing." and "Dit betekent dat u verplicht bent te
  vermelden dat de gegevens afkomstig zijn van CBS." No rate limit is stated.
- Table 80416ned, "Pompprijzen motorbrandstoffen; brandstofsoort, per dag", through CBS's OData 4 service
  (https://datasets.cbs.nl/odata/v1/CBS/80416ned): "Dagprijzen tot en met maandag verschijnen de daaropvolgende
  donderdag." Measures: A047220 Euro95, A019275 diesel, A027841 LPG (euro per litre, with excise and VAT).
- One read, `prices.days`, takes the measure as its input `fuel` (one of the three codes) and asks the newest 31 days
  of it only (about 1 KB); the whole table is 22,896 values. Checked live for all three on 8 December 2026.
- Freshness: the service says nothing on freshness, so an answer is
  kept six hours (new figures come once a week).
