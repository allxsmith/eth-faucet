# Cosmic Whale Faucet

A Sepolia ETH faucet whose every screen is built with
[bestax](https://bestax.io), the open-source React component library for Bulma.
After a claim, a one-time "built with bestax" modal points people at the
library; later claims get a quieter notification.

People claim 1 Sepolia ETH a day after proving GitHub Pro or X Premium,
or ownership of a .eth name. The faucet never stores a link between
the account and the wallet; see [the privacy notes](docs/backend.md#privacy).

> **Status:** site and backend are built; nothing is deployed. Until the
> worker is set up, the page runs in demo mode and sends no ETH. See
> [docs/backend.md](docs/backend.md) and
> [docs/open-questions.md](docs/open-questions.md).

## Storybook

Every component, page section and the full page, in all their states
(signed out, signed in with GitHub, X or ENS, claim sent, already claimed,
daily cap reached, errors, loading), in dark and light mode:
**[allxsmith.github.io/eth-faucet](https://allxsmith.github.io/eth-faucet/)**.
It's rebuilt and published from `main` by
`.github/workflows/storybook-pages.yml`. The stories use a fake faucet
(`src/stories/fakeFaucet.ts`), so they run offline and never send ETH.

To run it locally:

```bash
npm install
npm run storybook   # http://localhost:6006
```

Use the Theme button in the toolbar to switch color modes, and the viewport
button for phone widths.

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
| `npm run storybook` | Browse component stories on port 6006 |
| `npm run build-storybook` | Build the static Storybook |

CI runs lint, typecheck, tests, build and the Storybook build on every pull
request. Contributor rules (tests, stories, PR screenshots, agent reviews)
are in [CLAUDE.md](CLAUDE.md).

## Page sections

| # | Section | File | Main bestax components |
| --- | --- | --- | --- |
| 1 | Navbar | `src/components/SiteNavbar.tsx` | Navbar, Tag, Switch, Icon |
| 2 | Hero | `src/components/HeroSection.tsx` | Hero, Title, SubTitle, Columns |
| 3 | Claim card | `src/components/ClaimCard.tsx`, `SignInPanel.tsx` | Card, Steps, Notification, Buttons, Icon, Input, Button, Progress |
| 4 | Live stats | `src/components/StatsSection.tsx` | Stats, Stat |
| 5 | Activity | `src/components/ActivitySection.tsx` | Tabs, AreaChart, Heatmap (bestax-charts) |
| 6 | Recent claims | `src/components/RecentClaims.tsx` | DataTable, CopyButton, Tag, EmptyState |
| 7 | Rules and limits | `src/components/RulesSection.tsx` | Message, DescriptionList, Timeline |
| 8 | FAQ | `src/components/FaqSection.tsx` | Collapses, Content |
| 8b | Privacy | `src/components/PrivacySection.tsx` | Message, Columns, Content |
| 9 | Built-with band | `src/components/BuiltWithBand.tsx` | Box, Columns, IconText, LinkButton |
| 10 | Footer | `src/components/SiteFooter.tsx` | Footer, Columns, CopyButton |

After a claim: `BuiltWithModal.tsx` (Dialog, EmptyState, CopyButton, Tag, Divider) on a
browser's first claim, then `ClaimNotification.tsx` (Notification). The
once-per-browser rule lives in `src/lib/pitch.ts`, and every bestax link gets
UTM tags from `src/lib/utm.ts`.

While the page waits (a payout going out, a sign-in, the human check),
`WhaleLoader.tsx` shows the cosmic whale bobbing and spouting ETH drops, with
its label read out by bestax's StatusRegion. It holds still for reduced motion.

Stats, charts and the claims table show live numbers from the worker's
`/api/stats` (see `docs/backend.md`). In demo mode (`npm run dev`, PR
previews) they show made-up numbers from `src/data/demoStats.ts`, tagged
"Example data".

## Backend

`worker/` is a Cloudflare Worker that serves `dist/` and the `/api` routes:
GitHub and X OAuth, ENS wallet sign-in, the once-a-day check (D1) and the
payout (viem). Setup steps, secrets and the privacy design are in
[docs/backend.md](docs/backend.md). Its tests run with the rest under
`npm test`.

## Configuration

Site settings (drop size, daily cap, donate address) are in `src/config.ts`,
and the worker's in `wrangler.toml`; keep the two in step. The site's only
environment variable is `VITE_FAUCET_API_URL` (`/api` when deployed, empty for
demo mode); see `.env.example`. Never commit keys or secrets: they go in
`wrangler secret put` or a git-ignored `.dev.vars`.
