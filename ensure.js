// Makes sure Splash is serving `model`, starting, unloading, or switching it with Splash-only CLI args.
import { execFile, spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { isAbsolute, resolve } from "node:path"
import {
  DEFAULT_SERVER_CONFIG,
  buildSplashArgs,
  defaultServerConfig,
  expandHome,
  getDefaultConfigPath,
  loadConfig as defaultLoadConfig,
  needsReload,
  parseServerUrl,
  resolveModelPath,
  saveConfig as defaultSaveConfig,
  validateParams,
} from "./params.js"
import { createLineTracker, createProgressState } from "./progress.js"

export const URL = DEFAULT_SERVER_CONFIG.url
const POLL_INTERVAL_MS = 500
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function resolveServer(server) {
  const base = defaultServerConfig()
  const merged = server && typeof server === "object" ? { ...base, ...server } : base
  const parsed = parseServerUrl(merged.url) ?? parseServerUrl(DEFAULT_SERVER_CONFIG.url)
  return {
    ...merged,
    url: parsed.url,
    hostname: parsed.hostname,
    port: parsed.port,
    isLocal: parsed.isLocal,
  }
}

const get = async (server, path) => {
  const srv = resolveServer(server)
  try {
    const r = await fetch(srv.url + path, { signal: AbortSignal.timeout(srv.requestTimeoutMs) })
    return r.ok ? await r.json() : undefined
  } catch {}
}

function findListenerPids(port) {
  return new Promise((resolvePids) => {
    execFile("lsof", [`-tiTCP:${port}`, "-sTCP:LISTEN"], { timeout: 3000 }, (err, stdout) => {
      if (err || !stdout) return resolvePids([])
      const pids = stdout
        .split(/\r?\n/)
        .map((line) => Number(line.trim()))
        .filter((pid) => Number.isInteger(pid) && pid > 0)
      resolvePids([...new Set(pids)])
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

function signalPid(pid, signal, asGroup = false) {
  if (asGroup) {
    try {
      process.kill(-pid, signal)
      return
    } catch {}
  }
  try {
    process.kill(pid, signal)
  } catch {}
}

export function buildLaunchArgs(model, paramArgs = [], server) {
  const srv = resolveServer(server)
  const modelPath = resolveModelPath(model, srv.modelDir)
  if (!modelPath) {
    throw new Error(`Invalid model path "${model}" for modelDir "${srv.modelDir}".`)
  }

  const args = [
    "--model",
    model,
    "--model-dir",
    modelPath,
    "--host",
    srv.hostname,
    "--port",
    String(srv.port),
  ]

  if (Array.isArray(srv.extraArgs) && srv.extraArgs.length > 0) {
    args.push(...srv.extraArgs)
  }

  const draft = srv.draftModels?.[model]
  if (draft && typeof draft === "string") {
    const expanded = expandHome(draft)
    const draftPath = isAbsolute(expanded) ? expanded : resolve(expandHome(srv.modelDir), expanded)
    args.push("--draft-model", draftPath)
  }

  args.push(...paramArgs)
  return args
}

let managedPid = null

export const real = {
  models: (server) => get(server, "/v1/models"),
  status: (server) => get(server, "/status"),
  serving: async (server) => (await get(server, "/v1/models"))?.data?.[0]?.id,
  isSplash: async (server) => (await get(server, "/v1/models"))?.data?.[0]?.owned_by === "splash",
  busy: async (server) => ((await get(server, "/status"))?.active_requests?.length ?? 0) > 0,
  onDisk: (model, server) => {
    const srv = resolveServer(server)
    const modelPath = resolveModelPath(model, srv.modelDir)
    if (!modelPath) return false
    return existsSync(modelPath)
  },
  // Spawns the configured command (default: `splash serve`) directly without a shell wrapper.
  start: (model, args = [], onStatus, server) =>
    new Promise((resolveStart) => {
      const srv = resolveServer(server)
      const tracker = createLineTracker({ tailSize: 4, onStatus })
      let child
      let launchArgs
      let timedOut = false
      let exited = false
      let exitCode = null
      let settled = false
      let pollTimer = null

      try {
        launchArgs = buildLaunchArgs(model, args, srv)
      } catch (err) {
        return resolveStart({ ok: false, code: null, timedOut: false, log: err.message })
      }

      const [bin, ...baseArgs] = srv.command
      const finish = (ok, code) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (pollTimer) clearTimeout(pollTimer)
        tracker.flush()
        resolveStart({ ok, code, timedOut, pid: child?.pid ?? null, log: tracker.tail() })
      }

      try {
        child = spawn(bin, [...baseArgs, ...launchArgs], {
          stdio: ["ignore", "pipe", "pipe"],
          detached: true,
        })
      } catch (err) {
        return resolveStart({ ok: false, code: null, timedOut: false, log: err.message })
      }

      managedPid = child.pid ?? null

      const timer = setTimeout(() => {
        timedOut = true
        if (child.pid) signalPid(child.pid, "SIGTERM", true)
        finish(false, exitCode)
      }, srv.startTimeoutMs)

      child.stdout?.on("data", (chunk) => tracker.push(chunk))
      child.stderr?.on("data", (chunk) => tracker.push(chunk))
      child.on("error", (err) => {
        if (managedPid === child.pid) managedPid = null
        tracker.push(`Error · ${err.message}\n`)
        finish(false, null)
      })
      child.on("close", (code) => {
        exited = true
        exitCode = code
        if (managedPid === child.pid) managedPid = null
        finish(false, code)
      })

      const pollReady = async () => {
        if (settled || exited) return
        const servingModel = (await get(srv, "/v1/models"))?.data?.[0]?.id
        if (settled || exited) return
        if (servingModel === model) {
          child.unref()
          finish(true, null)
          return
        }
        pollTimer = setTimeout(pollReady, POLL_INTERVAL_MS)
      }

      pollTimer = setTimeout(pollReady, POLL_INTERVAL_MS)
    }),
  stop: async (server) => {
    const srv = resolveServer(server)
    const managedAlive = managedPid && isAlive(managedPid)
    const pids = managedAlive
      ? [managedPid]
      : srv.isLocal
        ? await findListenerPids(srv.port)
        : []

    if (pids.length === 0) {
      managedPid = null
      return { stopped: true, pids: [] }
    }

    for (const pid of pids) {
      signalPid(pid, "SIGTERM", pid === managedPid)
    }

    const deadline = Date.now() + srv.stopTimeoutMs
    while (Date.now() < deadline) {
      const anyAlive = pids.some(isAlive)
      const up = (await get(srv, "/v1/models")) !== undefined
      if (!anyAlive && !up) {
        if (managedPid && !isAlive(managedPid)) managedPid = null
        return { stopped: true, pids }
      }
      await sleep(250)
    }

    for (const pid of pids) {
      if (isAlive(pid)) signalPid(pid, "SIGKILL", pid === managedPid)
    }
    await sleep(300)
    const stopped = !pids.some(isAlive)
    if (managedPid && !isAlive(managedPid)) managedPid = null
    return { stopped, pids }
  },
  sleep,
}

export function createEnsure(io = real, options = 300) {
  const opts = typeof options === "number" ? { maxWait: options } : options ?? {}
  const explicitMaxWait = opts.maxWait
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

  const readConfig = () => {
    const loaded = loadConfig(getConfigPath())
    const cfg = loaded?.config ?? {}
    return {
      ...cfg,
      server: resolveServer(cfg.server),
      sampling: cfg.sampling ?? {},
      load: cfg.load ?? {},
    }
  }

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

  const waitWhileBusy = async (model, server) => {
    const maxWait = explicitMaxWait ?? server.busyWaitSeconds
    for (let i = 0; await io.busy(server); i++) {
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

  // Splash refuses to start while another copy is serving, so unload the current model first.
  const unloadCurrent = async (model, server) => {
    const current = await io.serving(server)
    if (!current || typeof io.stop !== "function") return
    if (typeof io.isSplash === "function" && !(await io.isSplash(server))) {
      throw new Error(`${server.url} is in use by another program (serving ${current}). Stop it or change server.url.`)
    }
    emit({
      model,
      phase: "unloading",
      stepsDone: null,
      stepsTotal: null,
      percent: null,
      message: `Unloading ${current}`,
    })
    const res = await io.stop(server)
    if (res?.stopped === false) {
      throw new Error(`Could not stop Splash (serving ${current}) to load ${model}.`)
    }
  }

  const startAndVerify = async (model, args, server) => {
    emit({
      model,
      phase: "starting",
      stepsDone: null,
      stepsTotal: null,
      percent: null,
      message: args.length ? `Starting with ${args.length / 2} override flag(s)` : "Starting Splash",
    })

    const res = await io.start(
      model,
      args,
      (parsed) => {
        emit({
          model,
          phase: parsed.phase,
          stepsDone: parsed.stepsDone,
          stepsTotal: parsed.stepsTotal,
          percent: parsed.percent,
          message: parsed.message,
        })
      },
      server,
    )
    const log = typeof res === "string" ? res : res?.log ?? ""
    if (res && typeof res === "object" && res.ok === false) {
      throw new Error(`Splash did not load ${model}:\n${log}`)
    }
    if ((await io.serving(server)) !== model) {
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
    const cfg = readConfig()
    if ((await io.serving(cfg.server)) === model) {
      return
    }
    if (!io.onDisk(model, cfg.server)) {
      throw new Error(
        `${model} was not found in ${cfg.server.modelDir}. Place the model directory there or update server.modelDir in ${getConfigPath()}.`,
      )
    }

    loading = true
    progress = createProgressState(model)
    emit({ startedAt: now(), model, phase: "starting", message: `Preparing ${model}` })

    try {
      await waitWhileBusy(model, cfg.server)
      const latestCfg = readConfig()
      const args = buildSplashArgs(latestCfg)
      await unloadCurrent(model, latestCfg.server)
      await startAndVerify(model, args, latestCfg.server)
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

    const prevConfig = readConfig()
    const currentServing = await io.serving(prevConfig.server)
    const target = model || lastLaunchedModel || currentServing
    if (!target || (!io.onDisk(target, prevConfig.server) && currentServing !== target)) {
      const err = new Error(
        target
          ? `${target} was not found in ${prevConfig.server.modelDir}.`
          : "No active or local Splash model found to reload.",
      )
      err.code = "not_splash_model"
      err.model = target ?? ""
      throw err
    }

    if (!force && currentServing === target && !needsReload(prevConfig, validated.config)) {
      if (persist !== false) {
        saveConfig(validated.config, getConfigPath())
      }
      return {
        model: target,
        args: [...lastLaunchedArgs],
        defaults: { ...prevConfig, sampling: validated.config.sampling, load: validated.config.load },
        serving: currentServing,
        reloaded: false,
      }
    }

    loading = true
    progress = createProgressState(target)
    emit({ startedAt: now(), model: target, phase: "waiting", message: `Reloading ${target}` })

    try {
      // Strict order: wait if busy -> unload Splash -> persist JSON defaults -> load with CLI args -> verify.
      await waitWhileBusy(target, prevConfig.server)

      emit({
        model: target,
        phase: "unloading",
        stepsDone: null,
        stepsTotal: null,
        percent: null,
        message: "Unloading Splash...",
      })
      if (typeof io.stop === "function") {
        await io.stop(prevConfig.server)
      }

      let savedDefaults = { ...prevConfig, sampling: validated.config.sampling, load: validated.config.load }
      if (persist !== false) {
        emit({
          model: target,
          phase: "saving",
          stepsDone: null,
          stepsTotal: null,
          percent: null,
          message: "Saving defaults JSON...",
        })
        const saved = saveConfig(validated.config, getConfigPath())
        if (saved?.config) savedDefaults = saved.config
      }

      const args = buildSplashArgs(validated.config)
      await startAndVerify(target, args, savedDefaults.server ?? prevConfig.server)

      return {
        model: target,
        args,
        defaults: savedDefaults,
        serving: await io.serving(savedDefaults.server ?? prevConfig.server),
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
