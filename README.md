# Super HN

![Super HN black-and-white gourd emblem](src/assets/super-hn-social.png)

A small, server-rendered Hacker News reader that runs as a single [Cloudflare Worker](https://developers.cloudflare.com/workers/) at [superhn.org](https://superhn.org). It is a standard [`cf`](https://developers.cloudflare.com/cf/projects/) project built with [Vite+](https://viteplus.dev/) and the Cloudflare Vite plugin, with no web framework.

Top, New, Ask HN, Show HN, and [Second-Chance Pool](https://news.ycombinator.com/pool) feeds; story search; nested comments with native disclosure controls; comment permalinks; user profiles; pure-white light mode, black dark mode, and system serif typography.

Reading styles use 16px body and comment text with 1.65 line spacing, 18px feed titles, 22px discussion titles, ink and muted-gray text, and 32px side padding around a centered column. Comments use compact paragraph gaps and a consistent 12px reply indent. Post cards and reply indentation guides have dotted borders: white in dark mode and dark ink in light mode. The light palette uses pure-white page and card backgrounds (`#FFFFFF`), `#2C2D30` text, and `#595A5D` secondary text; dark mode uses a pure black background, `#F5F3EE` text, and `#A6A5A2` secondary text, with identical spacing and padding.

The top toolbar inverts the theme: pure black with white text, icons, and dotted border in light mode; pure white with black text, icons, and dotted border in dark mode. The logo uses the matching contrast variant. The selected topic is underlined, and hovered or pressed controls gain an inset outline while retaining the toolbar colors.

The header is a sticky rounded toolbar with topic links centered between the logo and the search and GitHub controls. Search uses a magnifying glass with its keyboard shortcut shown alongside from 640px. Cards and toolbar controls share a 12px corner radius. Toolbar controls remain 44px tall; narrower screens use smaller text and artwork to keep the toolbar on one row. Story metadata aligns with the title beside the rank number at every screen size, with the author shown as muted text before points and age. Feed ranks use the primary text color, and dotted dividers meet the card borders. The entire feed footer links to comments, with centered 18px text and a 20px icon, no inset button, and at least a 48px tap target. Comment footers invert with the theme: pure black with white text and icons in light mode, and pure white with black text and icons in dark mode, including hover and pressed states. Discussion header cards omit this footer and separate any included post body with a full-width dotted line. Link interaction and selection highlights use neutral theme colors. Comment anchors clear the sticky toolbar.

Code blocks in posts, comments, and profiles are highlighted on the server with [Prism](https://prismjs.com/) as inset blocks that keep their indentation and scroll sideways instead of wrapping. Hacker News code carries no language, so `src/lib/code.ts` guesses one from the text and falls back to plain, unhighlighted text when unsure; indented quotes of ordinary prose wrap instead of scrolling. `src/styles/prism.css` colors tokens in shades of gray mixed from the theme's text color, with weight and slant for keywords and comments, so highlighting stays monochrome in both color schemes. `src/lib/highlight.ts` imports only the grammars that `src/lib/code.ts` can detect, which keeps the rest of Prism's grammars out of the Worker upload.

The Pool section shows the current [HN RSS Pool feed](https://hnrss.org/pool) on a single page. If that feed is unavailable, the link temporarily redirects to Hacker News’s Second-Chance Pool.

## Search

`/search` searches Hacker News stories through the [Algolia HN Search API](https://hn.algolia.com/api). The page renders on the server from its URL: `q` holds the query, `sort=date` orders by newest instead of relevance, `range` limits results to the past `day`, `week`, `month`, or `year`, and `page` paginates 30 results at a time up to Algolia's 1,000-hit limit. Default values are left out of the URL so equal searches share one cache entry. The query also accepts Algolia's advanced syntax: `author:pg` (or `by:pg`), `story:ID`, `points>N`, `comments>N`, `date>UNIX_TIME`, and quoted phrases. Matched words in titles are underlined.

### Search palette

Search floats above the page you are on. The toolbar's search control, <kbd>⌘K</kbd> (<kbd>Ctrl</kbd>+<kbd>K</kbd> off Apple devices), or <kbd>/</kbd> opens a palette: a modal `<dialog>` that dims the page, with a search field, a time range, and the eight most relevant stories for what you have typed. Arrow keys move through the results and wrap around, Enter opens the highlighted story's discussion, and Enter with nothing highlighted opens every result on `/search`, as does the last row of the list. <kbd>Esc</kbd>, the close button, or a click outside the panel closes it, and reopening it shows the last search again.

`src/views/palette.ts` renders the dialog into every page, and `src/client/palette.js` drives it. The script searches 150ms after the last keystroke, from two characters, and aborts the request it replaces. Results come from `/search/suggest?q=…&range=…`, which answers with an HTML fragment rendered by the same templates as the rest of the site, so the script builds no markup. The fragment is cached like a search page, and browsers keep it for a minute, so retyping a query costs no request. The palette follows the theme: a dotted outline on the card surface, an inverted pill for the selected range, and the selection color behind the highlighted result.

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

- `dev`, `build`, `deploy`, and `previews` run the project's own copy of `cf`: `cf dev`, `cf build`, `cf deploy`, and `cf previews deploy`. `cf` delegates the dev server and the build to Vite+, and writes the build to `.cloudflare/output/`.
- `check` generates the Worker's types into `.cloudflare/types/`, then formats, lints, and type-checks with `vp check`. `format` applies the formatter.
- `test` runs the tests in `test/` inside the Workers runtime through `@cloudflare/vitest-plugin`.

To try a production build without deploying, run `bun run build` and then `bunx vp preview`, or `bun run deploy --prebuilt --dry-run`.

### Deployment

Cloudflare Workers Builds runs one command for each push, and the command builds before it uploads. A push to `master` deploys with `bun run deploy`. A push to any other branch deploys a preview with `bun run previews`.

## Structure

- `cloudflare.config.ts`: the Worker's name, compatibility settings, custom domain, observability, and the Worker cache. It replaces a Wrangler configuration file.
- `vite.config.ts` and `vitest.config.ts`: the Cloudflare Vite plugin, formatter and linter settings, and the test runner.
- `src/index.ts`: the Worker's `fetch` handler. It redirects legacy hosts and non-canonical URLs, times and logs each render, and applies the security and cache policy to every response.
- `src/router.ts` and `src/routes/`: path matching and one handler per page: feeds, discussions, profiles, search and the palette's results, the sitemap, `robots.txt`, and the web manifest. One feed route handles both the first page and pagination. `robots.txt` keeps crawlers off profiles, which are not in the sitemap, and turns AI crawlers away by name.
- `src/views/`: the HTML for the document, header, search palette, stories, comments, and rich text. Views are functions that return markup built with the `html` template tag in `src/lib/template.ts`, which escapes every interpolated value unless it is marked as safe.
- `src/lib/`: route validation, response policies, syntax highlighting, and Hacker News data access. HackerWeb is the fast path; Algolia and bounded official API reconstruction provide fallbacks.
- `src/client/`: the two browser scripts. `palette.js` runs the search palette on every page, and `search.js` searches as you type on `/search`. Each is imported with `?url`, minified by a small plugin in `vite.config.ts`, and served as a content-hashed file under `/assets/` that browsers cache for a year, so neither adds bytes to the HTML.
- `src/assets/` and `src/styles/`: monochrome logo, light/dark favicons and header icons, app icons, README/social artwork, and shared styles. Imported images use content-hashed URLs under `/assets/` and are never inlined as `data:` URLs, which Safari ignores for icons; the ICO favicon has a versioned URL. Text uses system serif fonts, with system monospace fonts for code; no font downloads. The shared stylesheet is small, so it is inlined into each page instead of adding a render-blocking request.
- `public/`: files served as-is by Workers static assets, including the ICO favicons and `apple-touch-icon.png` at the root path iOS looks for, and `_headers`, which sets their cache and security headers.

The Worker cache is enabled in `cloudflare.config.ts`, and each response states its edge lifetime in a `Cloudflare-CDN-Cache-Control` header: feeds and search results for one minute and profiles for 15 minutes, with stale-while-revalidate. Discussion cache lifetimes increase with age. Browsers keep pages for 15 seconds. Responses that declare no lifetime are sent with `no-store`, because the Worker cache would otherwise keep them. Search requests ask Algolia for only the fields the page renders, and for only eight stories when the palette asks; the Worker caches those responses for one minute. Empty bulk comment trees are verified against the official API before being accepted. A separate, data-center-local Cache API store retains successful discussions for up to one hour, used only when providers fail; restored pages are not cached again. Missing/deleted posts clear that fallback. Errors are uncached; upstream outages without a usable fallback return a retryable 503. Static assets use `public/_headers`; `src/index.ts` applies the headers of dynamic responses.

## Navigation transitions

Every navigation is a normal page load. [Cross-document view transitions](https://developer.mozilla.org/en-US/docs/Web/CSS/@view-transition), declared in `src/styles/global.css`, crossfade the main content for 120ms; there is no client-side router. Topic changes, pagination, discussions, profiles, and browser back/forward use the same brief crossfade; these reading views do not imply a left/right spatial order. The header has its own transition name and stays steady while its selected topic updates. Browser-generated group geometry animations are disabled so changes in content height or restored scroll position cannot stretch the page or outlast the fade.

The browser handles history and scroll restoration, same-page comment anchors, and external links. Reduced-motion preferences disable the fade, and browsers without view transition support navigate without one.

Internal links marked `data-prefetch` are prefetched when a press begins, through a [speculation rule](https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API) in the document head. Browsers without support load the page on navigation as usual.

## Attribution and license

Based on [Better HN](https://github.com/pajecawav/better-hn) by [pajecawav](https://github.com/pajecawav). Original copyright retained. [MIT](LICENSE).
