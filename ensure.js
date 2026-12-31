// Makes sure Splash is serving `model`, starting, unloading, or switching it with Splash-only CLI args.
import { execFile, spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import {
  buildSplashArgs,
  getDefaultConfigPath,
  loadConfig as defaultLoadConfig,
  needsReload,
  saveConfig as defaultSaveConfig,
  validateParams,
} from "./params.js"
import { createLineTracker, createProgressState } from "./progress.js"

export const URL = "http://127.0.0.1:8000"
const PORT = 8000
const START_TIMEOUT_MS = 240000
const STOP_TIMEOUT_MS = 15000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const get = async (path) => {
  try {
    const r = await fetch(URL + path, { signal: AbortSignal.timeout(3000) })
    return r.ok ? await r.json() : undefined
  } catch {}
}

function findListenerPids(port = PORT) {
  return new Promise((resolve) => {
    execFile("/usr/sbin/lsof", [`-tiTCP:${port}`, "-sTCP:LISTEN"], { timeout: 3000 }, (err, stdout) => {
      if (err || !stdout) return resolve([])
      const pids = stdout
        .split(/\r?\n/)
        .map((line) => Number(line.trim()))
        .filter((pid) => Number.isInteger(pid) && pid > 0)
      resolve([...new Set(pids)])
    })
  })
}

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export const real = {
  models: () => get("/v1/models"),
  status: () => get("/status"),
  serving: async () => (await get("/v1/models"))?.data?.[0]?.id,
  busy: async () => ((await get("/status"))?.active_requests?.length ?? 0) > 0,
  onDisk: (model) => {
    if (!model || typeof model !== "string") return false
    return (
      existsSync(join(homedir(), "models", model)) ||
      existsSync(join(homedir(), ".cache/huggingface/hub", "models--" + model.split(":")[0].replaceAll("/", "--")))
    )
  },
  // Reuses splash-start from ~/.zshrc and forwards Splash-only CLI flags as extra args.
  start: (model, args = [], onStatus) =>
    new Promise((resolve) => {
      const tracker = createLineTracker({ tailSize: 4, onStatus })
      let child
      let timedOut = false
      let settled = false

      const finish = (ok, code) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        tracker.flush()
        resolve({ ok, code, timedOut, log: tracker.tail() })
      }

      try {
        child = spawn("/bin/zsh", ["-ic", 'splash-start "$1" "${@:2}"', "zsh", model, ...args], {
          stdio: ["ignore", "pipe", "pipe"],
        })
      } catch (err) {
        return resolve({ ok: false, code: null, timedOut: false, log: err.message })
      }

      const timer = setTimeout(() => {
        timedOut = true
        try {
          child.kill("SIGTERM")
        } catch {}
      }, START_TIMEOUT_MS)

      child.stdout?.on("data", (chunk) => tracker.push(chunk))
      child.stderr?.on("data", (chunk) => tracker.push(chunk))
      child.on("error", (err) => {
        tracker.push(`Error · ${err.message}\n`)
        finish(false, null)
      })
      child.on("close", (code) => {
        finish(!timedOut && code === 0, code)
      })
    }),
  stop: async () => {
    const pids = await findListenerPids(PORT)
    if (pids.length === 0) return { stopped: true, pids: [] }

    for (const pid of pids) {
      try {
        process.kill(pid, "SIGTERM")
      } catch {}
    }

    const deadline = Date.now() + STOP_TIMEOUT_MS
    while (Date.now() < deadline) {
      const anyAlive = pids.some(isAlive)
      const up = (await get("/v1/models")) !== undefined
      if (!anyAlive && !up) return { stopped: true, pids }
      await sleep(250)
    }

    for (const pid of pids) {
      if (isAlive(pid)) {
        try {
          process.kill(pid, "SIGKILL")
        } catch {}
      }
    }
    await sleep(300)
    return { stopped: !pids.some(isAlive), pids }
  },
  sleep,
}

export function createEnsure(io = real, options = 300) {
  const opts = typeof options === "number" ? { maxWait: options } : options ?? {}
  const maxWait = opts.maxWait ?? 300
  const onProgress = opts.onProgress
  const loadConfig = opts.loadConfig ?? defaultLoadConfig
  const saveConfig = opts.saveConfig ?? defaultSaveConfig
  const getConfigPath = () => opts.configPath ?? getDefaultConfigPath()
  const now = opts.now ?? (() => Date.now())

  let queue = Promise.resolve()
  let loading = false
  let lastLaunchedModel = null
  let lastLaunchedArgs = []
  let progress = createProgressState(null)

  const emit = (patch) => {
    const startedAt = patch.startedAt !== undefined ? patch.startedAt : progress.startedAt
    const elapsedMs = startedAt ? Math.max(0, now() - startedAt) : 0
    progress = {
      ...progress,
      ...patch,
      startedAt,
      elapsedMs,
    }
    if (onProgress) onProgress({ ...progress })
  }

  const enqueue = (fn) => {
    const next = queue.then(fn)
    queue = next.catch(() => {})
    return next
  }

  const waitWhileBusy = async (model) => {
    for (let i = 0; await io.busy(); i++) {
      if (i >= maxWait) {
        throw new Error("Splash is busy with another model. Try again when it finishes.")
      }
      emit({
        model,
        phase: "waiting",
        stepsDone: null,
        stepsTotal: null,
        percent: null,
        message: `Waiting for active request (${i}s)`,
      })
      await io.sleep(1000)
    }
  }

  const startAndVerify = async (model, args) => {
    emit({
      model,
      phase: "starting",
      stepsDone: null,
      stepsTotal: null,
      percent: null,
      message: args.length ? `Starting with ${args.length / 2} override flag(s)` : "Starting Splash",
    })

    const res = await io.start(model, args, (parsed) => {
      emit({
        model,
        phase: parsed.phase,
        stepsDone: parsed.stepsDone,
        stepsTotal: parsed.stepsTotal,
        percent: parsed.percent,
        message: parsed.message,
      })
    })
    const log = typeof res === "string" ? res : res?.log ?? ""
    if ((await io.serving()) !== model) {
      throw new Error(`Splash did not load ${model}:\n${log}`)
    }
    lastLaunchedModel = model
    lastLaunchedArgs = [...args]
    emit({
      model,
      phase: "ready",
      stepsDone: null,
      stepsTotal: null,
      percent: 100,
      message: `Ready · ${model}`,
    })
  }

  const runEnsure = async (model) => {
    if ((await io.serving()) === model) {
      return
    }
    if (!io.onDisk(model)) {
      throw new Error(`${model} is not downloaded. Run once in a terminal: splash-start ${model}`)
    }

    loading = true
    progress = createProgressState(model)
    emit({ startedAt: now(), model, phase: "starting", message: `Preparing ${model}` })

    try {
      await waitWhileBusy(model)
      const { config } = loadConfig(getConfigPath())
      const args = buildSplashArgs(config)
      await startAndVerify(model, args)
    } catch (err) {
      emit({
        model,
        phase: "error",
        percent: null,
        message: err.message.split("\n")[0],
      })
      throw err
    } finally {
      loading = false
    }
  }

  const runReload = async ({ model, sampling, load, persist = true, force = false } = {}) => {
    const validated = validateParams({ sampling, load })
    if (!validated.ok) {
      const err = new Error(`Invalid Splash parameters:\n${validated.errors.join("\n")}`)
      err.code = "invalid_params"
      err.errors = validated.errors
      throw err
    }

    const currentServing = await io.serving()
    const target = model || lastLaunchedModel || currentServing
    if (!target || (!io.onDisk(target) && currentServing !== target)) {
      const err = new Error(
        target
          ? `${target} is not a local Splash model.`
          : "No active or local Splash model found to reload.",
      )
      err.code = "not_splash_model"
      err.model = target ?? ""
      throw err
    }

    const prevConfig = loadConfig(getConfigPath()).config
    if (!force && currentServing === target && !needsReload(prevConfig, validated.config)) {
      if (persist !== false) {
        saveConfig(validated.config, getConfigPath())
      }
      return {
        model: target,
        args: [...lastLaunchedArgs],
        defaults: validated.config,
        serving: currentServing,
        reloaded: false,
      }
    }

    loading = true
    progress = createProgressState(target)
    emit({ startedAt: now(), model: target, phase: "waiting", message: `Reloading ${target}` })

    try {
      // Strict order: wait if busy -> unload Splash -> persist JSON defaults -> load with CLI args -> verify.
      await waitWhileBusy(target)

      emit({
        model: target,
        phase: "unloading",
        stepsDone: null,
        stepsTotal: null,
        percent: null,
        message: "Unloading Splash...",
      })
      if (typeof io.stop === "function") {
        await io.stop()
      }

      if (persist !== false) {
        emit({
          model: target,
          phase: "saving",
          stepsDone: null,
          stepsTotal: null,
          percent: null,
          message: "Saving defaults JSON...",
        })
        saveConfig(validated.config, getConfigPath())
      }

      const args = buildSplashArgs(validated.config)
      await startAndVerify(target, args)

      return {
        model: target,
        args,
        defaults: validated.config,
        serving: await io.serving(),
        reloaded: true,
      }
    } catch (err) {
      emit({
        model: target,
        phase: "error",
        percent: null,
        message: err.message.split("\n")[0],
      })
      throw err
    } finally {
      loading = false
    }
  }

  const ensure = (model) => enqueue(() => runEnsure(model))
  ensure.reload = (input) => enqueue(() => runReload(input))
  ensure.getSnapshot = () => ({
    loading,
    lastLaunchedModel,
    lastLaunchedArgs: [...lastLaunchedArgs],
    progress: { ...progress },
  })
  return ensure
}
