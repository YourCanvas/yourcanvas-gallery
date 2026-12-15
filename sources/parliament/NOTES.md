# Notes: Tweede Kamer (its open data)

Read on 26 November 2026, on the Tweede Kamer's own pages. Not read by the engine; for the people who keep this
package.

- Terms (https://opendata.tweedekamer.nl/disclaimer): "Tenzij anders vermeld is op de inhoud van deze website en de
  middels de API's aangeboden data de Creative Commons Universeel (CC0 1.0) Publiek Domeinverklaring van toepassing."
  The Kamer may limit "de bandbreedte van een sessie", per internet address; no number is given. No credit is asked.
- The service (https://opendata.tweedekamer.nl/documentatie/odata-api): OData 4 at
  `https://gegevensmagazijn.tweedekamer.nl/OData/v4/2.0`, at most 250 results a query.
- `votes.list`: `Besluit` with `Stemming/any()`, the newest 20 by `GewijzigdOp`, with the party votes and the case
  (about 34 KB). Party votes are recorded after the vote, often a day or two later.
- `agenda.list`: `Activiteit` from now on, through the service's own `now()` in the filter, so the address stays the
  same and needs no date of today (about 22 KB for 50).
- Freshness: the service says nothing on freshness, so an answer is
  kept fifteen minutes.
- `votes.agenda` (7 December 2026): `Agendapunt` of an `Activiteit` of type `Stemmingen` from today to a week on,
  through `{days.0.start}` and `{days.7.end}`; votes are mostly on Tuesday afternoon (about 3 KB for eleven items).
