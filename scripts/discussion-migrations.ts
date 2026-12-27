// Run once against the frozen Issues export. Only write the reviewed result to the repository.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { markdownHash, migrationIndex, type Migration } from "../src/lib/discussions.ts";

const [, , directory, ledgerFile] = process.argv;
if (!directory || !ledgerFile) throw new Error("Usage: bun scripts/discussion-migrations.ts <v1 directory> <verified ledger>");
const ledger = JSON.parse(readFileSync(ledgerFile, "utf8"));
const manifest = JSON.parse(readFileSync(resolve(directory, "manifest.json"), "utf8"));
if (manifest.export_version !== 1 || manifest.repository !== ledger.repository || manifest.skipped_issues.length) {
  throw new Error("Expected a complete v1 export and matching ledger");
}
const entries: Migration[] = manifest.blog.map(({ path, slug, issue_number }: { path: string; slug: string; issue_number: number }) => {
  const row = ledger.entries[issue_number];
  const text = readFileSync(resolve(directory, path), "utf8");
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match || row?.status !== "verified_complete" || row.issue_number !== issue_number
    || row.discussion_category.name !== "Blog"
    || row.discussion_url !== `https://github.com/${manifest.repository}/discussions/${row.discussion_number}`) {
    throw new Error(`Missing verified mapping for ${slug}`);
  }
  const data = parse(match[1]);
  if (data.slug !== slug || data.issue_number !== issue_number) throw new Error(`Mismatched export for ${slug}`);
  return {
    slug, issue_number, discussion_id: row.discussion_id, discussion_number: row.discussion_number,
    published_at: data.published_at, updated_at: data.updated_at,
    markdown_sha256: markdownHash(text.slice(match[0].length)),
  };
});
migrationIndex(entries);
console.log(JSON.stringify(entries, null, 2));
