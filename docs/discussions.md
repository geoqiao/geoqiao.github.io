# Discussions cutover

This branch uses the Discussions v2 export from [escaping-site 0.7.0](https://pypi.org/project/escaping-site/0.7.0/). The [workflow](../.github/workflows/content.yml) matches the [cutover template](content-discussions.yml). Keep both GitHub writers disabled during migration. After the approved merge and production verification, restore only the Discussions workflow. The Issue snapshot and v1 reader remain available for recovery.

## Migration record and verification

1. With migration approval, freeze the two writers (`content.yml` and `sync-comments.yml`). Save the last successful v1 export, rendered Atom, sitemap and comment snapshot. Verify the production repository and the [Giscus installation](https://giscus.app/) scoped to that repository. Configure Discussions and the Blog and Pages announcement categories.
2. Convert the posts and About. Verify every original Issue against its new Discussion, including labels, authors, body, comments and reactions. Record the new number, node ID and category in the verified ledger. Keep old attachment paths and immutable URLs. The old Issue can still return HTTP 200.
3. In `config.yaml`, keep `github.repo`, `github.allowed_authors`, `comments.enabled` and the verified `comments.repo_id`. Add `github.source: discussions` and `github.categories: [Blog, Pages]`. Replace `about.issue_number` with `about.discussion_number` from the Pages entry. Set `comments.category` to Blog and `comments.category_id` to the Blog category node ID. Never reuse an Issue number or a sandbox ID.
4. Generate the baseline outside the export directory, before replacing `content/`. Use your own frozen export and ledger paths.

```sh
mkdir -p .scratch
bun scripts/discussion-migrations.ts "$FROZEN_V1" "$VERIFIED_LEDGER" > .scratch/discussions.json
```

Review the result, then add it as `content-migrations/discussions.json`. Each blog row records its slug, old Issue number, new Discussion ID and number, old UTC dates and the SHA-256 of the exported Markdown below the front matter. The ledger must use `entries[issue_number]` with `status: verified_complete`, `discussion_category.name`, `discussion_url` and both identifiers. The full GitHub body hash includes different metadata and cannot substitute for the exported Markdown hash. Keep the baseline fixed across later exports. The old Issue number preserves sitemap order only. New posts follow the migrated set in editorial date order. Matching IDs retain the old publication date. Matching Markdown retains the old update date as well. A subsequent edit uses the v2 editorial timestamp.

5. Replace `.github/workflows/content.yml` with the verified template and retire `.github/workflows/sync-comments.yml` in the same change. Keep the snapshot for rollback. The template listens to [discussion events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#discussion), scheduled reconciliation, push and manual runs. It reads Discussions, stops on skipped entries and only writes `content/` on main after all checks. Reader comments go directly through Giscus.
6. Export v2 using the verified release. Compare the complete slug set, About, category and number pairs, editorial dates, Atom entry IDs and timestamps, sitemap and redirects with the freeze. Investigate missing or changed entries before publishing. Run the [local checks](geo.md) and both Cloudflare dry runs on the cutover commit. Confirm a populated and an empty thread, keyboard navigation, theme switching, blocked requests and no-JavaScript fallback. Check both standalone Giscus CSS URLs on the canonical site for CSS MIME type and CORS. Re-enable the new writer only after the approved switch.

## Preview and recovery

The client fetches themes from `https://geoqiao.me/assets/css/`. Before release, route only those two stylesheet requests to the local build in browser tests, with `Access-Control-Allow-Origin: https://giscus.app`. Keep the official client, widget and public API live when inspecting a sandbox. [Giscus configuration](https://github.com/giscus/giscus/blob/main/ADVANCED-USAGE.md) allows only the canonical origin and explicit HTTP loopback previews. Never commit sandbox exports, session URLs or credentials.

If the widget fails, the GitHub link remains usable. To hide the entire comments section, disable `comments.enabled`. For a failed content cutover, pause the writer and restore the frozen v1 export and snapshot in a reviewed change. Keep the old exporter paused while converted Issues are locked. Restoring files does not undo a GitHub conversion.
