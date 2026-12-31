import assert from "node:assert/strict"
import test from "node:test"
import { createLineTracker, parseStatusLine } from "../progress.js"

test("parseStatusLine parses Splash 1.9.3 loading, warming, ready, and error lines", () => {
  assert.deepEqual(parseStatusLine("Loading · unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M"), {
    phase: "loading",
    stepsDone: null,
    stepsTotal: null,
    percent: null,
    message: "Loading unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M",
  })

  assert.deepEqual(parseStatusLine("\x1b[32mWarming up · 3 of 10 steps\x1b[0m"), {
    phase: "warming",
    stepsDone: 3,
    stepsTotal: 10,
    percent: 30,
    message: "Warming up (3/10)",
  })

  assert.deepEqual(parseStatusLine("Ready · qwen · context 128K · http://127.0.0.1:8000"), {
    phase: "ready",
    stepsDone: null,
    stepsTotal: null,
    percent: 100,
    message: "Ready · qwen · context 128K · http://127.0.0.1:8000",
  })

  assert.deepEqual(parseStatusLine("Error · Out of Metal memory"), {
    phase: "error",
    stepsDone: null,
    stepsTotal: null,
    percent: null,
    message: "Out of Metal memory",
  })

  assert.equal(parseStatusLine("some unrelated log line"), null)
  assert.equal(parseStatusLine("   "), null)
})

test("createLineTracker handles chunk splits, carriage returns, and keeps last 4 lines", () => {
  const events = []
  const tracker = createLineTracker({ tailSize: 4, onStatus: (ev) => events.push(ev) })

  tracker.push("boot 1\nLoading · my-model\nWarming up · 1 ")
  tracker.push("of 4 steps\rWarming up · 4 of 4 steps\nline A\nline B\nline C\nline D")
  tracker.flush()

  assert.equal(events.length, 3)
  assert.equal(events[0].phase, "loading")
  assert.equal(events[1].percent, 25)
  assert.equal(events[2].percent, 100)
  assert.equal(tracker.tail(), "line A\nline B\nline C\nline D")
})
