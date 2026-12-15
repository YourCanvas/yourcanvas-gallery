# Notes: Wikipedia (English)

Read on 26 November 2026, on Wikimedia's own pages. Not read by the engine; for the people who keep this package.

- Terms: the API Usage Guidelines (https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_API_Usage_Guidelines):
  an operator must "Follow the User-Agent policy and otherwise correctly label user agents", "Follow rate limiting
  requests", and "Follow the requirements of the content licenses when republishing downloaded or cached data", and
  must not "Request data at a high rate, far beyond common use cases".
- The User-Agent policy (https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy):
  "Scripts should use an informative User-Agent string with contact information"; "The contact information should
  be given as an email address, a website, or ...". The package's `contact` is the product's website, so the
  User-Agent is `yourcanvas-connection-engine/<version> (https://yourcanvas.ai)`: no person is named.
- Licence: Wikipedia's text is CC BY-SA 4.0; the credit names Wikipedia and the licence, and each result carries
  the article's address.
- The service: `https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/<MM>/<DD>` and
  `/api/rest_v1/feed/featured/<YYYY>/<MM>/<DD>`, the day in the engine's time zone (`{days.0.…}`).
- **English only.** Dutch was checked on 26 November 2026: `nl.wikipedia.org`'s "on this day" answers 404, and its
  featured feed has no featured article (only `mostread` and `image`).
- The fixtures are the real answers with their lists shortened (fewer most-read articles, news and events' pages);
  their shape is unchanged. The real featured answer is about 350 KB, "on this day" about 175 KB.
- Freshness: the service says `max-age=60`, which wins.
