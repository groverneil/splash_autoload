# splash-autoload

A multi-part OpenCode v2 plugin (`server`, `rpc`, and `tui`) that keeps the local [Splash](https://github.com/incoai/splash) server running with your chosen model load and sampling parameters, shows a live loading progress bar, and displays macOS CPU & RAM monitors in the right sidebar.

**Strict Splash-only isolation:** parameters are passed exclusively as CLI flags to the local Splash process and persisted in a dedicated JSON file (`~/.config/opencode/splash-autoload.json`, overridable via `SPLASH_AUTOLOAD_CONFIG`). Cloud models and OpenCode's global configs are never touched or blocked.

## File Structure

| File | Role |
| --- | --- |
| [`package.json`](package.json) | ESM manifest exporting `.` (`index.js`), `./rpc` (`rpc.js`), and `./tui` (`tui.jsx`), plus `npm test` and `npm run test:integration`. |
| [`index.js`](index.js) | Server plugin entry point. Hooks `model.request` strictly for `{ providerID: "splash" }`, gates initial Splash loads on first setup, and exposes typed RPC handlers. |
| [`rpc.js`](rpc.js) | Typed `@opencode/plugin/rpc` contract (`SplashAutoload`) with methods (`getState`, `saveDefaults`, `skipSetup`, `reload`, `getServingParams`, `getSystemStats`) and events (`load.progress`, `config.updated`, `setup.needed`). |
| [`params.js`](params.js) | Parameter schema, Splash 1.9.3 validation rules, atomic JSON config read/write, and `buildSplashArgs()` CLI flag builder. |
| [`progress.js`](progress.js) | Streaming stdout/stderr parser for Splash 1.9.3 status lines (`Loading · ...`, `Warming up · X of Y steps`, `Ready · ...`, `Error · ...`). |
| [`sysmon.js`](sysmon.js) | System-wide macOS CPU % (`os.cpus()` tick delta) and RAM monitor (`vm_stat` Activity Monitor formula with `os.freemem()` fallback). |
| [`ensure.js`](ensure.js) | FIFO-serialized Splash lifecycle manager: `ensure(model)` and ordered `reload()` (`wait while busy → stop → save defaults JSON → start with CLI args → verify`). Models load strictly from `server.modelDir`. |
| [`tui.jsx`](tui.jsx) | `@opencode/plugin/tui` extension: first-setup dialog, `/splash` interactive slider modal, `/mparams` compact status dialog, and `sidebar.content` System + Splash progress panel. |
| [`sliders.js`](sliders.js) | Pure slider & preset-stepper metadata, clamping/rounding math, and track rendering used by `/splash`. |
| [`tests/`](tests/) | Zero-dependency Node unit tests plus opt-in `splash-memory.integration.test.js` (`SPLASH_INTEGRATION=1`). |

## Commands (TUI)

- **`/splash`** (alias `/splash-params`) — opens the override editor, then runs in strict order:
  1. Wait if Splash has an active request
  2. Unload the running Splash server (`SIGTERM` on port `8000`, `SIGKILL` fallback)
  3. Validate & save updated defaults JSON
  4. Launch Splash with the new CLI flags while streaming the live progress bar
  5. Verify `/v1/models` and return cleanly so the conversation continues
- **`/mparams`** — displays how Splash is currently being served (active model, context limit, vision, reasoning effort, active requests, saved defaults JSON, and launched CLI args).

## Configurable Parameters

Stored in `~/.config/opencode/splash-autoload.json` (respects `SPLASH_AUTOLOAD_CONFIG` and `XDG_CONFIG_HOME`):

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
  "sampling": {
    "temperature": 0.6,
    "repetition_penalty": 1.05
  },
  "load": {
    "max_context": "128K",
    "kv_format": "int8"
  }
}
```

- **`server.modelDir`**: the **only** directory searched for local models (no Hugging Face cache fallback). Paths escaping `modelDir` are rejected.
- **`server.command`**: command spawned directly (no shell wrapper required), passing `--model`, `--model-dir`, `--host`, `--port`, `extraArgs`, optional `--draft-model` (from `server.draftModels`), and configured sampling/load flags.
- **`max_memory` presets** in `/splash` are computed dynamically from the host machine's total RAM (`os.totalmem()`).
- Saving sliders in `/splash` merges with and preserves `providerId` and `server` settings.

- **Sampling** (emitted as `--sampling-default NAME=VALUE`): `temperature`, `repetition_penalty`, `top_p`, `top_k`, `min_p`, `presence_penalty`, `frequency_penalty`.
- **Engine load**: `max_context` (`--max-context`), `max_memory` (`--max-memory`), `kv_format` (`--kv-format`: `int8 | bf16 | nvfp4 | q4_gs32_zpf16`), `reasoning_effort` (`--reasoning-effort`: `none | minimal | low | medium | high | xhigh | max`).
- Blank or omitted values are excluded from CLI flags so Splash uses its own model-family defaults.

## Lifecycle & Architecture

```mermaid
flowchart LR
    Hook["model.request (providerID: splash)"] --> Gate["First-setup gate"]
    Gate --> Ensure["ensure.js FIFO queue"]
    Ensure --> Progress["progress.js (stdout/stderr)"]
    Ensure --> Splash["splash serve --model ... --model-dir ..."]
    RPC["ctx.rpc (SplashAutoload)"] <--> TUI["tui.jsx (dialogs, /splash, /mparams, sidebar)"]
    RPC --> Ensure
    RPC --> Params["params.js (dedicated JSON)"]
    RPC --> SysMon["sysmon.js (CPU + vm_stat RAM)"]
```

## External Contracts

- **`@opencode/plugin`**, **`@opencode/plugin/rpc`**, **`@opencode/plugin/tui`**, and **`solid-js` / `@opentui/solid`**: provided by the OpenCode runtime.
- **Splash CLI (`splash serve`)**: invoked directly from `server.command` (default `["splash", "serve"]`), without requiring a `~/.zshrc` wrapper.
- **Splash server (`server.url`, default `http://127.0.0.1:8000`)**: `GET /v1/models` and `GET /status` (`server.requestTimeoutMs` timeout).
- **Local models**: loaded exclusively from `server.modelDir` (default `~/models`).

## Running Tests

```bash
cp tests/splash-test.config.example.json tests/splash-test.config.json
# edit tests/splash-test.config.json with your local modelDir/model
npm test
npm run test:integration
```

`tests/splash-test.config.json` is gitignored. `npm run test:integration` reads it to launch your local model via `splash serve` with a configured `--max-memory` preset (and verifies that `lowMemoryPreset` fails cleanly). Set `SPLASH_TEST_CONFIG` to use a different config path, or override individual values via `SPLASH_TEST_MODEL_DIR`, `SPLASH_TEST_MODEL`, `SPLASH_TEST_DRAFT_MODEL`, `SPLASH_TEST_MEMORY`, or `SPLASH_TEST_PORT`.
