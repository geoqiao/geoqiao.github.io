import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import subsetFont from "subset-font";
import { site } from "./config";
import type { Post } from "./content";
import { ogSize, squareOgSize } from "./og-card";

const handle = "@geoqiao";
const tagline = "AI workflows & small tools";
const host = new URL(site.url).hostname;
const fontsRoot = resolve("node_modules/@fontsource/noto-serif-sc/files");
const ink = "#242220";
const muted = "#6b6863";
const subtle = "#8c8882";
const accent = "#a72f6a";
const frameGradient = "linear-gradient(135deg, #f2c6d9 0%, #dcd4f5 52%, #cbe6dc 100%)";

type Fonts = NonNullable<Parameters<typeof satori>[1]["fonts"]>;

// All cards from an export use one local font subset, converted to the SFNT
// format Satori accepts. Reuse the parsed font across renders as well.
export async function loadOgAssets(titles: string[]) {
  const glyphs = [...new Set(titles.join("") + site.author + handle + tagline + host + "…")].join("");
  const fonts: Fonts = await Promise.all(["latin", "latin-ext", "chinese-simplified"].map(async (script) => {
    const bytes = await readFile(resolve(fontsRoot, `noto-serif-sc-${script}-600-normal.woff2`));
    return { name: script, data: await subsetFont(bytes, glyphs, { targetFormat: "sfnt" }), weight: 600 };
  }));
  return { fonts };
}

type OgAssets = Awaited<ReturnType<typeof loadOgAssets>>;
type OgNode = Parameters<typeof satori>[0];
const node = (type: string, props: Record<string, unknown>, ...children: (OgNode | string)[]): OgNode => ({
  type,
  props: { ...props, children },
} as OgNode);

function signatureMark(width: number, height: number) {
  return node("svg", { width, height, viewBox: "0 0 256 224", fill: "none" },
    node("path", {
      d: "M160 84C190 63 204 37 187 26C167 13 105 36 65 74C22 112 18 160 46 177C74 195 132 178 173 151C193 137 182 113 159 112C147 111 134 116 123 120M177 171C173 185 185 188 197 182C211 175 216 158 209 146C201 133 182 137 179 151C175 163 178 175 185 180",
      stroke: accent, strokeWidth: 13, strokeLinecap: "round", strokeLinejoin: "round",
    }),
    node("path", { d: "M202 185Q214 193 224 194", stroke: "#4faf90", strokeWidth: 8, strokeLinecap: "round" }),
  );
}

const signature = signatureMark(67, 58);

function titleSize(title: string) {
  // CJK characters normally take a full em; a Latin letter is nearer half an em.
  const em = [...title].reduce((width, glyph) => width + (/^[\u0000-\u00ff]$/.test(glyph) ? .55 : 1), 0);
  return em <= 15 ? 60 : em <= 28 ? 54 : 48;
}

export async function renderOgImage({ title }: Pick<Post, "title">, { fonts }: OgAssets) {
  const layout = node("div", {
    style: {
      boxSizing: "border-box", width: ogSize.width, height: ogSize.height, display: "flex", padding: 34,
      backgroundImage: frameGradient,
      fontFamily: "latin, latin-ext, chinese-simplified", fontWeight: 600, color: ink,
    },
  }, node("div", {
    style: {
      boxSizing: "border-box", width: ogSize.width - 68, height: ogSize.height - 68,
      display: "flex", flexDirection: "column", justifyContent: "space-between",
      backgroundColor: "#fff", borderRadius: 20, boxShadow: "0 8px 24px #65517122", padding: "52px 60px",
    },
  },
  node("div", {
    style: { display: "flex", width: "100%", fontSize: titleSize(title), lineHeight: 1.32, lineClamp: 3, wordBreak: "break-word" },
  }, title),
  node("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
    node("div", { style: { display: "flex", flexDirection: "column", lineHeight: 1.2, gap: 5 } },
      node("div", { style: { fontSize: 30 } }, site.author),
      node("div", { style: { fontSize: 19, color: muted } }, tagline),
    ),
    node("div", { style: { display: "flex", alignItems: "center", gap: 6, color: accent, fontSize: 25 } },
      signature,
      host,
    ),
  )));
  const svg = await satori(layout, { ...ogSize, fonts });
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}

/**
 * 1200×630 personal card for non-post pages.
 * All visual elements stay strictly inside the center 630×630 safe zone
 * (x: 285..915) so 1:1 center-crops in Google and WeChat never clip text.
 */
export async function renderSiteOgImage({ fonts }: OgAssets) {
  const layout = node("div", {
    style: {
      boxSizing: "border-box", width: ogSize.width, height: ogSize.height, display: "flex", padding: 30,
      backgroundImage: frameGradient,
      fontFamily: "latin, latin-ext, chinese-simplified", fontWeight: 600, color: ink,
    },
  }, node("div", {
    style: {
      boxSizing: "border-box", width: ogSize.width - 60, height: ogSize.height - 60,
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      backgroundColor: "#fff", borderRadius: 22, boxShadow: "0 8px 24px #65517122",
    },
  }, node("div", {
    style: {
      width: 500, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center",
    },
  },
  signatureMark(148, 130),
  node("div", { style: { display: "flex", fontSize: 64, lineHeight: 1.12, letterSpacing: "-0.02em", marginTop: 18 } }, site.author),
  node("div", { style: { display: "flex", fontSize: 30, lineHeight: 1.2, color: accent, marginTop: 6 } }, handle),
  node("div", {
    style: {
      width: 56, height: 3, borderRadius: 2, marginTop: 22, marginBottom: 20,
      backgroundImage: "linear-gradient(90deg, #f2c6d9 0%, #a72f6a 50%, #4faf90 100%)",
    },
  }),
  node("div", { style: { display: "flex", fontSize: 25, lineHeight: 1.3, color: muted } }, tagline),
  node("div", { style: { display: "flex", fontSize: 21, lineHeight: 1.3, color: subtle, marginTop: 10 } }, host),
  )));
  const svg = await satori(layout, { ...ogSize, fonts });
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}

/** 800×800 1:1 white brand card for BlogPosting.image multi-aspect fallback. */
export async function renderSquareBrandImage({ fonts }: OgAssets) {
  const layout = node("div", {
    style: {
      boxSizing: "border-box", width: squareOgSize.width, height: squareOgSize.height, display: "flex", padding: 36,
      backgroundImage: frameGradient,
      fontFamily: "latin, latin-ext, chinese-simplified", fontWeight: 600, color: ink,
    },
  }, node("div", {
    style: {
      boxSizing: "border-box", width: squareOgSize.width - 72, height: squareOgSize.height - 72,
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      backgroundColor: "#fff", borderRadius: 28, boxShadow: "0 10px 28px #65517122", padding: "48px 56px",
      textAlign: "center",
    },
  },
  signatureMark(216, 189),
  node("div", { style: { display: "flex", fontSize: 78, lineHeight: 1.12, letterSpacing: "-0.02em", marginTop: 24 } }, site.author),
  node("div", { style: { display: "flex", fontSize: 38, lineHeight: 1.2, color: accent, marginTop: 8 } }, handle),
  node("div", {
    style: {
      width: 68, height: 4, borderRadius: 2, marginTop: 28, marginBottom: 26,
      backgroundImage: "linear-gradient(90deg, #f2c6d9 0%, #a72f6a 50%, #4faf90 100%)",
    },
  }),
  node("div", { style: { display: "flex", fontSize: 30, lineHeight: 1.3, color: muted } }, tagline),
  node("div", { style: { display: "flex", fontSize: 26, lineHeight: 1.3, color: subtle, marginTop: 12 } }, host),
  ));
  const svg = await satori(layout, { ...squareOgSize, fonts });
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}
