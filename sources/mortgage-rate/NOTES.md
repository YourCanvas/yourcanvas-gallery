# Notes: the Dutch mortgage rate (ECB)

Read on 26 November 2026, on the ECB's own pages. Not read by the engine; for the people who keep this package.

- Terms (https://www.ecb.europa.eu/services/disclaimer/html/index.en.html): "When such information is distributed or
  reproduced, it must appear accurately and the ECB must be cited as the source." No rate limit is stated.
- The series (MFI interest rate statistics, dataset MIR): `M.NL.B.A2C.A.R.A.2250.EUR.N`, monthly, the Netherlands,
  banks, "Lending for house purchase", every period of rate fixation ("Total"), annualised agreed rate, households,
  new business. `lastNObservations=1&format=jsondata`, about 4 KB; its one series is keyed `0:0:0:0:0:0:0:0:0:0`.
- The latest month is about two months back (2026-09 on 26 November 2026).
- Freshness: the service says `max-age=30`, which wins.
- The country is the read's input (8 December 2026): every euro country and U2 for the euro area, each checked live
  that day.
