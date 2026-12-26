# ModelHike documentation site

The static site uses SolidJS, Markdoc, and Bun. Run these commands from the monorepo root using [Bun 1.5 or later](https://bun.sh/docs/installation).

```sh
git submodule update --init --recursive
cd docs
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000](http://localhost:3000). From `docs/`, run `bun run build` to regenerate the static output in `out/`. `bun run preview` serves the existing export. Deploy `docs/out/` to a static host at the site root.

## Edit a page

Write cross-package guides in `content/` and register their routes in `lib/pages.mjs`. Package reference routes in that manifest render the canonical Markdown files directly from `src/`. Update those files in their owning package and update the submodule revision when the changes are published.

Pages support syntax-highlighted fenced code, tables, heading anchors, and the `callout` and `step` Markdoc tags. Fenced code is highlighted by `lib/highlight.mjs` with the ModelHike palette for `modelhike`, `blood`, `sh`, `powershell`, `ts`, `json`, `teso`, and `ss`. Give each page a clear outcome, put prerequisites before the first command, and show the expected result after commands a reader should verify.

Run `bun --cwd docs run check` to validate the Markdoc schema, internal routes, and heading links without building the site.

## AI-readable output

The export includes `/llms.txt`, static HTML, and a plain Markdown version of every page at its `index.md` URL. Each page links to its Markdown version. AI tools can fetch the published files directly.

## Verify the HelpDesk examples

Build the CLI first, then run `bun --cwd docs run smoke` from the monorepo root. It validates the same HelpDesk model used throughout the site and compares the generated output byte for byte with the dry run for all three blueprints. It uses `bin/modelhike` by default. Set `MODELHIKE_CLI` to test another binary.

Run `bun --cwd docs run smoke -- --build-apps` to install dependencies and build the generated React and NestJS projects in the temporary workspace as well. The Spring Boot guide has the separate Java build command.

Run `bun --cwd docs run smoke:model` to validate the HelpDesk tutorial directly from its code blocks and compare the published TypeScript examples with generated files. The check also exercises the illustrated REST operations, reference diagnostic, and workflow model edits.

The model lab serves the canonical playground worker and WASM binary from the package submodules at build time. The static export serves both files from `lab-assets/`. The browser runs model checks locally in the worker. Run `bun --cwd docs run smoke:lab` to verify its four evidence paths against the embedded engine.

## Visual theme

The palette and logo come from [modelhike.com](https://modelhike.com/). The docs serve those brand assets locally. The display font is [Wremena by The Temporary State](https://www.1001fonts.com/wremena-font.html), with Inter for interface text and Geist Mono for code.
