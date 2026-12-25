# Super HN

![Super HN black-and-white gourd emblem](src/assets/super-hn-social.png)

Super HN is a Hacker News reader at [superhn.org](https://superhn.org). It runs on one [Cloudflare Worker](https://developers.cloudflare.com/workers/) using [vinext](https://vinext.dev/), Vite+ and the [Cloudflare CLI](https://developers.cloudflare.com/cf/projects/).

Browse Top, New, Ask, Show and [Second-Chance Pool](https://news.ycombinator.com/pool). Select a headline to open the story, the author's name to view their profile, or the speech bubble to read the discussion. On smaller screens the topics move below the logo and the discussion link sits alongside the story metadata. The header stays visible while scrolling.

Discussions use native disclosure controls, permalinks and links between replies. Reply indentation stops when the column gets narrow. Light and dark themes follow the system setting.

## Typography

[Geist Serif and Geist Mono](https://vercel.com/font) are self-hosted in `public/fonts/`. Geist Serif is the default for the entire interface, including headings, navigation, controls, posts and comments.

Code and indented quotes use regular Geist Mono. The Worker strips common indentation and emits escaped, selectable text. Long lines of code scroll horizontally. Indented prose wraps.

The Pool section shows the current [HN RSS Pool feed](https://hnrss.org/pool) on a single page. If that feed is unavailable, the link temporarily redirects to Hacker News’s Second-Chance Pool.

## Search

`/search` searches Hacker News stories through the [Algolia HN Search API](https://hn.algolia.com/api). The page renders on the server from its URL: `q` holds the query, `sort=date` orders by newest instead of relevance, `range` limits results to the past `day`, `week`, `month`, or `year`, and `page` paginates 30 results at a time up to Algolia's 1,000-hit limit. Default values are left out of the URL so equal searches share one cache entry. The query also accepts Algolia's advanced syntax: `author:pg` (or `by:pg`), `story:ID`, `points>N`, `comments>N`, `date>UNIX_TIME`, and quoted phrases. Matched words in titles are underlined.

### Search palette

Search floats above the page you are on. The toolbar's search control, <kbd>⌘K</kbd> (<kbd>Ctrl</kbd>+<kbd>K</kbd> off Apple devices), or <kbd>/</kbd> opens a palette: a modal `<dialog>` that dims the page, with a search field, a time range, and the eight most relevant stories for what you have typed. Arrow keys move through the results and wrap around, Enter opens the highlighted story's discussion, and Enter with nothing highlighted opens every result on `/search`, as does the last row of the list. <kbd>Esc</kbd>, the close button, or a click outside the panel closes it, and reopening it shows the last search again.

`src/views/palette.ts` renders the dialog into every page, and `src/client/palette.js` drives it. The script searches 150ms after the last keystroke, from two characters, and aborts the request it replaces. Results come from `/search/suggest?q=…&range=…`, which answers with an HTML fragment rendered by the same templates as the rest of the site, so the script builds no markup. The fragment is cached like a search page, and browsers keep it for a minute, so retyping a query costs no request. The selected range and highlighted result follow the system theme.

The dialog element itself is the dimmed backdrop, so it fades together with the panel and a press outside the panel lands on it. Devices with a pointer lock page scrolling while it is open; `scrollbar-gutter: stable` keeps the lock from shifting the page. Touch screens leave the page scrollable, because iOS Safari redraws its toolbars whenever scrolling locks, and the palette refuses to pan the page instead. The panel's height follows the visual viewport, so the on-screen keyboard never covers the results. Without JavaScript, or in a browser without modal dialogs, the search control is a plain link to `/search`.

### Search page

The search form works without JavaScript. With JavaScript, `src/client/search.js` searches as you type after a 300ms pause, replacing the history entry so Back leaves search instead of replaying keystrokes. Changing the range or sort adds a history entry. The script fetches the same server-rendered page and swaps in everything below the form, so the input keeps its focus and caret position; Back and Forward between those entries render the same way. A failed request falls back to a normal navigation. Pages with a query are marked `noindex`, and each canonicalizes to `/search`.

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

- `dev` and `build` use Vite+. The Cloudflare plugin writes Build Output to `.cloudflare/output/`. Development uses the server routes for profiles and discussions. Run `bun run build` and `bunx vp preview` to exercise the generated reader.
- `check` generates Worker and route types, then checks formatting, lint rules and types with `vp check`.
- `test` builds the Worker and runs `__test__/` in the Workers runtime through `@cloudflare/vitest-plugin`. The request tests exercise the compiled vinext routes.

To try a production build without deploying, run `bun run build` and then `bunx vp preview`, or `bunx cf deploy --prebuilt --dry-run`.

### Deployment

Follow the [vinext Workers Builds guide](https://vinext.dev/docs/deploying/cloudflare). Leave the build command empty. A push to `master` runs `bun run deploy` (`vinext-cloudflare deploy`). Other branches use `bun run previews` (`vinext-cloudflare previews deploy`). Each command builds for the appropriate target and uploads with `cf`. Run `bun run deploy --dry-run` to validate the setup.

## Structure

- `cloudflare.config.ts`: the Worker's name, compatibility settings, custom domain, observability, and the Worker cache. It replaces a Wrangler configuration file.
- `vite.config.ts` and `vitest.config.ts`: the Cloudflare Vite plugin, formatter and linter settings, and the test runner.
- `src/index.ts`: the Worker's `fetch` handler. It redirects legacy hosts and non-canonical URLs, times and logs each render, and applies the security and cache policy to every response.
- `src/app/` contains vinext App Router route handlers. They call the server-rendered views and data loaders through `src/routes/` for feeds, discussions, profiles, search and the palette's results, the sitemap, `robots.txt`, and the web manifest. One feed route handles both the first page and pagination. `robots.txt` keeps crawlers off profiles, which are not in the sitemap, and turns AI crawlers away by name.
- `src/views/`: the HTML for the document, header, search palette, stories, comments, and rich text. Views are functions that return markup built with the `html` template tag in `src/lib/template.ts`, which escapes every interpolated value unless it is marked as safe.
- `src/lib/`: route validation, response policies, code formatting, and Hacker News data access. The front page reads Hacker News directly. Other feeds and discussions start with HackerWeb, with Algolia and the official API available as fallbacks.
- `src/client/`: the browser scripts. `palette.js` runs the search palette on every page, `search.js` searches as you type on `/search`, and `discussion.js` helps restore the reading position on discussions. Each is imported with `?url`, minified by a small plugin in `vite.config.ts`, and served as a content-hashed file under `/_next/static/` that browsers cache for a year.
- `src/assets/` and `src/styles/`: monochrome logo, light/dark favicons and header icons, app icons, README/social artwork, and shared styles. Imported images use content-hashed URLs under `/_next/static/` and are never inlined as `data:` URLs, which Safari ignores for icons; the ICO favicon has a versioned URL. Each page includes the shared CSS and font declarations inline.
- `public/`: files served as-is by Workers static assets, including the ICO favicons and `apple-touch-icon.png` at the root path iOS looks for, and `_headers`, which sets their cache and security headers.

Only the `Renderer` entrypoint uses Workers Caching. This keeps ordinary static asset requests outside the Worker cache, where [even hits count toward request limits](https://developers.cloudflare.com/workers/platform/pricing/). Budget for two requests per dynamic page, including Top, because the default Worker calls the cache-enabled renderer. Each dynamic response states its edge lifetime in a `Cloudflare-CDN-Cache-Control` header. The first Top page stays fresh for 60 seconds with up to 45 more seconds during revalidation. New and search results stay fresh for one minute, later Top pages, Ask and Show for two minutes, Pool for five minutes and profiles for 15 minutes. The edge can serve stale content while revalidating. Discussion cache lifetimes increase with age. Browsers keep pages for 15 seconds. Responses that declare no lifetime are sent with `no-store`, because the Worker cache would otherwise keep them. Search requests ask Algolia for only the fields the page renders, and for only eight stories when the palette asks; the Worker caches those responses for one minute. Errors are uncached. Upstream outages without a usable fallback return a retryable 503. Static assets use `public/_headers`; `src/index.ts` applies the headers of dynamic responses.

On a cache miss or revalidation, the Worker reads the public Hacker News front page in one HTTP request. All 30 stories, ranks, displayed ages, points and discussion counts come from the same response. This runs only when someone visits `/top`. It needs no scheduled Worker invocations or KV operations. A cold request can wait up to 800 ms for Hacker News. If that request fails or the page is incomplete, the Worker tries HackerWeb, which can lag during an outage.

HackerWeb gets its full two-second timeout before the Worker switches to the official API. For discussions, the Worker starts Algolia and official root verification in parallel if HackerWeb misses or takes longer than 900 ms. A populated primary response can still win, and the Worker cancels outstanding requests on selection. Empty trees require official verification. Successful discussions are saved in the background to a data-center-local fallback cache for up to one hour. A missing or deleted post invalidates the snapshot. Restored discussions are never cached again.

Compare `hn.feed_load`, `hn.post_selection`, `hn.post_cache` and `hn.render` in Worker logs to separate upstream waits, background writes and total route time. Check the cache status when reading Server-Timing because a hit carries the original render's timings.

## Static reader

The Vite plugin in `reader-build.ts` builds the shared HTML layout and a client-only JavaScript entry. Cloudflare serves `/user/:name` and `/post/:id` through `public/_redirects` as static files. Only the layout and code ship at build time. The browser requests live JSON from HNPWA or HackerWeb in parallel with the renderer, omitting credentials and the referrer. Those services see the reader's network address and the requested name or ID. A 100 ms mouse hover can start the data request and preload the reader code early unless Data Saver is on. The tab reuses its latest response of each kind for up to 15 seconds. Storage is optional. The renderer validates the data and uses the same escaped templates and HTML sanitizer as the server.

The browser checks empty discussions against the official Firebase item. Missing, mismatched, unverified or slow responses take the server path under `/render/`, which retains official verification, comment redirects and outage recovery. Without scripts, the reader offers a server link that uses the same-origin referrer to recover the path. With referrers disabled, prepend `/render` to the original path. Static documents initially return 200 and generic metadata, so clients that do not run JavaScript get the shell. Invalid IDs are resolved on the server fallback. A cold browser may spend extra time connecting to the provider even when a server-rendered copy was already cached.

## Navigation transitions

Every navigation is a normal page load. [Cross-document view transitions](https://developer.mozilla.org/en-US/docs/Web/CSS/@view-transition), declared in `src/styles/global.css`, crossfade the main content for 120ms; there is no client-side router. Topic changes, pagination, discussions, profiles, and browser back/forward use the same brief crossfade; these reading views do not imply a left/right spatial order. The header has its own transition name and stays steady while its selected topic updates. Browser-generated group geometry animations are disabled so changes in content height or restored scroll position cannot stretch the page or outlast the fade.

The reader renders the entire comment tree together. The browser can skip layout of offscreen top-level threads until they approach the viewport. When Back or Forward rebuilds a discussion, the discussion script restores the visible comment and its offset because estimated thread heights can change. Native back-forward cache restores and normal comment anchors use the browser's own behavior. Reduced-motion preferences disable the fade, and browsers without view transition support navigate without one.

Internal links marked `data-prefetch` are prefetched when a press begins, through a [speculation rule](https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API) in the document head. Browsers without support load the page on navigation as usual.

## Attribution and license

Based on [Better HN](https://github.com/pajecawav/better-hn) by [pajecawav](https://github.com/pajecawav). Original copyright retained. [MIT](LICENSE).
