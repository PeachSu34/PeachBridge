# Third-party notices

The root MIT license covers original PeachBridge work only. Vendored files retain their original licenses.

| Upstream and pinned revision | Files copied unchanged | Use |
| --- | --- | --- |
| [Epops](https://github.com/morozhenko-apps/Epops/tree/9d41ce4152e0f20d850d4d425e589909574f256c/src) · [Apache-2.0](vendor/epops/LICENSE) | src/bounded-body.ts, src/reply-context.ts → vendor/epops/ | Bounded reads for requests and verification responses, owner/bridge quote filtering |
| [Dotagram](https://github.com/evansumarosenberg/Dotagram/blob/38f8e3bcb42fcb3d248b6edfcb9fad239f3f4235/lib/events/budget.ts) · [MIT](vendor/dotagram/LICENSE) · Copyright (c) 2026 Evan Suma Rosenberg | lib/events/budget.ts → vendor/dotagram/ | Retry-After parsing, bounded retry and request time budgets |

Installation flows were informed by both upstream guides. This project uses its own Cloudflare Durable Object integration, pairing wizard and private URL access model. It does not include the upstream OAuth services or photo features.
