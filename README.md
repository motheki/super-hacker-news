# Super HN

![Super HN black-and-white gourd emblem](src/assets/super-hn-social.png)

Super HN is a server-rendered Hacker News reader at [superhn.org](https://superhn.org). It runs on one [Cloudflare Worker](https://developers.cloudflare.com/workers/) using [vinext](https://vinext.dev/), Vite+ and the [Cloudflare CLI](https://developers.cloudflare.com/cf/projects/).

Browse Top, New, Ask, Show and [Second-Chance Pool](https://news.ycombinator.com/pool). Select a headline to open the story, the author's name to view their profile, or the speech bubble to read the discussion. On smaller screens the topics move below the logo. The header stays visible while scrolling.

The Worker fetches stories, comments and profiles and includes them in the initial HTML. Reading the site requires no JavaScript. Discussions use native disclosure controls, permalinks and links between replies. Reply indentation stops when the column gets narrow. Light and dark themes follow the system setting.

## Reading layout

Each ranked story follows the same scan order in the feed and full search results. The headline gets its own line, followed by the source and author, then points, comments and age. The shared templates in `src/views/story.ts` keep counts, plurals and links consistent with the discussion header. In the search palette each result is a single keyboard option, so its source and author are plain text.

- Headlines wrap at a consistent size. Long domains can shorten on phones so the author stays visible. Text posts link directly to the discussion. Job listings show only the age in the last row and keep the bubble as a link to the Hacker News item.
- The outlined bubble has a 44-pixel target at default text size. Its accessible name includes the count and title so readers navigating by links can distinguish threads. On small phones the last row extends underneath the bubble to fit all three values.
- The interface and prose use [Geist](https://fonts.google.com/specimen/Geist) at weights 400–700. [Geist Mono](https://fonts.google.com/specimen/Geist+Mono) loads on demand for code. The background follows the device theme and is pure black in dark mode. Orange highlights the source, active topic and discussion action in both themes.

Code and indented quotes use regular Geist Mono. The Worker strips common indentation and emits escaped, selectable text. Long lines of code scroll horizontally. Indented prose wraps.

Pool displays the current [Second-Chance Pool](https://news.ycombinator.com/pool) on a single page.

## Search

`/search` searches Hacker News stories through the [Algolia HN Search API](https://hn.algolia.com/api). The page renders on the server from its URL: `q` holds the query, `sort=date` orders by newest instead of relevance, `range` limits results to the past `day`, `week`, `month`, or `year`, and `page` paginates 30 results at a time up to Algolia's 1,000-hit limit. Default values are left out of the URL so equal searches share one cache entry. The query also accepts Algolia's advanced syntax: `author:pg` (or `by:pg`), `story:ID`, `points>N`, `comments>N`, `date>UNIX_TIME`, and quoted phrases. Matched words in titles are underlined.

### Search palette

Search floats above the page you are on. The toolbar's search control, <kbd>⌘K</kbd> (<kbd>Ctrl</kbd>+<kbd>K</kbd> off Apple devices), or <kbd>/</kbd> opens a palette: a modal `<dialog>` that dims the page, with a search field, a time range, and the eight most relevant stories for what you have typed. Arrow keys move through the results and wrap around, Enter opens the highlighted story's discussion, and Enter with nothing highlighted opens every result on `/search`, as does the last row of the list. <kbd>Esc</kbd>, the close button, or a click outside the panel closes it, and reopening it shows the last search again.

`src/views/palette.ts` renders the dialog into every page, and `src/client/palette.js` drives it. The script searches 150ms after the last keystroke, from two characters, and aborts the request it replaces. Results come from `/search/suggest?q=…&range=…`, which answers with an HTML fragment rendered by the same templates as the rest of the site, so the script builds no markup. The fragment is cached like a search page, and browsers keep it for a minute, so retyping a query costs no request. The selected range and highlighted result follow the system theme.

The dialog element itself is the dimmed backdrop, so it fades together with the panel and a press outside the panel lands on it. Devices with a pointer lock page scrolling while it is open; `scrollbar-gutter: stable` keeps the lock from shifting the page. Touch screens leave the page scrollable, because iOS Safari redraws its toolbars whenever scrolling locks, and the palette refuses to pan the page instead. The panel's height follows the visual viewport, so the on-screen keyboard never covers the results. Without JavaScript, or in a browser without modal dialogs, the search control is a plain link to `/search`.

### Search page

The search form works without JavaScript. With JavaScript, `src/client/search.js` searches as you type after a 300ms pause, replacing the history entry so Back leaves search instead of replaying keystrokes. Changing the range or sort adds a history entry. The script fetches the same server-rendered page and swaps in everything below the form, so the input keeps its focus and caret position; Back and Forward between those entries render the same way. Failed requests show an inline retry message. Both search controls stop waiting after 15 seconds. Pages with a query are marked `noindex`, and each canonicalizes to `/search`.

## Development

Use Bun 1.4.5 to install packages and run the scripts, and the Node.js version in `.node-version` to run the tools. The `packageManager` field pins Bun, so Cloudflare Workers Builds installs with the same version from `bun.lock`. `cf` loads `cloudflare.config.ts` with Node.js; it does not run under the Bun runtime. The `vite` override in `package.json` keeps Vite+ in use across dependencies.

```sh
bun install
bun run dev
```

```sh
bun run check
bun run build
bun run deploy
```

- `dev` and `build` use Vite+. The Cloudflare plugin writes Build Output to `.cloudflare/output/`. Development and production use the same vinext route handlers.
- `check` generates Worker and route types, then checks formatting, lint rules and types with `vp check`.

To try a production build without deploying, run `bun run build` and then `bun run start`, or `bunx cf deploy --prebuilt --dry-run`.

### Deployment

Follow the [vinext Workers Builds guide](https://vinext.dev/docs/deploying/cloudflare). Leave the build command empty. A push to `master` runs `bun run deploy` (`vinext-cloudflare deploy`). Other branches use `bun run previews` (`vinext-cloudflare previews deploy`). Each command builds for the appropriate target and uploads with `cf`. Run `bun run deploy --dry-run` to validate the setup.

## Structure

- `cloudflare.config.ts`: the Worker's name, compatibility settings, custom domain, observability, and the Worker cache. It replaces a Wrangler configuration file.
- `vite.config.ts` configures the Cloudflare Vite plugin, formatter and linter.
- `src/index.ts`: the Worker's `fetch` handler. It redirects legacy hosts and non-canonical URLs, times and logs each render, and applies the security and cache policy to every response.
- `src/app/` contains vinext App Router route handlers. They call the server-rendered views and data loaders through `src/routes/` for feeds, discussions, profiles, search and the palette's results, the sitemap, `robots.txt`, and the web manifest. One feed route handles both the first page and pagination. `robots.txt` keeps crawlers off profiles, which are not in the sitemap, and turns AI crawlers away by name.
- `src/views/`: the HTML for the document, header, search palette, stories, comments, and rich text. Views are functions that return markup built with the `html` template tag in `src/lib/template.ts`, which escapes every interpolated value unless it is marked as safe.
- `src/lib/`: route validation, response policies, code formatting, and Hacker News data access. Top, New, Ask, Show and Pool read their first pages directly from Hacker News. Later pages start with HackerWeb. Discussions start with the public HN item page. HNPWA supplies profiles and is one of the discussion fallbacks.
- `src/client/`: the browser scripts. `palette.js` runs the search palette on every page, `search.js` searches as you type on `/search`, and `discussion.js` helps restore the reading position on discussions. `navigation.js` warms the browser cache after a deliberate mouse hover on a feed or discussion link. These scripts are imported with `?url`, minified by a small plugin in `vite.config.ts`, and served as content-hashed files under `/_next/static/` that browsers cache for a year.
- `src/assets/` and `src/styles/`: monochrome logo, light/dark favicons and header icons, README/social artwork, and shared styles. Imported images use content-hashed URLs under `/_next/static/` and are never inlined as `data:` URLs, which Safari ignores for icons; the ICO favicon has a versioned URL. Each page includes the shared CSS inline. `src/views/fonts.ts` uses the vinext Google Fonts runtime loader to emit stylesheet links. [Cloudflare Fonts](https://developers.cloudflare.com/speed/optimization/content/fonts/) rewrites them to inline CSS and same-origin font URLs on `superhn.org`. Local development and pages without the rewrite load from Google Fonts directly.
- `public/`: files served as-is by Workers static assets, including the manifest icons, ICO favicons and `apple-touch-icon.png` at the root path iOS looks for, and `_headers`, which sets their cache and security headers.

## Rendering and freshness

The default Worker entrypoint handles host and HTTPS redirects before calling the cached `Renderer` entrypoint. Cloudflare [shares cache keys across hostnames](https://developers.cloudflare.com/workers/cache/cache-keys/). The gateway sends `/` to the same cache entry as `/top`, saving a redirect. Static assets bypass both entrypoints. A cache miss runs a [vinext route handler](https://vinext.dev/docs/deploying/cloudflare) that returns a complete document. The [vinext caching guide](https://vinext.dev/docs/guides/caching) distinguishes rendered responses from data. A public feed or discussion is identical for all readers at a given URL, so a hit can skip both the route handler and its upstream requests. The app keeps one freshness policy per response. Adding a second cache for the underlying stories could make a newly rendered page stale on arrival.

[Workers Caching](https://developers.cloudflare.com/workers/cache/configuration/) uses `Cloudflare-CDN-Cache-Control` on the finished response. Each refresh reads upstream with `cache: "no-store"` so that another application cache cannot extend the lifetime. Every 20 minutes a [Cron Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/) requests Top, New, Ask and Show through the cached Renderer using the official HN API. It also requests up to five distinct Top discussions with 1–30 replies through the verified API loaders. That limit keeps a complete item-by-item fallback affordable. Scheduled requests skip public HTML because HN rejected automated fetches with HTTP 419. Pool has no official API feed and refreshes on demand. The job warms the region where it runs and logs failures as `hn.refresh`. Other discussions and regions refresh on demand. Open tabs retain the reader’s position and content until navigation or reload. Browsers may reuse documents for 15 seconds and search suggestions for one minute.

| Page                                                     | Fresh at the edge | Extra time during background refresh |
| -------------------------------------------------------- | ----------------: | -----------------------------------: |
| New                                                      |              15 s |                                  5 s |
| Top, first page                                          |              20 s |                                 10 s |
| Ask, Show, Pool, later Top pages, search and suggestions |              60 s |                                 30 s |
| Profiles                                                 |             5 min |                                 60 s |
| Discussions under one day old                            |              30 s |                                 15 s |
| Discussions from one to 30 days old                      |             2 min |                                 60 s |
| Older discussions                                        |            20 min |                                2 min |

The edge can reuse a successful response for up to five minutes after expiration on a server error. Redirects and failures are uncached. A provider outage with no usable fallback returns a retryable 503. These windows bound the site's own caching. Providers can publish delayed data. Feed counts come from the ranked list, while discussion counts reflect readable comments. They can differ when a thread changes or when HN counts hidden replies.

Each first-page feed request reads rank, displayed age, points and comment count together. If Hacker News times out after 800 ms or returns an incomplete page, the Worker tries HackerWeb and then the official API. The official API omits Pool, so it starts [HNRSS](https://hnrss.org/pool) after an 800 ms delay or a missed page. The original Pool request can still succeed while HNRSS loads.

Discussions use the public Hacker News item page for story details, ranking and comment text. The parser checks the story ID, nesting, duplicate IDs, pagination and comment count. A complete page can have fewer readable comments than advertised when moderation markers account for the difference. Empty and removed comments are skipped and their readable replies move to the closest visible ancestor. Text is sanitized before counting, and only link destinations are converted to local permalinks.

If the page is unavailable, incomplete or slower than 500 ms, HNPWA, Algolia and the [official HN API](https://github.com/HackerNews/API) start in parallel. A bulk tree must match the official story ID, have top-level IDs from the official list and match the visible count. If neither qualifies, the Worker can walk the official tree within its request budget. It cancels unused bulk requests and returns a retryable error if a discussion cannot be verified.

To investigate slow requests, compare `hn.feed_load`, `hn.post_selection` and `hn.render` in the sampled Worker logs. On an edge hit, `X-HN-Rendered-At` and the `provider` and `render` Server-Timing values describe the original render. The gateway measures `delivery` for the current Renderer call, including any cache lookup. Measure first visits with a fresh browser cache and repeat visits in the same browser. Look for the first story, comment or profile in the document and compare feed links and counts with Hacker News at the same time.

## Navigation

All comments are in the HTML. The browser can skip layout of offscreen top-level threads until they approach the viewport. When Back or Forward rebuilds a discussion, the discussion script restores the visible comment and its offset because estimated thread heights can change. Native back-forward cache restores and normal comment anchors use the browser's own behavior.

The theme and inline styles precede page metadata. The toolbar reserves space for the platform-specific keyboard shortcut before the palette module loads.

[Cloudflare Speed Brain](https://developers.cloudflare.com/speed/optimization/content/speed-brain/) excludes Worker routes. After a mouse rests for 200 ms on a marked discussion or feed link, the navigation module makes a low-priority request using the normal 15-second browser cache. It skips profiles, external links and browsers reporting data saver. Only one request runs at a time. The browser handles clicks, history and scroll restoration normally.

## Attribution and license

Based on [Better HN](https://github.com/pajecawav/better-hn) by [pajecawav](https://github.com/pajecawav). Original copyright retained. [MIT](LICENSE).
