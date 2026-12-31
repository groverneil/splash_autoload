// Parses Splash 1.9.3 stdout/stderr status lines into structured loading progress updates.
const ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g
const LOADING_RE = /Loading\s*[·•-]\s*(.+)/i
const WARMING_RE = /Warming up\s*[·•-]\s*(\d+)\s+of\s+(\d+)\s+steps/i
const READY_RE = /Ready\s*[·•-]\s*(.+)/i
const ERROR_RE = /Error\s*[·•-]\s*(.+)/i

export function stripAnsi(text) {
  return String(text ?? "").replace(ANSI_RE, "")
}

export function parseStatusLine(rawLine) {
  const line = stripAnsi(rawLine).trim()
  if (!line) return null

  const warm = line.match(WARMING_RE)
  if (warm) {
    const stepsDone = Number(warm[1])
    const stepsTotal = Number(warm[2])
    const percent = stepsTotal > 0 ? Math.min(100, Math.round((stepsDone / stepsTotal) * 100)) : null
    return {
      phase: "warming",
      stepsDone,
      stepsTotal,
      percent,
      message: `Warming up (${stepsDone}/${stepsTotal})`,
    }
  }

  const ready = line.match(READY_RE)
  if (ready) {
    return {
      phase: "ready",
      stepsDone: null,
      stepsTotal: null,
      percent: 100,
      message: `Ready · ${ready[1].trim()}`,
    }
  }

  const loading = line.match(LOADING_RE)
  if (loading) {
    return {
      phase: "loading",
      stepsDone: null,
      stepsTotal: null,
      percent: null,
      message: `Loading ${loading[1].trim()}`,
    }
  }

  const err = line.match(ERROR_RE)
  if (err) {
    return {
      phase: "error",
      stepsDone: null,
      stepsTotal: null,
      percent: null,
      message: err[1].trim(),
    }
  }

  return null
}

export function createProgressState(model = null) {
  return {
    model,
    phase: "idle",
    stepsDone: null,
    stepsTotal: null,
    percent: null,
    message: "",
    elapsedMs: 0,
    startedAt: null,
  }
}

export function createLineTracker({ tailSize = 4, onStatus } = {}) {
  const tail = []
  let remainder = ""

  const handleLine = (line) => {
    const clean = stripAnsi(line).trim()
    if (!clean) return
    tail.push(clean)
    if (tail.length > tailSize) tail.shift()
    const parsed = parseStatusLine(clean)
    if (parsed && onStatus) onStatus(parsed, clean)
  }

  return {
    push(chunk) {
      remainder += String(chunk ?? "")
      const lines = remainder.split(/\r?\n|\r/)
      remainder = lines.pop() ?? ""
      for (const line of lines) handleLine(line)
    },
    flush() {
      if (remainder) {
        handleLine(remainder)
        remainder = ""
      }
    },
    tail() {
      return tail.join("\n")
    },
  }
}
