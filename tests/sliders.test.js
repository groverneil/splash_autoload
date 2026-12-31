import assert from "node:assert/strict"
import test from "node:test"
import { SLIDER_ROWS, formatRowValue, isRowAdjusted, renderSliderTrack, stepRowValue } from "../sliders.js"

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

test("renderSliderTrack renders hollow thumb for untouched default and solid thumb for adjusted", () => {
  const temp = byKey("temperature")
  const defTrack = renderSliderTrack(temp, undefined, 11)
  const setTrack = renderSliderTrack(temp, 0, 11)
  const maxTrack = renderSliderTrack(temp, 2, 11)

  assert.equal(defTrack.length, 11)
  assert.equal(defTrack.includes("○"), true)
  assert.equal(setTrack.startsWith("●"), true)
  assert.equal(maxTrack.endsWith("●"), true)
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
