import assert from "node:assert/strict"
import test from "node:test"
import { calcCpuPercent, createSysMon, parseVmStat } from "../sysmon.js"

const SAMPLE_VM_STAT = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                  1315695.
Pages active:                                 704490.
Pages inactive:                               700742.
Pages speculative:                              3921.
Pages wired down:                             167347.
Pages purgeable:                               24785.
File-backed pages:                            635353.
Anonymous pages:                              773800.
Pages occupied by compressor:                 210589.
`

test("calcCpuPercent computes delta and guards against zero delta", () => {
  assert.equal(calcCpuPercent({ idle: 100, total: 200 }, { idle: 100, total: 200 }), 0)
  assert.equal(calcCpuPercent({ idle: 100, total: 200 }, { idle: 125, total: 300 }), 75)
})

test("parseVmStat computes macOS Activity Monitor used bytes accurately", () => {
  const expected = (773800 - 24785 + 167347 + 210589) * 16384
  assert.equal(parseVmStat(SAMPLE_VM_STAT), expected)
  assert.equal(parseVmStat("not vm_stat output"), null)
})

test("createSysMon falls back to os.freemem when vm_stat is unavailable", async () => {
  let step = 0
  const cpuFrames = [
    [{ times: { user: 100, nice: 0, sys: 0, irq: 0, idle: 900 } }],
    [{ times: { user: 150, nice: 0, sys: 50, irq: 0, idle: 1000 } }],
  ]
  const mon = createSysMon({
    cpus: () => cpuFrames[Math.min(step++, 1)],
    totalmem: () => 1000,
    freemem: () => 400,
    readVmStat: async () => null,
    now: () => 12345,
  })
  const sample = await mon.sample()
  assert.equal(sample.cpuPct, 50)
  assert.equal(sample.ramUsedBytes, 600)
  assert.equal(sample.ramTotalBytes, 1000)
  assert.equal(sample.ramPct, 60)
  assert.equal(sample.source, "os")
  assert.equal(sample.updatedAt, 12345)
})
