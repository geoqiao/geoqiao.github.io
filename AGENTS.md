# geoqiao.me project rules

This repository owns the Astro site. See [Geo design and source](docs/geo.md#design-and-source), [Discussions and comments](docs/discussions.md), and the [attachment workflow](docs/attachments.md).

## Interaction contract

- Use clean text or an icon for external links, project cards and the `GitHub` link at the top right of the comments. Never append `↗`. Functional arrows, such as table-of-contents disclosure controls, are allowed.
- Render comments inline below the article. The large Apple-style composer at the bottom is visibly expanded by default. Preload the live widget quietly when it comes within about two screens (1800 CSS px). Background loading, scrolling, and theme changes must preserve focus. Move focus to the composer only after an explicit “Write a comment” action or an equivalent reply action. Use at least `44×44` CSS px for interactive targets. Keep the light and dark layouts aligned with zero page-level horizontal overflow.
- Keep the blog's top-level categories on one line with these English labels in order: `AI`, `Code & Data`, `Tools`, `Life`.
- Give wide tables their own horizontal scroll container. Keep the page within the viewport. Group the long right-hand table of contents by chapter, with sections collapsible and the current chapter expanding as the reader advances.
- Link project cards directly to the project's external website. Use the repository as a fallback when a project has no website. Keep action buttons in short English.

Use Bun for project commands and `cf` for Cloudflare tooling. For site changes, follow the [local verification commands](docs/geo.md#local-preview) and record the checks run. GitHub Discussions with the `published` label drive the site export. Make editorial changes at the source with the applicable authorization.
