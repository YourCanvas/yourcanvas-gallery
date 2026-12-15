# Contributing to yourcanvas-gallery

Thank you for helping. What is in this gallery reaches every Your Canvas home at run time, so every submission is checked by code and reviewed by a person. The app has no way to send one yet, so it goes through GitHub for now.

## What you can contribute

- **Widgets on the sources here.** Open a pull request with `widgets/<id>.json` and your line in `owners.json` (`"<id>": "<your GitHub login>"`). See [`README.md`](README.md) for widget rules, translations, and settings.
- **Sources you made.** Open a pull request with `sources/<id>/` and your line in `owners.json` (`"sources/<id>": "<your GitHub login>"`). Sources are welcome. A source runs in people's signed-in browsers, so the team reviews each one before it merges. See [Proposing a source](README.md#proposing-a-source).
- **Fixes to your own widgets and sources.** Once merged, an id belongs to the owner named in `owners.json`.
- **A source you want, or one that broke.** Use [Request a source](https://github.com/YourCanvas/yourcanvas-gallery/issues/new?template=request-source.yml) or [A source or widget is broken](https://github.com/YourCanvas/yourcanvas-gallery/issues/new?template=broken.yml).
- **Security issues.** Never open a public issue. Follow [`SECURITY.md`](SECURITY.md).

## Sign-off and licence

There is no CLA. Every commit needs a sign-off under the [Developer Certificate of Origin](https://developercertificate.org).

```sh
git commit -s -m "Add Dutch train departures widget"
```

A check on every pull request verifies the `Signed-off-by` line. Contributions here are licensed under MIT (see [`LICENSE`](LICENSE)). Only contribute material you have the right to share.

AI-assisted contributions are welcome. You are responsible for reading, testing, and signing off every line you submit. [`AGENTS.md`](AGENTS.md) holds the repository rules for coding agents.

## Local checks

You need Node 26 or later and pnpm 12. Run the gallery checks and tests before opening a pull request.

```sh
pnpm install
pnpm check
pnpm lint
pnpm test
```

## Pull requests

- Keep one widget, source or fix per pull request.
- Check that your English copy avoids colons and semicolons in prose, and that sample data is realistic.
- Explain what it reads or shows and how you checked it. The pull request template asks for both.
