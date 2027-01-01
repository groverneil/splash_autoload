# splash-autoload

An OpenCode v2 plugin that automatically launches and manages a local [Splash](https://github.com/incoai/splash) server, adds interactive `/splash` sampling and load sliders, monitors CPU/RAM and loading progress in the right sidebar, displays live activity in the chat bar, and includes a toggleable 8-bit sidebar robot mascot.

**Strict Splash-only isolation:** parameters are passed strictly as CLI flags to your local Splash process and stored in a dedicated config file (`splash-autoload.json`). Cloud models and OpenCode's global provider configs are never modified.

## Requirements

- **OpenCode v2** (tested on `v2.7.0`)
- **Splash** (tested on `1.9.3`, available on `PATH` as `splash` or overridden via `server.command`)
- **Node.js 22+** (for running the unit and integration tests)
- **macOS / Apple Silicon** recommended for full `vm_stat` RAM accuracy (other platforms fall back to `os.freemem()`)

## Install & Run Locally

Clone the repo and symlink it into OpenCode's plugins directory:

```bash
git clone https://github.com/groverneil/splash_autoload.git
ln -s "$PWD/splash_autoload" ~/.config/opencode/plugins/splash-autoload
```

Start (or restart) OpenCode and select a Splash model. On first use, OpenCode will ask whether to keep Splash defaults or open the slider setup modal.

*(If you run OpenCode from an existing shell tab after replacing the plugin directory with a symlink, run `cd ~/.config/opencode/plugins/splash-autoload` first so your shell re-resolves the directory.)*

## Commands

| Command | Description |
| --- | --- |
| `/splash` *(alias `/splash-params`)* | Open the interactive slider & load-preset modal. Arrow keys move/slide (`Shift` for fine steps), `d` resets the row, `r` resets all, `Enter` saves and reloads Splash when needed. |
| `/mparams` | Show how Splash is currently being served (active model, URL, context limit, vision, reasoning effort, active requests, launched CLI args, and config path). |
| `/robot` *(alias `/splash-robot`)* | Toggle the 8-bit sidebar robot animation on or off live without restarting OpenCode or Splash. |

## What You'll See

- **Right sidebar (`System` + `Splash`):**
  - Live CPU % and RAM % bars plus used/total GiB.
  - Active model name, live loading/warming progress bar, elapsed time, and quick command hints.
  - Optional animated 8-bit robot (`idle`, `loading`, `thinking`, `reading`, `searching`, `writing`, `running`, `calling tool`, `summarizing`, `error`, `done` jump celebration with a short quip, and `sleeping` after 10s idle).
- **Chat bar footer (right side):**
  - Compact Splash status/activity badge when a Splash session is active (`● thinking`, `● reading`, `● searching`, `● writing`, `● running`, `● calling tool`, `● summarizing`, `! tool error`, `◐ splash · warming 64%`, or `● splash · ready` when idle).

## Configuration

Settings live in `~/.config/opencode/splash-autoload.json`. Override the location with `SPLASH_AUTOLOAD_CONFIG` (or `XDG_CONFIG_HOME`).

```json
{
  "version": 1,
  "providerId": "splash",
  "server": {
    "url": "http://127.0.0.1:8000",
    "command": ["splash", "serve"],
    "modelDir": "~/models",
    "extraArgs": [],
    "draftModels": {},
    "startTimeoutMs": 240000,
    "stopTimeoutMs": 15000,
    "requestTimeoutMs": 3000,
    "busyWaitSeconds": 300
  },
  "ui": {
    "robotAnimation": true
  },
  "sampling": {
    "temperature": 0.6
  },
  "load": {
    "max_context": "128K",
    "max_memory": "24G",
    "kv_format": "int8"
  }
}
```

Key notes:
- **`server.modelDir`** is the **only** directory searched for local models (no Hugging Face cache fallback). Model paths that escape `modelDir` are rejected. A GGUF model ID such as `org/repo-GGUF:UD-Q4_K_M` is loaded from the `org/repo-GGUF/UD-Q4_K_M` folder.
- **Switching models** waits for any active request, unloads the running Splash model, then loads the new one. If another program is using `server.url`, it is left alone and an error is shown.
- **`server.command`** is spawned directly without requiring a shell wrapper (`~/.zshrc`), passing `--model`, `--model-dir`, `--host`, `--port`, `extraArgs`, optional `--draft-model` (from `server.draftModels`), and configured sampling/load flags.
- **`server.draftModels`** maps model IDs to local draft model paths (absolute or relative to `modelDir`), e.g.:
  ```json
  "draftModels": {
    "org/my-model": "org/my-draft-model"
  }
  ```
- **Sampling flags** (`--sampling-default NAME=VALUE`): `temperature`, `repetition_penalty`, `top_p`, `top_k`, `min_p`, `presence_penalty`, `frequency_penalty`.
- **Load flags**: `max_context` (`--max-context`), `max_memory` (`--max-memory`), `kv_format` (`--kv-format`: `int8 | bf16 | nvfp4 | q4_gs32_zpf16`). Reasoning effort is controlled directly by OpenCode per request (legacy `load.reasoning_effort` entries in existing configs are safely ignored).
- **`max_memory` presets** in `/splash` automatically scale to your machine's total RAM (`os.totalmem()`).
- Saving from `/splash` or toggling `/robot` preserves your `providerId`, `server`, and `ui` settings.

## Running Tests

### Unit tests (zero setup)

```bash
npm test
```

### Live Splash memory-constraint integration tests

Copy the example config and point it at a local model inside your `modelDir`:

```bash
cp tests/splash-test.config.example.json tests/splash-test.config.json
# edit tests/splash-test.config.json with your local modelDir/model
npm run test:integration
```

`tests/splash-test.config.json` is gitignored. The integration test launches your model via `splash serve` on a separate test port (`8019` by default), verifies `/v1/models`, `/status`, and a short `/v1/chat/completions` request under a configured `--max-memory` preset, then confirms `lowMemoryPreset` (`1G`) fails cleanly and releases the port.

Override the config path with `SPLASH_TEST_CONFIG`, or override individual fields with `SPLASH_TEST_MODEL_DIR`, `SPLASH_TEST_MODEL`, `SPLASH_TEST_DRAFT_MODEL`, `SPLASH_TEST_MEMORY`, or `SPLASH_TEST_PORT`.

## Reload Order (`/splash`)

When a change requires restarting Splash, `/splash` runs strictly in order:
1. Wait while Splash has an active request
2. Stop the running Splash process (tracked PID group, or `lsof` on the configured local `server.url` port)
3. Validate and atomically save `splash-autoload.json`
4. Launch `server.command` with the new CLI flags and stream progress
5. Verify `/v1/models` reports the expected model

## Troubleshooting

- **Right sidebar looks torn or clips when the window is narrow:** This is an upstream layout issue in OpenCode v2.7.0's right sidebar container (affecting built-in sections too). Press `<leader>b` (`session.sidebar.toggle`) to hide/show the sidebar; the chat-bar activity badge stays visible either way.
- **Model not found:** Make sure the model directory exists directly inside `server.modelDir` and matches the model ID configured in OpenCode.

## AI Disclaimer

AI coding assistance (Antigravity) was used to help speed up development, refactoring, testing, and documentation for this project. All code and behavior were reviewed and verified with the project owner.

## License

[MIT](LICENSE)
