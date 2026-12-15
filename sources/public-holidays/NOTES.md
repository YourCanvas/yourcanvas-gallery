# Notes: public holidays (Nager.Holidays)

Read on 10 December 2026, on the service's own pages. Not read by the engine; for the people who keep this package.

- The service: Nager.Date's public API, now at https://nagerholidays.com/api ("200+ Countries", "No Rate Limits",
  no key). Its old home `date.nager.at` (API v3, about 120 countries) still answers but its site redirects to the new
  one, so this package reads v4: `/api/v4/Holidays/{country}/Next` (the coming 365 days) and
  `/api/v4/Holidays/{country}/{year}`, about 1.5 KB each. The project is MIT (https://github.com/nager/Nager.Date);
  no credit is asked. OpenAPI: https://nagerholidays.com/openapi/community-v4.json.
- v4 has no long-weekend call (v3's `LongWeekend` is per calendar year). The Long weekends widget keeps the coming
  public holidays on a Monday or Friday, and a Tuesday or Thursday as a bridge day, from `holidays.next`.
- `holidayTypes` lists Public first whenever a day is one (checked over 19 countries' 2027), so `kind` is its first
  entry. Good Friday in the Netherlands is `School, Authorities, Observance`: not a public holiday.
- `subdivisionCodes` is null for a national holiday; `regions` is null then.
- A country the service does not have answers 204 with no body (IN, 10 December 2026), which the read gives as
  `service-error`.
- Freshness: the service says `max-age=86400` (Next) and `max-age=604800` (a year), which win.
