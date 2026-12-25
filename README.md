# Super HN

![Super HN black-and-white gourd emblem](src/assets/super-hn-social.png)

Super HN is a client-rendered Hacker News reader at [superhn.org](https://superhn.org). It runs on one [Cloudflare Worker](https://developers.cloudflare.com/workers/) using [vinext](https://vinext.dev/), Vite+ and the [Cloudflare CLI](https://developers.cloudflare.com/cf/projects/).

Browse Top, New, Ask, Show and [Second-Chance Pool](https://news.ycombinator.com/pool). Select a headline to open the story, the author's name to view their profile, or the speech bubble to read the discussion. On smaller screens the topics move below the logo and the discussion link sits alongside the story metadata. The header stays visible while scrolling.

Every page starts with the same HTML shell. JavaScript is required. The browser fetches JSON from the site and renders the page, including loading, missing-content and retry states. There is no server-rendered fallback. Discussions use native disclosure controls, permalinks and links between replies. Reply indentation stops when the column gets narrow. Light and dark themes follow the system setting.

## Typography

[Geist Serif and Geist Mono](https://vercel.com/font) are self-hosted in `public/fonts/`. Geist Serif is the default for the entire interface, including headings, navigation, controls, posts and comments.

Code and indented quotes use regular Geist Mono. The browser strips common indentation and emits escaped, selectable text. Long lines of code scroll horizontally. Indented prose wraps.

The Pool section shows the current [HN RSS Pool feed](https://hnrss.org/pool) on a single page.

## Search

`/search` searches Hacker News stories through the [Algolia HN Search API](https://hn.algolia.com/api). The browser reads search state from the URL. The `q` parameter holds the query, `sort=date` orders by newest instead of relevance, `range` limits results to the past `day`, `week`, `month`, or `year`, and `page` paginates 30 results at a time up to Algolia's 1,000-hit limit. Default values are left out of the URL so equal searches share one cache entry. The query also accepts Algolia's advanced syntax: `author:pg` (or `by:pg`), `story:ID`, `points>N`, `comments>N`, `date>UNIX_TIME`, and quoted phrases. Matched words in titles are underlined.

### Search palette

Search floats above the page you are on. The toolbar's search control, <kbd>⌘K</kbd> (<kbd>Ctrl</kbd>+<kbd>K</kbd> off Apple devices), or <kbd>/</kbd> opens a palette: a modal `<dialog>` that dims the page, with a search field, a time range, and the eight most relevant stories for what you have typed. Arrow keys move through the results and wrap around, Enter opens the highlighted story's discussion, and Enter with nothing highlighted opens every result on `/search`, as does the last row of the list. <kbd>Esc</kbd>, the close button, or a click outside the panel closes it, and reopening it shows the last search again.

`src/views/palette.ts` renders the dialog into every page, and `src/client/palette.js` drives it. The script searches 150ms after the last keystroke, from two characters, and aborts the request it replaces. The browser renders the results from JSON returned by `/api/search/suggest?q=…&range=…`. Browsers can reuse this data for one minute.

The dialog element itself is the dimmed backdrop, so it fades together with the panel and a press outside the panel lands on it. Devices with a pointer lock page scrolling while it is open; `scrollbar-gutter: stable` keeps the lock from shifting the page. Touch screens leave the page scrollable, because iOS Safari redraws its toolbars whenever scrolling locks, and the palette refuses to pan the page instead. The panel's height follows the visual viewport, so the on-screen keyboard never covers the results. In browsers without modal dialogs, the search control is a plain link to `/search`.

### Search page

After a 300ms pause, `src/client/search.js` fetches JSON from `/api/search` and updates results without moving the caret. Typing replaces the current history entry. Changing the range or sort adds a history entry. Back and Forward restore the form and results from the URL. Search URLs with a query are marked `noindex` in the browser and canonicalize to `/search`.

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

## Rendering and data

- Vite builds `index.html` and the browser entry in `src/client/main.js`. The shell includes the stylesheets, icons and a preload for Geist Serif. Discussion, profile and search code load on demand.
- The browser builds the header, search palette and page content using `src/views/`. The template tag in `src/lib/template.ts` escapes interpolated strings. The browser sanitizes Hacker News markup before displaying it.
- The Worker in `src/index.ts` normalizes URLs, applies security headers and serves the same built shell for all reading pages. Malformed page paths get that shell with HTTP 404. A valid path can return the shell with HTTP 200 even if the subsequent data request returns 404. Without JavaScript, visitors see a notice asking them to enable it.
- Vinext App Router handlers in `src/app/api/` return JSON for feeds, discussions, profiles, search and suggestions. A comment lookup returns the parent story ID so the browser can navigate to the comment. Upstream outages return a retryable 503. The manifest, robots file and sitemap keep their own routes.
- `src/lib/hacker-news/` loads data. Top reads the first 30 stories from Hacker News in one request with an 800ms timeout. HackerWeb backs up that feed. For discussions, Algolia and official root verification start if HackerWeb misses or takes longer than 900ms. Empty discussions require official verification.

## Browser caching

The Worker has no KV binding, response cache or discussion snapshot store. Provider requests use `cache: "no-store"`. Responses specify `Cloudflare-CDN-Cache-Control: no-store`. Cacheable responses are private to the browser.

Browsers revalidate the shell, keep JSON for 15 seconds and keep search suggestions for one minute. Errors and redirects use `no-store`. The browser can reuse the manifest and robots file for a day and the sitemap for an hour. The browser can keep hashed files for a year, fonts for 30 days and icons for a day.

`browser-build.ts` packages the shell, scripts, styles and public files into the Worker bundle. Production serves them through `src/lib/browser-file.ts` without a static asset binding. Each file request that leaves the browser invokes the Worker. Only local development uses the Vite asset binding.

## Navigation transitions

Every navigation is a normal page load. [Cross-document view transitions](https://developer.mozilla.org/en-US/docs/Web/CSS/@view-transition), declared in `src/styles/global.css`, crossfade the main content for 120ms; there is no client-side router. Topic changes, pagination, discussions, profiles, and browser back/forward use the same brief crossfade; these reading views do not imply a left/right spatial order. The header has its own transition name and stays steady while its selected topic updates. Browser-generated group geometry animations are disabled so changes in content height or restored scroll position cannot stretch the page or outlast the fade.

The browser renders the entire discussion after receiving the JSON response. The browser can skip layout of offscreen top-level threads until they approach the viewport. When Back or Forward rebuilds a discussion, the discussion script restores the visible comment and its offset because estimated thread heights can change. Native back-forward cache restores and normal comment anchors use the browser's own behavior. Reduced-motion preferences disable the fade, and browsers without view transition support navigate without one.

Internal links marked `data-prefetch` are prefetched when a press begins, through a [speculation rule](https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API) in the document head. Browsers without support load the page on navigation as usual.

## Attribution and license

Based on [Better HN](https://github.com/pajecawav/better-hn) by [pajecawav](https://github.com/pajecawav). Original copyright retained. [MIT](LICENSE).
