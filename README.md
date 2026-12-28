# Super HN

![Super HN black-and-white gourd emblem](src/assets/super-hn-social.png)

Super HN is a server-rendered Hacker News reader at [superhn.org](https://superhn.org). It runs on one [Cloudflare Worker](https://developers.cloudflare.com/workers/) using [vinext](https://vinext.dev/), Vite+ and the [Cloudflare CLI](https://developers.cloudflare.com/cf/projects/).

Browse Top, New, Ask and Show. Select a headline to open the story, the author's name to view their profile, or the speech bubble to read the discussion. On smaller screens the topics move below the logo. The header stays visible while scrolling.

The Worker fetches stories, comments and profiles and includes them in the initial HTML. Reading the site requires no JavaScript. Discussions use native disclosure controls, permalinks and links between replies. Reply indentation stops when the column gets narrow. Light and dark themes follow the system setting.

## Reading layout

Each ranked story follows the same scan order in the feed and full search results. The headline gets its own line, followed by the source and author, then points, comments and age. The shared templates in `src/views/story.ts` keep counts, plurals and links consistent with the discussion header. In the search palette each result is a single keyboard option, so its source and author are plain text.

- Headlines wrap at a consistent size. Long domains can shorten on phones so the author stays visible. Text posts link directly to the discussion. Job listings show only the age in the last row and keep the bubble as a link to the Hacker News item.
- The outlined bubble has a 44-pixel target at default text size. Its accessible name includes the count and title so readers navigating by links can distinguish threads. On small phones the last row extends underneath the bubble to fit all three values.
- The interface and prose use [IBM Plex Serif](https://fonts.google.com/specimen/IBM+Plex+Serif) at weights 400, 500, 600 and 700. [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) loads on demand for code. The background follows the device theme and is pure black in dark mode. Orange highlights the source, active topic and discussion action in both themes.

Code and indented quotes use regular IBM Plex Mono. The Worker strips common indentation and emits escaped, selectable text. Long lines of code scroll horizontally. Indented prose wraps.

## Search

`/search` searches Hacker News stories through the [Algolia HN Search API](https://hn.algolia.com/api). The page renders on the server from its URL: `q` holds the query, `sort=date` orders by newest instead of relevance, `range` limits results to the past `day`, `week`, `month`, or `year`, and `page` paginates 30 results at a time up to Algolia's 1,000-hit limit. Default values are left out of the URL so equal searches share one cache entry. The query also accepts Algolia's advanced syntax: `author:pg` (or `by:pg`), `story:ID`, `points>N`, `comments>N`, `date>UNIX_TIME`, and quoted phrases. Matched words in titles are underlined.

### Search palette

Search floats above the page you are on. The toolbar's search control, <kbd>⌘K</kbd> (<kbd>Ctrl</kbd>+<kbd>K</kbd> off Apple devices), or <kbd>/</kbd> opens a palette: a modal `<dialog>` that dims the page, with a search field, a time range, and the eight most relevant stories for what you have typed. Arrow keys move through the results and wrap around, Enter opens the highlighted story's discussion, and Enter with nothing highlighted opens every result on `/search`, as does the last row of the list. <kbd>Esc</kbd>, the close button, or a click outside the panel closes it, and reopening it shows the last search again.

The server-rendered header includes a `Palette` Client Component from `src/client/palette.tsx`. It searches 150ms after the last keystroke, from two characters, and aborts the request it replaces. Results come from `/search/suggest?q=…&range=…`, which answers with an HTML fragment rendered by the same templates as the rest of the site, so story markup stays on the server. The fragment is cached like a search page, and browsers keep it for a minute, so retyping a query costs no request. The selected range and highlighted result follow the system theme.

The dialog element itself is the dimmed backdrop, so it fades together with the panel and a press outside the panel lands on it. Devices with a pointer lock page scrolling while it is open; `scrollbar-gutter: stable` keeps the lock from shifting the page. Touch screens leave the page scrollable, because iOS Safari redraws its toolbars whenever scrolling locks, and the palette refuses to pan the page instead. The panel's height follows the visual viewport, so the on-screen keyboard never covers the results. Without JavaScript, or in a browser without modal dialogs, the search control is a plain link to `/search`.

### Search page

The search form works without JavaScript. With JavaScript, the `SearchForm` Client Component in `src/client/search.tsx` searches as you type after a 300ms pause, replacing the history entry so Back leaves search instead of replaying keystrokes. Changing the range or sort adds a history entry. The page passes server-rendered results to the form as children. As you type, the form fetches the matching document and replaces only the results, preserving focus and the caret. Back and Forward restore the previous controls and results. A network or provider failure leaves the form in place with an inline retry message. Both search controls cancel superseded requests and time out after 15 seconds. Pages with a query are marked `noindex`, and each canonicalizes to `/search`.

## Development

Use Bun 1.4.5 to install packages and run the scripts, and the Node.js version in `.node-version` to run the tools. The `packageManager` field pins Bun, so Cloudflare Workers Builds installs with the same version from `bun.lock`. `cf` loads `cloudflare.config.ts` with Node.js; it does not run under the Bun runtime. The `vite` override in `package.json` keeps Vite+ in use across dependencies.

```sh
bun install
bun run dev
```

```sh
bun run check
bun test
bun run build
bun run deploy
```

- `dev` and `build` use Vite+. The Cloudflare plugin writes Build Output to `.cloudflare/output/`. Development and production use the same Vinext App Router pages and route handlers.
- `check` generates Worker and route types, then checks formatting, lint rules and types with `vp check`.

To try a production build without deploying, run `bun run build` and then `bun run start`, or `bunx cf deploy --prebuilt --dry-run`.

### Deployment

Follow the [vinext Workers Builds guide](https://vinext.dev/docs/deploying/cloudflare). Leave the build command empty. A push to `master` runs `bun run deploy` (`vinext-cloudflare deploy`). Other branches use `bun run previews` (`vinext-cloudflare previews deploy`). Each command builds for the appropriate target and uploads with `cf`. Run `bun run deploy --dry-run` to validate the setup.

## Structure

- `cloudflare.config.ts`: the Worker's name, compatibility settings, custom domain, observability, and the Worker cache. It replaces a Wrangler configuration file.
- `vite.config.ts` configures the Cloudflare Vite plugin, formatter and linter.
- `src/index.ts`: the Worker's `fetch` handler. It redirects legacy hosts and non-canonical URLs, times and logs each render, and applies the security and cache policy to every response.
- `src/app/` contains the shared Server Component layout and async pages for feeds, discussions, profiles and search. The pages validate the request, load data and decide the response policy before streaming the document. Route handlers still serve the suggestion fragment, sitemap, robots file and manifest.
- `src/views/` contains the server-rendered header, metadata, story lists, discussion and profile views. Dense rows and comment trees use the escaping `html` tag in `src/lib/template.ts` so their markup travels as a string in the React payload. Only sanitized prose and trusted templates can supply raw HTML.
- `src/lib/` contains route validation, response policies, code formatting and data access. The data loaders, HTML processing and response helpers are marked `server-only`. Search controls share only URL helpers, types and options from `src/lib/search-params.ts`.
- `src/client/` contains the four `"use client"` entry points. The palette and hover prefetching appear throughout the site. The search form receives the query, range, sort and a slot for server-rendered results. Reading-position restoration mounts only on discussions. Browser APIs run in effects or event handlers.
- `src/assets/` and `src/styles/`: monochrome logo, light/dark favicons and header icons, README/social artwork, and shared styles. Imported images use content-hashed URLs under `/_next/static/` and are never inlined as `data:` URLs, which Safari ignores for icons; the ICO favicon has a versioned URL. The root layout imports the shared stylesheet once. At build time vinext downloads IBM Plex Serif and IBM Plex Mono through the static `next/font/google` imports in `src/views/fonts.ts` and serves the files under `/_next/static/`. The layout preloads only the Latin subset of IBM Plex Serif. Other subsets and IBM Plex Mono load when needed.
- `public/`: files served as-is by Workers static assets, including the manifest icons, ICO favicons and `apple-touch-icon.png` at the root path iOS looks for, and `_headers`, which sets their cache and security headers.

## Rendering and freshness

The default Worker entrypoint handles host and HTTPS redirects before calling the cached `Renderer` entrypoint. Cloudflare [shares cache keys across hostnames](https://developers.cloudflare.com/workers/cache/cache-keys/). The gateway sends `/` to the same cache entry as `/top`, saving a redirect. Static assets bypass both entrypoints. On a cache miss, vinext renders the Server Components. `src/lib/page-response.ts` carries the cache lifetime, provider timing and retry status back to the Worker for that request. React navigation requests (`RSC: 1`) bypass the shared document cache because their payloads vary by router state. The Worker starts independent [server requests in parallel](https://nextjs.org/docs/app/getting-started/fetching-data#parallel-data-fetching) and includes the results in the HTML.

The app follows the [vinext caching guide](https://vinext.dev/docs/guides/caching) and keeps separate policies for data, rendered documents and browsers.

- **Data.** `VINEXT_KV_CACHE` is a [Workers KV binding](https://developers.cloudflare.com/kv/) provisioned by Cloudflare on deployment. In production, vinext's `kvDataAdapter` stores successful [remote cache](https://nextjs.org/docs/app/api-reference/directives/use-cache-remote) results for feed pages, discussions, comment destinations, profiles and sitemap IDs. Each result is eligible for background refresh after 80% of its fresh lifetime and expires at the end of that window. The adapter retains entries for up to an hour for cleanup. Discussion snapshots store sanitized comment segments once and omit the original comment HTML. KV is eventually consistent. The upstream JSON requests use `no-store` to avoid an additional fetch cache. Search queries only use response and browser caching.
- **Documents.** [Workers Caching](https://developers.cloudflare.com/workers/cache/configuration/) reads `Cloudflare-CDN-Cache-Control` on the Renderer response. When KV supplies the data, the Worker subtracts its age from the fresh lifetime below. A regional cache miss cannot reset that clock.
- **Browsers.** `Cache-Control` allows up to 15 seconds for HTML, capped by remaining freshness, and one minute for suggestions. Browsers can reuse discussion and feed HTML while refreshing in the background for up to another 15 seconds, capped by the same remaining freshness. A fresh Top page allows five extra seconds and New allows none. Content-hashed static files are immutable for a year.

The gateway normalizes search parameters before entering the cache. Suggestions vary only by query and range. Active pages refresh on demand as readers visit them. The sitemap stays fresh for up to an hour, and robots.txt and the manifest for a day, in both browsers and Workers Cache. Unversioned icons have a one-day lifetime.

| Page                                               | Fresh at the edge | Extra time during background refresh |
| -------------------------------------------------- | ----------------: | -----------------------------------: |
| New                                                |              15 s |                                  5 s |
| Top, first page                                    |              20 s |                                 10 s |
| Ask, Show, later Top pages, search and suggestions |              60 s |                                 30 s |
| Profiles                                           |             5 min |                                 60 s |
| Quick, older or supplemented discussions           |              15 s |                                  0 s |
| Discussions under one day old                      |              30 s |                                 60 s |
| Discussions from one to 30 days old                |             2 min |                                2 min |
| Older discussions                                  |            20 min |                                5 min |

The edge can reuse a successful response for up to five minutes after expiration on a server error. Redirects and failures are uncached. A provider outage with no usable fallback returns a retryable 503. These windows bound the site's own caching. Providers can publish delayed data. Feed counts come from the ranked list, while discussion counts reflect readable comments. They can differ when a thread changes or when HN counts hidden replies.

[HackerWeb](https://github.com/cheeaun/node-hnapi) supplies each feed page in one request. If it fails, times out or returns invalid data, the Worker slices the corresponding [Firebase ranking](https://github.com/HackerNews/API) and loads the selected stories in parallel. Profiles and the sitemap use Firebase directly.

On an uncached discussion, the Worker gives [HNPWA](https://api.hnpwa.com/) up to 500 ms to return a populated story with the requested ID and readable, sanitized comments. It sends this page immediately and logs `hnpwa-shortcut`. A slow, empty, invalid or failed response starts the verified loader, which reuses the original HNPWA request. The initial and verified results have separate remote cache keys.

After a shortcut, the browser sends the displayed comment IDs once to `POST /post/{id}/replies` at low priority. The server checks the discussion, returns only missing replies as sanitized articles in parent-first order and sends 204 if there are none. The response is never shared between readers. The client appends replies under their parents, updates counts and sibling links, and compensates for changes above the visible comment. Existing comments, text selections and collapsed threads stay in place. This check adds replies without removing earlier ones. With JavaScript disabled or if verification fails, the initial discussion remains readable.

Verification loads HNPWA, Firebase and HackerWeb concurrently. It uses Firebase story details and takes the first tree whose story ID, top-level membership and count agree with Firebase. Explicit `[flagged]` placeholders count toward verification. The displayed total includes only readable comments. The Worker skips dead or deleted comments, preserves readable replies, sanitizes markup and rejects duplicate IDs. Comment permalinks reuse the initial item to follow parent links. Missing items return 404.

Firebase can list new top-level IDs before its count changes. If the selected tree omits up to four IDs and the budget allows it, the Worker gives those items 150 ms to arrive. It checks their parent, merges readable comments in Firebase order and checks the resulting tree for duplicates. This step only adds the new top-level comments. Their children can arrive on the next refresh.

The Worker budgets 50 outbound requests per load, including retries. The three verification requests leave up to 47 Firebase REST reads. When the replies fit, the bulk providers get a 250 ms head start. After that deadline or if both fail validation, the Worker races them against a Firebase walk. It loads up to four replies at once, leaving two [connection slots](https://developers.cloudflare.com/workers/platform/limits/#simultaneous-open-connections) for the bulk providers. Children can start as soon as their parent arrives. The Worker cancels outstanding requests once it selects a result.

HNPWA gets 1.5 seconds and HackerWeb gets eight seconds. If neither Firebase transport can handle the thread, a failed HackerWeb request gets one retry of up to 24 seconds. When a snapshot trails Firebase, the Worker allows the other provider up to 500 ms during initial rendering or two seconds during background verification. It prefers a verified count, then the largest usable tree. Older trees must include every item their provider reports, including hidden items, with at least one readable reply. They are eligible when a REST walk would exceed the budget or runs out of requests. Older and supplemented snapshots use a 15-second lifetime and log `commentsLagging: true` in `hn.post_selection`.

When the initial estimate exceeds the REST budget and no usable snapshot is available, or a background check finds only older snapshots within the socket limit, the Worker loads `firebase/database` on the server and reads replies over a request-specific WebSocket. The connection uses one budget slot. The walk allows 30 outstanding reads, at most 500 replies including hidden items, and five seconds. It validates parent links, orders replies by their ranked IDs and sanitizes content just like REST. The Worker closes the connection and deletes the Firebase app on completion or failure. Look for `firebase-websocket` in `hn.post_selection`. If no source supplies a usable discussion, the Worker returns an uncached 503 with `Retry-After: 60`.

To investigate slow requests, compare `hn.feed_load`, `hn.post_selection` and `hn.render` in the sampled Worker logs. On an edge hit, `X-HN-Rendered-At` and the `provider` and `render` Server-Timing values describe the original render. The gateway measures `delivery` for the current Renderer call, including any cache lookup. Measure first visits with a fresh browser cache and repeat visits in the same browser. Look for the first story, comment or profile in the document and compare feed links and counts with Hacker News at the same time.

### Loading comparison, December 28, 2026

The replay covered 25 revisions from the preceding 72 hours and the reader in place at the start of the window. Revisions with equivalent results are grouped below. Each loader ran three times on the same captured responses for stories 51083345, 51081074, 51084032, 51083908, 51081476 and 51079983. Timings include simulated upstream waits, parsing and discussion markup. They exclude cache hits, browser rendering and document transfer. The replay used six connection slots, a 50-request ceiling and the measured delay for each capture. HTML and individual reply reads had one delay sample each.

| Discussion path                                   | Median successful load | Readable IDs matched | Failed loads |
| ------------------------------------------------- | ---------------------: | -------------------: | -----------: |
| HNPWA first without routine verification          |               36–37 ms |               89.72% |         0/18 |
| HackerWeb reader, server or browser               |         165.5–166.5 ms |               98.03% |         0/18 |
| HN HTML first                                     |           266.5–274 ms |               99.78% |         0/18 |
| API-only scheduled loader, exercised on all sizes |           345–345.5 ms |               75.42% |         4/18 |
| Early KV loaders with unbounded REST fallback     |             140–141 ms |               45.73% |         3/18 |
| HackerWeb with bounded REST and SDK fallback      |               164.5 ms |               98.03% |         0/18 |
| Both providers with Firebase verification         |               143.5 ms |               99.78% |         0/18 |
| Both providers plus missing top-level IDs         |                 141 ms |                 100% |         0/18 |

Coverage counts matching readable Firebase IDs out of 457 per pass. Failed loads contribute zero. The schedule actually targeted threads with at most 30 replies and matched every reference ID on the three eligible threads. The two-provider result includes one additional request per uncached discussion. Small median differences can reflect timer noise. On the busiest story it returned 248 instead of 239 comments and took 214 instead of 166 ms. The 90th percentile across the six threads rose from 436 to 466 ms. Live snapshots can still omit new or nested replies.

On Top, HackerWeb returned 30 stories in a median of 118 ms, with 29 IDs matching the first 30 in Firebase. Checking the ranking and fetching the missing story took 495 ms, and a full Firebase page took 926–927 ms. Historical HTML loads matched all 30 in 239–242 ms, but HN had rejected automated reads. The feed retains its one-request API path with Firebase fallback. A separate cache-policy test checked browser and edge reuse at nine ages from 5 to 290 seconds. On Top, revisits at 16 and 19 seconds can now use the browser copy during refresh without extending the 20-second data lifetime.

### Firebase transport benchmark

On December 28, 2026, a local workerd benchmark alternated REST and Firebase JS SDK 13.5.1 against the live Hacker News API. Each median below covers ten runs per transport, in milliseconds. The SDK opened a fresh WebSocket for each invocation. Both tree walks allowed five concurrent reads. Timings include connection setup and decoding, exclude page rendering and app caches, and depend on upstream caches and network location.

| Official API workload             | REST | Firebase SDK |
| --------------------------------- | ---: | -----------: |
| Story 51083345                    | 50.5 |        192.5 |
| User eayurt                       |   50 |        190.5 |
| Best story IDs                    |   50 |          191 |
| Top feed with 30 stories          |  129 |          311 |
| Story 51081476 and 11 descendants |  213 |          357 |
| Story 51079811 and 26 descendants |  369 |          504 |

For story 51083345, a full REST walk exhausted the 50-request budget in all five trials. The SDK completed all five using one WebSocket per trial and 210 reads, with a median of 2,399 ms. A separate six-run comparison included sanitization. HackerWeb plus the Firebase REST root returned 183 readable comments in a median of 272 ms. With up to 30 reads in flight, the SDK returned 196–197 in 785 ms. That difference favors a checked snapshot first and the SDK for recovery.

### Discussion benchmark

On December 28, 2026, a local comparison timed six live discussions in milliseconds, including parsing and sanitization. Each column has one sample per story. Upstream caches were uncontrolled. The two HackerWeb passes show how much the same URL can vary. Firebase used the previous loader's batches of 30 in Bun, so those timings don't reflect Workers' connection limit. The HTML measurement adds the previous discussion parser's time to the compressed page download. Requests followed [HN's crawl delay](https://news.ycombinator.com/robots.txt). That limit and earlier rejected requests make scraping unsuitable for serving live traffic.

| Story    | Replies | Firebase (requests) | HackerWeb | HackerWeb repeat | HN HTML | Loader before | Loader after |
| -------- | ------: | ------------------: | --------: | ---------------: | ------: | ------------: | -----------: |
| 51081476 |       8 |            385 (11) |       170 |              173 |     259 |           172 |          174 |
| 51079811 |      23 |            377 (26) |       116 |              108 |     223 |           123 |          123 |
| 51080911 |      31 |            371 (40) |     1,022 |              120 |     255 |         1,031 |          853 |
| 51079983 |      60 |            440 (75) |     1,476 |              116 |     245 |         1,481 |        1,127 |
| 51075712 |     103 |           582 (123) |     1,976 |              118 |     370 |         1,981 |        1,981 |
| 51072336 |     204 |           867 (236) |     2,817 |              133 |     347 |         2,823 |        2,821 |

The APIs agreed on readable counts. The HTML for 51079811 had 22 replies when sampled. The last two columns replay the same captured API bodies and individual request delays through the original and revised loaders, without page or data caching. Median time fell from 1,256 to 990 ms. The 31- and 60-reply discussions used 41 and 76 upstream requests respectively, up from two each. The other four stayed at two each. A trial race for 103 replies cost 122 extra reads for a 7% improvement, motivating the 80-reply cutoff. These local results estimate the tradeoff. Use live Worker timings and subrequest counts to evaluate the cutoff after deployment.

## Navigation

The initial comments are in the HTML. The browser can skip layout of offscreen top-level threads until they approach the viewport. When Back or Forward rebuilds a discussion, the discussion script restores the visible comment and its offset because estimated thread heights can change. Native back-forward cache restores and normal comment anchors use the browser's own behavior.

The layout loads theme styles and font declarations in the document head. The toolbar reserves space for the platform-specific keyboard shortcut before the palette module loads.

[Cloudflare Speed Brain](https://developers.cloudflare.com/speed/optimization/content/speed-brain/) excludes Worker routes. After a mouse rests for 200 ms on a marked discussion or feed link, the navigation module makes a low-priority request using the normal 15-second browser cache. It skips profiles, external links and browsers reporting data saver. Only one request runs at a time. The browser handles clicks, history and scroll restoration normally.

## Attribution and license

Based on [Better HN](https://github.com/pajecawav/better-hn) by [pajecawav](https://github.com/pajecawav). Original copyright retained. [MIT](LICENSE).
