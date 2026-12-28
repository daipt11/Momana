# Momana Lite

Momana cut down to LLM model routing, for a Raspberry Pi with 1GB RAM. Branch `lite/pi`; the full version is on `master`.

What it does: one OpenAI/Anthropic/Gemini-compatible endpoint in front of many providers, with format translation, combos (fallback, round-robin, latency, fusion, smart router), multi-account fallback, per-key access control and usage stats.

- API: `/v1/chat/completions`, `/v1/messages`, `/v1/responses`, `/v1/embeddings`, `/v1/models`, `/v1beta/models/*`
- Dashboard: endpoint and keys, providers, combos, usage, pricing, settings

Not here: CLI launcher, CLI tools, skills, outbound proxies, tunnels, MCP, media (TTS, STT, image, video), web search/fetch, OAuth login, i18n, and the `claude-code` (`ccl`) and `opencode` (`oc`) providers. The database schema is unchanged, so a database from the full version works.

## Deploy to the Pi

```bash
scripts/pi-deploy.sh                 # default host: pi@raspi.local
```

Builds on this machine (never on the Pi), copies the bundle, swaps it in, checks it, and rolls back if it does not come up.

One-time setup on the Pi: Node >= 24 arm64 in `~/.local/node`, `loginctl enable-linger`, and

```bash
sudo tailscale set --operator=$USER
tailscale serve --bg --https=20129 http://127.0.0.1:20128
```

The gateway listens on loopback only; other machines reach it through Tailscale and always need an API key.

- Logs: `journalctl --user-unit momana -f`
- Data: `~/.momana/db/data.sqlite`; the copy from before the last deploy is in `~/momana-db.prev`

## Forgot password

On the server:

```bash
systemctl --user stop momana
~/.local/node/bin/node -e 'new (require("node:sqlite").DatabaseSync)(process.env.HOME+"/.momana/db/data.sqlite").prepare("update settings set data=json_remove(data, ?)").run("$.password")'
systemctl --user edit momana   # add: [Service] / Environment=INITIAL_PASSWORD=<temporary password>
systemctl --user start momana
```

Log in with the temporary password, set a new one in Settings, then remove `INITIAL_PASSWORD`.

## Development

```bash
npm install
DATA_DIR=$(mktemp -d) npm run dev        # http://localhost:20127/dashboard
cd tests && npm install && npx vitest run
```

11 tests and 2 or 3 suites were already failing on `master` before the cut.
