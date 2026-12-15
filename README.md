<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/your-canvas-dark.png">
    <img src="docs/images/your-canvas-light.png" alt="Your Canvas" width="230">
  </picture><br>
  Gallery
</h1>

<p align="center">
  <a href="https://yourcanvas.ai/download/"><img src="https://img.shields.io/badge/beta-FFD84A" alt="Download the beta"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-5E5A52" alt="MIT"></a>
  <img src="https://img.shields.io/badge/Node-26%2B-2A7146" alt="Node 26 or later">
</p>

<p align="center"><b>Share a widget or connect a new source to Your Canvas.</b></p>

<p align="center">
  <a href="https://yourcanvas.ai/download/">Get the app</a> · <a href="#proposing-a-widget">Add a widget</a> · <a href="#proposing-a-source">Add a source</a> · <a href="https://github.com/YourCanvas/yourcanvas#source-code">All repositories</a>
</p>

<p align="center">
  <img src="docs/images/discover.png" alt="Discover in the Tinted theme, showing Weather, Your inbox and Air quality with sample data" width="100%">
</p>

A **source** describes what you can read or do on a site. A **widget** puts that information on your canvas. The [Weather source](sources/weather/) supplies the forecast for both [your ride home](widgets/weather-ride-home.json) and [the weekend](widgets/weather-weekend.json).

Browse [all widgets](widgets/) or [all sources](sources/). The app picks up new ones from the signed gallery.

## Proposing a widget

1. Start with [an example](widgets/weather.json). Save your widget as `widgets/<id>.json` with the same `id` inside.
2. Add `"<id>": "<your GitHub login>"` to [owners.json](owners.json).
3. [Check your work](#check-your-work), open a pull request and [submit the widget](https://github.com/YourCanvas/yourcanvas-gallery/issues/new?template=submit-widget.yml).

Widgets use existing sources and run without AI. Keep each site’s data on that site. [Widget rules and examples](docs/making.md#widget-rules)

## Proposing a source

1. Start with [Feeds](sources/feeds/) for public data or [GitHub](sources/github/) for a signed-in account. Follow the [source format](https://github.com/YourCanvas/yourcanvas-protocol/blob/main/format/README.md).
2. Add `sources/<id>/` and its `"sources/<id>": "<your GitHub login>"` entry in [owners.json](owners.json).
3. [Check your work](#check-your-work), open a pull request and [submit the source](https://github.com/YourCanvas/yourcanvas-gallery/issues/new?template=submit-source.yml).

The automated check reads a proposed source as data. A team member reviews what it sends, what it reads and which sites it contacts before trying it.

## Check your work

Use Node 26 or later and pnpm 12. Sign off your commits with `git commit -s`.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm lint
pnpm test
```

[Ownership and review](docs/making.md) · [Request a source](https://github.com/YourCanvas/yourcanvas-gallery/issues/new?template=request-source.yml) · [Report a broken widget or source](https://github.com/YourCanvas/yourcanvas-gallery/issues/new?template=broken.yml)

---

[Contributing](CONTRIBUTING.md) · [Report a security issue privately](SECURITY.md) · [MIT](LICENSE)
