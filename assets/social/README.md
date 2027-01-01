# Social sharing images

The homepage and other non-article pages share the pink and cyan aurora card at `public/assets/images/og-card.png`. Astro serves it at `/assets/images/og-card.png`; the default URL and alternative text live in `seo.social_image` and `seo.social_image_alt` in [config.yaml](../../config.yaml).

Each article uses a dedicated white-background share card at `/og/<slug>.png`. Astro renders it from the article title and Geo branding. Both the shared card and each article card are `1200×630` PNGs, used for Open Graph and the X large-image card.
