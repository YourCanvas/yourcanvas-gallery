# Notes: power outages (Liander)

Read on 26 November 2026. Not read by the engine; for the people who keep this package.

- Terms (Liander's entry in the national register, https://data.overheid.nl/dataset/storingsdata-liander-actuele-storingen):
  licence "CC-BY (4.0)"; "Deze data is beschikbaar via een API bij ArcGis. Het is dezelfde data die ook te zien is op
  ons storingsoverzicht." No rate limit and no wording for the credit is given; the credit names Liander.
- The service: https://services1.arcgis.com/v6W5HAVrpgSg3vts/ArcGIS/rest/services/IStoringen_Productie_V7/FeatureServer/0,
  "Storingen binnen Liander gebied over de afgelopen 12 maanden", hosted by Esri. The origin is Esri's shared host;
  the package only ever asks this one layer's `query`.
- Only Liander's network; other network operators (Enexis, Stedin) are not in it.
- Dates come as milliseconds since 1970 (the service's date fields); a `date` field reads them as moments in UTC
  (26 November 2026).
- The postcode area is four digits by the input's pattern, so the `where` it fills in can hold nothing else.
- Freshness: the service says `max-age=30`, which wins; without it
  an answer would be kept five minutes.
