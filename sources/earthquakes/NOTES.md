# Notes: earthquakes (EMSC)

Read on 26 November 2026, on the EMSC's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://www.seismicportal.eu/terms.html): data "provided under the Creative Commons Attribution 4.0
  International (CC BY 4.0) license", "which permits reuse, including commercial use, as long as there is
  attribution"; "please give proper credit, for example: Credit: EMSC-CSEM SeismicPortal, https://www.seismicportal.eu".
  That line is the credit. No rate limit is stated.
- The service: https://www.seismicportal.eu/fdsn-wsevent.html, `/fdsnws/event/1/query?format=json`, worldwide: the
  newest 20 within `maxradius` degrees of `lat` and `lon` (about 10 KB). It takes the radius in degrees only
  (`maxradiuskm` is refused), so the read's input is in degrees too. Checked live near Amsterdam, Tokyo and Auckland
  on 8 December 2026.
- Freshness: the service says `max-age=15`, which wins.
