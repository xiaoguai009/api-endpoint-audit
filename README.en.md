# api-endpoint-audit

**A local-first health checker for AI API relays and model endpoints.** Run one check for connectivity, streaming stability, token accounting, and prompt-cache hits, then generate a shareable report.

[简体中文](README.md) | English

`MIT` · `Node.js >= 20` · `React 18` · `TypeScript 5` · `Vite 6` · `Tailwind CSS 3` · No telemetry

<p align="center">
  <img src="docs/screenshots/home-light.png" alt="api-endpoint-audit home page with the health-check form" width="880" />
</p>

<p align="center">
  <img src="docs/screenshots/report-light.png" alt="api-endpoint-audit report with score, metrics, checks, and stream timeline" width="880" />
</p>

> Screenshots were produced by running against the local mock endpoint (`127.0.0.1:8787`), not a real relay. Dark theme: [report-dark.png](docs/screenshots/report-dark.png); shareable PNG: [poster.png](docs/screenshots/poster.png); mobile: [mobile-home.png](docs/screenshots/mobile-home.png) and [mobile-report.png](docs/screenshots/mobile-report.png).
>
> Demo GIF placeholder: record a 10–15 second flow (fill the form → live probe → report), save it as `docs/screenshots/demo.gif`, and replace this note.

## Why it exists

Problems with a relay or model endpoint rarely look like “nothing connects”. More often, requests succeed but something is off. This tool separates observable signals from a single run and scores each one instead of stopping at HTTP 200:

| Pain point | Observable signal | What this tool reports |
|---|---|---|
| Suspected model substitution or a weaker model behind the alias | The returned `model` field | Compares it with the requested model. A different model family is a risk; a dated snapshot or routing prefix alone is a warning. |
| Streams look fine but stop midway | SSE terminal events and chunk arrival times | Closing or timing out before the protocol terminal signal is an interrupted stream with zero credit. Chunks arriving together trigger a “suspected whole-response buffering” warning. |
| Slow first token, inflated TPS, or stalling output | TTFT, total time, output tokens | Reports TTFT, total time, and TPS separately. When usage is missing, TPS is explicitly marked as estimated from visible text. |
| Opaque token accounting or inflated input tokens | `usage` input/output fields vs the request text | Estimates input tokens from the prompt; flags suspiciously high prompt counts or inconsistent usage totals. |
| “Prompt caching supported” but no savings | Cache-read counters on a second identical long-prefix request | Distinguishes a cache hit, explicit zero cache reads, and missing cache counters. |
| Configuration failures with unclear causes | HTTP status, content type, and error body | Actionable diagnosis for 401/404/429/502/503/522, timeouts, CORS/network failures, and HTML error pages. |

> A single probe only describes this request's routing, timing, and accounting. A matching model name does not prove that model capability is unchanged, and token estimates are heuristics. For cost-sensitive workloads, repeat at different times and compare against the official endpoint.

## Features

- **Endpoint input**: Base URL, API key, and model name. Only `http://` / `https://`; embedded credentials and query parameters are rejected.
- **URL normalization**: Automatically appends a missing `/v1` with a visible hint. Full `/chat/completions`, `/responses`, or `/messages` URLs are also accepted and infer the protocol.
- **Three protocols**: OpenAI Chat Completions, OpenAI Responses, and Anthropic Messages. Auto mode infers a protocol from the URL/model name and only falls back on 404 / 405 / 501 or an HTML page.
- **Connectivity and error diagnosis**: HTTP status, SSE/JSON/HTML response type, redacted provider messages, response excerpts, and troubleshooting hints.
- **Streaming and timing**: Real streaming requests with TTFT, total time, TPS, content chunks, largest inter-chunk gap, finish reason, cumulative character timeline, and buffering detection.
- **Model consistency**: Requested model vs the returned `model` field, with exact match, snapshot/alias warning, missing field, and mismatch categories.
- **Usage and token integrity**: Normalizes input, output, cache-read, cache-write, and reasoning tokens across protocols; detects likely input inflation and inconsistent totals.
- **Cache re-probe**: Enabled by default. The main request carries a fixed long prefix estimated at ~6.1K tokens, followed by one identical non-streaming request. Anthropic uses `cache_control: {"type":"ephemeral"}` on the prefix; OpenAI-compatible endpoints use automatic prefix caching.
- **Scoring and status lights**: Seven checks worth 100 points, with `pass`, `warn`, or `risk` status and per-check explanations.
- **Reports and sharing**: Responsive result page in light/dark themes, JSON export, 1080px PNG poster, and copyable share text.
- **Bilingual UI**: Chinese-first interface with a one-click English toggle; reports, share text, and posters follow the selected locale.
- **Local-first**: Static front end with no backend, account, telemetry, third-party fonts, or analytics. An optional CLI covers CI use and CORS-restricted endpoints.
- **Optional demo/sponsor nodes**: Driven by `config/sponsors.json`; nothing is advertised unless configured.

## Quick start

Requirements: Node.js >= 20 (verified with 24.22.3) and npm >= 10 (verified with 10.9.8).

### Local development

```bash
npm install && npm run dev
```

Open <http://127.0.0.1:5173>. The landing page is the audit form itself. Other commands:

```bash
npm run build     # type-check + production build to dist/
npm run preview   # serve the production build at http://127.0.0.1:4173
npm test          # run the Vitest suite
```

### Docker

The repository includes a multi-stage [Dockerfile](Dockerfile), an nginx configuration, and security headers. The runtime stage serves the static site on port 80:

```bash
docker build -t api-endpoint-audit:0.1.0 .
docker run --rm -p 8080:80 api-endpoint-audit:0.1.0
```

Open <http://localhost:8080>. To bake optional demo nodes into the image, create and fill `config/sponsors.json` locally before `docker build`; that file is never committed.

### CLI (optional; CI and CORS-restricted environments)

The CLI shares the same probe, scoring, and redaction core as the web UI and is not subject to browser CORS. Prefer an environment variable over `--key` so the secret does not enter shell history:

```bash
# Linux / macOS
export API_ENDPOINT_AUDIT_KEY="sk-..."
npm run audit -- --url https://relay.example.com --model gpt-4o-mini --lang en --out report.json

# Windows PowerShell
$env:API_ENDPOINT_AUDIT_KEY = "sk-..."
npm run audit -- --url https://relay.example.com --model gpt-4o-mini --lang en --out report.json
```

| Option | Description |
|---|---|
| `--url <URL>` | Required; a missing `/v1` is appended automatically |
| `--model <name>` | Required model ID |
| `--key <key>` / env `API_ENDPOINT_AUDIT_KEY` | API key; the environment variable is recommended |
| `--protocol auto\|openai-chat\|openai-responses\|anthropic` | Default `auto` |
| `--no-cache` | Disable the cache re-probe |
| `--max-tokens <n>` | Max output tokens, 16–4096, default 192 |
| `--timeout <seconds>` | Per-request timeout, 3–300 seconds, default 45 |
| `--lang zh\|en` | Report language, default `zh` |
| `--json` | Print the full JSON report to stdout (no API key) |
| `--out <file>` | Write the JSON report to a file |

Exit codes: `0` pass, `1` warn, `2` risk, `3` input/runtime error. The repository ships a local mock relay for development:

```bash
node scripts/mock-endpoint.mjs   # http://127.0.0.1:8787/v1, POST /chat/completions
```

## Supported protocols

After normalization the Base URL includes `/v1`; the actual probe URL is `<Base URL><path>`.

| Protocol | Request path | Auth headers | Streaming read and completion rule | Usage / cache fields |
|---|---|---|---|---|
| OpenAI Chat Completions | `POST /chat/completions` | `Authorization: Bearer <key>` | Sends `stream:true` and `stream_options.include_usage:true`; reads `choices[0].delta.content`. A clean close after `[DONE]`, or after a non-empty `finish_reason`, counts as complete. | `usage.prompt_tokens`, `completion_tokens`, `total_tokens`, `prompt_tokens_details.cached_tokens`; also recognizes `prompt_cache_hit_tokens`, `cached_tokens`, and similar aliases |
| OpenAI Responses | `POST /responses` | `Authorization: Bearer <key>` | Sends `instructions`, `input`, and `stream:true`; reads `response.output_text.delta`. Terminal events are `response.completed` / `response.incomplete`; `response.failed` and `error` are upstream failures. | `response.usage.input_tokens`, `output_tokens`, `total_tokens`, `input_tokens_details.cached_tokens` |
| Anthropic Messages | `POST /messages` | `x-api-key: <key>`, `anthropic-version: 2023-06-01`, `anthropic-dangerous-direct-browser-access: true` | Reads `message_start`, `content_block_delta` (`text_delta`), `message_delta`; completes on `message_stop`. | `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`; the report treats cache reads/writes as part of total input for a consistent denominator |

For OpenAI Chat, models starting with `o1`–`o4` or `gpt-5` use `max_completion_tokens`; other models use `max_tokens`.

### Auto detection and fallback

1. A complete endpoint path in the pasted URL wins when inferring the protocol.
2. Otherwise, a model name or host containing `claude` / `anthropic` prefers Anthropic Messages; everything else prefers OpenAI Chat Completions.
3. In Auto mode, HTTP 404 / 405 / 501 or a 200 HTML page triggers the next candidate protocol.
4. 401, 403, 429, 5xx, network failures, timeouts, and mid-stream interruptions never trigger cross-protocol retries, avoiding duplicate charges. The `attempts` array is kept in the report.

## Scoring and methodology

A default audit sends **two requests**: one streaming main request and one non-streaming cache re-probe (disable under Advanced options). With the cache probe enabled, both carry a fixed reference prefix estimated locally at ~6,079 tokens / 24,312 characters; total input including the user prompt is estimated at ~6,177 tokens. Actual token counts depend on the provider tokenizer. A full audit is therefore on the order of ~12K input tokens plus small outputs; `--no-cache` reduces the run to a single short request.

| Check | Weight | Pass criteria and main tiers |
|---|---:|---|
| Connectivity & HTTP | 25 | HTTP 2xx and a parseable body: 25; otherwise 0 with an actionable diagnosis |
| Time to first token | 15 | Streaming: TTFT ≤ 1.5 s gives 15 (fast), ≤ 3 s gives 11 (good), ≤ 6 s gives 7 (slow, warn), > 6 s gives 3 (warn). Non-streaming or suspected whole-response buffering: total ≤ 3 s gives 10, ≤ 8 s gives 6, > 8 s gives 2; buffering forces a warning |
| Stream integrity | 15 | Complete SSE with normally arriving chunks: 15; complete but likely buffered: 10 (warn); endpoint ignores `stream:true` and returns JSON: 6 (warn); closes/times out before the terminal signal: 0 (risk) |
| Model consistency | 15 | Exact match: 15; only dated snapshot or routing prefix differs: 10 (warn); missing `model`: 6 (warn); different model family: 0 (risk) |
| Usage coverage | 10 | Both input and output tokens available: 10; incomplete or missing usage: 4 (warn); if the stream omits usage but the re-probe returns it, the check passes with the source noted |
| Token integrity | 10 | No anomaly: 10; inconsistent totals or output far above visible text: 5 (warn); zero input, significant input inflation, or visible output with zero output tokens: 0 (risk) |
| Prompt cache | 10 | Cache reads > 0 in either request: 10; cache counter present but reads are 0: 3 (warn); no cache counter: 4 (warn); re-probe failed: 0 (warn); disabled or main request failed: not scored |

Total = `round(earned points / scored weight × 100)`. The default scored weight is 100; skipped checks are excluded from the denominator.

- **Pass**: request succeeded, no risks, no warnings, and score ≥ 85.
- **Warning**: request succeeded, no risks, but warnings exist or score < 85.
- **Risk**: request failed, any risk exists, or score < 60.

### Key formulas

- **TTFT (ms)**: from just before `fetch` to the first non-whitespace visible text chunk. Non-streaming JSON has no TTFT.
- **Total time (ms)**: main request from start to stream end or full body read. The cache re-probe is timed separately and excluded from the main total.
- **TPS**: provider output tokens ÷ time after first token (requires ≥ 50 ms post-TTFT generation and no buffering suspicion); otherwise output tokens ÷ total time. If the provider omits output tokens, they are estimated as `ASCII chars / 4 + non-ASCII chars × 1.1` and marked `≈` with `tpsEstimated: true`.
- **Cache hit rate**: cache-read tokens ÷ total input tokens. OpenAI's `prompt_tokens` already includes cached reads; Anthropic's `input_tokens` excludes cache reads/writes, so the report adds `cache_read_input_tokens` and `cache_creation_input_tokens` to total input.
- **Token estimate**: `ASCII chars / 4 + non-ASCII chars × 1.1`, plus ~24 tokens of message overhead. `prompt_tokens > 2 × estimate + 180` is flagged as possible input inflation. This is a heuristic, not a replacement for provider billing records.
- **Interrupted stream**: after an SSE response begins, the connection closes, resets, or times out before the protocol's terminal signal. Partial output, first-token timing, and chunk count are preserved for triage.

## Security and privacy

- **Memory by default**: The API key lives in page memory only and is cleared on refresh/close. It is never written to `localStorage`, cookies, IndexedDB, or front-end logs.
- **Optional tab-session storage**: Only when the user checks “Remember for this tab session” is the key stored in `sessionStorage` under `api-endpoint-audit:session-key` (cleared when the tab closes). A Clear button removes it immediately. `localStorage` only holds the non-sensitive `theme` and `locale` preferences.
- **No key in outputs**: JSON reports, PNG posters, copied share text, and visible UI never contain the API key. Error messages and response excerpts are redacted for the active key and common credential shapes (`sk-`, `Bearer`, `x-api-key`, etc.).
- **Direct requests**: The browser calls the user-supplied Base URL directly. There is no project server, telemetry, analytics, advertising, or third-party font request; fonts are bundled via `@fontsource-variable`.
- **CORS**: Some relays do not allow browser cross-origin calls. The browser then reports a network error (indistinguishable from DNS/connect failure); use the bundled local CLI to retry outside browser CORS.
- **Restricted input URLs**: URLs containing credentials, query parameters, or `#` fragments are rejected so secrets such as `?key=...` never enter previews or reports. Put keys in the API Key field.
- **Report visibility**: Reports include endpoint host/path, model name, HTTP status, timing metrics, usage, a redacted response excerpt, and request ID if present. Review these before sharing publicly.
- **Owner configuration**: `config/sponsors.json` is an optional public configuration. Never put API keys, private tokens, or internal-only addresses in it; the file is gitignored.
- **Dependencies and build**: No remote scripts are loaded at runtime, and production builds contain no analytics.

## Error diagnosis

| Status / symptom | Likely cause | What to do |
|---|---|---|
| **401 Unauthorized** | Invalid/expired/incomplete key, wrong auth scheme for the protocol, or key/base mismatch | Check the key for stray spaces. OpenAI protocols use `Authorization: Bearer`; Anthropic uses `x-api-key`. Confirm the key belongs to this Base URL. |
| **404 Not Found** | Missing `/v1`, wrong protocol path (for example an Anthropic model on `/chat/completions`), or model not visible to this key | Check the previewed probe URL, try Auto detect or another protocol, and verify the model ID and version suffix. |
| **429 Too Many Requests** | RPM/TPM/concurrency limits, exhausted balance or quota, or upstream channel throttling | Check balance and limits, wait for the limit window to reset, and avoid rapid clicks. Read the provider message. |
| **502 Bad Gateway** | Relay could not get a valid upstream response, failed channel, or misconfiguration; often an HTML gateway page | Retry later and check reproducibility; inspect relay channel/upstream health and error logs; compare another node. |
| **503 Service Unavailable** | Upstream overload, no available channel, model maintenance, or gateway rejection | Check relay status and channel availability; retry later. Persistent 503 is usually not local misconfiguration. |
| **522 Connection Timed Out** | Cloudflare edge cannot reach the origin within its timeout; origin offline, firewall drops, or relay node failure | Check DNS, origin/node status, firewall, and security groups. This is usually unrelated to the API key. |
| **403 Forbidden** | Key lacks model permission, IP/origin allowlist, plan restriction, or risk-control block | Check permissions, allowlists, and plan; read the response message; try another model or origin. |
| **400 Bad Request** | Protocol mismatch, wrong model, unsupported parameter, or cache prefix/length limits | Read the provider message, try another protocol or disable the cache probe, and confirm max output tokens. |
| **500 / 504** | Internal server failure or upstream timeout | Inspect the excerpt and relay logs, retry later. Most 5xx errors relate to the upstream or gateway. |
| **Network error / Failed to fetch** | DNS/TLS/certificate failure, server offline, or browser CORS | Verify the address locally. If the browser console mentions CORS, retry with the local CLI. |
| **Timeout** | Model queueing, long reasoning, gateway holding the stream, or unreachable network | Raise the timeout under Advanced options (for example 90 s), try a lighter model, or check whether the relay stalls before the first token. |
| **HTML body instead of API JSON/SSE** | Request hit a homepage/login/bot challenge page or a gateway error page | Confirm the Base URL points to the API root and verify protocol paths and gateway rules. The report shows the page title and HTTP status. |
| **Stream interrupted mid-output** | Gateway buffering/timeouts, upstream channel switch, server-side close, or network jitter | Compare a non-streaming request and other protocols; inspect proxy buffering/timeouts; review partial output length and chunk gaps. |

## Demo / sponsor node configuration

No ads or recommended nodes are hardcoded. The optional demo/sponsor area is entirely driven by a local, gitignored `config/sponsors.json`. If the file is absent, no node cards render.

1. Copy the example:

   ```bash
   cp config/sponsors.example.json config/sponsors.json
   ```

2. Fill in entries you have actually tested. Each object has these fields:

   | Field | Type | Meaning |
   |---|---|---|
   | `name` | string | Display name, required |
   | `url` | string | Base URL using `http://` or `https://` only; the “Use this URL” button fills it into the form, required |
   | `note` | string | Description, supported models, or limitations; required. Do not make promises you cannot keep. |
   | `freeTrial` | string (boolean also accepted) | Truthful trial description, e.g. “$1 trial credit after signup; see owner's announcement”, required |

   See [config/sponsors.example.json](config/sponsors.example.json). The `api.example.com` domain is a format-only placeholder and is not a working node.

3. Restart `npm run dev` or rebuild with `npm run build`. The dev server and build output expose `/sponsors.json`; the front end validates fields and URL schemes before rendering cards.

4. Never commit `config/sponsors.json`; it is already ignored by [.gitignore](.gitignore). Never put API keys in it.

### Online experience / demo node

> **Placeholder**: The public demo URL will be added here by the maintainer after deployment. This repository makes no promise about any third-party node's availability, security, or free quota. Only list a demo environment you have actually verified.

## Project channel

Updates and community: [https://t.me/XGYYDS789](https://t.me/XGYYDS789) (`@XGYYDS789`). The same channel link appears in the app footer, share text, and exported PNG poster.

## Project layout

```text
api-endpoint-audit/
├─ src/
│  ├─ App.tsx                  # form, probe progress, report, exports, theme/locale/session storage
│  ├─ components/              # form, live progress terminal, report, poster, optional nodes
│  ├─ config/site.ts           # site name, version, channel, optional repo URL
│  ├─ i18n/translations.ts     # Chinese/English UI copy
│  ├─ lib/
│  │  ├─ url.ts                # Base URL normalization and protocol candidates
│  │  ├─ prompt.ts             # fixed probe prompt, long prefix, token estimate
│  │  ├─ probe.ts              # request builders, SSE parsers, timing, failure classes
│  │  ├─ audit.ts              # fallback, cache re-probe, observation assembly
│  │  ├─ usage.ts              # usage normalization and Anthropic cache accounting
│  │  ├─ scoring.ts            # seven checks, status, diagnosis, localized report
│  │  ├─ share.ts              # share text and filenames
│  │  └─ redact.ts             # credential redaction and error extraction
│  └─ index.css                # Tailwind and theme variables
├─ cli/index.ts                # optional CLI sharing the same core
├─ config/sponsors.example.json# optional demo/sponsor sample
├─ scripts/mock-endpoint.mjs   # local mock relay for development and screenshots
├─ tests/                      # URL, parser, scoring, and cache test suites
├─ docs/screenshots/           # real screenshots and exported PNG poster
├─ docs/RELEASE_NOTES_v0.1.0.md# draft release notes
├─ docs/PUBLISHING.md          # GitHub publishing command checklist
├─ Dockerfile / nginx.conf     # multi-stage static image and security headers
├─ vite.config.ts              # Vite + optional sponsors.json plugin
└─ README.md / README.en.md    # Chinese and English docs
```

## Roadmap ideas for v0.2

- **History and comparison**: Optional local-only history with TTFT/TPS/cache trends and side-by-side comparison of official endpoints vs relays.
- **Batch and CI gates**: Multi-endpoint/model matrices, `--min-score`, `--max-ttft`, `--require-cache` thresholds, and a GitHub Actions template.
- **Deeper cache experiments**: Prefix length/TTL sweeps, multi-turn cache behavior, explicit cache breakpoints, and estimated savings.
- **More protocols**: Native Gemini API, Azure OpenAI deployment paths, Ollama/vLLM local endpoints, and WebSocket Realtime probes.
- **Capability regression checks**: Fixed blind prompt sets comparing output quality, latency, and token distributions against an official endpoint to help detect silent degradation beyond model-name checks.
- **Report enhancements**: PDF export, more languages, optional self-hosted redacted share links, and theme-aware Open Graph posters.
- **CLI and configuration**: Config files, named endpoints, NDJSON progress, and customizable exit-code policies.
- **Relay-owner tools**: Local configuration checklists, channel health views, and demo-node availability checks limited to endpoints the owner controls.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for development, testing, and privacy rules. Before submitting, make sure `npm test` and `npm run build` pass and that no API key, `.env`, or `config/sponsors.json` is staged.

## Disclaimer

This project is only for testing API endpoints **you are authorized to use** and must not be used for attacks or unlawful purposes. Follow the target service's terms, local laws, and the rules of your network. Output is based on a single request and heuristic interpretation; it does not guarantee the integrity, security, availability, or billing accuracy of any model, relay, or provider.

## License

[MIT](LICENSE) © 2027 api-endpoint-audit contributors
