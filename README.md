# Super HN

![Super HN black-and-white gourd emblem](src/assets/super-hn-social.png)

Super HN is a server-rendered Hacker News reader at [superhn.org](https://superhn.org). It runs on one [Cloudflare Worker](https://developers.cloudflare.com/workers/) using [vinext](https://vinext.dev/), Vite+ and the [Cloudflare CLI](https://developers.cloudflare.com/cf/projects/).

Browse Top, New, Ask, Show and [Second-Chance Pool](https://news.ycombinator.com/pool). Select a headline to open the story, the author's name to view their profile, or the speech bubble to read the discussion. On smaller screens the topics move below the logo and the discussion link sits alongside the story metadata. The header stays visible while scrolling.

The Worker fetches stories, comments and profiles and includes them in the initial HTML. Reading the site requires no JavaScript. Discussions use native disclosure controls, permalinks and links between replies. Reply indentation stops when the column gets narrow. Light and dark themes follow the system setting.

## Typography

[Geist Serif and Geist Mono](https://vercel.com/font) are self-hosted in `public/fonts/`. Geist Serif is the default for the entire interface, including headings, navigation, controls, posts and comments.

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

Use Bun 1.4.5 to install packages and run the scripts, and the Node.js version in `.node-version` to run the tools. The `packageManager` field pins Bun, so Cloudflare Workers Builds installs with the same version from `bun.lock`. `cf` loads `cloudflare.config.ts` with Node.js; it does not run under the Bun runtime. The `vite` and `vitest` overrides that Vite+ needs are in `package.json`.

```sh
bun install
bun run dev
```

```sh
bun run check
bun run test
bun run build
bun run deploy
```

- `dev` and `build` use Vite+. The Cloudflare plugin writes Build Output to `.cloudflare/output/`. Development and production use the same vinext route handlers.
- `check` generates Worker and route types, then checks formatting, lint rules and types with `vp check`.
- `test` builds the Worker and runs `__test__/` in the Workers runtime through `@cloudflare/vitest-plugin`. The request tests exercise the compiled vinext routes.

To try a production build without deploying, run `bun run build` and then `bun run start`, or `bunx cf deploy --prebuilt --dry-run`.

### Deployment

Follow the [vinext Workers Builds guide](https://vinext.dev/docs/deploying/cloudflare). Leave the build command empty. A push to `master` runs `bun run deploy` (`vinext-cloudflare deploy`). Other branches use `bun run previews` (`vinext-cloudflare previews deploy`). Each command builds for the appropriate target and uploads with `cf`. Run `bun run deploy --dry-run` to validate the setup.

## Structure

- `cloudflare.config.ts`: the Worker's name, compatibility settings, custom domain, observability, and the Worker cache. It replaces a Wrangler configuration file.
- `vite.config.ts` and `vitest.config.ts`: the Cloudflare Vite plugin, formatter and linter settings, and the test runner.
- `src/index.ts`: the Worker's `fetch` handler. It redirects legacy hosts and non-canonical URLs, times and logs each render, and applies the security and cache policy to every response.
- `src/app/` contains vinext App Router route handlers. They call the server-rendered views and data loaders through `src/routes/` for feeds, discussions, profiles, search and the palette's results, the sitemap, `robots.txt`, and the web manifest. One feed route handles both the first page and pagination. `robots.txt` keeps crawlers off profiles, which are not in the sitemap, and turns AI crawlers away by name.
- `src/views/`: the HTML for the document, header, search palette, stories, comments, and rich text. Views are functions that return markup built with the `html` template tag in `src/lib/template.ts`, which escapes every interpolated value unless it is marked as safe.
- `src/lib/`: route validation, response policies, code formatting, and Hacker News data access. Top, New, Ask, Show and Pool read their first pages directly from Hacker News. Later pages start with HackerWeb. HNPWA supplies discussions and profiles.
- `src/client/`: the browser scripts. `palette.js` runs the search palette on every page, `search.js` searches as you type on `/search`, and `discussion.js` helps restore the reading position on discussions. Each is imported with `?url`, minified by a small plugin in `vite.config.ts`, and served as a content-hashed file under `/_next/static/` that browsers cache for a year.
- `src/assets/` and `src/styles/`: monochrome logo, light/dark favicons and header icons, README/social artwork, and shared styles. Imported images use content-hashed URLs under `/_next/static/` and are never inlined as `data:` URLs, which Safari ignores for icons; the ICO favicon has a versioned URL. Each page preloads Geist Serif and includes the shared CSS and font declarations inline. The browser loads Geist Mono only when needed.
- `public/`: files served as-is by Workers static assets, including the manifest icons, ICO favicons and `apple-touch-icon.png` at the root path iOS looks for, and `_headers`, which sets their cache and security headers.

## Rendering and freshness

The default Worker entrypoint handles host and HTTPS redirects before calling the cached `Renderer` entrypoint. Cloudflare [shares cache keys across hostnames](https://developers.cloudflare.com/workers/cache/cache-keys/). The gateway sends `/` to the same cache entry as `/top`, saving a redirect. Static assets bypass both entrypoints. A cache miss runs a [vinext route handler](https://vinext.dev/docs/deploying/cloudflare) that returns a complete document. The HTML includes critical styles and a font preload, also advertised via the HTTP Link header for Early Hints.

[Workers Caching](https://developers.cloudflare.com/workers/cache/configuration/) uses `Cloudflare-CDN-Cache-Control` on the finished response. Each refresh reads upstream with `cache: "no-store"` so that another application cache cannot extend the lifetime. No scheduled refresh or KV namespace is needed. Browsers may reuse documents for 15 seconds and search suggestions for one minute.

| Page                                                     | Fresh at the edge | Extra time during background refresh |
| -------------------------------------------------------- | ----------------: | -----------------------------------: |
| New                                                      |              15 s |                                  5 s |
| Top, first page                                          |              20 s |                                 10 s |
| Ask, Show, Pool, later Top pages, search and suggestions |              60 s |                                 30 s |
| Profiles                                                 |             5 min |                                 60 s |
| Discussions under one day old                            |              30 s |                                 15 s |
| Discussions from one to 30 days old                      |             2 min |                                 60 s |
| Older discussions                                        |            1 hour |                               10 min |

The edge can reuse a successful response for up to five minutes after expiration on a server error. Redirects and failures are uncached. A provider outage with no usable fallback returns a retryable 503. These windows bound the site's own caching. Providers can publish delayed data.

Each first-page feed request reads rank, displayed age, points and comment count together. If Hacker News times out after 800 ms or returns an incomplete page, the Worker tries HackerWeb and then the official API. Pool falls back to [HNRSS](https://hnrss.org/pool) because the official API omits this feed.

For discussions, a fast populated response takes one upstream request. If HNPWA misses or takes longer than 500 ms, the Worker starts Algolia and the official root lookup in parallel. Empty trees require verification. The Worker cancels outstanding bulk requests once it selects a result.

To investigate slow requests, compare `hn.feed_load`, `hn.post_selection` and `hn.render` in the sampled Worker logs. Cache hits reuse the original Server-Timing values. Measure first visits with a fresh browser cache and repeat visits in the same browser. Look for the first story, comment or profile in the document and compare feed links and counts with Hacker News at the same time.

## Navigation transitions

Every navigation is a normal page load. [Cross-document view transitions](https://developer.mozilla.org/en-US/docs/Web/CSS/@view-transition), declared in `src/styles/global.css`, crossfade the main content for 120ms; there is no client-side router. Topic changes, pagination, discussions, profiles, and browser back/forward use the same brief crossfade; these reading views do not imply a left/right spatial order. The header has its own transition name and stays steady while its selected topic updates. Browser-generated group geometry animations are disabled so changes in content height or restored scroll position cannot stretch the page or outlast the fade.

All comments are in the HTML. The browser can skip layout of offscreen top-level threads until they approach the viewport. When Back or Forward rebuilds a discussion, the discussion script restores the visible comment and its offset because estimated thread heights can change. Native back-forward cache restores and normal comment anchors use the browser's own behavior. Reduced-motion preferences disable the fade, and browsers without view transition support navigate without one.

Internal links marked `data-prefetch` are prefetched when a press begins, through a [speculation rule](https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API) in the document head. Browsers without support load the page on navigation as usual.

## Attribution and license

Based on [Better HN](https://github.com/pajecawav/better-hn) by [pajecawav](https://github.com/pajecawav). Original copyright retained. [MIT](LICENSE).
