import type { Post } from "./content";

export const ogSize = { width: 1200, height: 630 };
export const siteOgCard = { path: "/assets/images/og-card.png", ...ogSize };

export function ogCard({ slug, title }: Pick<Post, "slug" | "title">) {
  return { path: `/og/${slug}.png`, ...ogSize, alt: title };
}
