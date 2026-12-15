# Notes: crypto prices (Bitstamp)

Read on 10 December 2026. Not read by the engine; for the people who keep this package.

- Why Bitstamp and not Kraken (the list named Kraken's public ticker): Kraken's `Ticker` gives the last price and
  today's open but no change, and a read cannot subtract, so no widget could show a day's move. Its `OHLC` always gives
  720 rows oldest first, and a read's `limit` keeps the first. Bitstamp gives `percent_change_24` and an OHLC with a
  `limit`.
- The service: Bitstamp's public REST API v2, no key: `/api/v2/ticker/{pair}/` (one pair, about 300 bytes),
  `/api/v2/ticker/` (all about 280 pairs, about 80 KB, each with `pair` such as `BTC/EUR`) and
  `/api/v2/ohlc/{pair}/?step=86400&limit=N` (days oldest first). The OHLC address takes the pair in small letters
  only (`BTCEUR` answers 404), so both inputs are small letters.
- About 50 pairs give `percent_change_24` as an empty text (nothing traded): `change` is null then.
- Times are Unix seconds as text; a read's `date` takes numbers as milliseconds, so they stay numbers in seconds,
  which a widget reads as times.
- The site sits behind Imperva (Incapsula) and sets its cookies; plain requests without them answered every time on
  10 December 2026. If it starts to challenge the engine's fetcher, Binance's open market data
  (`data-api.binance.vision`, `/api/v3/ticker/24hr?symbol=`, `/klines`) is a possible fallback.
- No `site`: Bitstamp's pages answer a robot check to the gallery's icon fetch, and the source is about coins, not the
  exchange. Its icon is the gallery's own (`icons/crypto-prices.png`).
- Freshness: the service says `max-age=1` or `2`; the engine asks again on each read the person or a task starts.
