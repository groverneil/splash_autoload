# splash-autoload

A multi-part OpenCode v2 plugin (`server`, `rpc`, and `tui`) that keeps the local [Splash](https://github.com/incoai/splash) server running with your chosen model load and sampling parameters, shows a live loading progress bar, and displays macOS CPU & RAM monitors in the right sidebar.

**Strict Splash-only isolation:** parameters are passed exclusively as CLI flags to the local Splash process and persisted in a dedicated JSON file (`~/.config/opencode/splash-autoload.json`, overridable via `SPLASH_AUTOLOAD_CONFIG`). Cloud models and OpenCode's global configs are never touched or blocked.

## File Structure

| File | Role |
| --- | --- |
| [`package.json`](package.json) | ESM manifest exporting `.` (`index.js`), `./rpc` (`rpc.js`), and `./tui` (`tui.jsx`), plus `npm test` (`node --test tests/*.test.js`). |
| [`index.js`](index.js) | Server plugin entry point. Hooks `model.request` strictly for `{ providerID: "splash" }`, gates initial Splash loads on first setup, and exposes typed RPC handlers. |
| [`rpc.js`](rpc.js) | Typed `@opencode/plugin/rpc` contract (`SplashAutoload`) with methods (`getState`, `saveDefaults`, `skipSetup`, `reload`, `getServingParams`, `getSystemStats`) and events (`load.progress`, `config.updated`, `setup.needed`). |
| [`params.js`](params.js) | Parameter schema, Splash 1.9.3 validation rules, atomic JSON config read/write, and `buildSplashArgs()` CLI flag builder. |
| [`progress.js`](progress.js) | Streaming stdout/stderr parser for Splash 1.9.3 status lines (`Loading · ...`, `Warming up · X of Y steps`, `Ready · ...`, `Error · ...`). |
| [`sysmon.js`](sysmon.js) | System-wide macOS CPU % (`os.cpus()` tick delta) and RAM monitor (`vm_stat` Activity Monitor formula with `os.freemem()` fallback). |
| [`ensure.js`](ensure.js) | FIFO-serialized Splash lifecycle manager: `ensure(model)` and ordered `reload()` (`wait while busy → stop → save defaults JSON → start with CLI args → verify`). |
| [`tui.jsx`](tui.jsx) | `@opencode/plugin/tui` extension: first-setup dialog, `/splash` interactive slider modal, `/mparams` compact status dialog, and `sidebar.content` System + Splash progress panel. |
| [`sliders.js`](sliders.js) | Pure slider & preset-stepper metadata, clamping/rounding math, and track rendering used by `/splash`. |
| [`tests/`](tests/) | Zero-dependency Node unit tests (`params.test.js`, `progress.test.js`, `sliders.test.js`, `sysmon.test.js`, `ensure.test.js`). |

## Commands (TUI)

- **`/splash`** (alias `/splash-params`) — opens the override editor, then runs in strict order:
  1. Wait if Splash has an active request
  2. Unload the running Splash server (`SIGTERM` on port `8000`, `SIGKILL` fallback)
  3. Validate & save updated defaults JSON
  4. Launch Splash with the new CLI flags while streaming the live progress bar
  5. Verify `/v1/models` and return cleanly so the conversation continues
- **`/mparams`** — displays how Splash is currently being served (active model, context limit, vision, reasoning effort, active requests, saved defaults JSON, and launched CLI args).

## Configurable Parameters

Stored in `~/.config/opencode/splash-autoload.json` (or `SPLASH_AUTOLOAD_CONFIG`):

```json
{
  "version": 1,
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

- **Sampling** (emitted as `--sampling-default NAME=VALUE`): `temperature`, `repetition_penalty`, `top_p`, `top_k`, `min_p`, `presence_penalty`, `frequency_penalty`.
- **Engine load**: `max_context` (`--max-context`), `max_memory` (`--max-memory`), `kv_format` (`--kv-format`: `int8 | bf16 | nvfp4 | q4_gs32_zpf16`), `reasoning_effort` (`--reasoning-effort`: `none | minimal | low | medium | high | xhigh | max`).
- Blank or omitted values are excluded from CLI flags so Splash uses its own model-family defaults.

## Lifecycle & Architecture

```mermaid
flowchart LR
    Hook["model.request (providerID: splash)"] --> Gate["First-setup gate"]
    Gate --> Ensure["ensure.js FIFO queue"]
    Ensure --> Progress["progress.js (stdout/stderr)"]
    Ensure --> Splash["splash-start $model ...args (:8000)"]
    RPC["ctx.rpc (SplashAutoload)"] <--> TUI["tui.jsx (dialogs, /splash, /mparams, sidebar)"]
    RPC --> Ensure
    RPC --> Params["params.js (dedicated JSON)"]
    RPC --> SysMon["sysmon.js (CPU + vm_stat RAM)"]
```

## External Contracts

- **`@opencode/plugin`**, **`@opencode/plugin/rpc`**, **`@opencode/plugin/tui`**, and **`solid-js` / `@opentui/solid`**: provided by the OpenCode runtime.
- **`splash-start` in `~/.zshrc`**: invoked as `/bin/zsh -ic 'splash-start "$1" "${@:2}"' zsh <model> <args...>`. Make sure `splash-start` forwards `"$@"` through to `splash serve`.
- **Splash server (`http://127.0.0.1:8000`)**: `GET /v1/models` and `GET /status` (3s timeout).
- **Local model lookup**: `~/models/<model>` or `~/.cache/huggingface/hub/models--<owner>--<repo>`.

## Running Tests

```bash
npm test
```
