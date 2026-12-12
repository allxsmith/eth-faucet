# Design sources

Vector sources for the site's raster images. Edit the SVG, then export the PNG
into `public/` and commit both.

| Source | Exported to | Size | Used by |
| --- | --- | --- | --- |
| `social-card.svg` | `public/social-card.png` | 2400x1260 (2x of 1200x630) | `og:image` and `twitter:image` in `index.html` (link previews) |
| `apple-touch-icon.svg` | `public/apple-touch-icon.png` | 180x180 | iOS home-screen icon |

Both reuse the whale from `src/components/CosmicWhale.tsx` and the hero's
night-sky colors (`src/index.css`). Keep them in step when the art changes.

## Exporting

The card's text uses Fredoka 600 (the site's heading font) and Inter, so the
exporter needs those fonts. With [resvg](https://github.com/linebender/resvg):

```bash
resvg --use-font-file Fredoka-600.ttf --use-font-file Inter-Medium.otf \
  --use-font-file Inter-Bold.otf --skip-system-fonts \
  design/social-card.svg public/social-card.png
```

Keep the card under 1 MB (it is about 430 KB at 2x) and its text inside the middle
1200x600, since X trims the top and bottom of large cards. Export at 2x (`--width 2400`, 2400x1260) so the card stays sharp on high-density screens. After a change,
check the preview with a link-preview tool once it is deployed; X, Slack and
others cache a card for a while, so an old one can show for a day or so.
