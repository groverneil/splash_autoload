// Splash-only model load & sampling parameter validation, persistence, and CLI flag builder.
// Defaults live in a dedicated JSON file and never modify global OpenCode provider configs.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

export const CONFIG_VERSION = 1

export function getDefaultConfigPath() {
  return process.env.SPLASH_AUTOLOAD_CONFIG || join(homedir(), ".config", "opencode", "splash-autoload.json")
}

export const DEFAULT_CONFIG_PATH = getDefaultConfigPath()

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

export function emptyConfig() {
  return { version: CONFIG_VERSION, sampling: {}, load: {} }
}

function isBlank(value) {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "")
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
    const result = validateParams(parsed)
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
  const result = validateParams(input)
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
