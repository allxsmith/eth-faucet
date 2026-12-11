# Cosmic Whale Faucet

A Sepolia ETH faucet whose every screen is built with
[bestax](https://bestax.io), the open-source React component library for Bulma.
After a claim, a one-time "built with bestax" modal points people at the
library; later claims get a quieter notification.

> **Status:** front-end scaffold. The page runs in demo mode and sends no ETH
> until a PoWFaucet backend exists. See [docs/backend.md](docs/backend.md) and
> [docs/open-questions.md](docs/open-questions.md).

## Getting started

Requires Node 22.

```bash
npm install
npm run dev
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Typecheck and build to `dist/` |
| `npm run preview` | Serve the built site |
| `npm run lint` | Lint with Oxlint |
| `npm run typecheck` | Run TypeScript |
| `npm test` | Run the Vitest suite once |

CI runs lint, typecheck, tests and build on every pull request.

## Page sections

| # | Section | File | Main bestax components |
| --- | --- | --- | --- |
| 1 | Navbar | `src/components/SiteNavbar.tsx` | Navbar, Tag, Switch, Icon |
| 2 | Hero | `src/components/HeroSection.tsx` | Hero, Title, SubTitle, Columns |
| 3 | Claim card | `src/components/ClaimCard.tsx` | Card, Steps, Input, Button, Progress |
| 4 | Live stats | `src/components/StatsSection.tsx` | Stats, Stat |
| 5 | Activity | `src/components/ActivitySection.tsx` | Tabs, AreaChart, Heatmap (bestax-charts) |
| 6 | Recent claims | `src/components/RecentClaims.tsx` | DataTable, CopyButton, Tag, EmptyState |
| 7 | Rules and limits | `src/components/RulesSection.tsx` | Message, DescriptionList, Timeline |
| 8 | FAQ | `src/components/FaqSection.tsx` | Collapses, Content |
| 9 | Built-with band | `src/components/BuiltWithBand.tsx` | Box, Columns, IconText, LinkButton |
| 10 | Footer | `src/components/SiteFooter.tsx` | Footer, Columns, CopyButton |

After a claim: `BuiltWithModal.tsx` (Modal, CopyButton, Loader, Tag) on a
browser's first claim, then `ClaimNotification.tsx` (Notification). The
once-per-browser rule lives in `src/lib/pitch.ts`, and every bestax link gets
UTM tags from `src/lib/utm.ts`.

Stats, charts and the claims table use fixed placeholder data from
`src/data/placeholder.ts` until the backend is wired up.

## Configuration

Site settings (drop size, daily cap, donate address) are in `src/config.ts`.
The only environment variable is `VITE_FAUCET_API_URL`; see `.env.example`.
Never commit keys or secrets; the backend's wallet key lives on the server.
