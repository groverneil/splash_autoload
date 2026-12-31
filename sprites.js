// 8-bit robot mascot sprites encoded as Unicode half-block span runs for the Splash sidebar.

const ACTIVE_LOADING_PHASES = new Set(["waiting", "unloading", "saving", "starting", "loading", "warming"])

export const DEFAULT_PALETTE = Object.freeze({
  ".": null,
  B: "#6c7a89", // body steel
  L: "#9aa7b4", // highlight
  D: "#2c353e", // visor / joints
  E: "#5ce1e6", // cyan eyes
  A: "#ffd166", // amber spark / antenna
  G: "#6ee7b7", // green glow / bar
  P: "#f472b6", // pink stylus / spark
  R: "#f87171", // error red
  W: "#f1f5f9", // white paper / shine
  S: "#60a5fa", // blue tool / lens
})

// Each frame is 16 columns x 12 pixels (renders as 6 terminal lines via half-blocks).
const RAW_FRAMES = Object.freeze({
  idle: [
    [
      ".......A........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDEEEEDB....",
      "....BDDDDDDB....",
      "...DBBBBBBBBD...",
      "...DB.BGG..BD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      ".......D........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDDDDDDB....",
      "....BDDDDDDB....",
      "...DBBBBBBBBD...",
      "...DB.BGG..BD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  thinking: [
    [
      ".......A...A....",
      ".......D..A.A...",
      "....LLLLBBBB.A..",
      "....BDDDDDDB....",
      "....BD.EEEDB....",
      "....BDDDDDDB....",
      "...DBBBBBBBBD...",
      "...DB.BGG..BD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      "....A..A..A.....",
      ".......D...A....",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDEE.EDB....",
      "....BDDDDDDB....",
      "...DBBBBBBBBD...",
      "...DB..GG..BD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  reading: [
    [
      ".......E........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDDDDDDB....",
      "....BDEEEEDB....",
      "...DBBWWWWBBD...",
      "...DGGWWWWGGD...",
      "....BGGWWGGB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      ".......E........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDEEEEDB....",
      "....BDDDDDDB....",
      "...DBBWWLWBBD...",
      "...DGGWLWWGGD...",
      "....BGGWWGGB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  searching: [
    [
      ".......S........",
      ".......D..SS....",
      "....LLLLBSWWS...",
      "....BDDDBSWWS...",
      "....BDEEEESS....",
      "....BDDDDDD.....",
      "...DBBBBBBBBD...",
      "...DB.BGG..BD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      ".......S........",
      "....SS.D........",
      "...SWWSBBBBB....",
      "...SWWSDDDDB....",
      "....SSDEEEDB....",
      ".....DDDDDDB....",
      "...DBBBBBBBBD...",
      "...DB.BGG..BD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  writing: [
    [
      ".......P........",
      ".......D........",
      "....LLLLBBBB..P.",
      "....BDDDDDDB.PA.",
      "....BDEEEEDB.P..",
      "....BDDDDDDBP...",
      "...DBBBBBBBBD...",
      "...DB.BWWWWBD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      ".......A........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB..P.",
      "....BDEEEEDB.PA.",
      "....BDDDDDDB.P..",
      "...DBBBBBBBBPD..",
      "...DB.BWWWWPD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  running: [
    [
      ".......G........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDEEEEDB....",
      "....BDDDDDDB....",
      "..DDBBBBBBBB....",
      "....B.BGG..BDD..",
      "....BBBBBBBB....",
      "....DD....DD....",
      "...DD......DD...",
      "...DD......DD...",
    ],
    [
      ".......E........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDEEEEDB....",
      "....BDDDDDDB....",
      "....BBBBBBBBDD..",
      "..DDB.BGG..B....",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  "calling tool": [
    [
      ".......A....SS..",
      ".......D...S..S.",
      "....LLLLBBBS.S..",
      "....BDDDDDDSS...",
      "....BDEEEEDSB...",
      "....BDDDDDDSB...",
      "...DBBBBBBBSD...",
      "...DB.BGG..BD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      ".......A........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDEEEEDB.SS.",
      "....BDDDDDDSS..S",
      "...DBBBBBBBS.S..",
      "...DB.BGG..BSS..",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  loading: [
    [
      ".......G........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BD.EE.DB....",
      "....BDDDDDDB....",
      "...DBBGGGGGBD...",
      "...DBBDDDDDBD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      ".......A........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BD.GG.DB....",
      "....BDDDDDDB....",
      "...DBBDDDDDBD...",
      "...DBBGGGGGBD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
  error: [
    [
      ".......R........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BDR..RDB....",
      "....BD.RR.DB....",
      "...DBBBBBBBBD...",
      "...DB.BRR..BD...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
    [
      ".......D........",
      ".......D........",
      "....LLLLBBBB....",
      "....BDDDDDDB....",
      "....BD.RR.DB....",
      "....BDR..RDB....",
      "...DBBBBBBBBD...",
      "...DB.BDDDD.D...",
      "....BBBBBBBB....",
      ".....DD..DD.....",
      ".....DD..DD.....",
      "....DDD..DDD....",
    ],
  ],
})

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

export function resolveRobotStage({ phase, activity, serving } = {}) {
  if (ACTIVE_LOADING_PHASES.has(phase)) return "loading"
  if (phase === "error") return "error"
  if (serving && activity) {
    if (activity === "browsing") return "searching"
    if (activity === "delegating") return "calling tool"
    if (activity === "retrying") return "loading"
    if (ROBOT_SPRITE_PACK[activity]) return activity
    return "calling tool"
  }
  return "idle"
}

export function getRobotFrameRows(stage, frameIndex = 0) {
  const frames = ROBOT_SPRITE_PACK[stage] ?? ROBOT_SPRITE_PACK.idle
  const idx = ((frameIndex % frames.length) + frames.length) % frames.length
  return frames[idx]
}

export { RAW_FRAMES }
