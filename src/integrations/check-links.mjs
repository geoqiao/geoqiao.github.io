import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "parse5";

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith(".html") ? [path] : [];
  });
}

function references(node, found = []) {
  // Readers can paste stale site URLs. Only validate links maintained by the site.
  if (node.attrs?.some(attr => attr.name === "class" && attr.value === "comment-body")) return found;
  for (const attr of node.attrs ?? []) {
    if (["href", "src", "poster"].includes(attr.name)) found.push(attr.value);
  }
  for (const child of node.childNodes ?? node.content?.childNodes ?? []) references(child, found);
  return found;
}

function countH1(node) {
  return Number(node.tagName === "h1" && node.namespaceURI === "http://www.w3.org/1999/xhtml")
    + (node.childNodes ?? []).reduce((total, child) => total + countH1(child), 0);
}

export function assertArticleH1(document, slug) {
  const count = countH1(document);
  if (count !== 1) {
    throw new Error(`Blog article ${slug} must have exactly one <h1>; found ${count}`);
  }
}

/**
 * Check generated article headings and links to local pages or files.
 */
export default function checkLinks() {
  let origin = "";
  return {
    name: "check-links",
    hooks: {
      "astro:config:done": ({ config }) => {
        origin = new URL(config.site).origin;
      },
      "astro:build:done": ({ dir }) => {
        const root = fileURLToPath(dir);
        const broken = [];
        for (const file of htmlFiles(root)) {
          const document = parse(readFileSync(file, "utf8"));
          const article = /^blog\/([^/]+)\/index\.html$/.exec(relative(root, file).replaceAll("\\", "/"));
          if (article) assertArticleH1(document, article[1]);
          for (const reference of references(document)) {
            const local = reference.startsWith(`${origin}/`) ? reference.slice(origin.length) : reference;
            if (!local.startsWith("/") || local.startsWith("//")) continue;
            let path;
            try {
              path = decodeURIComponent(local.split(/[?#]/)[0]);
            } catch {
              path = local;
            }
            const target = join(root, path, path.endsWith("/") ? "index.html" : "");
            if (!existsSync(target) || statSync(target).isDirectory()) {
              broken.push(`${relative(root, file)} → ${reference}`);
            }
          }
        }
        if (broken.length) {
          throw new Error(`Links to pages or files this site does not have:\n  ${broken.join("\n  ")}`);
        }
      },
    },
  };
}
