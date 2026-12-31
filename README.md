# <img src="src/assets/header-icon-192.png" width="42" height="42" alt="" /> Super HN

[**superhn.org**](https://superhn.org) is a Hacker News reader that sends stories, profiles and threaded comments as HTML. You can browse, search and follow discussions with JavaScript turned off.

[![Bun](https://img.shields.io/badge/Bun-161616?style=for-the-badge&logo=bun&logoColor=white)](https://bun.sh/)
[![Vite](https://img.shields.io/badge/Vite-5947C9?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Vite+](https://img.shields.io/badge/Vite%2B-161616?style=for-the-badge)](https://viteplus.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Void](https://img.shields.io/badge/Void-161616?style=for-the-badge)](https://void.cloud/integrations/cloudflare)
[![Cloudflare Workers](https://img.shields.io/badge/Workers-AD4000?style=for-the-badge&logo=cloudflareworkers&logoColor=white)](https://developers.cloudflare.com/workers/)
[![Workers KV](https://img.shields.io/badge/Workers_KV-161616?style=for-the-badge&logo=cloudflare&logoColor=F6821F)](https://developers.cloudflare.com/kv/)
[![Firebase](https://img.shields.io/badge/Firebase-AD4000?style=for-the-badge&logo=firebase&logoColor=white)](https://firebase.google.com/docs/database)
[![Algolia](https://img.shields.io/badge/Algolia-003DFF?style=for-the-badge&logo=algolia&logoColor=white)](https://hn.algolia.com/api)

[![Quick start](https://img.shields.io/badge/Quick_start-323232?style=flat-square)](#quick-start)
[![Reader](https://img.shields.io/badge/Reader-323232?style=flat-square)](#reader)
[![Architecture](https://img.shields.io/badge/Architecture-C2410C?style=flat-square)](#architecture)
[![Discussions](https://img.shields.io/badge/Discussions-323232?style=flat-square)](#discussions)
[![Caching](https://img.shields.io/badge/Caching-323232?style=flat-square)](#caching)
[![Project map](https://img.shields.io/badge/Project_map-323232?style=flat-square)](#project-map)
[![Deployment](https://img.shields.io/badge/Deployment-323232?style=flat-square)](#deployment)
[![Diagnostics](https://img.shields.io/badge/Diagnostics-323232?style=flat-square)](#diagnostics)

## Performance

Top can render from a shared snapshot even when the local HTML cache is empty. On a new discussion, the reader shows the first usable replies while it checks for more. The page includes its styles and the browser requests only the fonts it needs.

The earlier [Vite+ and Void migration](docs/performance.md) measured a build time of **594 ms** on the benchmark machine, down from 1,853 ms. That release shipped 73% less Worker JavaScript. [Measurements, tradeoffs and reproduction steps](docs/performance.md) include the slower preview response times.

![Production build time, Worker bytes and browser script comparisons](docs/build.svg)

## Quick start

Use Node.js 24.24.0 from [`.node-version`](.node-version) and Bun 1.4.5 from [`package.json`](package.json). Bun installs dependencies and runs scripts. Vite+, Void and the Cloudflare CLI run under Node.js. The install runs `void prepare` to generate Worker types.

```sh
bun install --frozen-lockfile
bun run dev
```

Open the local URL printed by Vite+. The reader uses public Hacker News APIs, so loading stories requires network access.

| Command                                  | What it does                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| `bun run check`                          | Generate binding types and check formatting, lint rules and TypeScript.   |
| `bun test`                               | Test cache policy, discussion loading, HTML handling and error responses. |
| `bun run build`                          | Build the Worker and static assets into `.cloudflare/output/`.            |
| `bun run start`                          | Preview the last production build locally.                                |
| `bun run analyze`                        | Build with a local Rolldown report.                                       |
| `bun run cf deploy --prebuilt --dry-run` | Inspect a production build and bindings without publishing.               |

## Reader

Browse [Top](https://superhn.org/top), [New](https://superhn.org/new), [Ask](https://superhn.org/ask) or [Show](https://superhn.org/show). Open a headline to visit its source, the author to see their profile, or the speech bubble to read comments. Text posts open directly in the reader.

- **Discussions** use native disclosure controls. Collapse a thread, follow sibling links or copy a comment permalink. The browser module remembers the visible comment when you navigate away.
- **Search** works as a regular [search page](https://superhn.org/search). Try [`author:pg points>100`](https://superhn.org/search?q=author%3Apg+points%3E100). The URL preserves the query, date range, sort order and page. Quoted phrases, `by:`, `story:` and numeric filters for points, comments and Unix timestamps are supported.
- **Keyboard search** opens with <kbd>⌘ K</kbd>, <kbd>Ctrl K</kbd> or <kbd>/</kbd>. Type at least two characters for up to eight suggestions. Arrow keys select a discussion, Enter opens it or shows all results, and Esc closes the palette.
- **Reading layout** follows the system theme. IBM Plex Serif is used for prose and IBM Plex Mono for code. Long code lines scroll horizontally and deeply nested replies stop indenting on narrow screens.

## Architecture

[Vite+](https://viteplus.dev/guide/build) runs Vite and Rolldown. [Void](https://void.cloud/integrations/cloudflare#keep-your-worker-entrypoint) connects that build to Cloudflare and preserves the module Worker in [src/index.ts](src/index.ts). The app owns route dispatch. `sourceDir` keeps Void conventions separate from the reader’s [route modules](src/routes/).

One Cloudflare Worker, `super-hn`, has two entrypoints. The default entrypoint checks the request and normalizes the URL. The `Renderer` entrypoint lets Cloudflare reuse complete responses. A cache hit skips the route handler and its upstream requests.

```mermaid
flowchart TD
    B[Browser] -->|Icons, fonts, scripts and CSS| A[Cloudflare static assets]
    B -->|Dynamic request| G[Worker gateway]
    G -->|Canonical URL| R{Renderer cache}
    R -->|Hit| H[Cached response]
    R -->|Miss or bypass| D[Route dispatch]
    D -->|Reader pages and fragments| W[Direct HTML handlers]
    D -->|Reply check| P[JSON handler]
    D -->|Metadata| V[Metadata handlers]
    W --> L[Hacker News loaders]
    P --> L
    W -->|Search| S[Algolia]
    V -->|Sitemap IDs| K[(Workers KV)]
    L -->|Top snapshot| K
    C[Scheduled refresh] -->|Write Top| K
    C -->|Warm popular discussions| R
    V -->|On KV miss| F[Firebase]
    L --> F
    L --> HW[HackerWeb]
    L --> HP[HNPWA]
```

The gateway maps `/` to `/top` internally so both share a cache entry. It redirects legacy hosts and noncanonical URLs before the cache lookup. For a document request, an empty `503` or a rejected renderer call produces a standalone retry page with `Retry-After: 60` and `Cache-Control: no-store`.

The Worker builds each reader page once using [HTML templates](src/lib/template.ts). The first document includes readable content even without client JavaScript. A discussion can start with a subset of its replies. The [markup parser](src/lib/html.ts) handles common Hacker News paragraphs, links, italics and code directly. Unexpected or nested markup goes through `sanitize-html`. Browser modules add live search, hover and press prefetching, scroll restoration and reply updates.

| Route                                                  | Data and response                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`, `/top`, `/new`, `/ask`, `/show`                   | Top first checks KV. [HackerWeb](https://github.com/cheeaun/node-hnapi) supplies live feed pages. On failure, the Worker reads ranked IDs and fetches the selected items from the [official Firebase API](https://github.com/HackerNews/API). Append a page number from 2 to 10, as in `/ask/2`. |
| `/post/{id}`                                           | Story and threaded comments. A comment ID redirects to its parent story with a `#comment-{id}` anchor.                                                                                                                                                                                           |
| `POST /post/{id}/replies`                              | The browser sends the comment IDs already on the page. The Worker returns missing replies as JSON or `204` if there are none.                                                                                                                                                                    |
| `/user/{name}`                                         | Public profile from Firebase.                                                                                                                                                                                                                                                                    |
| `/search`, `/search/suggest`                           | [Algolia HN Search](https://hn.algolia.com/api) supplies a full results page or an HTML fragment for the palette.                                                                                                                                                                                |
| `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest` | The Worker serves metadata directly. The sitemap combines the four feeds with Firebase’s best story IDs.                                                                                                                                                                                         |

## Discussions

The [discussion loader](src/lib/hacker-news/post-loader.ts) gives [HNPWA](https://github.com/davideast/hnpwa-api) up to 60 ms to return readable replies on its own. On a miss or delay, the Worker starts HackerWeb and the Firebase story request in parallel. HNPWA can still win during that lookup. The Worker checks HackerWeb against Firebase, redirects comment IDs and rejects missing or hidden stories. If the Firebase request fails or exceeds 900 ms, the Worker gives the two providers up to 180 ms to supply a readable discussion for background verification.

For slow discussions, the Worker starts a batch of up to four top-level Firebase replies once it has the story and 180 ms have elapsed, or sooner if both bulk providers fail. These reads get 600 ms with no retries. A bulk response can still win the race. A link to Hacker News stays available on partial and unchecked discussions. The initial request never waits for a recursive tree walk.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Worker
    participant H as HNPWA
    participant A as HackerWeb and Firebase
    B->>W: GET /post/{id} on a cache miss
    W->>H: Request discussion
    opt No usable result within 60 ms
        W->>A: Request discussion and story in parallel
        opt Slow or missing discussion
            W->>A: Request up to four ranked replies
        end
    end
    W->>B: HTML with the first usable discussion or story
    opt Partial or unchecked result and JavaScript enabled
        B->>W: POST displayed IDs to /post/{id}/replies
        W->>A: Verify against Firebase and provider trees
        W->>B: Missing replies or 204
    end
```

Verification compares HNPWA and HackerWeb trees with the Firebase story ID, top-level comment IDs and reply count. It rejects duplicates and preserves readable descendants of hidden comments. Feed counts can differ from discussion counts because the reader counts only visible comments and providers refresh at different times.

The loader budgets **50 outbound requests** per load, including retries. During verification, small discussions can race the two providers against a Firebase REST traversal with four reads in flight. If the tree exceeds the remaining REST budget, recovery can use one Firebase WebSocket for up to 500 reads in five seconds. Larger threads rely on provider snapshots. The loader can also recover up to four missing top-level comments directly from Firebase.

The [reply handler](src/routes/replies.ts) returns sanitized articles in parent-first order. The [browser](src/client/replies.ts) appends them under the right parents and updates counts and sibling links. Existing selections, collapsed threads and the reading position survive the update. If Firebase confirms a removal, the reader masks the removed text and keeps visible children. A missing story clears the preview. If verification fails, the original HTML stays readable.

## Caching

[Cache policies](src/lib/cache.ts) set separate lifetimes for the browser and the edge. The [production refresh](src/lib/front-page.ts) runs every two minutes. It saves one Top snapshot and requests up to four of the highest-ranked discussions with comments through the same [tiered renderer cache](https://developers.cloudflare.com/workers/cache/) used for navigation. Other pages fill on demand.

| Response                                      | Fresh at the edge | Extra time while refreshing |
| --------------------------------------------- | ----------------: | --------------------------: |
| New                                           |              20 s |                        40 s |
| Top, first page                               |       Up to 1 min |                       2 min |
| Other feed pages                              |              90 s |                       2 min |
| Search and suggestions                        |             1 min |                        30 s |
| Profiles                                      |             5 min |                       1 min |
| Unverified or lagging discussions             |              90 s |                       2 min |
| Other discussions under 1 day old             |             2 min |                       3 min |
| Other discussions from 1 to under 30 days old |             5 min |                      10 min |
| Other discussions at least 30 days old        |            1 hour |                      1 hour |
| Sitemap                                       |            1 hour |                       1 day |
| Robots file and manifest                      |             1 day |                       1 day |

- **Browser** — Feed and discussion HTML stays fresh for up to 30 seconds. Most can refresh in the background. Search and profiles stay fresh for 15 seconds, suggestions for a minute. [Static asset headers](public/_headers) give hashed files a year and icons at fixed URLs a day.
- **Renderer** — Cloudflare reads `Cloudflare-CDN-Cache-Control` on eligible `200` responses. It can reuse a successful response for five minutes after expiry on an upstream error. Redirects, failures and per-reader reply checks use `no-store`.
- **Workers KV** — The existing `SITEMAP` namespace keeps [sitemap IDs](src/lib/sitemap.ts) and Top under distinct keys. Top expires after four minutes. If KV takes more than 40 ms, a live request races the lookup. Missing or invalid snapshots go straight to the API. A response can outlive the snapshot during revalidation or an outage, and upstream providers also cache their data. The schedule budgets 720 writes per day, leaving room for hourly sitemap updates under the [free account limit](https://developers.cloudflare.com/kv/platform/limits/).

## Project map

| Location                                                                                  | Responsibility                                                      |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [`src/index.ts`](src/index.ts)                                                            | Gateway, renderer, route dispatch, response headers and timing      |
| [`src/routes/`](src/routes/)                                                              | Document handlers, suggestions, replies and metadata                |
| [`src/lib/hacker-news/`](src/lib/hacker-news/) · [`src/lib/search.ts`](src/lib/search.ts) | Provider clients, request budgets, comment trees and search filters |
| [`src/views/`](src/views/) · [`src/styles/`](src/styles/)                                 | HTML layout, story lists, comment markup and responsive styles      |
| [`src/client/`](src/client/)                                                              | Standalone browser modules                                          |
| [`src/assets/`](src/assets/) · [`public/`](public/)                                       | Bundled artwork, public icons and static response headers           |
| [`tests/`](tests/)                                                                        | Bun tests for rendering, caching and provider fallbacks             |

## Deployment

Cloudflare Workers Builds watches all paths and caches Bun dependencies. Leave its separate build command empty. Each deploy script builds its own target.

```mermaid
flowchart LR
    Push[Git push] --> Branch{Branch}
    Branch -->|Other branches| Preview[bun run previews]
    Preview --> Test[Worker preview]
    Branch -->|master| Deploy[bun run deploy]
    Deploy --> Prod[superhn.org]
```

[`vite.config.ts`](vite.config.ts) configures `voidPlugin()`, asset URLs, minification and strict checks. [`void.config.ts`](void.config.ts) owns the Worker, custom domain, version metadata, cache, KV and observability. Commit [`void.lock.json`](void.lock.json) for the existing deployment. Keep generated `.void/`, `.void-wrangler.jsonc` and `.cloudflare/` files local.

- **Preview** — `bun run previews` builds with Cloudflare’s preview flag and runs `cf previews deploy --prebuilt`. [Void’s preview flag](https://void.cloud/reference/cli/deploy#void-deploy-preview) supports static sites and SPAs. This Worker needs a dynamic preview. It has no production domain, schedule or KV binding and uses live providers instead. Use the deployment-specific URL for benchmarks. To check preview types locally, run `CLOUDFLARE_PREVIEW_BUILD=true bun run check`. A preview build also writes preview settings to `void.lock.json`. Run `bun run build` afterward to restore the production lockfile and binding types before committing.
- **Production** — Merging to `master` runs `bun run deploy` (`void deploy --platform cloudflare`). Void builds, stages a Worker version and checks `GET /__void/ready` before switching traffic. The gateway returns the version ID with `no-store`. Verify `/top`, `/sitemap.xml` and the hashed assets separately. A readiness check only verifies the running version.
- **Operations** — Use `bun run void cloudflare status` to check access. For a manual deploy, run `bun run void connect --platform cloudflare` once with access to the existing account. In CI use Cloudflare credentials with Worker, domain and KV access. Inspect the live version with `bun run void project status` before retrying a failed rollout. See [readiness and rollback](https://void.cloud/integrations/cloudflare#readiness-and-rollback).

Cloudflare also blocks Meta WebIndexer, ExaSearchBot, Epochal-Search and BacklinksExtendedBot before they reach the Worker, except on `/robots.txt`. The firewall rule lives in the Cloudflare zone. Keep it aligned with the [crawler directives](src/routes/meta.ts).

## Diagnostics

```sh
curl -sS -D - -o /dev/null https://superhn.org/top
```

Compare `Server-Timing` with `X-HN-Rendered-At`. On a cache hit, `provider` and `render` describe the original cache fill. `delivery` measures the current request’s call to the renderer. In sampled Worker logs, look for `hn.feed_load` for feed selection, `hn.post_selection` for discussion providers and request counts, and `hn.render` for status and render duration.

[Historical loader benchmarks](docs/benchmarks.md) compare provider coverage, latency and Firebase transport costs.

## Attribution and license

Based on [Better HN](https://github.com/pajecawav/better-hn) by [pajecawav](https://github.com/pajecawav). Original copyright retained. The Super HN Wordmark subset contains the letters of the masthead from IBM Plex Serif Bold. It and the original IBM Plex fonts are distributed under the [SIL Open Font License](public/fonts/OFL.txt). [MIT license](LICENSE).
