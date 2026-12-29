# Super HN performance benchmarks

[Architecture overview](../README.md#architecture) · [Vite+ and Void measurements](performance.md)

These measurements from December 28, 2026 compare earlier versions of the feed and discussion loaders. They explain the choice of providers and request limits. See [Diagnostics](../README.md#diagnostics) to measure current production requests.

## Loading comparison, December 28, 2026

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

## Firebase transport benchmark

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

## Discussion benchmark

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
