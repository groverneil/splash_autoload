// Pure slider & preset-stepper metadata and math for the Splash TUI dialog.
import { KV_FORMATS, REASONING_EFFORTS } from "./params.js"

export function buildMemoryPresets(totalBytes) {
  const totalGiB = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes / 1024 ** 3 : 0
  if (totalGiB < 4) return [null, "8G", "12G", "16G", "24G", "32G"]
  const maxGiB = Math.max(2, Math.floor(totalGiB * 0.9))
  const step = totalGiB <= 16 ? 2 : totalGiB <= 36 ? 4 : totalGiB <= 64 ? 8 : totalGiB <= 128 ? 16 : 32
  const start = Math.max(step, Math.floor((totalGiB * 0.25) / step) * step)
  const options = [null]
  for (let g = start; g <= maxGiB; g += step) options.push(`${g}G`)
  if (options.length === 1) options.push(`${maxGiB}G`)
  return options
}

export function getSliderRows(totalMemoryBytes) {
  const memoryOptions = buildMemoryPresets(totalMemoryBytes)
  return SLIDER_ROWS.map((row) =>
    row.key === "max_memory" ? { ...row, options: memoryOptions } : row,
  )
}

export const SLIDER_ROWS = Object.freeze([
  // Sampling sliders
  {
    group: "sampling",
    key: "temperature",
    label: "Temperature",
    kind: "slider",
    min: 0,
    max: 2,
    step: 0.05,
    fineStep: 0.01,
    decimals: 2,
    fallback: 1.0,
  },
  {
    group: "sampling",
    key: "repetition_penalty",
    label: "Repetition pen.",
    kind: "slider",
    min: 0.8,
    max: 2.0,
    step: 0.05,
    fineStep: 0.01,
    decimals: 2,
    fallback: 1.0,
  },
  {
    group: "sampling",
    key: "top_p",
    label: "Top P",
    kind: "slider",
    min: 0.05,
    max: 1.0,
    step: 0.05,
    fineStep: 0.01,
    decimals: 2,
    fallback: 1.0,
  },
  {
    group: "sampling",
    key: "top_k",
    label: "Top K",
    kind: "slider",
    min: 0,
    max: 200,
    step: 5,
    fineStep: 1,
    decimals: 0,
    fallback: 0,
  },
  {
    group: "sampling",
    key: "min_p",
    label: "Min P",
    kind: "slider",
    min: 0,
    max: 1.0,
    step: 0.02,
    fineStep: 0.01,
    decimals: 2,
    fallback: 0.0,
  },
  {
    group: "sampling",
    key: "presence_penalty",
    label: "Presence pen.",
    kind: "slider",
    min: -2,
    max: 2,
    step: 0.1,
    fineStep: 0.05,
    decimals: 2,
    fallback: 0.0,
  },
  {
    group: "sampling",
    key: "frequency_penalty",
    label: "Frequency pen.",
    kind: "slider",
    min: -2,
    max: 2,
    step: 0.1,
    fineStep: 0.05,
    decimals: 2,
    fallback: 0.0,
  },
  // Engine load steppers (null = Splash default / auto)
  {
    group: "load",
    key: "max_context",
    label: "Max context",
    kind: "cycle",
    options: [null, "32K", "64K", "128K", "256K", "512K", "1M"],
    defaultLabel: "auto",
  },
  {
    group: "load",
    key: "max_memory",
    label: "Max memory",
    kind: "cycle",
    options: [null, "16G", "24G", "28G", "32G", "36G", "40G", "44G", "48G"],
    defaultLabel: "auto",
  },
  {
    group: "load",
    key: "kv_format",
    label: "KV format",
    kind: "cycle",
    options: [null, ...KV_FORMATS],
    defaultLabel: "int8",
  },
  {
    group: "load",
    key: "reasoning_effort",
    label: "Reasoning",
    kind: "cycle",
    options: [null, ...REASONING_EFFORTS],
    defaultLabel: "auto",
  },
])

export function getEffectiveDefault(row, liveDefaults = {}) {
  const live = liveDefaults?.[row.key]
  if (live !== undefined && live !== null && live !== "") return live
  return row.kind === "cycle" ? row.defaultLabel : row.fallback
}

export function isRowAdjusted(value) {
  return value !== undefined && value !== null && value !== ""
}

export function roundTo(value, decimals) {
  const factor = 10 ** decimals
  const rounded = Math.round(value * factor) / factor
  return Object.is(rounded, -0) ? 0 : rounded
}

export function stepRowValue(row, current, delta, fine = false, liveDefaults = {}) {
  if (row.kind === "cycle") {
    const idx = Math.max(0, row.options.indexOf(current ?? null))
    const len = row.options.length
    const nextIdx = (idx + (delta > 0 ? 1 : -1) + len) % len
    return row.options[nextIdx]
  }
  const base = isRowAdjusted(current) ? Number(current) : Number(getEffectiveDefault(row, liveDefaults))
  const step = fine ? row.fineStep : row.step
  const next = base + (delta > 0 ? step : -step)
  const clamped = Math.max(row.min, Math.min(row.max, next))
  return roundTo(clamped, row.decimals)
}

const EIGHTH_BLOCKS = ["", "▏", "▎", "▍", "▌", "▋", "▊", "▉"]

export function renderSliderTrack(row, value, width = 16, liveDefaults = {}) {
  if (width <= 0) return ""
  const adjusted = isRowAdjusted(value)
  const effective = adjusted ? Number(value) : Number(getEffectiveDefault(row, liveDefaults))
  const span = row.max - row.min
  const ratio = span > 0 ? Math.max(0, Math.min(1, (effective - row.min) / span)) : 0
  const totalEighths = Math.round(ratio * width * 8)
  const full = Math.floor(totalEighths / 8)
  const rem = totalEighths % 8
  const partial = rem > 0 ? EIGHTH_BLOCKS[rem] : ""
  const emptyCount = Math.max(0, width - full - (rem > 0 ? 1 : 0))
  return `${"█".repeat(full)}${partial}${"░".repeat(emptyCount)}`
}

export function formatRowValue(row, value, liveDefaults = {}) {
  if (!isRowAdjusted(value)) {
    const def = getEffectiveDefault(row, liveDefaults)
    return row.kind === "cycle" ? String(def) : Number(def).toFixed(row.decimals)
  }
  if (row.kind === "cycle") return String(value)
  return Number(value).toFixed(row.decimals)
}
