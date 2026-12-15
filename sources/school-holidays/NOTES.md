# Notes: school holidays (Rijksoverheid.nl)

Read on 26 November 2026, on Rijksoverheid.nl's own pages. Not read by the engine; for the people who keep this
package.

- Terms (https://www.rijksoverheid.nl/service/open-data/gebruiksvoorwaarden-open-data): "De open data van
  Rijksoverheid.nl vallen onder de Creative Commons Zero verklaring (CC0)." and "Iedereen – particulier en bedrijf –
  mag de open data van Rijksoverheid.nl hergebruiken in eigen toepassingen." No credit is asked; the package names
  the source anyway.
- The service (https://www.rijksoverheid.nl/opendata/schoolvakanties): `https://opendata.rijksoverheid.nl/v1/infotypes/schoolholidays`,
  every school year it holds (2024-2025 to 2029-2030 on 26 November 2026, 32 KB).
- The service writes names and years with spaces and line breaks around them ("\n Herfstvakantie \n"); a `text`
  field reads them without (26 November 2026).
- Freshness: the service says `max-age` (about five minutes), which wins.
