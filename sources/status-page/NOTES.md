# Notes: a status page (Statuspage's API)

Read on 8 December 2026. Not read by the engine; for the people who keep this package.

- The API: every page made with Atlassian Statuspage answers `/api/v2/summary.json` (the page, its overall `status`
  with `indicator` none, minor, major, critical or maintenance and the page's own `description`, its components and, on
  Statuspage only, the open incidents) and `/api/v2/incidents.json` (its newest 50 incidents, each with its own `status` investigating,
  identified, monitoring, resolved or postmortem). An open incident older than those 50 is not in it (Cloudflare's
  open one of 10 November was missing on 8 December 2026); the summary's state still counts it. Public, without a key; documented on each
  page at `/api`. incident.io's pages answer both addresses the same way (25 incidents, no `shortlink`, no
  `started_at`, and no `incidents` in the summary), so the summary read gives only the state and the incidents come
  from `incidents.json`.
- It replaces reading a page's `history.rss` and guessing an incident's state from its first words (a shortcut
  until 8 December 2026): the state is now the page's own field.
- Checked live, both reads, on GitHub, Reddit, Discord, OpenAI (incident.io), Claude, Cloudflare (one incident open,
  minor), Dropbox and Atlassian.
- The page is a setting of the connection: a whole origin (`https://www.githubstatus.com`, no path, no `/` at the end).
- Freshness: an answer without cache headers is kept five minutes.
