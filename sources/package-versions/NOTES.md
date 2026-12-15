# Notes: package versions (npm, PyPI, Docker Hub)

Read on 10 December 2026. Not read by the engine; for the people who keep this package.

- npm: `https://registry.npmjs.org/<name>/latest`, 2 to 4 KB, the version the latest tag points at. A scoped name goes
  in encoded (`%40types%2Fnode`), which the registry takes. It holds no release date: the full document with `time`
  is 7 to 16 MB for popular packages (over the fetcher's 2 MB), and npm's search is not exact (`left-pad` finds
  `pad-left` first). So the npm read gives no date. Terms: https://docs.npmjs.com/policies/terms, reading the public
  registry needs no account.
- PyPI: the project's releases feed `https://pypi.org/rss/project/<name>/releases.xml` (about 10 KB, about 40 releases,
  newest first, with dates). The JSON `/pypi/<name>/json` lists every file of every release and runs to megabytes for
  big projects. Pre-releases are in the feed. An unknown project answers 404 (`service-error`).
- Docker Hub: `https://hub.docker.com/v2/namespaces/<ns>/repositories/<repo>/tags?ordering=last_updated&page_size=N`,
  about 5 KB a tag. The image goes in as two inputs: a template encodes a `/`, and `grafana%2Fgrafana` answers 400.
  Official images rebuild their tags often, so an old tag can be the last pushed.
- No key, no stated limit for these reads; one home asks a few times an hour.
- The source has no single site, so its icon is the gallery's own (`icons/package-versions.png`).
- Freshness: npm says `max-age=300`, PyPI's feed and Docker Hub say nothing; 15 minutes then.
