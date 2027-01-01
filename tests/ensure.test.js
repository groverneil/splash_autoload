import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { buildLaunchArgs, createEnsure, real } from "../ensure.js"

test("ensure skips start on fast path when requested model is already serving", async () => {
  let starts = 0
  const ensure = createEnsure({
    serving: async () => "org/model",
    busy: async () => false,
    onDisk: () => false,
    start: async () => {
      starts++
      return { ok: true, log: "" }
    },
    sleep: async () => {},
  })
  await ensure("org/model")
  assert.equal(starts, 0)
})

test("ensure throws when model is missing from disk", async () => {
  const ensure = createEnsure({
    serving: async () => undefined,
    busy: async () => false,
    onDisk: () => false,
    start: async () => ({ ok: true, log: "" }),
    sleep: async () => {},
  })
  await assert.rejects(() => ensure("org/missing"), /not found in/)
})

test("buildLaunchArgs resolves model strictly inside modelDir and real.onDisk ignores HF cache", () => {
  const args = buildLaunchArgs("org/model", ["--max-memory", "24G"], {
    url: "http://127.0.0.1:9001",
    modelDir: "/opt/models",
    extraArgs: ["--persistent-cache"],
    draftModels: { "org/model": "meta/draft" },
  })
  assert.deepEqual(args, [
    "--model",
    "org/model",
    "--model-dir",
    "/opt/models/org/model",
    "--host",
    "127.0.0.1",
    "--port",
    "9001",
    "--persistent-cache",
    "--draft-model",
    "/opt/models/meta/draft",
    "--max-memory",
    "24G",
  ])
  assert.throws(() => buildLaunchArgs("../escape", [], { modelDir: "/opt/models" }), /Invalid model path/)

  const root = mkdtempSync(join(tmpdir(), "splash-models-"))
  try {
    mkdirSync(join(root, "org", "present"), { recursive: true })
    assert.equal(real.onDisk("org/present", { modelDir: root }), true)
    assert.equal(real.onDisk("org/missing", { modelDir: root }), false)
    mkdirSync(join(root, "org", "repo-GGUF", "UD-Q4_K_M"), { recursive: true })
    assert.equal(real.onDisk("org/repo-GGUF:UD-Q4_K_M", { modelDir: root }), true)
    assert.equal(real.onDisk("org/repo-GGUF:UD-Q5_K_XL", { modelDir: root }), false)
    const gguf = buildLaunchArgs("org/repo-GGUF:UD-Q4_K_M", [], { modelDir: root })
    assert.deepEqual(gguf.slice(0, 4), [
      "--model",
      "org/repo-GGUF:UD-Q4_K_M",
      "--model-dir",
      join(root, "org", "repo-GGUF", "UD-Q4_K_M"),
    ])
    assert.equal(real.onDisk("../outside", { modelDir: root }), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("ensure fails immediately when io.start reports failure", async () => {
  const ensure = createEnsure({
    serving: async () => undefined,
    busy: async () => false,
    onDisk: () => true,
    start: async () => ({ ok: false, code: 1, log: "Error · Insufficient memory" }),
    sleep: async () => {},
  })
  await assert.rejects(() => ensure("org/model"), /Insufficient memory/)
})

test("ensure waits while busy, times out at maxWait, and recovers queue after failure", async () => {
  let busyCalls = 0
  let serving = "org/old"
  const ensure = createEnsure(
    {
      serving: async () => serving,
      busy: async () => {
        busyCalls++
        return busyCalls <= 3
      },
      onDisk: () => true,
      start: async (model) => {
        serving = model
        return { ok: true, log: "" }
      },
      sleep: async () => {},
    },
    { maxWait: 2 },
  )

  await assert.rejects(() => ensure("org/new"), /busy with another model/)
  // Queue must remain usable after a failed request.
  await ensure("org/new")
  assert.equal(serving, "org/new")
})

function switchingIo(overrides = {}) {
  const calls = []
  let serving = "org/old"
  const io = {
    serving: async () => serving,
    isSplash: async () => true,
    busy: async () => false,
    onDisk: () => true,
    stop: async () => {
      calls.push("stop")
      serving = undefined
      return { stopped: true, pids: [1] }
    },
    start: async (model) => {
      calls.push(`start ${model}`)
      if (serving) return { ok: false, code: 1, log: `Splash is already serving ${serving}` }
      serving = model
      return { ok: true, log: "" }
    },
    sleep: async () => {},
    ...overrides,
  }
  return { io, calls }
}

test("ensure unloads the current model before starting a different one", async () => {
  const { io, calls } = switchingIo()
  const phases = []
  const ensure = createEnsure(io, { onProgress: (p) => phases.push(p.phase) })
  await ensure("org/new")
  await ensure("org/new")
  assert.deepEqual(calls, ["stop", "start org/new"])
  assert.deepEqual(phases, ["starting", "unloading", "starting", "ready"])
})

test("ensure never stops the running server when the switch cannot go ahead", async () => {
  const missing = switchingIo({ onDisk: () => false })
  await assert.rejects(() => createEnsure(missing.io)("org/new"), /not found in/)
  assert.deepEqual(missing.calls, [])

  const busy = switchingIo({ busy: async () => true })
  await assert.rejects(() => createEnsure(busy.io, { maxWait: 1 })("org/new"), /busy with another model/)
  assert.deepEqual(busy.calls, [])

  const foreign = switchingIo({ isSplash: async () => false })
  await assert.rejects(() => createEnsure(foreign.io)("org/new"), /in use by another program/)
  assert.deepEqual(foreign.calls, [])
})

test("ensure reports a failed unload instead of starting a second Splash", async () => {
  const stuck = switchingIo({ stop: async () => ({ stopped: false, pids: [1] }) })
  await assert.rejects(() => createEnsure(stuck.io)("org/new"), /Could not stop Splash/)
  assert.deepEqual(stuck.calls, [])
})

test("ensure passes saved Splash CLI args and emits live loading/warming/ready progress", async () => {
  const events = []
  let receivedArgs = null
  let serving = undefined

  const ensure = createEnsure(
    {
      serving: async () => serving,
      busy: async () => false,
      onDisk: () => true,
      start: async (model, args, onStatus) => {
        receivedArgs = args
        onStatus({ phase: "loading", stepsDone: null, stepsTotal: null, percent: null, message: "Loading" })
        onStatus({ phase: "warming", stepsDone: 2, stepsTotal: 4, percent: 50, message: "Warming up (2/4)" })
        serving = model
        return { ok: true, log: "" }
      },
      sleep: async () => {},
    },
    {
      loadConfig: () => ({
        configured: true,
        configPath: "/tmp/splash.json",
        config: { version: 1, sampling: { temperature: 0.5 }, load: { max_context: "128K" } },
      }),
      onProgress: (p) => events.push(p),
      now: () => 1000,
    },
  )

  await ensure("org/qwen")
  assert.deepEqual(receivedArgs, ["--sampling-default", "temperature=0.5", "--max-context", "128K"])
  assert.deepEqual(
    events.map((e) => e.phase),
    ["starting", "starting", "loading", "warming", "ready"],
  )
  assert.equal(events[3].percent, 50)
  assert.deepEqual(ensure.getSnapshot().lastLaunchedArgs, receivedArgs)
})

test("reload enforces strict order: wait(busy) -> stop -> saveConfig -> start(args) -> serving", async () => {
  const order = []
  let busyOnce = true
  let serving = "org/qwen"
  let savedConfig = null

  const ensure = createEnsure(
    {
      serving: async () => serving,
      busy: async () => {
        order.push("busy")
        if (busyOnce) {
          busyOnce = false
          return true
        }
        return false
      },
      onDisk: () => true,
      stop: async () => {
        order.push("stop")
        serving = undefined
        return { stopped: true, pids: [123] }
      },
      start: async (model, args) => {
        order.push(`start:${args.join(" ")}`)
        serving = model
        return { ok: true, log: "" }
      },
      sleep: async () => {},
    },
    {
      saveConfig: (cfg) => {
        order.push("saveConfig")
        savedConfig = cfg
      },
    },
  )

  const res = await ensure.reload({
    model: "org/qwen",
    sampling: { temperature: 0.3, repetition_penalty: 1.05 },
    load: { kv_format: "int8" },
    persist: true,
  })

  assert.deepEqual(order, [
    "busy",
    "busy",
    "stop",
    "saveConfig",
    "start:--sampling-default temperature=0.3 --sampling-default repetition_penalty=1.05 --kv-format int8",
  ])
  assert.equal(savedConfig.sampling.temperature, 0.3)
  assert.equal(res.serving, "org/qwen")
})

test("reload refuses invalid params without unloading and refuses non-Splash models", async () => {
  let stopped = false
  const ensure = createEnsure({
    serving: async () => "org/qwen",
    busy: async () => false,
    onDisk: (m) => m === "org/qwen",
    stop: async () => {
      stopped = true
      return { stopped: true, pids: [] }
    },
    start: async () => ({ ok: true, log: "" }),
    sleep: async () => {},
  })

  await assert.rejects(
    () => ensure.reload({ model: "org/qwen", sampling: { temperature: 99 } }),
    (err) => err.code === "invalid_params",
  )
  await assert.rejects(
    () => ensure.reload({ model: "anthropic/claude-sonnet-4", sampling: { temperature: 0.5 } }),
    (err) => err.code === "not_splash_model",
  )
  assert.equal(stopped, false)
})

test("reload does not unload or restart Splash when sampling and load params are unchanged", async () => {
  let stopped = false
  let started = false
  let savedConfig = null

  const ensure = createEnsure(
    {
      serving: async () => "org/qwen",
      busy: async () => false,
      onDisk: () => true,
      stop: async () => {
        stopped = true
        return { stopped: true, pids: [1] }
      },
      start: async () => {
        started = true
        return { ok: true, log: "" }
      },
      sleep: async () => {},
    },
    {
      loadConfig: () => ({
        configured: true,
        configPath: "/tmp/splash.json",
        config: { version: 1, sampling: { temperature: 0.6 }, load: { max_context: "128K" } },
      }),
      saveConfig: (cfg) => {
        savedConfig = cfg
      },
    },
  )

  const res = await ensure.reload({
    model: "org/qwen",
    sampling: { temperature: 0.6 },
    load: { max_context: "128K" },
    persist: true,
  })

  assert.equal(res.reloaded, false)
  assert.equal(stopped, false)
  assert.equal(started, false)
  assert.equal(savedConfig.load.max_context, "128K")
})
