# Notes: the Dutch savings rate (ECB)

Read on 7 December 2026, on the ECB's own pages. Not read by the engine; for the people who keep this package.

- Terms: as `mortgage-rate` (https://www.ecb.europa.eu/services/disclaimer/html/index.en.html): the ECB must be cited
  as the source. No rate limit is stated.
- The series (MFI interest rate statistics, dataset MIR): `M.NL.B.L23.D.R.A.2250.EUR.N`, monthly, the Netherlands,
  banks, "deposits redeemable at notice of up to three months", annualised agreed rate, households: the Dutch savings
  account you can take money out of at any time (1.30% for 2026-10). Overnight deposits (`L21`, 0.15%) are mostly
  current accounts, so not this one. `lastNObservations=13&format=jsondata`, about 5 KB; its one series is keyed
  `0:0:0:0:0:0:0:0:0:0`, its observations `"0"` to `"12"` in the order of `structure.dimensions.observation.0.values`.
- The latest month is about two months back (2026-10 on 7 December 2026).
- An unknown series key answers 503 with an HTML page, not 404.
- The country is the read's input (8 December 2026): each euro country whose series has every one of the last 13
  months, and U2 for the euro area, checked live that day. Spain and Greece give no values, Portugal stopped in 2006,
  Malta misses months, so they are not offered.
