# Vite+ and Void performance

[Architecture](../README.md#architecture) · [Earlier loader benchmarks](benchmarks.md)

On December 29, 2026, the new build took **68% less time** and cut the gzipped Worker upload estimate by **71%**. Top’s HTML, CSS and scripts together fell from **14,993 to 12,275 bytes** over Brotli. Preview time to first byte increased on every sampled route. These results support smaller downloads and a faster build. Production latency needs a same-host comparison.

![Build, Worker and reader comparisons](build.svg)

## Where the bytes went

Both versions used [Vite+ and Rolldown](https://viteplus.dev/guide/build). The baseline at [ad1d479](https://github.com/motheki/super-hacker-news/commit/ad1d479deb67eedb1460edbc768bcad548380298) already returned HTML directly for readers. Removing the remaining vinext App Router, React server components and framework manifests reduced the Worker from 107 JS files to three. The large fall in **emitted** browser JS includes files that reader pages never loaded. The shared script row measures the code linked by every reader page.

Bytes below sum individual files. Local compression uses Node zlib gzip level 9 and Brotli quality 11. These figures describe build output. The actual Cloudflare encodings appear separately below.

| Output                        |           Raw bytes |              Gzip |            Brotli | Brotli change |
| ----------------------------- | ------------------: | ----------------: | ----------------: | ------------: |
| Worker JS                     | 1,593,519 → 423,479 | 524,252 → 146,206 | 443,630 → 128,820 |        −71.0% |
| All emitted client JS         |    508,284 → 10,053 |   155,991 → 4,404 |   135,282 → 3,761 |        −97.2% |
| Reader scripts across routes  |     18,764 → 10,053 |     7,322 → 4,404 |     6,061 → 3,761 |        −37.9% |
| Shared navigation and palette |       9,650 → 4,158 |     3,728 → 1,830 |     3,081 → 1,580 |        −48.7% |
| Search enhancement            |       5,873 → 2,657 |     2,172 → 1,157 |       1,781 → 980 |        −45.0% |
| Discussion enhancement        |       3,241 → 3,238 |     1,422 → 1,417 |     1,199 → 1,201 |         +0.2% |
| CSS                           |     13,824 → 21,185 |     3,900 → 4,865 |     3,427 → 4,323 |        +26.1% |
| Top JS and CSS                |     23,474 → 25,343 |     7,628 → 6,695 |     6,508 → 5,903 |         −9.3% |
| Discussion JS and CSS         |     26,715 → 28,581 |     9,050 → 8,112 |     7,707 → 7,104 |         −7.8% |
| Search JS and CSS             |     29,347 → 28,000 |     9,800 → 7,852 |     8,289 → 6,883 |        −17.0% |

- **Browser code.** The shared entry combines navigation and the palette. The discussion and search entries load only on their respective pages. Vite’s `?worker&url` bundles each entry and its imports as a self-contained script, which the page loads with a module script tag. This avoids serving raw source through `?url`. The scripts run in the document.
- **Styles and fonts.** Moving repeated font rules from HTML to the cached stylesheet makes CSS larger. All 26 IBM Plex WOFF2 subsets total 215,700 bytes on both sides. The four Latin serif preloads total 60,960 bytes. A trial with Fontsource 6 added 20,892 preload bytes, so the build uses the original licensed files. Fonts are already compressed. The Top total excludes fonts, icons, headers and protocol overhead. With the four preloads it falls from 75,953 to 73,235 bytes.
- **Inlining.** [Vite build settings](https://vite.dev/config/build-options) keep real URLs for icons, fonts and scripts. Readers can cache these immutable files independently for a year. The standalone retry and error documents inline only their small stylesheet so they can render without the asset service.
- **Worker.** The [Rolldown report](https://rolldown.rs/in-depth/build-report) identified the database SDK as the largest package. The 153,679-byte realtime chunk stays behind a dynamic import on the recovery path. The sanitizer needs its parser dependencies. Two transitive consumers pin different major versions of `entities`, so forcing one version would require separate compatibility testing. The sanitizer and provider fallbacks stay in place.
- **Edge.** Cloudflare serves static files first and negotiates [Brotli or gzip](https://developers.cloudflare.com/speed/optimization/content/compression/). There is no Worker compression pass or parallel set of precompressed assets. Only [the inner renderer](https://developers.cloudflare.com/workers/cache/configuration/#per-entrypoint-caching) caches documents. Keeping host checks and readiness outside it prevents cache hits from bypassing redirects or reporting a previous version. The upstream services are distributed, so the Worker retains default placement.

## Toolchain and local Worker

![Development timing, including two hot update runs](development.svg)

Apple M1 Pro, macOS arm64, Node 26.15.1 and Bun 1.4.5. The baseline used Vite+ 1.11.0, Vite 8.4.4 and Rolldown 1.5.0. The candidate used 1.12.0, 8.4.5 and 1.5.1 respectively. Dependency caches stayed warm. These measurements combine the architecture and version changes.

| Measure                                   |           Before |             Void |          Change |
| ----------------------------------------- | ---------------: | ---------------: | --------------: |
| Production build, median of five          |         1,853 ms |           594 ms |          −67.9% |
| Worker gzip, Cloudflare CLI               |        495,620 B |        145,709 B |          −70.6% |
| Local startup active time, median of five |         27.73 ms |         27.23 ms |           −1.8% |
| Warm dev startup, two batches of five     | 1,299 / 1,321 ms | 1,081 / 1,123 ms | −16.8% / −15.0% |
| Worker hot edit, two batches of five      |      88 / 187 ms |     113 / 160 ms | +27.7% / −14.1% |

Timed builds after one warm-up took 1,946, 1,883, 1,853, 1,836 and 1,816 ms before, then 623, 600, 594, 587 and 583 ms after. Cloudflare CLI compresses the Worker as a bundle, so its totals differ from per-file sums. Local CPU samples overlap. They cannot predict production cold starts.

Dev measurements were taken during the port, before the last font change. The first launches took 3,759 → 1,648 ms and 4,071 → 1,590 ms. Each run alternated startup order and timed through the first expected 404 document at `/invalid-path`. Hot edits changed the 404 title in a disposable copy and polled every 5 ms for the updated HTML. All 20 edits propagated. The direction varied between batches. This measures Worker reloads and excludes browser paint. The Vite client is present only in development.

## Cloudflare samples

![End-to-end time to first byte by route](edge.svg)

The comparison started at 08:32 UTC from one client through Dallas. It paired production `superhn.org` with [preview 5b269959](https://5b269959-super-hn.trevor-opiyo.workers.dev/top). Each route used a new curl process per request, four Brotli requests followed by gzip and identity. Brotli sizes are the median of four responses. TTFB and the `Server-Timing` delivery value are medians of the three repeat requests, all cache hits. Each number is baseline → preview.

| Route                      |    Identity bytes |        Gzip bytes |        Brotli bytes |       TTFB ms | Delivery ms |
| -------------------------- | ----------------: | ----------------: | ------------------: | ------------: | ----------: |
| `/top`                     |   46,752 → 34,661 |     7,229 → 5,477 |       7,253 → 5,448 | 175.1 → 178.9 |       3 → 3 |
| `/post/51083345`           | 938,808 → 926,705 | 207,362 → 205,478 | 205,838 → 204,306.5 | 221.8 → 299.6 |       4 → 3 |
| `/search?q=sqlite`         |   48,594 → 36,491 |     7,534 → 5,794 |       7,524 → 5,735 | 156.9 → 200.2 |       3 → 4 |
| `/user/pg`                 |    18,764 → 6,673 |     4,009 → 2,277 |       4,038 → 2,238 | 170.8 → 265.7 |       4 → 4 |
| `/search/suggest?q=sqlite` |     4,065 → 4,065 |         890 → 890 |           896 → 896 | 176.6 → 199.1 |       3 → 3 |
| `/manifest.webmanifest`    |         379 → 379 |         270 → 250 |         239.5 → 232 | 190.9 → 200.3 |       4 → 3 |

All 66 baseline and 60 candidate requests including linked JS and CSS returned 200 in this run. For Top, the old CSS and two scripts contributed 4,026 + 675 + 3,039 Brotli bytes. The new CSS and shared script contributed 5,019 + 1,808. The profile had the largest relative HTML saving because its content is short.

The preview used a different hostname and TLS connection. Three hits are a small sample. Delivery stayed within 3–4 ms at the median, and TTFB includes connection setup. Content and upstream times can also change. Earlier exploratory runs saw a 503 on production search and another on preview suggestions. A moving preview briefly returned mixed asset versions during an update, so the final run used one deployment URL. Check every linked asset again after rollout.

## Reproduce

1. In separate disposable copies, install each revision with `bun install --frozen-lockfile`. Run `NODE_ENV=production node_modules/.bin/vp build` once to warm caches, then five times, clearing only generated build outputs (`.cloudflare/output`, `dist` and the legacy `.next` directory) before each run. Time the entire process.
2. Run `bun run analyze` on the migrated project. Start with `node_modules/.rolldown/report/.cloudflare/output/v1/workers/default/bundle/entry.md`. Inspect package sizes before minification, chunk boundaries and plugin timings. Reporting is opt-in and excluded from timings. The regular build uses Oxc minification, Lightning CSS and Vite’s default browser targets.
3. Inspect `.cloudflare/output/v1/workers/default/{bundle,assets}` and exclude source maps. Sum raw file lengths and independently compressed lengths. Use `cf workers check --prebuilt --outfile /tmp/worker.cpuprofile` with cf 1.4.0 for startup and aggregate gzip. Alternate the two builds after discarding one warm-up each.
4. Set `origin` to the deployment URL, then repeat the sample below for each route and its linked CSS and scripts. Keep the raw response encoding. Record status, cache state, content encoding and timing headers. Repeat on the production hostname after a rollout before attributing a latency change to the code.

```sh
for encoding in br br br br gzip identity; do
  curl -q -sS --max-time 20 -H "Accept-Encoding: $encoding" -D - -o /dev/null \
    -w '%{http_code} %{size_download} %{time_starttransfer}\n' "$origin/top"
done
```
