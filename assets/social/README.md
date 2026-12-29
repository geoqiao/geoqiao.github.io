# Shared social image

`public/assets/images/og-flat.png` is the default 1200×630 Open Graph sharing image for geoqiao.me.
It is a site-owned asset, not an escaping package resource or generated page.

For pages outside the blog articles, X uses a `summary` card with the
existing 256×256 profile avatar.
`Base.astro` derives an absolute `twitter:image` URL from `profile.avatar` and
uses the author name for its alternative text. Open Graph retains
`seo.social_image` and `seo.social_image_alt`; other platforms choose their own
layout when displaying that image.

Astro generates an article-specific 1200×630 PNG at `/og/<slug>.png` from the
article title, local Noto Serif SC fonts and Geo branding. Blog articles point
Open Graph and their X `summary_large_image` card to that same file.

The image uses a large dark signature on a rose-pink background, with a small
green terminal stroke. It contains no text. The artwork was generated through
Codex image generation using the owner's existing personal mark as an identity
reference, then exported at 1200×630. The flat direction was approved by the
site owner. No specific image-model version is claimed.

`og.png` preserves the previous notebook/toolbox card for historical references.

Astro copies the PNG to `dist/assets/images/og-flat.png`. Keep the absolute
`seo.social_image` URL and alternative text in sync when replacing the file.
Old share previews may stay cached by third-party platforms after a deployment.
