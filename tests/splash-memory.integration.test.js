import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import os, { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { createEnsure, real } from "../ensure.js"
import { expandHome, saveConfig } from "../params.js"
import { buildMemoryPresets } from "../sliders.js"

const RUN_LIVE = process.env.SPLASH_INTEGRATION === "1"
const DEFAULT_TEST_CONFIG_PATH = fileURLToPath(new URL("./splash-test.config.json", import.meta.url))
const TEST_CONFIG_PATH = process.env.SPLASH_TEST_CONFIG || DEFAULT_TEST_CONFIG_PATH

function loadTestConfig() {
  if (!existsSync(TEST_CONFIG_PATH)) return null
  const raw = JSON.parse(readFileSync(TEST_CONFIG_PATH, "utf8"))
  const modelDir = expandHome(process.env.SPLASH_TEST_MODEL_DIR || raw.modelDir || "~/models")
  const model = process.env.SPLASH_TEST_MODEL || raw.model
  const draftModel = process.env.SPLASH_TEST_DRAFT_MODEL || raw.draftModel || null
  const memoryPreset = process.env.SPLASH_TEST_MEMORY || raw.memoryPreset || null
  const lowMemoryPreset = raw.lowMemoryPreset || "1G"
  const port = Number(process.env.SPLASH_TEST_PORT || raw.port || 8019)
  const command = Array.isArray(raw.command) && raw.command.length > 0 ? raw.command : ["splash", "serve"]
  const extraArgs = Array.isArray(raw.extraArgs) ? raw.extraArgs : []
  const startTimeoutMs = Number(raw.startTimeoutMs || 240000)
  const stopTimeoutMs = Number(raw.stopTimeoutMs || 20000)
  const requestTimeoutMs = Number(raw.requestTimeoutMs || 5000)

  return {
    modelDir,
    model,
    draftModels: draftModel ? { [model]: draftModel } : {},
    memoryPreset,
    lowMemoryPreset,
    port,
    url: `http://127.0.0.1:${port}`,
    command,
    extraArgs,
    startTimeoutMs,
    stopTimeoutMs,
    requestTimeoutMs,
  }
}

function getSkipReason(cfg) {
  if (!RUN_LIVE) return "Set SPLASH_INTEGRATION=1 to run live Splash memory constraint tests"
  if (!cfg) return `Missing ${TEST_CONFIG_PATH}; copy tests/splash-test.config.example.json to configure local tests`
  return false
}

function pickMemoryPreset(cfg) {
  if (cfg.memoryPreset) return cfg.memoryPreset
  const presets = buildMemoryPresets(os.totalmem()).filter(Boolean)
  // Pick the preset closest to 50% of host RAM when none is pinned in the test config.
  const halfGiB = os.totalmem() / 1024 ** 3 / 2
  let best = presets[0]
  let bestDiff = Infinity
  for (const preset of presets) {
    const diff = Math.abs(parseFloat(preset) - halfGiB)
    if (diff < bestDiff) {
      bestDiff = diff
      best = preset
    }
  }
  return best
}

const testCfg = loadTestConfig()
const skipReason = getSkipReason(testCfg)

test(
  "live Splash loads local model with configured max_memory constraint and serves requests",
  { skip: skipReason },
  async () => {
    assert.ok(testCfg.model, "model must be set in tests/splash-test.config.json")
    assert.equal(
      existsSync(join(testCfg.modelDir, testCfg.model)),
      true,
      `Expected test model at ${join(testCfg.modelDir, testCfg.model)}`,
    )

    const tmp = mkdtempSync(join(tmpdir(), "splash-int-"))
    const configPath = join(tmp, "splash-autoload.json")
    const server = {
      url: testCfg.url,
      command: testCfg.command,
      modelDir: testCfg.modelDir,
      extraArgs: testCfg.extraArgs,
      draftModels: testCfg.draftModels,
      startTimeoutMs: testCfg.startTimeoutMs,
      stopTimeoutMs: testCfg.stopTimeoutMs,
      requestTimeoutMs: testCfg.requestTimeoutMs,
      busyWaitSeconds: 30,
    }
    const maxMemory = pickMemoryPreset(testCfg)

    saveConfig({ server, sampling: { temperature: 0.6 }, load: { max_memory: maxMemory } }, configPath)
    const ensure = createEnsure(real, { configPath })

    try {
      const res = await ensure.reload({
        model: testCfg.model,
        sampling: { temperature: 0.6 },
        load: { max_memory: maxMemory },
        persist: true,
        force: true,
      })

      assert.equal(res.reloaded, true)
      assert.equal(res.serving, testCfg.model)
      assert.deepEqual(res.args, ["--sampling-default", "temperature=0.6", "--max-memory", maxMemory])

      const modelsResp = await fetch(`${testCfg.url}/v1/models`, { signal: AbortSignal.timeout(testCfg.requestTimeoutMs) })
      assert.equal(modelsResp.ok, true)
      const modelsJson = await modelsResp.json()
      assert.equal(modelsJson?.data?.[0]?.id, testCfg.model)

      const statusResp = await fetch(`${testCfg.url}/status`, { signal: AbortSignal.timeout(testCfg.requestTimeoutMs) })
      assert.equal(statusResp.ok, true)

      const chatResp = await fetch(`${testCfg.url}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: testCfg.model,
          messages: [{ role: "user", content: "Reply with OK only." }],
          max_tokens: 8,
        }),
        signal: AbortSignal.timeout(60000),
      })
      assert.equal(chatResp.ok, true)
      const chatJson = await chatResp.json()
      assert.ok(Array.isArray(chatJson?.choices) && chatJson.choices.length > 0)
    } finally {
      const stopped = await real.stop(server)
      assert.equal(stopped.stopped, true, `Failed to stop Splash on port ${testCfg.port}`)
      rmSync(tmp, { recursive: true, force: true })
    }
  },
)

test(
  "live Splash rejects an impossibly small max_memory constraint cleanly",
  { skip: skipReason },
  async () => {
    assert.ok(testCfg.model, "model must be set in tests/splash-test.config.json")
    assert.equal(
      existsSync(join(testCfg.modelDir, testCfg.model)),
      true,
      `Expected test model at ${join(testCfg.modelDir, testCfg.model)}`,
    )

    const tmp = mkdtempSync(join(tmpdir(), "splash-int-lowmem-"))
    const configPath = join(tmp, "splash-autoload.json")
    const server = {
      url: testCfg.url,
      command: testCfg.command,
      modelDir: testCfg.modelDir,
      extraArgs: testCfg.extraArgs,
      draftModels: testCfg.draftModels,
      startTimeoutMs: Math.min(testCfg.startTimeoutMs, 60000),
      stopTimeoutMs: testCfg.stopTimeoutMs,
      requestTimeoutMs: testCfg.requestTimeoutMs,
      busyWaitSeconds: 10,
    }

    saveConfig({ server, sampling: {}, load: { max_memory: testCfg.lowMemoryPreset } }, configPath)
    const ensure = createEnsure(real, { configPath })

    try {
      await assert.rejects(
        () =>
          ensure.reload({
            model: testCfg.model,
            sampling: {},
            load: { max_memory: testCfg.lowMemoryPreset },
            persist: true,
            force: true,
          }),
        /Splash did not load/,
      )
      assert.equal(await real.serving(server), undefined)
    } finally {
      await real.stop(server)
      rmSync(tmp, { recursive: true, force: true })
    }
  },
)
