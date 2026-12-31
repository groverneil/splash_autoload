// Lightweight macOS system-wide CPU % and RAM monitor (dependency-injectable for testing).
import { execFile } from "node:child_process"
import os from "node:os"

const PAGE_SIZE_RE = /page size of\s+(\d+)\s+bytes/i

function sumCpuTicks(cpus) {
  let idle = 0
  let total = 0
  for (const cpu of cpus) {
    const t = cpu.times
    idle += t.idle
    total += t.user + t.nice + t.sys + t.irq + t.idle
  }
  return { idle, total }
}

export function calcCpuPercent(prev, next) {
  if (!prev || !next) return 0
  const totalDelta = next.total - prev.total
  const idleDelta = next.idle - prev.idle
  if (totalDelta <= 0) return 0
  const busy = Math.max(0, totalDelta - Math.max(0, idleDelta))
  return Math.min(100, Math.round((busy / totalDelta) * 1000) / 10)
}

export function parseVmStat(output) {
  const text = String(output ?? "")
  const pageMatch = text.match(PAGE_SIZE_RE)
  if (!pageMatch) return null
  const pageSize = Number(pageMatch[1])
  if (!Number.isFinite(pageSize) || pageSize <= 0) return null

  const pages = {}
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^([^:]+):\s+(\d+)\.?$/)
    if (match) pages[match[1].trim().toLowerCase()] = Number(match[2])
  }

  const wired = pages["pages wired down"]
  const compressed = pages["pages occupied by compressor"]
  const anon = pages["anonymous pages"]
  const purgeable = pages["pages purgeable"] ?? 0
  const active = pages["pages active"]

  // Matches macOS Activity Monitor's "Memory Used" formula when anonymous pages are present.
  if (Number.isFinite(anon) && Number.isFinite(wired) && Number.isFinite(compressed)) {
    const appPages = Math.max(0, anon - purgeable)
    return (appPages + wired + compressed) * pageSize
  }
  if (Number.isFinite(active) && Number.isFinite(wired)) {
    return (active + wired + (compressed ?? 0)) * pageSize
  }
  return null
}

const defaultReadVmStat = () =>
  new Promise((resolve) => {
    if (process.platform !== "darwin") return resolve(null)
    execFile("/usr/bin/vm_stat", [], { timeout: 2000 }, (err, stdout) => {
      resolve(err ? null : stdout)
    })
  })

export function createSysMon(io = {}) {
  const cpus = io.cpus ?? (() => os.cpus())
  const totalmem = io.totalmem ?? (() => os.totalmem())
  const freemem = io.freemem ?? (() => os.freemem())
  const readVmStat = io.readVmStat ?? defaultReadVmStat
  const now = io.now ?? (() => Date.now())

  let prevCpu = sumCpuTicks(cpus())

  return {
    async sample() {
      const nextCpu = sumCpuTicks(cpus())
      const cpuPct = calcCpuPercent(prevCpu, nextCpu)
      prevCpu = nextCpu

      const ramTotalBytes = totalmem()
      let ramUsedBytes = null
      let source = "os"

      const vmOut = await readVmStat()
      if (vmOut) {
        const parsed = parseVmStat(vmOut)
        if (parsed !== null) {
          ramUsedBytes = Math.min(ramTotalBytes, Math.max(0, parsed))
          source = "vm_stat"
        }
      }
      if (ramUsedBytes === null) {
        ramUsedBytes = Math.min(ramTotalBytes, Math.max(0, ramTotalBytes - freemem()))
      }

      const ramPct = ramTotalBytes > 0 ? Math.min(100, Math.round((ramUsedBytes / ramTotalBytes) * 1000) / 10) : 0
      return {
        cpuPct,
        ramUsedBytes,
        ramTotalBytes,
        ramPct,
        source,
        updatedAt: now(),
      }
    },
  }
}
