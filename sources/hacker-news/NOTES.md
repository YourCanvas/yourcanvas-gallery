# Notes: Hacker News (through its search by Algolia)

Read on 5 December 2026. Not read by the engine; for the people who keep this package.

- Hacker News's own API (https://github.com/HackerNews/API, linked as "API" from every page of the site) gives a story
  without its comments' texts and the front page as ids only, one request per story; an open read makes one request.
  Its search by Algolia (https://hn.algolia.com/api, linked as "Search" from every page) gives both in one answer, so
  this source reads that. No key, no account.
- The front page: `/api/v1/search?tags=front_page&hitsPerPage=30`, about 30 KB. Algolia orders it by points, not by
  Hacker News's own rank (which also weighs a story's age); the description says so.
- A story: `/api/v1/items/<id>`, the whole thread as a tree (365 KB for a story of 644 comments on 5 December 2026), so
  a thread of some thousands of comments passes the engine's 2 MB. The read gives three levels of it.
- Texts (a comment, an Ask HN) are HTML: the fields read them as `markup`, so only plain text reaches a widget.
- Its page (https://hn.algolia.com/api) loads with JavaScript only and was not read here; it is known to limit a single
  address to 10,000 requests an hour. The answers carry no
  cache headers, so an answer is kept five minutes (`minRefetchMs`).
