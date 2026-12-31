import assert from "node:assert/strict"
import test from "node:test"
import {
  RAW_FRAMES,
  ROBOT_SPRITE_PACK,
  ROBOT_STAGES,
  encodePixelGrid,
  getRobotFrameRows,
  resolveRobotStage,
} from "../sprites.js"

test("encodePixelGrid converts pixel pairs into coalesced half-block span runs", () => {
  const palette = { ".": null, R: "#ff0000", B: "#0000ff" }
  const rows = encodePixelGrid(
    [
      "..RRBB",
      ".R.R.B",
    ],
    palette,
  )
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0], [
    { text: " ", fg: null, bg: null },
    { text: "▄▀█", fg: "#ff0000", bg: null },
    { text: "▀█", fg: "#0000ff", bg: null },
  ])

  const mixed = encodePixelGrid(["R", "B"], palette)
  assert.deepEqual(mixed[0], [{ text: "▀", fg: "#ff0000", bg: "#0000ff" }])

  // Odd height pads bottom row transparently.
  const odd = encodePixelGrid(["R"], palette)
  assert.deepEqual(odd[0], [{ text: "▀", fg: "#ff0000", bg: null }])
})

test("all built-in robot sprite frames share consistent dimensions and wrap frame indexes", () => {
  assert.ok(ROBOT_STAGES.length >= 8)
  for (const stage of ROBOT_STAGES) {
    const rawFrames = RAW_FRAMES[stage]
    assert.ok(rawFrames.length >= 2, `stage ${stage} should have >=2 frames`)
    for (const grid of rawFrames) {
      assert.equal(grid.length, 12, `stage ${stage} height`)
      for (const line of grid) {
        assert.equal(line.length, 16, `stage ${stage} width`)
      }
    }
    const encoded = ROBOT_SPRITE_PACK[stage]
    assert.equal(encoded.length, rawFrames.length)
    assert.deepEqual(getRobotFrameRows(stage, -1), encoded[encoded.length - 1])
    assert.deepEqual(getRobotFrameRows(stage, encoded.length), encoded[0])
  }
})

test("resolveRobotStage prioritizes loading/error and maps activities cleanly", () => {
  assert.equal(resolveRobotStage({ phase: "warming", serving: null, activity: "writing" }), "loading")
  assert.equal(resolveRobotStage({ phase: "error", serving: null, activity: "reading" }), "error")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "reading" }), "reading")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "writing" }), "writing")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "browsing" }), "searching")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "delegating" }), "calling tool")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "retrying" }), "loading")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: null }), "idle")
  assert.equal(resolveRobotStage({ phase: "idle", serving: null, activity: "reading" }), "idle")
})
