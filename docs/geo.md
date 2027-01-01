# Geo

Geo is geoqiao.me's own design. Its starting point was Quiet, escaping's built-in theme, at escaping commit `9b16dbbea2dd2dd2a38e742198b0f7300f0404eb`; this is historical provenance, not an upstream to track.

The site is an [Astro](https://astro.build/) project in this repository. escaping exports published Discussions as Markdown. See [content migration and live comments](discussions.md).

- `src/lib/content.ts` reads the export (`content/`, which the workflow commits, or `CONTENT_DIR`); `src/lib/config.ts` reads `config.yaml`.
- `src/lib/markdown.ts` renders article bodies with GitHub-flavored Markdown, an HTML allowlist, and code colors at build time. `tests/markdown.test.mjs` guards the allowlist.
- `src/lib/site.ts` derives tags, Blog pages, the sitemap order and the old-address redirects.
- `src/pages/` writes the pages, `atom.xml`, `sitemap.xml`, `robots.txt` and `search.json`.
- `src/integrations/check-links.mjs` fails the build when a page links to an address of this site that was not built.
- `src/pages/[...file].ts` writes `_redirects` from the project catalog and `config.yaml` redirects. Each old address, with or without its closing slash, moves permanently (301) to its page in one step. `src/integrations/slash-redirects.mjs` then adds a line for each page, so that an address without its closing slash moves permanently (301) to the page.
- `src/site.config.ts` holds the presentation choices: featured post slugs and the escaping footer link.
- `public/assets/` is published as `/assets/` unchanged. Mermaid diagrams are drawn at build time by `src/lib/diagram.ts` (beautiful-mermaid, pinned and patched in `patches/`), so no diagram script is shipped.

The design's MIT notice, inherited from Quiet, is [geo-license.txt](geo-license.txt).

Every address the site had under escaping's own renderer is kept.

## Design and source

Follow the [site interaction contract](../AGENTS.md#interaction-contract) for links, comments, navigation, wide tables and the table of contents.

- `src/layouts/Base.astro` loads the appearance preference before the stylesheets. The centered sticky navigation keeps search and appearance together with 44px targets. At 1080px and below, `NavigationScript.astro` enables the Menu disclosure on inner pages. Without scripts the links stay in the document flow.
- `src/pages/index.astro` renders the introduction, decorative `HomeArt.astro` SVG, project grid, featured writing (`featuredPosts` in `src/site.config.ts`), and five newest posts. Project images come from the same configuration as Projects and About.
- `public/assets/css/geo.css` supplies site fonts, navigation behavior and project structure. `home.css` supplies homepage structure. `screen.css` loads last and sets the screen palette, glass navigation, responsive grid and reading layout. Articles have a 640px reading column and, on wide screens, a 64px gap before the contents.
- `src/components/EntryList.astro` uses native disclosure controls for blog summaries. Title links always open the full article.
- `public/assets/js/appearance.js` and `site.js` use the `geo-theme` preference key. The system setting applies without an override.
- `src/pages/tags/`: an alphabetical topic index with counts and compact article listings.
- `public/assets/css/syntax.css`: code colors. Each token carries Xcode's light color and GitHub's dark color; the stylesheet picks one.
- `public/assets/images/projects/` holds local [project logos](theme-logos.md) and [historical covers](theme-covers.md).

The accent is pink in light mode and green in dark mode. The system palette also works without JavaScript. Print retains neutral colors.

Blog articles have a keyboard-accessible Discuss anchor and a permanent GitHub link in the reading column. About links to the English guestbook on its own Pages discussion. Issue exports render the static snapshot. With v2, the site renders sanitized threads from `content/comments.json` and sorts top-level nodes locally. Discussion pages preconnect to Giscus and load it within 1800px of the viewport, immediately for comment anchors or OAuth returns. The native list and full-size composer stay visible until the matching widget reports its size and discussion ID. Only an explicit composer or reply activation can move focus on arrival. The widget handles reply selection and posting. Errors and a 12-second timeout restore the snapshot and offer a retry. Theme changes update the existing iframe and preserve drafts.

The [Apple accessibility guidance](https://developer.apple.com/design/human-interface-guidelines/accessibility) informs the 44px controls and contrast checks. The standalone `giscus-apple-light.css` and `giscus-apple-dark.css` files must be served as CSS with a single `Access-Control-Allow-Origin: https://giscus.app` response header. Keep the shared rules in sync.

Markdown images backed by immutable repository attachments or public assets receive missing dimensions at build time, preserving authored sizing and source URLs without downloading remote images.

Spectral, JetBrains Mono (5.3.0) and Noto Serif SC (5.3.1) are self-hosted from Fontsource; OFL notices are alongside the font files. Noto Serif SC follows Spectral in an article's own headings only (`.article-heading h1` and `.post-content` h1–h3). It is subset at build time (`src/lib/title-font.ts`, `subset-font`) from Fontsource's `chinese-simplified` 600 file to the characters of each article's headings, written to `/assets/fonts/title/<slug>-<hash>.woff2` (5–22 KB), preloaded and declared in an inline `@font-face` in the page head. There is no font stylesheet and an article without Chinese headings loads nothing. A character outside the font falls back to Songti SC.

Project content lives under `projects:` in `config.yaml`. Home and About show every project in catalog order. Optional `home_title` and `home_summary` fields supply shorter copy for both grids and default to `title` and `summary`. `image` supplies the shared Home, Projects and About logo.

Home, Projects, About and search open each project’s HTTPS website in a new tab, falling back to its GitHub repository. The catalog at `/projects/` stays in the sitemap. Keep each `slug` stable. Both forms of `/projects/<slug>` redirect to the project website when present. For repository-only projects, link to `https://geoqiao.me/projects/#<slug>` in READMEs. Old bookmarks lead to that card so visitors can read the summary before opening GitHub. If retiring an entry, preserve both forms by adding its slash-terminated path to `redirects`. The Markdown renderer also resolves existing project links in exported articles and Atom without modifying the export.

## Local preview

With Node.js 24 and Bun 1.3.13, run `bun run dev` for live reload from the committed `content/` export. For a preview of the generated files, including the generated redirect rules:

```sh
PROJECT_METADATA=offline ASTRO_TELEMETRY_DISABLED=1 bun run build
bun run preview
```

Open the local address printed by Astro. Canonical URLs continue to use `https://geoqiao.me/`.

## Interaction contract

The homepage grid uses one column below 700px of available space and two at 700px and above. Each card is one link. Its pill identifies the destination (`Website` or `GitHub`). Only the catalog uses inset separators between rows, aligned with the title. Keyboard focus shows an outline. Home and About cards lift slightly on hover or keyboard focus when motion is enabled. Each project opens with one activation and works with JavaScript disabled.

## Checks

Build before running browser checks:

```sh
bun run test
bun run check
bun run cloudflare:build
bun run cloudflare:dry-run
bun run www:build
bun run www:dry-run
uv run --no-project --python 3.14 --with pyyaml==6.0.3 python -m unittest discover -s tests -v
uv run --no-project --python 3.14 --with playwright==1.62.0 python tests/browser/test_geo_theme.py
GEO_BROWSER=webkit uv run --no-project --python 3.14 --with playwright==1.62.0 python tests/browser/test_geo_theme.py
git diff --check
```

If browser executables are missing, install them using `uv run --no-project --python 3.14 --with playwright==1.62.0 playwright install chromium webkit`.

The browser suite exercises the generated site's project grid, article code colors, diagrams, contents and comment binding, old-address rules, accessible footer icons, responsive navigation and focus, control alignment, runtime motion changes, search, and persisted appearance. It also checks the distinct light and dark palettes with and without scripts. Visually inspect homepage artwork, the project grid, both color schemes, long article pages, and intermediate widths when changing the design. Browser checks run separately from the Python unit tests.
