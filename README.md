# event-saturation-comparison

A CLI for measuring how often the X (Twitter) accounts of competing organizations promote a specific named program or campaign, broken out by quarter. Useful for competitive-saturation analysis: pick a set of organizations, a phrase or URL that identifies the program each one wants to promote, and the tool returns a comparable quarterly mention count with citation URLs as evidence.

Authenticates with xAI via OAuth (drawing against an existing SuperGrok or X Premium+ subscription rather than per-token API billing), uses Grok's agentic `x_search` tool to enumerate matching X posts, runs a discovery-and-verification two-pass per cell to reduce false positives, and produces an auditable terminal table, markdown report, or JSON.

## Requirements

- Node 20 or newer
- An xAI / Grok subscription. **As of May 2026, the OAuth API appears gated to SuperGrok Heavy subscribers; standard SuperGrok and X Premium+ tiers may return 403 on inference.** This restriction is on xAI's side and cannot be worked around in client code. If you hit it, the options are to wait for xAI to broaden access or to upgrade your tier.

## Install

```bash
git clone <this repo>
cd event-saturation-comparison
npm link        # or: ln -s "$PWD/bin/event-saturation.mjs" /usr/local/bin/event-saturation
```

No production npm dependencies; everything runs on Node built-ins.

## First-time setup

```bash
event-saturation auth
```

This opens your browser to `accounts.x.ai`, completes the PKCE OAuth flow, and saves tokens to `~/.config/event-saturation-comparison/tokens.json` (mode 0600).

On the first run, the CLI copies `ecosystems.example.json` to `ecosystems.json`. Edit that file to define the organizations and programs you want to compare. Each entry needs:

- `id`: machine-readable slug used in cache paths and CLI args
- `label`: display name
- `handles`: X handles (without `@`), max 20 per entry
- `program.name`: exact phrase to look for in tweet text
- `program.url`: program domain (host match plus subdomains)

The match rule for each cell is: an original post (not a reply, retweet, or quote tweet) from one of the listed handles in the date range that contains the exact phrase OR a URL whose host matches the configured domain.

## Run a report

```bash
event-saturation report                              # trailing 4 quarters, markdown
event-saturation report --format table               # ASCII table to stdout
event-saturation report --format json --out out.json
event-saturation report --from 2025-Q1 --to 2026-Q1 --no-strict
event-saturation report --ecosystems alpha,beta      # restrict to specific entries
```

Markdown reports save to `./reports/saturation-YYYY-MM-DD.md` by default. A `.matrix.json` sidecar is written next to the markdown so the structured matrix is always available without re-running.

## Flags

| Flag | Default | Notes |
|---|---|---|
| `--quarters N` | 4 | Trailing N quarters from current |
| `--from`, `--to` | (none) | Explicit range; overrides `--quarters` |
| `--format` | markdown | `table`, `markdown`, or `json` |
| `--out PATH` | (auto) | Output file; markdown still writes a `.matrix.json` sidecar |
| `--no-cache` | off | Skip cache reads and writes |
| `--refresh` | off | Skip reads only; still write |
| `--no-strict` | off | Skip verification pass (faster, less precise) |
| `--max-turns N` | 6 | Discovery tool-call budget per cell |
| `--ecosystems id1,id2` | all | Restrict to specific entries |
| `--verbose` / `--debug` | off | More logging (tokens redacted in debug) |

## How accuracy is maintained

Two design choices push precision higher than a naive "ask Grok for a count" approach:

1. **Monthly chunking within a quarter.** Each quarter is split into three monthly `x_search` calls rather than one quarter-wide call. This forces the model to make more thorough tool calls and avoids early summarization.
2. **Discovery + verification (Chain-of-Verification).** Discovery emits candidate URLs. Verification then independently checks each candidate against the matching rule in a separate cheap call. The final count is verified candidates only. Rejected candidates are kept in the evidence appendix for audit.

`--no-strict` disables the verification pass when you want a quick, cheaper look. Verification results are cached by candidate fingerprint, so re-rendering a report (e.g., changing format) does not re-run verification when the underlying candidate set is unchanged.

## Cache

Closed quarters and closed months cache forever in `./.cache/`. The current calendar month uses a 6-hour TTL. Bump `SIGNAL_VERSION` in `src/cache.mjs` to invalidate everything without manual cleanup.

```bash
event-saturation cache clear
```

## Testing

```bash
npm test
```

No live API calls in tests. For a manual smoke test against the live API:

```bash
event-saturation smoke --ecosystems <id> --to 2025-Q4
```

## Troubleshooting

- **403 on first call after auth:** known SuperGrok Heavy gating issue. See "Requirements" above.
- **Tokens expired:** `event-saturation auth` re-runs the OAuth flow.
- **Cache out of date:** `event-saturation cache clear` then re-run.
- **Browser did not open:** the CLI prints the URL; copy it into a browser manually.

## License

MIT.
