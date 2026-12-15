# Notes: domain registrations (RDAP)

Read on 7 December 2026. Not read by the engine; for the people who keep this package.

- The service: `https://rdap.org/domain/<domain>` answers 302 to the registry's own RDAP server; the fetcher follows it
  only to an origin in `operationOrigins`, else the read stops with `moved` and the person may approve that address.
  Listed: Verisign (.com, .net), Public Interest Registry (.org), SIDN (.nl), Identity Digital (.info, .ai and many
  more), Google (.dev, .app), Nominet (.uk), CentralNic (.xyz), Radix (.online, .tech), GMO (.shop).
- No expiration for .nl: SIDN's RDAP gives registration and last changed only, as a .nl domain runs until it is
  cancelled. Some country registries have no RDAP at all: rdap.org answers 404 for .de, .be, .eu, .io and .co, and
  the read fails.
- The events are in the registry's own order, so the package gives them all; a widget picks `expiration`.
- Verisign writes the name in capitals (`EXAMPLE.COM`).
- Terms: rdap.org is a free redirect service; the registries publish RDAP as ICANN asks of them. No rate limit is
  stated; SIDN says `no-cache`, so the package keeps an answer six hours.
