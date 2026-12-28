// escaping-site 0.7 exports tag:* only. Save cat:* separately so offline
// builds and Cloudflare use the same labels as the checked Actions build.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { categoryOf } from "../src/lib/categories.ts";

const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("Expected GITHUB_TOKEN with discussions:read");
const dir = process.env.CONTENT_DIR || "content";
const { blog, repository } = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
const labels: Record<string, string[]> = {};
const query = `query ($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Discussion {
      id number category { name } repository { nameWithOwner }
      labels(first: 100) { nodes { name } pageInfo { hasNextPage } }
    }
  }
}`;
for (let i = 0; i < blog.length; i += 50) {
  const batch = blog.slice(i, i + 50);
  const ids = batch.map((post: { discussion_id: string }) => post.discussion_id);
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { ids } }),
  });
  if (!response.ok) throw new Error("Discussion lookup failed: " + response.status);
  const { data, errors } = await response.json();
  if (errors) throw new Error(JSON.stringify(errors));
  for (const [index, post] of batch.entries()) {
    const node = data.nodes[index];
    if (!node || node.id !== post.discussion_id || node.number !== post.discussion_number ||
        node.category.name !== "Blog" || node.repository.nameWithOwner !== repository ||
        node.labels.pageInfo.hasNextPage) {
      throw new Error("Incomplete or mismatched Discussion #" + post.discussion_number);
    }
    const values = node.labels.nodes.map(({ name }: { name: string }) => name)
      .filter((name: string) => /^cat:/i.test(name));
    if (values.length) {
      categoryOf(node.number, values);
      labels[node.id] = values;
    }
  }
}
writeFileSync(join(dir, "categories.json"), JSON.stringify(labels, null, 2) + "\n");
