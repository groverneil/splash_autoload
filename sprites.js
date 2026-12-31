// 8-bit robot mascot sprites encoded as Unicode half-block span runs for the Splash sidebar.

const ACTIVE_LOADING_PHASES = new Set(["waiting", "unloading", "saving", "starting", "loading", "warming"])

export const DEFAULT_PALETTE = Object.freeze({
  ".": null,
  B: "#6c7a89", // body steel
  L: "#9fb0c2", // metallic highlight
  D: "#27303a", // visor / joints
  E: "#5ce1e6", // cyan eyes
  C: "#cffafe", // bright eye-beam core
  A: "#ffd166", // amber spark / antenna
  G: "#6ee7b7", // green glow / bar
  P: "#f472b6", // pink stylus / confetti
  R: "#f87171", // error red
  W: "#f1f5f9", // white paper / shine
  S: "#60a5fa", // blue tool / lens
})

export const DONE_QUIPS = Object.freeze([
  "nailed it.",
  "beep boop ✓",
  "ship it.",
  "ez pz.",
  "brain: cooled.",
  "done & dusted.",
  "zero bugs*.",
  "your turn!",
])

// Each frame is 16 columns x 16 pixels (renders as 8 terminal lines via half-blocks).
// Extra headroom at top lets the robot jump along the Y axis and sweep an eye beam.
const RAW_FRAMES = Object.freeze({
  idle: [
    [
      "................",
      "................",
      ".......A........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.GGGG.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      "................",
      "................",
      "................",
      ".......A........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.GGGG.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
    [
      "................",
      "................",
      ".......D........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDDDDDDDDD...",
      "...BDDDDDDDDD...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB..GG..BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  thinking: [
    [
      "...........A....",
      ".......A..A.A...",
      ".......D...A....",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BD.EE.EEDB...",
      "...BD.EE.EEDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.AAAA.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
    [
      "....A..A..A.....",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE.EE.DB...",
      "...BDEE.EE.DB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB..AA..BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
      "................",
    ],
    [
      ".......A....P...",
      ".......D...A.A..",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BD.EE..EDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.AAAA.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
      "................",
    ],
  ],
  reading: [
    [
      "................",
      ".......E........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDCCCCCCDB...",
      "...BD.C..C.DB...",
      "...B..C..C..B...",
      "..DD..C..C..DD..",
      "...BGGWWWWGGB...",
      "...BGGWWWWGGB...",
      "....BBGGGGBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      "................",
      ".......C........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDDDDCCEDB...",
      "...BDDDD.C.DB...",
      "...B....C.C.B...",
      "..DD...C..C.DD..",
      "...BGGWWWLWGB...",
      "...BGGWLCWWGB...",
      "....BBGGGGBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      "................",
      ".......E........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDEC..DDDB...",
      "...BD.C.DD.DB...",
      "...B.C.C....B...",
      "..DD.C..C...DD..",
      "...BGGWCLWWGB...",
      "...BGGWLWWWGB...",
      "....BBGGGGBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  searching: [
    [
      "................",
      ".......S........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EECD...",
      "...BDEE..EECCCC.",
      "...BDDDDDDCC..C.",
      "...BBBBBBB...C..",
      "..DDB.SSSS.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
    [
      "................",
      ".......C........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDCE..EEDB...",
      ".CCCCEE..EEDB...",
      ".C..CCDDDDDDB...",
      "..C...BBBBBBB...",
      "..DDB.SSSS.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
    [
      "................",
      ".......S........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDCCCCCCDB...",
      "...BBBCCCCBBB...",
      "..DDB.C..C.BDD..",
      "....BB.CC.BB....",
      "....B.CCCC.B....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
  ],
  writing: [
    [
      "................",
      ".......P........",
      ".......D......P.",
      "...LLLLBBBBBBPA.",
      "...BDDDDDDDDDP..",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.WWWW.BDD..",
      "....BBWPPWBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
    [
      ".......A........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD.P.",
      "...BDEE..EEDBPA.",
      "...BDEE..EEDBP..",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.WWWW.BDD..",
      "....BBWPWWBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
      "................",
    ],
  ],
  running: [
    [
      ".......G........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      ".DDDB.GGGG.B....",
      "....BBBBBBBBDDD.",
      "....BBBBBBBB....",
      "....DD....DD....",
      "...DD......DD...",
      "...DD......DD...",
      "................",
      "................",
    ],
    [
      "................",
      "................",
      ".......E........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "....B.GGGG.BDDD.",
      ".DDDBBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  "calling tool": [
    [
      "............SS..",
      ".......A...S..S.",
      ".......D..S..S..",
      "...LLLLBBBBS.S..",
      "...BDDDDDDDSS...",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDDDDDDDSB...",
      "...BBBBBBBBSB...",
      "..DDB.SSSS.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
    [
      "................",
      ".......A........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDBSS.",
      "...BDEE..EEDS..S",
      "...BDDDDDDDSSS..",
      "...BBBBBBBBS..S.",
      "..DDB.SSSS.BSS..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
  ],
  loading: [
    [
      "................",
      ".......G........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDGG..GGDB...",
      "...BDGG..DDDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDBGGGG..BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
    [
      ".......A........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDGG..GGDB...",
      "...BDEE..GGDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB..GGGGBDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
      "................",
    ],
  ],
  done: [
    [
      "..P....A....G...",
      ".......D........",
      "..DL.LLBBBB.LD..",
      "..DBDDDDDDDDDB..",
      "...BDE.EE.EDB...",
      "...BD.E..E.DB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "....B.GGGG.B....",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      "....DD....DD....",
      "...DDD....DDD...",
      "................",
      "................",
      "................",
    ],
    [
      ".......G........",
      ".A.....D.....P..",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDE.EE.EDB...",
      "...BD.E..E.DB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.GGGG.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
      "................",
    ],
    [
      "....P..A..G.....",
      ".......D........",
      ".DDLLLLBBBBBBDD.",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDCCCCCCDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "....B.GGGG.B....",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      "....DD....DD....",
      "....DDD..DDD....",
      "................",
      "................",
      "................",
    ],
    [
      "................",
      ".......A........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.GGGG.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
  ],
  error: [
    [
      "................",
      ".......R........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDRR..RRDB...",
      "...BD.RRRR.DB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB.RRRR.BDD..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
      "................",
    ],
    [
      ".......D........",
      ".......D........",
      "..LLLLBBBBBB....",
      "..BDDDDDDDDD....",
      "..BD.RRRR.DB....",
      "..BDRR..RRDB....",
      "..BDDDDDDDDD....",
      "..BBBBBBBBBB....",
      ".DDB..RRRR..DD..",
      "...BBBBBBBB.....",
      "...BBBBBBBB.....",
      "....DD..DD......",
      "....DD..DD......",
      "...DDD..DDD.....",
      "................",
      "................",
    ],
  ],
  sleeping: [
    [
      "................",
      "................",
      "................",
      "...........SS...",
      ".......D....S...",
      ".......D...SS...",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDD.DD.DDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB..GG..BDD..",
      "....BBBBBBBB....",
      "....DD....DD....",
      "...DDD....DDD...",
      "................",
    ],
    [
      "................",
      "...........CCC..",
      "............C...",
      "...........CCC..",
      "................",
      ".......D........",
      ".......D..SS....",
      "...LLLLBBBBSB...",
      "...BDDDDDDDSSD..",
      "...BDD.DD.DDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB..D...BDD..",
      "....BBBBBBBB....",
      "...DDD....DDD...",
      "................",
    ],
    [
      "............CCC.",
      ".............C..",
      "............CCC.",
      "................",
      ".......D...SS...",
      ".......D..S.S...",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDD.DD.DDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDB..GG..BDD..",
      "....BBBBBBBB....",
      "....DD....DD....",
      "...DDD....DDD...",
      "................",
    ],
  ],
  summarizing: [
    [
      "................",
      ".......A........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDDDDDDDDD...",
      "..DBBBBBBBBBBD..",
      ".DW.W.WWWW.W.WD.",
      "..WW.W.GG.W.WW..",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      "................",
      ".......G........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDCC..CCDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "..DDWWWWWWWWDD..",
      "...B.W.GG.W.B...",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      "................",
      ".......A........",
      ".......D........",
      "...LLLLBBBBBB...",
      "...BDDDDDDDDD...",
      "...BDEE..EEDB...",
      "...BDEE..EEDB...",
      "...BDDDDDDDDD...",
      "...BBBBBBBBBB...",
      "...DD.AAAA.DD...",
      "....B.WWWW.B....",
      "....BBBBBBBB....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
})

export const CANVAS_WIDTH = 22

const STAGE_X_OFFSETS = Object.freeze({
  idle: [0, 1, 2, 1, 0, -1, -2, -1],
  thinking: [-2, -2, -1, 0, 1, 2, 2, 1, 0, -1],
  reading: [0, 1, 0, -1],
  searching: [-3, -2, -1, 0, 1, 2, 3, 2, 1, 0, -1, -2],
  writing: [-1, 0, 1, 2, 1, 0],
  running: [-3, -2, -1, 0, 1, 2, 3, 2, 1, 0, -1, -2],
  "calling tool": [-1, 0, 1, 0],
  loading: [0, 0],
  done: [0, -2, 0, 2, -1, 1],
  error: [-1, 1, -1, 1],
  sleeping: [0, 0, 0],
  summarizing: [-1, 0, 1, 0],
})

export function shiftAndPadGrid(rows, dx = 0, canvasWidth = CANVAS_WIDTH) {
  const spriteWidth = rows.reduce((max, r) => Math.max(max, r.length), 0)
  const startX = Math.floor((canvasWidth - spriteWidth) / 2) + dx
  return rows.map((row) => {
    let line = ""
    for (let x = 0; x < canvasWidth; x++) {
      const srcX = x - startX
      line += srcX >= 0 && srcX < row.length ? row[srcX] : "."
    }
    return line
  })
}

export function encodePixelGrid(rows, palette = DEFAULT_PALETTE) {
  const height = rows.length
  const width = rows.reduce((max, r) => Math.max(max, r.length), 0)
  const out = []

  for (let y = 0; y < height; y += 2) {
    const topRow = rows[y] ?? ""
    const botRow = rows[y + 1] ?? ""
    const runs = []

    for (let x = 0; x < width; x++) {
      const top = palette[topRow[x]] ?? null
      const bot = palette[botRow[x]] ?? null

      let ch = " "
      let fg = null
      let bg = null

      if (top && bot) {
        if (top === bot) {
          ch = "█"
          fg = top
        } else {
          ch = "▀"
          fg = top
          bg = bot
        }
      } else if (top) {
        ch = "▀"
        fg = top
      } else if (bot) {
        ch = "▄"
        fg = bot
      }

      const prev = runs[runs.length - 1]
      if (prev && prev.fg === fg && prev.bg === bg) {
        prev.text += ch
      } else {
        runs.push({ text: ch, fg, bg })
      }
    }

    out.push(runs)
  }

  return out
}

export const ROBOT_SPRITE_PACK = Object.freeze(
  Object.fromEntries(
    Object.entries(RAW_FRAMES).map(([stage, frames]) => [
      stage,
      Object.freeze(frames.map((grid) => Object.freeze(encodePixelGrid(grid)))),
    ]),
  ),
)

export const ROBOT_STAGES = Object.freeze(Object.keys(ROBOT_SPRITE_PACK))

export function pickDoneQuip(index = 0) {
  const idx = ((index % DONE_QUIPS.length) + DONE_QUIPS.length) % DONE_QUIPS.length
  return DONE_QUIPS[idx]
}

export function resolveRobotStage({ phase, activity, serving, celebrating, sleeping, toolFailed } = {}) {
  if (ACTIVE_LOADING_PHASES.has(phase)) return "loading"
  if (phase === "error") return "error"
  if (serving && activity) {
    if (activity === "tool error") return "error"
    if (activity === "browsing") return "searching"
    if (activity === "delegating") return "calling tool"
    if (activity === "retrying") return "loading"
    if (ROBOT_SPRITE_PACK[activity]) return activity
    return "calling tool"
  }
  if (serving && toolFailed) return "error"
  if (serving && celebrating) return "done"
  if (sleeping) return "sleeping"
  return "idle"
}

export function getRobotFrameRows(stage, frameIndex = 0) {
  const rawFrames = RAW_FRAMES[stage] ?? RAW_FRAMES.idle
  const offsets = STAGE_X_OFFSETS[stage] ?? STAGE_X_OFFSETS.idle
  const poseIdx = ((frameIndex % rawFrames.length) + rawFrames.length) % rawFrames.length
  const xIdx = ((frameIndex % offsets.length) + offsets.length) % offsets.length
  const shifted = shiftAndPadGrid(rawFrames[poseIdx], offsets[xIdx], CANVAS_WIDTH)
  return encodePixelGrid(shifted)
}

export { RAW_FRAMES, STAGE_X_OFFSETS }
