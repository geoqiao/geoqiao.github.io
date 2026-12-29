import { resolve, sep } from "node:path";
import { imageSizeFromFile } from "image-size/fromFile";
import type { Element, ElementContent, Root } from "hast";
import { toString } from "hast-util-to-string";
import { parseFragment } from "parse5";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { type Options as Schema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { bundledLanguages, codeToHast } from "shiki";
import { unified, type Plugin } from "unified";
import { SKIP, visit } from "unist-util-visit";
import { origin, projectRedirects } from "./config.ts";
import { renderDiagram } from "./diagram.ts";
import { xcodeLight } from "./xcode-light.ts";

// Issue bodies are authored Markdown with raw HTML. Everything outside this
// allowlist is unwrapped; the elements under `strip` go with their content.
const schema: Schema = {
  tagNames: [
    "p", "div", "br", "hr",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "ul", "ol", "li", "dl", "dt", "dd",
    "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup", "col",
    "a", "span", "em", "strong", "code", "pre", "img", "blockquote", "del", "ins", "sub", "sup",
    "mark", "small", "abbr", "cite", "q", "kbd", "samp", "var", "time", "s", "u",
    "section", "article", "header", "footer", "aside", "nav", "figure", "figcaption",
    "details", "summary", "hgroup", "wbr",
  ],
  attributes: {
    a: ["href", "title"],
    img: ["src", "alt", "title", "width", "height", "loading", "decoding"],
    td: ["colSpan", "rowSpan", "align"],
    th: ["colSpan", "rowSpan", "align", "scope"],
    col: ["span", "align"],
    colgroup: ["span"],
    time: ["dateTime"],
    q: ["cite"],
    blockquote: ["cite"],
    del: ["cite", "dateTime"],
    ins: ["cite", "dateTime"],
    code: ["className"],
    pre: ["className"],
    span: ["className"],
    div: ["className"],
    section: ["className"],
    article: ["className"],
    header: ["className"],
    footer: ["className"],
    aside: ["className"],
    details: ["open"],
  },
  protocols: {
    href: ["http", "https", "mailto", "tel", "ftp", "ftps"],
    src: ["http", "https", "ftp", "ftps"],
    cite: ["http", "https", "ftp", "ftps"],
  },
  strip: [
    "script", "style", "iframe", "object", "form", "button", "textarea", "select", "option",
    "applet", "frameset", "noscript", "template", "slot",
  ],
  ancestors: {},
  clobber: [],
  allowComments: false,
  allowDoctypes: false,
};

/** A task item's state is shown as text; the allowlist has no <input>. */
function taskListText() {
  return (tree: Root) => {
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "input" || node.properties.type !== "checkbox") return;
      if (!parent || index === undefined) return;
      parent.children[index] = { type: "text", value: node.properties.checked ? "☑" : "☐" };
    });
  };
}

const ENUMS: Record<string, string[]> = {
  loading: ["eager", "lazy"],
  decoding: ["async", "auto", "sync"],
};

function linksAndImages() {
  return (tree: Root) => {
    visit(tree, "element", (node) => {
      if (node.tagName === "a") {
        const href = String(node.properties.href ?? "").trim();
        const local = href.startsWith(`${origin}/`) ? href.slice(origin.length) : href;
        if (local.startsWith("/projects/")) {
          const path = local.split(/[?#]/, 1)[0];
          const target = projectRedirects.get(path.endsWith("/") ? path : `${path}/`);
          if (target) {
            const destination = new URL(target, origin);
            const source = new URL(local, origin);
            destination.search = source.search;
            // A catalog anchor takes precedence over a stale section on the old page.
            if (!destination.hash) destination.hash = source.hash;
            node.properties.href = destination.href;
          }
        }
        // A bare relative link has no stable base in a static site. Keep the
        // text, but do not emit a broken link.
        if (href && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href)) delete node.properties.href;
      }
      if (node.tagName === "img") {
        for (const [name, allowed] of Object.entries(ENUMS)) {
          const value = String(node.properties[name] ?? "").trim().toLowerCase();
          if (allowed.includes(value)) node.properties[name] = value;
          else delete node.properties[name];
        }
        node.properties.loading ??= "lazy";
        node.properties.decoding ??= "async";
      }
    });
  };
}

/** Reserve space from the repository's immutable attachments, without fetching remote URLs. */
function imageDimensions() {
  return async (tree: Root) => {
    const images: Element[] = [];
    visit(tree, "element", node => {
      if (node.tagName === "img" && !(node.properties.width && node.properties.height)) images.push(node);
    });
    await Promise.all(images.map(async node => {
      const src = String(node.properties.src ?? "");
      const attachment = /^https:\/\/raw\.githubusercontent\.com\/geoqiao\/geoqiao\.github\.io\/[a-f0-9]{40}\/(assets\/(?:issues|charts)\/[^?#]+)$/.exec(src);
      const publicAsset = src.startsWith("/assets/") && !src.includes("?") && !src.includes("#");
      if (!attachment && !publicAsset) return;
      const root = resolve(attachment ? "assets" : "public");
      const relative = attachment ? attachment[1].slice("assets/".length) : src.slice(1);
      try {
        const file = resolve(root, decodeURIComponent(relative));
        if (!file.startsWith(root + sep)) return;
        const size = await imageSizeFromFile(file);
        const rotated = size.orientation && size.orientation >= 5;
        const width = rotated ? size.height : size.width;
        const height = rotated ? size.width : size.height;
        const givenWidth = Number(node.properties.width);
        const givenHeight = Number(node.properties.height);
        node.properties.width = givenWidth > 0 ? givenWidth : givenHeight > 0 ? Math.round(givenHeight * width / height) : width;
        node.properties.height = givenHeight > 0 ? givenHeight : givenWidth > 0 ? Math.round(givenWidth * height / width) : height;
      } catch (error) {
        console.warn(`Cannot read image dimensions for ${src}: ${error}`);
      }
    }));
  };
}

// Approximate full-width glyphs only to choose a minimum. The browser still
// distributes the available space using the actual font and all cell contents.
function textUnits(text: string) {
  return text.replace(/[^\x00-\x7f]/gu, "xx").length / 2;
}

function sizeColumns(table: Element) {
  const rows: Element[][] = [];
  let complex = false;
  visit(table, "element", (node) => {
    if (node !== table && node.tagName === "table") complex = true;
    if (node.tagName === "code" && textUnits(toString(node)) > 10) {
      node.properties.dataWrap = "true";
    }
    if (node.tagName === "tr") {
      rows.push(node.children.filter((cell): cell is Element =>
        cell.type === "element" && (cell.tagName === "td" || cell.tagName === "th")));
    }
    if (node.properties.colSpan || node.properties.rowSpan) complex = true;
  });
  const [headers, ...body] = rows;
  if (complex || !body.length || !headers.every(cell => cell.tagName === "th")
    || body.some(row => row.length !== headers.length)) return;

  headers.forEach((header, i) => {
    const cells = body.map(row => row[i]);
    const values = cells.map(cell => toString(cell).trim()).filter(Boolean);
    const width = Math.max(textUnits(toString(header)), ...values.map(textUnits));
    let kind = "label";
    if (width <= 3 && values.length && values.every(value => /^\d{1,3}$/.test(value))) kind = "index";
    else if (width <= 5 && cells.every(cell => cell.children.some(c => c.type === "element" && c.tagName === "a"))) kind = "link";
    else if (width <= 8 && values.length && values.every(value => /^\d/.test(value))) kind = width <= 4.5 ? "quantity" : "measure";
    else if (width > 12) kind = "description";
    header.properties.dataColumn = kind;
    header.properties.scope ??= "col";
  });
}

/** A wide table scrolls inside its own keyboard-focusable region instead of being cut off. */
function scrollableTables() {
  return (tree: Root) => {
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "table" || !parent || index === undefined) return;
      sizeColumns(node);
      const scroll: Element = {
        type: "element",
        tagName: "div",
        properties: { className: ["table-scroll"], role: "region", tabIndex: 0, ariaLabel: "Table, scroll horizontally" },
        children: [node],
      };
      parent.children[index] = {
        type: "element", tagName: "div", properties: { className: ["table-frame"] }, children: [scroll],
      };
      return SKIP;
    });
  };
}

function languageOf(code: Element): string | undefined {
  const classes = code.properties.className;
  if (!Array.isArray(classes)) return undefined;
  const name = classes.map(String).find((value) => value.startsWith("language-"));
  return name?.slice("language-".length);
}

/** Draw Mermaid fences at build time. A source the renderer cannot draw stays as code. */
const diagrams: Plugin<[{ draw: boolean }], Root> = ({ draw }) => {
  return (tree, file) => {
    if (!draw) return;
    let count = 0;
    const ids = new Set<string>();
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "pre" || !parent || index === undefined) return;
      const code = node.children.find((child): child is Element => child.type === "element" && child.tagName === "code");
      if (!code || languageOf(code)?.toLowerCase() !== "mermaid") return;
      const source = toString(code);
      const html = renderDiagram(source, `diagram-${++count}`);
      if (!html) {
        const line = source.trim().split("\n", 1)[0];
        console.warn(process.env.GITHUB_ACTIONS ? `\n::warning title=Diagram::Cannot draw the Mermaid diagram that starts "${line}"; it is shown as code` : `Cannot draw the Mermaid diagram that starts "${line}"; it is shown as code`);
        return;
      }
      const elements = [...parseFragment(html).childNodes];
      for (const element of elements) {
        if (!("attrs" in element)) continue;
        for (const { name, value } of element.attrs) {
          if (name === "id") ids.add(value);
        }
        elements.push(...element.childNodes);
      }
      parent.children[index] = { type: "raw", value: html } as unknown as ElementContent;
      return SKIP;
    });
    file.data.diagramIds = ids;
  };
};

/** Color fenced code at build time. Mermaid and unknown languages stay plain text. */
function syntax() {
  return async (tree: Root) => {
    const blocks: Element[] = [];
    visit(tree, "element", (node, _index, parent) => {
      if (node.tagName === "code" && parent?.type === "element" && parent.tagName === "pre") {
        blocks.push(node);
      }
    });
    for (const code of blocks) {
      const language = languageOf(code)?.toLowerCase();
      if (!language || language === "mermaid" || !(language in bundledLanguages)) continue;
      const source = toString(code);
      const highlighted = await codeToHast(source, {
        lang: language,
        themes: { light: xcodeLight, dark: "github-dark-default" },
        defaultColor: false,
      });
      const pre = highlighted.children.find(
        (child): child is Element => child.type === "element" && child.tagName === "pre",
      );
      const inner = pre?.children.find(
        (child): child is Element => child.type === "element" && child.tagName === "code",
      );
      if (!inner || toString(inner) !== source) continue;
      code.children = inner.children as ElementContent[];
      code.properties.className = [`language-${language}`, "syntax"];
    }
  };
}

export interface ArticleHeading {
  id: string;
  level: number;
  text: string;
}

const articleHeadings: Plugin<[], Root> = () => {
  return (tree, file) => {
    // These IDs are already present in the article shell. Authored IDs are
    // stripped by the allowlist, as they were before headings became static.
    const used = new Set([
      "top", "main-content", "site-navigation", "site-search", "search-title",
      "search-query", "search-scope", "comments-title",
      ...(file.data.diagramIds as Set<string>),
    ]);
    const headings: ArticleHeading[] = [];
    visit(tree, "element", (node) => {
      if (!/^h[1-3]$/.test(node.tagName)) return;
      const text = toString(node);
      const level = Number(node.tagName[1]);
      // Keep the original browser-generated fragments, including repeats
      // and the counting of H1s in older articles.
      let id = text.trim().toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || `section-${headings.length + 1}`;
      while (used.has(id)) id += "-section";
      used.add(id);
      headings.push({ id, level, text: text.trim() });
      node.properties.id = id;
      node.properties.tabIndex = -1;
      if (level === 1) return;
      node.children.push({
        type: "element",
        tagName: "a",
        properties: {
          className: ["heading-anchor"],
          href: `#${encodeURIComponent(id)}`,
          ariaLabel: `章节链接：${text.trim() || id}`,
        },
        children: [{ type: "element", tagName: "span", properties: { ariaHidden: "true" }, children: [{ type: "text", value: "#" }] }],
      });
    });
    file.data.headings = headings;
  };
};

// The diagrams' markup is built by diagram.ts after the allowlist has run, so it is written as raw HTML.
// A feed reader cannot read the page's CSS variables, so the feed keeps each diagram's source as code.
function createProcessor(mode: "page" | "article" | "feed") {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(taskListText)
    .use(rehypeSanitize, schema)
    .use(linksAndImages)
    .use(imageDimensions)
    .use(scrollableTables)
    .use(diagrams, { draw: mode !== "feed" });
  if (mode === "article") processor.use(articleHeadings);
  return processor
    .use(syntax)
    .use(rehypeStringify, { allowDangerousHtml: true });
}

const processors = { page: createProcessor("page"), feed: createProcessor("feed") };
const articleProcessor = createProcessor("article");
function memoizeRender<T>(render: (markdown: string) => Promise<T>) {
  const cache = new Map<string, Promise<T>>();
  return (markdown: string) => {
    if (!cache.has(markdown)) cache.set(markdown, render(markdown));
    return cache.get(markdown)!;
  };
}
export const renderArticle = memoizeRender((markdown) => articleProcessor.process(markdown).then((file) => ({
  html: String(file),
  headings: file.data.headings as ArticleHeading[],
})));
const pageHtml = memoizeRender((markdown) => processors.page.process(markdown).then(String));
const feedHtml = memoizeRender((markdown) => processors.feed.process(markdown).then(String));

/** Sanitized HTML of an Issue body, for a page or (with `feed`) for the Atom feed. */
export function renderMarkdown(markdown: string, { feed = false } = {}): Promise<string> {
  return (feed ? feedHtml : pageHtml)(markdown);
}
