import assert from "node:assert/strict"
import test from "node:test"
import {
  SLIDER_ROWS,
  buildMemoryPresets,
  formatRowValue,
  getSliderRows,
  isRowAdjusted,
  renderSliderTrack,
  stepRowValue,
} from "../sliders.js"

const byKey = (key) => SLIDER_ROWS.find((r) => r.key === key)

test("stepRowValue adjusts from actual Splash defaults, clamps bounds, and supports fine step", () => {
  const temp = byKey("temperature")
  assert.equal(stepRowValue(temp, undefined, -1), 0.95)
  assert.equal(stepRowValue(temp, 1.0, 1, true), 1.01)
  assert.equal(stepRowValue(temp, 2, 1), 2)
  assert.equal(stepRowValue(temp, 0, -1), 0)

  const topK = byKey("top_k")
  assert.equal(stepRowValue(topK, undefined, 1), 5)
  assert.equal(stepRowValue(topK, 40, -1, true), 39)
  assert.equal(stepRowValue(topK, 0, -1), 0)

  const presence = byKey("presence_penalty")
  assert.equal(stepRowValue(presence, -0.1, 1), 0)
  assert.equal(Object.is(stepRowValue(presence, -0.1, 1), -0), false)
})

test("stepRowValue cycles load preset options in both directions", () => {
  const ctx = byKey("max_context")
  assert.equal(stepRowValue(ctx, null, 1), "32K")
  assert.equal(stepRowValue(ctx, null, -1), "1M")
  assert.equal(stepRowValue(ctx, "1M", 1), null)
})

test("renderSliderTrack renders eighth-block sub-character progress bars", () => {
  const temp = byKey("temperature")
  assert.equal(renderSliderTrack(temp, undefined, 16), "████████░░░░░░░░")
  assert.equal(renderSliderTrack(temp, 0, 16), "░░░░░░░░░░░░░░░░")
  assert.equal(renderSliderTrack(temp, 2, 16), "████████████████")
  assert.equal(renderSliderTrack(temp, 0.95, 16), "███████▋░░░░░░░░")
  assert.equal(renderSliderTrack(temp, 1.01, 16), "████████▏░░░░░░░")
  assert.equal(renderSliderTrack(temp, 1, 0), "")

  const minP = byKey("min_p")
  const blocks = ["▏", "▎", "▍", "▌", "▋", "▊", "▉"]
  for (let i = 1; i <= 7; i++) {
    const track = renderSliderTrack(minP, i / 80, 10)
    assert.equal(track.length, 10)
    assert.equal(track, `${blocks[i - 1]}░░░░░░░░░`)
  }
  assert.equal(renderSliderTrack(minP, 8 / 80, 10), "█░░░░░░░░░")
  assert.equal(renderSliderTrack(minP, 0.5, 10), "█████░░░░░")
  assert.equal(renderSliderTrack(minP, 1, 10), "██████████")
})

test("formatRowValue shows actual default values instead of the word default", () => {
  assert.equal(formatRowValue(byKey("temperature"), undefined), "1.00")
  assert.equal(formatRowValue(byKey("repetition_penalty"), undefined), "1.00")
  assert.equal(formatRowValue(byKey("top_p"), undefined), "1.00")
  assert.equal(formatRowValue(byKey("top_k"), undefined), "0")
  assert.equal(formatRowValue(byKey("min_p"), undefined), "0.00")
  assert.equal(formatRowValue(byKey("kv_format"), null), "int8")
  assert.equal(formatRowValue(byKey("max_context"), null, { max_context: "588K" }), "588K")
  assert.equal(formatRowValue(byKey("reasoning_effort"), null, { reasoning_effort: "low" }), "low")
  assert.equal(isRowAdjusted(undefined), false)
  assert.equal(isRowAdjusted(0.6), true)
})

test("buildMemoryPresets and getSliderRows scale max_memory options to host RAM", () => {
  const GiB = 1024 ** 3
  assert.deepEqual(buildMemoryPresets(16 * GiB), [null, "4G", "6G", "8G", "10G", "12G", "14G"])
  assert.deepEqual(buildMemoryPresets(32 * GiB), [null, "8G", "12G", "16G", "20G", "24G", "28G"])
  assert.deepEqual(buildMemoryPresets(48 * GiB), [null, "8G", "16G", "24G", "32G", "40G"])
  assert.deepEqual(buildMemoryPresets(64 * GiB), [null, "16G", "24G", "32G", "40G", "48G", "56G"])
  assert.deepEqual(buildMemoryPresets(128 * GiB), [null, "32G", "48G", "64G", "80G", "96G", "112G"])
  assert.deepEqual(buildMemoryPresets(0), [null, "8G", "12G", "16G", "24G", "32G"])

  const rows32 = getSliderRows(32 * GiB)
  const mem32 = rows32.find((r) => r.key === "max_memory")
  assert.deepEqual(mem32.options, [null, "8G", "12G", "16G", "20G", "24G", "28G"])
  assert.notEqual(mem32.options, byKey("max_memory").options)
})
