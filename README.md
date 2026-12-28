# ModelHike documentation site

This repository is the dedicated ModelHike documentation site. It uses SolidJS, Markdoc, and Bun, and is linked into the ModelHike monorepo at `web/website-docs-markdoc`. The build reads package reference documentation and playground assets from that surrounding monorepo checkout; when using a separate documentation checkout, set `MODELHIKE_WORKSPACE` to the monorepo root. Use [Bun 1.5 or later](https://bun.sh/docs/installation).

```sh
git submodule update --init --recursive
cd web/website-docs-markdoc
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000](http://localhost:3000). Run `bun run build` to regenerate the static output in `out/`. `bun run preview` serves the existing export. Deploy `out/` to a static host at the site root.

## Edit a page

Write cross-package guides in `content/` and register their routes in `lib/pages.mjs`. Package reference routes in that manifest render canonical Markdown files directly from the monorepo's `src/` package checkouts. Update those files in their owning package and update the corresponding monorepo submodule revision when the changes are published.

Pages support syntax-highlighted fenced code, tables, heading anchors, tabs (`{% tabs %}` / `{% tab title="..." %}`), and the `callout` and `step` Markdoc tags. Fenced code is highlighted by `lib/highlight.mjs` with the ModelHike palette for `modelhike`, `blood`, `sh`, `powershell`, `ts`, `json`, `graphql`, `teso`, and `ss`. Give each page a clear outcome, put prerequisites before the first command, and show the expected result after commands a reader should verify.

Run `bun run check` to validate the Markdoc schema, internal routes, heading links, and syntax-highlighting round trips without building the site.

## Static-first rendering

Static pages are rendered on the server with `NoHydration` and no page-wide hydration JSON. Only interactive islands hydrate on the client: Search loads lazily on first interaction, and Live Lab hydrates only on `/lab/`. Tabs, code copy buttons, copy-page actions, and TOC scrollspy are enhanced by `app/enhance.js` without a framework runtime.

## AI-readable output

The export includes `/llms.txt`, `/llms-full.txt`, static HTML, and a plain Markdown version of every page at its `index.md` URL. Each page links to its Markdown version. AI tools can fetch the published files directly.

## Metadata and static export

`bun run build` writes `sitemap.xml`, `robots.txt`, per-page canonical/Open Graph/Twitter metadata, JSON-LD, and a helpful 404 page. The site origin defaults to `https://docs.modelhike.com`; set `DOCS_ORIGIN` to override it for another deployment.

Fonts are self-hosted from `public/brand/`: Inter and Geist Mono latin variable WOFF2 files (OFL notices included) plus Wremena bold. Keep the font files and licenses in sync if the brand fonts change.

## Verify the HelpDesk examples

Build the CLI first, then run `bun run smoke` from this repository inside the monorepo. It validates the same HelpDesk model used throughout the site and compares generated output byte for byte with the dry run across the bundled target fixtures. It uses `bin/modelhike` in the monorepo root by default. Set `MODELHIKE_CLI` to test another binary.

Run `bun run smoke -- --build-apps` to install dependencies and build the generated React and NestJS projects in the temporary workspace as well. The Spring Boot guide has the separate Java build command.

Run `bun run smoke:model` to validate the HelpDesk tutorial directly from its code blocks and compare the published TypeScript examples with generated files. The check also exercises the illustrated REST operations, reference diagnostic, and workflow model edits.

Live Lab serves the canonical worker from `modelhike-blueprints/src/wasm/web` and the embedded WASM binary from the package submodules at build time. The static export serves both files from `lab-assets/`. The browser runs model checks locally in the worker and supports verification, simulation, the business specification, blueprint file preview, and the generated portable JavaScript API and mock UI with a simulated in-memory store. Run `bun run smoke:lab` to verify the worker’s verification, specification, simulation, blueprint, JS API, and diagnostic paths against the embedded engine.

Run `bun run smoke:ui` after a build to run the headless Playwright UI smoke. Install Chromium once with `bunx playwright install chromium`. The smoke covers static-first output, lazy search, blueprint tabs, the Live Lab editor/evidence/simulation/blueprint flow, the API and UI runners, `Try in Live Lab`, and mobile layout.

The CLI-served playground is a separate local workflow. Run `bun run smoke:playground` after building the CLI to exercise its generated-files tree, lazy file fetch, blueprint override, and binary metadata.

## Visual theme

The palette and logo come from [modelhike.com](https://modelhike.com/). The docs serve those brand assets locally. The display font is [Wremena by The Temporary State](https://www.1001fonts.com/wremena-font.html), with Inter for interface text and Geist Mono for code. Inter and Geist Mono are licensed under the SIL Open Font License; their notices are in `public/brand/OFL-Inter.txt` and `public/brand/OFL-GeistMono.txt`.
