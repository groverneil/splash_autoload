import assert from "node:assert/strict"
import test from "node:test"
import {
  CANVAS_WIDTH,
  DONE_QUIPS,
  RAW_FRAMES,
  ROBOT_SPRITE_PACK,
  ROBOT_STAGES,
  STAGE_X_OFFSETS,
  encodePixelGrid,
  getRobotFrameRows,
  pickDoneQuip,
  resolveRobotStage,
  shiftAndPadGrid,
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
      assert.equal(grid.length, 16, `stage ${stage} height`)
      for (const line of grid) {
        assert.equal(line.length, 16, `stage ${stage} width`)
      }
    }
    const encoded = ROBOT_SPRITE_PACK[stage]
    assert.equal(encoded.length, rawFrames.length)
    assert.ok(Array.isArray(STAGE_X_OFFSETS[stage]) && STAGE_X_OFFSETS[stage].length > 0)
    const rowsA = getRobotFrameRows(stage, 0)
    assert.equal(rowsA.length, 8)
    for (const runs of rowsA) {
      const width = runs.reduce((sum, r) => sum + r.text.length, 0)
      assert.equal(width, CANVAS_WIDTH)
    }
  }
})

test("shiftAndPadGrid moves sprite horizontally and keeps exact canvas width", () => {
  assert.deepEqual(shiftAndPadGrid(["AB"], 0, 6), ["..AB.."])
  assert.deepEqual(shiftAndPadGrid(["AB"], -2, 6), ["AB...."])
  assert.deepEqual(shiftAndPadGrid(["AB"], 2, 6), ["....AB"])
  assert.deepEqual(shiftAndPadGrid(["AB"], 3, 6), [".....A"])

  // Verify idle/running frames actually shift across X positions over time.
  const firstFrame = JSON.stringify(getRobotFrameRows("running", 0))
  const midFrame = JSON.stringify(getRobotFrameRows("running", 6))
  assert.notEqual(firstFrame, midFrame)
})

test("resolveRobotStage prioritizes loading/error and maps activities cleanly", () => {
  assert.equal(resolveRobotStage({ phase: "warming", serving: null, activity: "writing" }), "loading")
  assert.equal(resolveRobotStage({ phase: "error", serving: null, activity: "reading" }), "error")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "reading" }), "reading")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "writing" }), "writing")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "browsing" }), "searching")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "delegating" }), "calling tool")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "retrying" }), "loading")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: null, celebrating: true }), "done")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "reading", celebrating: true }), "reading")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "tool error" }), "error")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: null, toolFailed: true, celebrating: true }), "error")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: null, toolFailed: true, sleeping: true }), "error")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "writing", toolFailed: true }), "writing")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "summarizing" }), "summarizing")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: null, sleeping: true }), "sleeping")
  assert.equal(resolveRobotStage({ phase: "idle", serving: null, activity: null, sleeping: true }), "sleeping")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: "writing", sleeping: true }), "writing")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: null, celebrating: true, sleeping: true }), "done")
  assert.equal(resolveRobotStage({ phase: "warming", serving: null, activity: null, sleeping: true }), "loading")
  assert.equal(resolveRobotStage({ phase: "idle", serving: "org/m", activity: null }), "idle")
  assert.equal(resolveRobotStage({ phase: "idle", serving: null, activity: "reading" }), "idle")
  assert.equal(pickDoneQuip(0), DONE_QUIPS[0])
  assert.equal(pickDoneQuip(DONE_QUIPS.length), DONE_QUIPS[0])
})
