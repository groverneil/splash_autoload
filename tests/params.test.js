import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import {
  buildSplashArgs,
  getDefaultConfigPath,
  loadConfig,
  needsReload,
  parseServerUrl,
  resolveModelPath,
  saveConfig,
  validateConfig,
  validateParams,
} from "../params.js"

test("validateParams accepts valid sampling and load parameters and normalizes casing", () => {
  const res = validateParams({
    sampling: {
      temperature: "0.6",
      repetition_penalty: 1.05,
      top_p: 0.9,
      top_k: 40,
      min_p: 0.05,
      presence_penalty: -0.5,
      frequency_penalty: 1.2,
    },
    load: {
      max_context: "128k",
      max_memory: "28g",
      kv_format: "INT8",
    },
  })

  assert.equal(res.ok, true)
  assert.deepEqual(res.errors, [])
  assert.deepEqual(res.config, {
    version: 1,
    sampling: {
      temperature: 0.6,
      repetition_penalty: 1.05,
      top_p: 0.9,
      top_k: 40,
      min_p: 0.05,
      presence_penalty: -0.5,
      frequency_penalty: 1.2,
    },
    load: {
      max_context: "128K",
      max_memory: "28G",
      kv_format: "int8",
    },
  })
})

test("validateParams omits blank fields and rejects out-of-range or unknown params", () => {
  const blank = validateParams({
    sampling: { temperature: "", top_p: null },
    load: { max_context: "  " },
  })
  assert.equal(blank.ok, true)
  assert.deepEqual(blank.config.sampling, {})
  assert.deepEqual(blank.config.load, {})

  const bad = validateParams({
    sampling: {
      temperature: 3,
      repetition_penalty: 0,
      top_p: 0,
      top_k: 1.5,
      min_p: -0.1,
      presence_penalty: 2.5,
      frequency_penalty: -3,
      bogus: 1,
    },
    load: {
      max_context: "0K",
      max_memory: "abc",
      kv_format: "fp8",
      nope: "x",
    },
  })
  assert.equal(bad.ok, false)
  assert.equal(bad.errors.length, 12)

  // Legacy reasoning_effort is ignored cleanly for backward compatibility.
  const legacy = validateParams({ load: { max_context: "128K", reasoning_effort: "low" } })
  assert.equal(legacy.ok, true)
  assert.deepEqual(legacy.config.load, { max_context: "128K" })
})

test("buildSplashArgs emits Splash-only CLI flags and skips unset fields", () => {
  const args = buildSplashArgs({
    version: 1,
    sampling: { temperature: 0.4, repetition_penalty: 1.1 },
    load: { max_context: "128K", kv_format: "int8" },
  })
  assert.deepEqual(args, [
    "--sampling-default",
    "temperature=0.4",
    "--sampling-default",
    "repetition_penalty=1.1",
    "--max-context",
    "128K",
    "--kv-format",
    "int8",
  ])
  assert.deepEqual(buildSplashArgs({ version: 1, sampling: {}, load: {} }), [])
})

test("needsReload returns false when params are unchanged and true for load/sampling changes", () => {
  const base = { version: 1, sampling: { temperature: 0.6 }, load: { max_context: "128K" } }
  assert.equal(
    needsReload(base, { version: 1, sampling: { temperature: 0.6 }, load: { max_context: "128K" } }),
    false,
  )
  assert.equal(
    needsReload(base, { version: 1, sampling: { temperature: 0.6 }, load: { max_context: "256K" } }),
    true,
  )
  assert.equal(
    needsReload(base, { version: 1, sampling: { temperature: 0.8 }, load: { max_context: "128K" } }),
    true,
  )
})

test("saveConfig and loadConfig round-trip atomically and preserve server/providerId on slider saves", () => {
  const dir = mkdtempSync(join(tmpdir(), "splash-params-"))
  try {
    const file = join(dir, "splash-autoload.json")
    assert.equal(loadConfig(file).configured, false)

    saveConfig(
      {
        providerId: "local-splash",
        server: {
          url: "http://127.0.0.1:9000",
          command: ["splash", "serve"],
          modelDir: "/opt/models",
          extraArgs: ["--persistent-cache"],
          draftModels: { "org/model": "org/draft" },
          startTimeoutMs: 120000,
        },
        sampling: { temperature: 0.7 },
        load: { max_context: "64k" },
      },
      file,
    )
    const raw = JSON.parse(readFileSync(file, "utf8"))
    assert.equal(raw.version, 1)
    assert.equal(raw.providerId, "local-splash")
    assert.equal(raw.server.url, "http://127.0.0.1:9000")
    assert.equal(raw.server.modelDir, "/opt/models")
    assert.equal(raw.sampling.temperature, 0.7)
    assert.equal(raw.load.max_context, "64K")

    // Saving slider-only params must preserve providerId, server, and ui config.
    saveConfig({ ui: { robotAnimation: false }, sampling: { temperature: 0.7 }, load: {} }, file)
    saveConfig({ sampling: { temperature: 0.5 }, load: { max_memory: "24g" } }, file)
    const loaded = loadConfig(file)
    assert.equal(loaded.configured, true)
    assert.deepEqual(loaded.errors, [])
    assert.equal(loaded.config.providerId, "local-splash")
    assert.equal(loaded.config.ui.robotAnimation, false)
    assert.equal(loaded.config.server.url, "http://127.0.0.1:9000")
    assert.equal(loaded.config.server.modelDir, "/opt/models")
    assert.deepEqual(loaded.config.server.extraArgs, ["--persistent-cache"])
    assert.deepEqual(loaded.config.server.draftModels, { "org/model": "org/draft" })
    assert.equal(loaded.config.server.startTimeoutMs, 120000)
    assert.equal(loaded.config.sampling.temperature, 0.5)
    assert.equal(loaded.config.load.max_memory, "24G")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("parseServerUrl, resolveModelPath, validateConfig, and getDefaultConfigPath handle portability rules", () => {
  assert.deepEqual(parseServerUrl("http://127.0.0.1:8000/"), {
    url: "http://127.0.0.1:8000",
    origin: "http://127.0.0.1:8000",
    hostname: "127.0.0.1",
    port: 8000,
    isLocal: true,
  })
  assert.equal(parseServerUrl("https://gpu.example.com").port, 443)
  assert.equal(parseServerUrl("https://gpu.example.com").isLocal, false)
  assert.equal(parseServerUrl("ftp://invalid"), null)

  assert.equal(resolveModelPath("org/model", "~/models"), join(homedir(), "models", "org", "model"))
  assert.equal(resolveModelPath("../etc/passwd", "/opt/models"), null)
  assert.equal(resolveModelPath("/abs/path", "/opt/models"), null)
  assert.equal(resolveModelPath("", "/opt/models"), null)
  assert.equal(resolveModelPath("org/repo-GGUF:UD-Q4_K_M", "/opt/models"), "/opt/models/org/repo-GGUF/UD-Q4_K_M")
  for (const bad of ["org/repo:", "org/repo:..", "org/repo:../../x", "org/repo:a:b", ":UD-Q4_K_M", "../x:UD-Q4_K_M"]) {
    assert.equal(resolveModelPath(bad, "/opt/models"), null, bad)
  }

  const bad = validateConfig({
    server: { url: "not-a-url", command: [], startTimeoutMs: -5, unknown: true },
    ui: { robotAnimation: "yes", extra: true },
  })
  assert.equal(bad.ok, false)
  assert.equal(bad.errors.length, 6)

  const badUiType = validateConfig({ ui: "invalid" })
  assert.equal(badUiType.ok, false)
  assert.deepEqual(badUiType.errors, ["ui must be an object"])

  const prevCfg = process.env.SPLASH_AUTOLOAD_CONFIG
  const prevXdg = process.env.XDG_CONFIG_HOME
  try {
    delete process.env.SPLASH_AUTOLOAD_CONFIG
    process.env.XDG_CONFIG_HOME = "/tmp/custom-xdg"
    assert.equal(getDefaultConfigPath(), "/tmp/custom-xdg/opencode/splash-autoload.json")
    process.env.SPLASH_AUTOLOAD_CONFIG = "/tmp/explicit.json"
    assert.equal(getDefaultConfigPath(), "/tmp/explicit.json")
  } finally {
    if (prevCfg === undefined) delete process.env.SPLASH_AUTOLOAD_CONFIG
    else process.env.SPLASH_AUTOLOAD_CONFIG = prevCfg
    if (prevXdg === undefined) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = prevXdg
  }
})
