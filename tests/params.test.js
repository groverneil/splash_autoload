import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { buildSplashArgs, loadConfig, needsReload, saveConfig, validateParams } from "../params.js"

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
      reasoning_effort: "HIGH",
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
      reasoning_effort: "high",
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
      reasoning_effort: "turbo",
      nope: "x",
    },
  })
  assert.equal(bad.ok, false)
  assert.equal(bad.errors.length, 13)
})

test("buildSplashArgs emits Splash-only CLI flags and skips unset fields", () => {
  const args = buildSplashArgs({
    version: 1,
    sampling: { temperature: 0.4, repetition_penalty: 1.1 },
    load: { max_context: "128K", kv_format: "int8", reasoning_effort: "high" },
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
    "--default-reasoning-effort",
    "high",
  ])
  assert.deepEqual(buildSplashArgs({ version: 1, sampling: {}, load: {} }), [])
})

test("needsReload returns false for reasoning_effort-only changes and true for load/sampling changes", () => {
  const base = { version: 1, sampling: { temperature: 0.6 }, load: { max_context: "128K", reasoning_effort: "low" } }
  assert.equal(
    needsReload(base, { version: 1, sampling: { temperature: 0.6 }, load: { max_context: "128K", reasoning_effort: "high" } }),
    false,
  )
  assert.equal(
    needsReload(base, { version: 1, sampling: { temperature: 0.6 }, load: { max_context: "128K" } }),
    false,
  )
  assert.equal(
    needsReload(base, { version: 1, sampling: { temperature: 0.6 }, load: { max_context: "256K", reasoning_effort: "low" } }),
    true,
  )
  assert.equal(
    needsReload(base, { version: 1, sampling: { temperature: 0.8 }, load: { max_context: "128K", reasoning_effort: "low" } }),
    true,
  )
})

test("saveConfig and loadConfig round-trip atomically in a dedicated JSON file", () => {
  const dir = mkdtempSync(join(tmpdir(), "splash-params-"))
  try {
    const file = join(dir, "splash-autoload.json")
    assert.equal(loadConfig(file).configured, false)

    saveConfig(
      { sampling: { temperature: 0.7 }, load: { max_context: "64k" } },
      file,
    )
    const raw = JSON.parse(readFileSync(file, "utf8"))
    assert.equal(raw.version, 1)
    assert.equal(raw.sampling.temperature, 0.7)
    assert.equal(raw.load.max_context, "64K")

    const loaded = loadConfig(file)
    assert.equal(loaded.configured, true)
    assert.deepEqual(loaded.errors, [])
    assert.deepEqual(loaded.config, raw)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
