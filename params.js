// Splash-only model load & sampling parameter validation, persistence, and CLI flag builder.
// Defaults live in a dedicated JSON file and never modify global OpenCode provider configs.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, isAbsolute, join, resolve, sep } from "node:path"

export const CONFIG_VERSION = 1
export const DEFAULT_PROVIDER_ID = "splash"
export const DEFAULT_UI_CONFIG = Object.freeze({
  robotAnimation: true,
})
export const DEFAULT_SERVER_CONFIG = Object.freeze({
  url: "http://127.0.0.1:8000",
  command: Object.freeze(["splash", "serve"]),
  modelDir: "~/models",
  extraArgs: Object.freeze([]),
  draftModels: Object.freeze({}),
  startTimeoutMs: 240000,
  stopTimeoutMs: 15000,
  requestTimeoutMs: 3000,
  busyWaitSeconds: 300,
})

export function getDefaultConfigPath() {
  if (process.env.SPLASH_AUTOLOAD_CONFIG) return process.env.SPLASH_AUTOLOAD_CONFIG
  const configHome = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")
  return join(configHome, "opencode", "splash-autoload.json")
}

export const DEFAULT_CONFIG_PATH = getDefaultConfigPath()

export function expandHome(filePath) {
  if (typeof filePath !== "string") return filePath
  if (filePath === "~") return homedir()
  if (filePath.startsWith("~/")) return join(homedir(), filePath.slice(2))
  return filePath
}

export function parseServerUrl(urlStr = DEFAULT_SERVER_CONFIG.url) {
  let parsed
  try {
    parsed = new globalThis.URL(urlStr)
  } catch {
    return null
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
  const defaultPort = parsed.protocol === "https:" ? 443 : 80
  const port = parsed.port ? Number(parsed.port) : defaultPort
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null
  const hostname = parsed.hostname
  const isLocal = hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1" || hostname === "[::1]"
  return {
    url: parsed.origin + (parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "")),
    origin: parsed.origin,
    hostname,
    port,
    isLocal,
  }
}

export function defaultServerConfig() {
  return {
    url: DEFAULT_SERVER_CONFIG.url,
    command: [...DEFAULT_SERVER_CONFIG.command],
    modelDir: DEFAULT_SERVER_CONFIG.modelDir,
    extraArgs: [],
    draftModels: {},
    startTimeoutMs: DEFAULT_SERVER_CONFIG.startTimeoutMs,
    stopTimeoutMs: DEFAULT_SERVER_CONFIG.stopTimeoutMs,
    requestTimeoutMs: DEFAULT_SERVER_CONFIG.requestTimeoutMs,
    busyWaitSeconds: DEFAULT_SERVER_CONFIG.busyWaitSeconds,
  }
}

export const KV_FORMATS = Object.freeze(["int8", "bf16", "nvfp4", "q4_gs32_zpf16"])
export const REASONING_EFFORTS = Object.freeze(["none", "minimal", "low", "medium", "high", "xhigh", "max"])

export const SAMPLING_FIELDS = Object.freeze([
  {
    key: "temperature",
    label: "Temperature",
    hint: "0 to 2 (blank = family default)",
    kind: "number",
    validate: (v) => v >= 0 && v <= 2,
    requirement: "a number in [0, 2]",
  },
  {
    key: "repetition_penalty",
    label: "Repetition penalty",
    hint: "> 0, e.g. 1.05 (blank = 1.0)",
    kind: "number",
    validate: (v) => v > 0,
    requirement: "a positive number",
  },
  {
    key: "top_p",
    label: "Top P",
    hint: "(0, 1] (blank = family default)",
    kind: "number",
    validate: (v) => v > 0 && v <= 1,
    requirement: "a number in (0, 1]",
  },
  {
    key: "top_k",
    label: "Top K",
    hint: "integer >= -1 (0/-1 disabled)",
    kind: "integer",
    validate: (v) => Number.isInteger(v) && v >= -1,
    requirement: "an integer >= -1 (0 or -1 to disable)",
  },
  {
    key: "min_p",
    label: "Min P",
    hint: "0 to 1 (blank = family default)",
    kind: "number",
    validate: (v) => v >= 0 && v <= 1,
    requirement: "a number in [0, 1]",
  },
  {
    key: "presence_penalty",
    label: "Presence penalty",
    hint: "-2 to 2 (blank = 0.0)",
    kind: "number",
    validate: (v) => v >= -2 && v <= 2,
    requirement: "a number in [-2, 2]",
  },
  {
    key: "frequency_penalty",
    label: "Frequency penalty",
    hint: "-2 to 2 (blank = 0.0)",
    kind: "number",
    validate: (v) => v >= -2 && v <= 2,
    requirement: "a number in [-2, 2]",
  },
])

export const LOAD_FIELDS = Object.freeze([
  {
    key: "max_context",
    flag: "--max-context",
    label: "Max context",
    hint: "e.g. 128K, 256K, 1M (blank = auto)",
    kind: "tokens",
    validate: (v) => /^\d+[KM]?$/i.test(v) && parseInt(v, 10) > 0,
    requirement: "a positive token count with optional K/M suffix (e.g. 128K, 1M)",
  },
  {
    key: "max_memory",
    flag: "--max-memory",
    label: "Max memory",
    hint: "e.g. 28G, 32G (blank = auto)",
    kind: "size",
    validate: (v) => /^\d+(\.\d+)?[KMG]?$/i.test(v) && parseFloat(v) > 0,
    requirement: "a positive size with optional K/M/G suffix (e.g. 28G)",
  },
  {
    key: "kv_format",
    flag: "--kv-format",
    label: "KV format",
    hint: `${KV_FORMATS.join(" | ")} (blank = auto/int8)`,
    kind: "enum",
    values: KV_FORMATS,
    validate: (v) => KV_FORMATS.includes(v),
    requirement: `one of: ${KV_FORMATS.join(", ")}`,
  },
  {
    key: "reasoning_effort",
    flag: "--default-reasoning-effort",
    label: "Reasoning effort",
    hint: `${REASONING_EFFORTS.join(" | ")} (blank = template default; no reload)`,
    kind: "enum",
    values: REASONING_EFFORTS,
    validate: (v) => REASONING_EFFORTS.includes(v),
    requirement: `one of: ${REASONING_EFFORTS.join(", ")}`,
  },
])

const SAMPLING_BY_KEY = new Map(SAMPLING_FIELDS.map((f) => [f.key, f]))
const LOAD_BY_KEY = new Map(LOAD_FIELDS.map((f) => [f.key, f]))
export const RELOAD_REQUIRED_LOAD_KEYS = Object.freeze(["max_context", "max_memory", "kv_format"])

export function needsReload(prevConfig = emptyConfig(), nextConfig = emptyConfig()) {
  const prevLoad = prevConfig?.load ?? {}
  const nextLoad = nextConfig?.load ?? {}
  for (const key of RELOAD_REQUIRED_LOAD_KEYS) {
    if ((prevLoad[key] ?? null) !== (nextLoad[key] ?? null)) return true
  }
  const prevSampling = prevConfig?.sampling ?? {}
  const nextSampling = nextConfig?.sampling ?? {}
  for (const field of SAMPLING_FIELDS) {
    if ((prevSampling[field.key] ?? null) !== (nextSampling[field.key] ?? null)) return true
  }
  return false
}

export function resolveModelPath(model, modelDir = DEFAULT_SERVER_CONFIG.modelDir) {
  if (!model || typeof model !== "string" || isAbsolute(model)) return null
  const baseDir = resolve(expandHome(modelDir))
  const candidate = resolve(baseDir, model)
  if (candidate === baseDir || !candidate.startsWith(baseDir + sep)) return null
  return candidate
}

export function defaultUiConfig() {
  return {
    robotAnimation: DEFAULT_UI_CONFIG.robotAnimation,
  }
}

export function emptyConfig() {
  return {
    version: CONFIG_VERSION,
    providerId: DEFAULT_PROVIDER_ID,
    server: defaultServerConfig(),
    ui: defaultUiConfig(),
    sampling: {},
    load: {},
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function isBlank(value) {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "")
}

export function validateServerConfig(rawServer) {
  const errors = []
  const server = defaultServerConfig()
  if (rawServer === undefined || rawServer === null) {
    return { ok: true, errors, server }
  }
  if (!isPlainObject(rawServer)) {
    return { ok: false, errors: ["server must be an object"], server }
  }

  const allowedKeys = new Set(Object.keys(server))
  for (const key of Object.keys(rawServer)) {
    if (!allowedKeys.has(key)) errors.push(`Unknown server setting: ${key}`)
  }

  if (rawServer.url !== undefined && !isBlank(rawServer.url)) {
    const parsed = typeof rawServer.url === "string" ? parseServerUrl(rawServer.url.trim()) : null
    if (!parsed) errors.push("server.url must be a valid http:// or https:// URL")
    else server.url = parsed.url
  }

  if (rawServer.command !== undefined && rawServer.command !== null) {
    if (
      !Array.isArray(rawServer.command) ||
      rawServer.command.length === 0 ||
      !rawServer.command.every((part) => typeof part === "string" && part.trim() !== "")
    ) {
      errors.push("server.command must be a non-empty array of non-empty strings")
    } else {
      server.command = rawServer.command.map((part) => part.trim())
    }
  }

  if (rawServer.modelDir !== undefined && !isBlank(rawServer.modelDir)) {
    if (typeof rawServer.modelDir !== "string") errors.push("server.modelDir must be a non-empty string path")
    else server.modelDir = rawServer.modelDir.trim()
  }

  if (rawServer.extraArgs !== undefined && rawServer.extraArgs !== null) {
    if (!Array.isArray(rawServer.extraArgs) || !rawServer.extraArgs.every((part) => typeof part === "string")) {
      errors.push("server.extraArgs must be an array of strings")
    } else {
      server.extraArgs = [...rawServer.extraArgs]
    }
  }

  if (rawServer.draftModels !== undefined && rawServer.draftModels !== null) {
    if (!isPlainObject(rawServer.draftModels)) {
      errors.push("server.draftModels must be an object mapping model names to paths")
    } else {
      const nextDrafts = {}
      for (const [k, v] of Object.entries(rawServer.draftModels)) {
        if (isBlank(v)) continue
        if (typeof v !== "string") {
          errors.push(`server.draftModels.${k} must be a non-empty string path`)
          continue
        }
        nextDrafts[k] = v.trim()
      }
      server.draftModels = nextDrafts
    }
  }

  for (const key of ["startTimeoutMs", "stopTimeoutMs", "requestTimeoutMs", "busyWaitSeconds"]) {
    const val = rawServer[key]
    if (val === undefined || val === null || val === "") continue
    const num = typeof val === "number" ? val : Number(String(val).trim())
    if (!Number.isInteger(num) || num <= 0) {
      errors.push(`server.${key} must be a positive integer`)
    } else {
      server[key] = num
    }
  }

  return { ok: errors.length === 0, errors, server }
}

export function validateUiConfig(rawUi) {
  const errors = []
  const ui = defaultUiConfig()
  if (rawUi === undefined || rawUi === null) {
    return { ok: true, errors, ui }
  }
  if (!isPlainObject(rawUi)) {
    return { ok: false, errors: ["ui must be an object"], ui }
  }
  for (const key of Object.keys(rawUi)) {
    if (key !== "robotAnimation") errors.push(`Unknown ui setting: ${key}`)
  }
  if (rawUi.robotAnimation !== undefined) {
    if (typeof rawUi.robotAnimation !== "boolean") {
      errors.push("ui.robotAnimation must be a boolean")
    } else {
      ui.robotAnimation = rawUi.robotAnimation
    }
  }
  return { ok: errors.length === 0, errors, ui }
}

export function validateConfig(input = {}) {
  const errors = []
  let providerId = DEFAULT_PROVIDER_ID
  if (input?.providerId !== undefined && !isBlank(input.providerId)) {
    if (typeof input.providerId !== "string") {
      errors.push("providerId must be a non-empty string")
    } else {
      providerId = input.providerId.trim()
    }
  }

  const serverCheck = validateServerConfig(input?.server)
  errors.push(...serverCheck.errors)

  const uiCheck = validateUiConfig(input?.ui)
  errors.push(...uiCheck.errors)

  const paramCheck = validateParams({ sampling: input?.sampling, load: input?.load })
  errors.push(...paramCheck.errors)

  return {
    ok: errors.length === 0,
    errors,
    config: {
      version: CONFIG_VERSION,
      providerId,
      server: serverCheck.server,
      ui: uiCheck.ui,
      sampling: paramCheck.config.sampling,
      load: paramCheck.config.load,
    },
  }
}

export function validateParams(input = {}) {
  const errors = []
  const sampling = {}
  const load = {}

  const rawSampling = input?.sampling ?? {}
  if (rawSampling && typeof rawSampling === "object" && !Array.isArray(rawSampling)) {
    for (const [key, raw] of Object.entries(rawSampling)) {
      const field = SAMPLING_BY_KEY.get(key)
      if (!field) {
        errors.push(`Unknown sampling parameter: ${key}`)
        continue
      }
      if (isBlank(raw)) continue
      const num = typeof raw === "number" ? raw : Number(String(raw).trim())
      if (!Number.isFinite(num)) {
        errors.push(`${key} must be ${field.requirement}`)
        continue
      }
      if (!field.validate(num)) {
        errors.push(`${key} must be ${field.requirement}`)
        continue
      }
      sampling[key] = num
    }
  } else if (rawSampling !== undefined) {
    errors.push("sampling must be an object")
  }

  const rawLoad = input?.load ?? {}
  if (rawLoad && typeof rawLoad === "object" && !Array.isArray(rawLoad)) {
    for (const [key, raw] of Object.entries(rawLoad)) {
      const field = LOAD_BY_KEY.get(key)
      if (!field) {
        errors.push(`Unknown load parameter: ${key}`)
        continue
      }
      if (isBlank(raw)) continue
      const str = String(raw).trim()
      const normalized = field.kind === "tokens" || field.kind === "size" ? str.toUpperCase() : str.toLowerCase()
      if (!field.validate(normalized)) {
        errors.push(`${key} must be ${field.requirement}`)
        continue
      }
      load[key] = normalized
    }
  } else if (rawLoad !== undefined) {
    errors.push("load must be an object")
  }

  return {
    ok: errors.length === 0,
    errors,
    config: { version: CONFIG_VERSION, sampling, load },
  }
}

export function buildSplashArgs(config = emptyConfig()) {
  const args = []
  const sampling = config?.sampling ?? {}
  for (const field of SAMPLING_FIELDS) {
    const val = sampling[field.key]
    if (!isBlank(val)) args.push("--sampling-default", `${field.key}=${val}`)
  }
  const load = config?.load ?? {}
  for (const field of LOAD_FIELDS) {
    const val = load[field.key]
    if (!isBlank(val)) args.push(field.flag, String(val))
  }
  return args
}

export function loadConfig(configPath = getDefaultConfigPath()) {
  if (!existsSync(configPath)) {
    return { configured: false, configPath, config: emptyConfig(), errors: [] }
  }
  try {
    const parsed = JSON.parse(readFileSync(configPath, "utf8"))
    const result = validateConfig(parsed)
    return {
      configured: true,
      configPath,
      config: result.ok ? result.config : emptyConfig(),
      errors: result.errors,
    }
  } catch (err) {
    return {
      configured: true,
      configPath,
      config: emptyConfig(),
      errors: [`Failed to parse ${configPath}: ${err.message}`],
    }
  }
}

export function saveConfig(input, configPath = getDefaultConfigPath()) {
  const existing = existsSync(configPath) ? loadConfig(configPath).config : emptyConfig()
  const merged = {
    providerId: input?.providerId !== undefined ? input.providerId : existing.providerId,
    server:
      input?.server !== undefined
        ? isPlainObject(input.server)
          ? { ...existing.server, ...input.server }
          : input.server
        : existing.server,
    ui:
      input?.ui !== undefined
        ? isPlainObject(input.ui)
          ? { ...existing.ui, ...input.ui }
          : input.ui
        : existing.ui,
    sampling: input?.sampling ?? {},
    load: input?.load ?? {},
  }
  const result = validateConfig(merged)
  if (!result.ok) {
    const err = new Error(`Invalid Splash parameters:\n${result.errors.join("\n")}`)
    err.code = "invalid_params"
    err.errors = result.errors
    throw err
  }
  const dir = dirname(configPath)
  mkdirSync(dir, { recursive: true })
  const tmpPath = join(dir, `.splash-autoload.${process.pid}.${Date.now()}.tmp`)
  try {
    writeFileSync(tmpPath, JSON.stringify(result.config, null, 2) + "\n", "utf8")
    renameSync(tmpPath, configPath)
  } catch (err) {
    rmSync(tmpPath, { force: true })
    throw err
  }
  return { configured: true, configPath, config: result.config }
}
