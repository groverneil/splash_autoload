/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import { useKeyboard } from "@opentui/solid"
import { For, Index, Show, createSignal } from "solid-js"
import { validateParams } from "./params.js"
import { SplashAutoload } from "./rpc.js"
import {
  deriveSessionActivity,
  formatModelModeBadge,
  formatRowValue,
  getSliderRows,
  hasRecentToolError,
  isRowAdjusted,
  renderSliderTrack,
  stepRowValue,
} from "./sliders.js"
import { getRobotFrameRows, pickDoneQuip, resolveRobotStage } from "./sprites.js"

const ACTIVE_PHASES = new Set(["waiting", "unloading", "saving", "starting", "loading", "warming"])
const SYS_POLL_MS = 2000
const SPINNER_TICK_MS = 200
const ROBOT_TICK_MS = 320
const DONE_CELEBRATE_MS = 4500
const TOOL_ERROR_HOLD_MS = 4000
const IDLE_SLEEP_MS = 10000

function renderBar(percent, width = 10, frame = 0) {
  if (percent === null || percent === undefined || Number.isNaN(percent)) {
    const pos = frame % width
    let out = ""
    for (let i = 0; i < width; i++) out += i === pos || i === (pos + 1) % width ? "█" : "░"
    return `[${out}]`
  }
  const clamped = Math.max(0, Math.min(100, percent))
  const filled = Math.round((clamped / 100) * width)
  return `[${"█".repeat(filled)}${"░".repeat(width - filled)}]`
}

function formatGiB(bytes) {
  return `${(bytes / 1024 ** 3).toFixed(1)}G`
}

function formatElapsed(ms) {
  const s = Math.floor((ms ?? 0) / 1000)
  return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s` : `${s}s`
}

function shortModel(model, maxLen = 26) {
  if (!model) return "none"
  const tail = model.split("/").pop() ?? model
  return tail.length > maxLen ? tail.slice(0, Math.max(1, maxLen - 3)) + "..." : tail
}

function formatServingSummary(info) {
  const m = info.modelInfo
  const s = info.status
  const ctx = m?.context_length ?? m?.max_model_len
  const lines = [
    `model    ${info.serving ?? "none"}${info.serving ? " (ready)" : " (stopped)"}`,
    `server   ${info.url}`,
    ctx ? `context  ${ctx}` : null,
    m?.vision !== undefined ? `vision   ${m.vision ? "on" : "off"}` : null,
    s?.reasoning_effort != null ? `reason   ${s.reasoning_effort}` : null,
    Array.isArray(s?.active_requests) ? `active   ${s.active_requests.length}` : null,
    `args     ${
      info.launchedByPlugin
        ? info.lastLaunchedArgs.join(" ") || "(defaults)"
        : info.serving
          ? "(external)"
          : info.lastLaunchedArgs?.join(" ") || "(none)"
    }`,
    `config   ${info.configPath}`,
  ].filter(Boolean)
  return lines.join("\n")
}

function formatContextLabel(tokens) {
  if (!Number.isFinite(tokens) || tokens <= 0) return null
  if (tokens >= 1024 * 1024) return `${Math.round(tokens / (1024 * 1024))}M`
  if (tokens >= 1024) return `${Math.round(tokens / 1024)}K`
  return String(tokens)
}

function deriveLiveDefaults(modelInfo, status) {
  const out = {}
  const ctx = modelInfo?.context_length ?? modelInfo?.max_model_len ?? status?.capabilities?.max_context_tokens
  const ctxLabel = formatContextLabel(ctx)
  if (ctxLabel) out.max_context = ctxLabel
  const reason = modelInfo?.reasoning?.default ?? status?.reasoning_effort
  if (reason) out.reasoning_effort = String(reason)
  return out
}

function SliderModal(props) {
  const [cursor, setCursor] = createSignal(0)
  const [draft, setDraft] = createSignal({
    sampling: { ...(props.initial?.sampling ?? {}) },
    load: { ...(props.initial?.load ?? {}) },
  })
  const [error, setError] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const liveDefaults = () => props.liveDefaults ?? {}
  const rows = () => getSliderRows(props.totalMemoryBytes)
  const samplingRows = () => rows().filter((r) => r.group === "sampling")
  const loadRows = () => rows().filter((r) => r.group === "load")

  const getValue = (row) => draft()[row.group]?.[row.key]

  const setValue = (row, value) => {
    setDraft((prev) => {
      const nextGroup = { ...prev[row.group] }
      if (value === null || value === undefined) delete nextGroup[row.key]
      else nextGroup[row.key] = value
      return { ...prev, [row.group]: nextGroup }
    })
    setError("")
  }

  useKeyboard((key) => {
    if (busy()) return
    const name = key?.name
    if (name === "escape" || name === "q") {
      props.onCancel()
      return
    }
    if (name === "up" || name === "k") {
      const len = rows().length
      setCursor((i) => (i - 1 + len) % len)
      return
    }
    if (name === "down" || name === "j") {
      const len = rows().length
      setCursor((i) => (i + 1) % len)
      return
    }
    if (name === "left" || name === "h" || name === "right" || name === "l") {
      const row = rows()[cursor()]
      const delta = name === "right" || name === "l" ? 1 : -1
      setValue(row, stepRowValue(row, getValue(row), delta, Boolean(key?.shift), liveDefaults()))
      return
    }
    if (name === "d" || name === "backspace" || name === "delete") {
      setValue(rows()[cursor()], null)
      return
    }
    if (name === "r") {
      setDraft({ sampling: {}, load: {} })
      setError("")
      return
    }
    if (name === "return" || name === "enter") {
      const check = validateParams(draft())
      if (!check.ok) {
        setError(check.errors[0])
        return
      }
      setBusy(true)
      Promise.resolve(props.onSubmit(check.config)).catch((err) => {
        setBusy(false)
        setError(err?.message?.split("\n")[0] ?? String(err))
      })
    }
  })

  const renderRow = (row, idx) => {
    const selected = () => cursor() === idx
    const value = () => getValue(row)
    const adjusted = () => isRowAdjusted(value())
    const label = row.label.padEnd(16)
    const valueText = () => formatRowValue(row, value(), liveDefaults()).padStart(6)
    const control = () =>
      row.kind === "slider"
        ? renderSliderTrack(row, value(), 16, liveDefaults())
        : `◀ ${formatRowValue(row, value(), liveDefaults()).padEnd(10)} ▶`
    const marker = () => (adjusted() ? "*" : " ")
    const textColor = () => (adjusted() ? "warning" : selected() ? "accent" : undefined)

    return (
      <text bold={selected() || adjusted()} dim={!selected() && !adjusted()} color={textColor()}>
        {row.kind === "slider"
          ? `${selected() ? "▸" : " "}${marker()} ${label} ${control()} ${valueText()}`
          : `${selected() ? "▸" : " "}${marker()} ${label} ${control()}`}
      </text>
    )
  }

  return (
    <box flexDirection="column" borderStyle="round" paddingX={2} paddingY={1} width={54}>
      <text bold>
        {props.mode === "reload" ? "Splash Params (/splash)" : "Splash First Setup"}
      </text>

      <box flexDirection="column" marginTop={1}>
        <text dim>Sampling</text>
        <For each={samplingRows()}>{(row, i) => renderRow(row, i())}</For>
      </box>

      <box flexDirection="column" marginTop={1}>
        <text dim>Load</text>
        <For each={loadRows()}>{(row, i) => renderRow(row, samplingRows().length + i())}</For>
      </box>

      <Show when={error()}>
        <box marginTop={1}>
          <text color="error">{`! ${error()}`}</text>
        </box>
      </Show>

      <box flexDirection="column" marginTop={1}>
        <text dim>
          {busy()
            ? props.mode === "reload"
              ? "Unloading → saving → reloading Splash..."
              : "Saving defaults..."
            : "* adjusted   ↑↓ move   ←→ slide (shift fine)"}
        </text>
        <Show when={!busy()}>
          <text dim>
            {props.mode === "reload"
              ? "d reset row   r reset all   enter apply & reload   esc cancel"
              : "d reset row   r reset all   enter save   esc cancel"}
          </text>
        </Show>
      </box>
    </box>
  )
}

export default Plugin.define({
  id: "splash-autoload.tui",
  setup(context) {
    const rpc = context.client.rpc(SplashAutoload)
    const disposers = []
    let disposed = false
    let setupPromptOpen = false

    const [state, setState] = createSignal({
      configured: true,
      configPath: "",
      defaults: { version: 1, sampling: {}, load: {} },
      lastLaunchedModel: null,
      lastLaunchedArgs: [],
      serving: null,
      loading: false,
      progress: {
        model: null,
        phase: "idle",
        stepsDone: null,
        stepsTotal: null,
        percent: null,
        message: "",
        elapsedMs: 0,
        startedAt: null,
      },
    })
    const [sys, setSys] = createSignal({
      cpuPct: 0,
      ramUsedBytes: 0,
      ramTotalBytes: 0,
      ramPct: 0,
      source: "os",
      updatedAt: 0,
    })
    const [spinFrame, setSpinFrame] = createSignal(0)
    const [robotFrame, setRobotFrame] = createSignal(0)
    const [splashSelected, setSplashSelected] = createSignal(false)
    const [rpcError, setRpcError] = createSignal(null)
    const [liveDefaults, setLiveDefaults] = createSignal({})
    const [celebrateUntil, setCelebrateUntil] = createSignal(0)
    const [toolErrorUntil, setToolErrorUntil] = createSignal(0)
    const [doneQuip, setDoneQuip] = createSignal("")
    const [isSleeping, setIsSleeping] = createSignal(false)
    let activeSessionID = null
    let prevActivity = null
    let quipIndex = 0
    let idleSince = Date.now()
    let tickCount = 0
    const robotEnabled = () => state().defaults?.ui?.robotAnimation !== false

    const readSessionMessages = (id) => {
      if (!id) return []
      try {
        return context.data?.session?.message?.list?.(id) ?? []
      } catch {
        return []
      }
    }

    const computeSessionActivity = (id) => {
      if (!state().serving || !id) return null
      try {
        const sessionStatus = context.data?.session?.status?.(id)
        return deriveSessionActivity(sessionStatus, readSessionMessages(id))
      } catch {
        return null
      }
    }

    const refreshLiveDefaults = async () => {
      try {
        const info = await rpc.getServingParams({})
        if (!disposed) setLiveDefaults(deriveLiveDefaults(info.modelInfo, info.status))
      } catch {}
    }

    const refreshActiveProvider = (sessionID) => {
      try {
        const session = sessionID ? context.data?.session?.get?.(sessionID) : undefined
        const providerID = session?.model?.providerID
        if (!providerID) return
        const isSplash = providerID === (state().defaults?.providerId || "splash")
        if (splashSelected() !== isSplash) setSplashSelected(isSplash)
      } catch {}
    }

    const syncState = async () => {
      try {
        const s = await rpc.getState({})
        if (disposed) return
        setRpcError(null)
        setState(s)
        syncRobotTimer()
        if (s.system) setSys(s.system)
        if (s.serving) refreshLiveDefaults()
        else setLiveDefaults({})
      } catch (err) {
        if (!disposed) setRpcError(err?.message ?? "RPC error")
      }
    }

    const pollSystem = async () => {
      try {
        const stats = await rpc.getSystemStats({})
        if (!disposed) {
          setRpcError(null)
          setSys(stats)
        }
      } catch (err) {
        if (!disposed) setRpcError(err?.message ?? "RPC error")
      }
    }

    const subscribeRpcEvent = (name, handler) => {
      try {
        const off = rpc.events?.on?.(name, (event) => {
          const data = event && typeof event === "object" && "data" in event ? event.data : event
          handler(data)
        })
        if (typeof off === "function") disposers.push(off)
      } catch {}
    }

    subscribeRpcEvent("load.progress", (progress) => {
      setState((prev) => ({
        ...prev,
        loading: ACTIVE_PHASES.has(progress.phase),
        serving: progress.phase === "ready" ? progress.model : prev.serving,
        progress,
      }))
      if (progress.phase === "ready") refreshLiveDefaults()
    })

    subscribeRpcEvent("config.updated", (payload) => {
      setState((prev) => ({
        ...prev,
        configured: payload.configured,
        defaults: payload.defaults,
      }))
      syncRobotTimer()
      if (state().serving) refreshLiveDefaults()
    })

    subscribeRpcEvent("setup.needed", async (payload) => {
      setSplashSelected(true)
      await maybeOpenFirstSetup(payload?.model)
    })

    const sysTimer = setInterval(pollSystem, SYS_POLL_MS)
    const spinTimer = setInterval(() => {
      if (ACTIVE_PHASES.has(state().progress?.phase)) setSpinFrame((f) => f + 1)
    }, SPINNER_TICK_MS)
    let robotTimer = null
    const syncRobotTimer = () => {
      const wantRunning = robotEnabled() && !disposed
      if (wantRunning && !robotTimer) {
        robotTimer = setInterval(() => {
          const id = activeSessionID
          const currentActivity = computeSessionActivity(id)
          const nowMs = Date.now()
          const inLoadingOrError = ACTIVE_PHASES.has(state().progress?.phase) || state().progress?.phase === "error"
          if (prevActivity && !currentActivity && state().serving) {
            const endedOnToolError = prevActivity === "tool error" || hasRecentToolError(readSessionMessages(id))
            setIsSleeping(false)
            if (endedOnToolError) {
              setCelebrateUntil(0)
              setToolErrorUntil(nowMs + TOOL_ERROR_HOLD_MS)
              idleSince = nowMs + TOOL_ERROR_HOLD_MS
            } else {
              setToolErrorUntil(0)
              setDoneQuip(pickDoneQuip(quipIndex++))
              setCelebrateUntil(nowMs + DONE_CELEBRATE_MS)
              idleSince = nowMs + DONE_CELEBRATE_MS
            }
          } else if (currentActivity || inLoadingOrError) {
            if (celebrateUntil() > 0) setCelebrateUntil(0)
            if (currentActivity !== "tool error" && toolErrorUntil() > 0) setToolErrorUntil(0)
            if (isSleeping()) setIsSleeping(false)
            idleSince = nowMs
          }
          prevActivity = currentActivity

          if (celebrateUntil() > 0 && nowMs >= celebrateUntil()) {
            setCelebrateUntil(0)
            idleSince = nowMs
          }
          if (toolErrorUntil() > 0 && nowMs >= toolErrorUntil()) {
            setToolErrorUntil(0)
            idleSince = nowMs
          }

          const shouldSleep =
            !currentActivity &&
            !inLoadingOrError &&
            celebrateUntil() === 0 &&
            toolErrorUntil() === 0 &&
            nowMs - idleSince >= IDLE_SLEEP_MS
          if (isSleeping() !== shouldSleep) setIsSleeping(shouldSleep)

          tickCount++
          if (splashSelected() || Boolean(state().serving) || ACTIVE_PHASES.has(state().progress?.phase)) {
            if (!shouldSleep || tickCount % 3 === 0) {
              setRobotFrame((f) => f + 1)
            }
          }
        }, ROBOT_TICK_MS)
      } else if (!wantRunning && robotTimer) {
        clearInterval(robotTimer)
        robotTimer = null
      }
    }
    syncRobotTimer()
    disposers.push(
      () => clearInterval(sysTimer),
      () => clearInterval(spinTimer),
      () => {
        if (robotTimer) {
          clearInterval(robotTimer)
          robotTimer = null
        }
      },
    )

    const openCustomDialog = (renderFn) => {
      if (typeof context.ui.dialog.show === "function") return context.ui.dialog.show(renderFn)
      if (typeof context.ui.dialog.replace === "function") return context.ui.dialog.replace(renderFn)
      return null
    }

    const closeDialog = () => {
      if (typeof context.ui.dialog.clear === "function") context.ui.dialog.clear()
    }

    const openSliderEditor = async (mode, targetModel = null) => {
      await syncState()
      let liveDefaults = {}
      try {
        const info = await rpc.getServingParams({})
        liveDefaults = deriveLiveDefaults(info.modelInfo, info.status)
      } catch {}
      const current = state()

      let modelToLoad = null
      if (mode === "reload") {
        modelToLoad = targetModel ?? current.serving ?? current.lastLaunchedModel ?? null
        if (!modelToLoad) {
          modelToLoad = await context.ui.dialog.prompt({
            title: "Splash model to reload",
            placeholder: "e.g. my-local-model",
          })
          if (!modelToLoad) return false
        }
      }

      return new Promise((resolve) => {
        let settled = false
        const finish = (ok) => {
          if (settled) return
          settled = true
          closeDialog()
          resolve(ok)
        }

        const opened = openCustomDialog(() => (
          <SliderModal
            mode={mode}
            initial={current.defaults}
            liveDefaults={liveDefaults}
            totalMemoryBytes={sys().ramTotalBytes}
            onCancel={() => finish(false)}
            onSubmit={async (config) => {
              if (mode === "setup") {
                await rpc.saveDefaults({ sampling: config.sampling, load: config.load })
                context.ui.toast.show({ message: "Saved Splash defaults", variant: "success" })
                finish(true)
                return
              }
              const res = await rpc.reload({
                model: modelToLoad,
                sampling: config.sampling,
                load: config.load,
                persist: true,
              })
              context.ui.toast.show({
                message: res.reloaded
                  ? `Splash ready: ${shortModel(res.model)}`
                  : "Saved reasoning effort (no reload)",
                variant: "success",
              })
              finish(true)
            }}
          />
        ))

        if (opened === null) {
          context.ui.toast.show({
            message: "This OpenCode build does not expose custom dialogs (dialog.show/replace).",
            variant: "error",
          })
          finish(false)
        }
      })
    }

    const maybeOpenFirstSetup = async (model = null) => {
      if (setupPromptOpen || disposed) return
      await syncState()
      if (state().configured) return

      setupPromptOpen = true
      try {
        const choice = await context.ui.dialog.select({
          title: model ? `Splash Setup · ${shortModel(model)}` : "Splash First Setup",
          options: [
            { value: "defaults", title: "Use Splash defaults" },
            { value: "configure", title: "Configure sliders" },
          ],
        })
        if (choice === "configure") {
          const saved = await openSliderEditor("setup", model)
          if (!saved && !state().configured) {
            await rpc.skipSetup({})
            context.ui.toast.show({ message: "Using Splash defaults (/splash to edit)", variant: "info" })
          }
        } else {
          await rpc.skipSetup({})
          context.ui.toast.show({ message: "Using Splash defaults (/splash to edit)", variant: "success" })
        }
      } finally {
        setupPromptOpen = false
      }
    }

    const showServingParams = async () => {
      try {
        const info = await rpc.getServingParams({})
        await context.ui.dialog.alert({
          title: "Splash (/mparams)",
          message: formatServingSummary(info),
        })
      } catch (err) {
        context.ui.toast.show({
          message: `Failed to read Splash params: ${err?.message ?? String(err)}`,
          variant: "error",
        })
      }
    }

    const toggleRobotAnimation = async () => {
      try {
        const next = !robotEnabled()
        const res = await rpc.setUiFlags({ robotAnimation: next })
        setState((prev) => ({
          ...prev,
          configured: res.configured,
          defaults: res.defaults,
        }))
        syncRobotTimer()
        context.ui.toast.show({
          message: next ? "Splash robot animation enabled" : "Splash robot animation disabled",
          variant: "success",
        })
      } catch (err) {
        context.ui.toast.show({
          message: `Failed to toggle robot animation: ${err?.message ?? String(err)}`,
          variant: "error",
        })
      }
    }

    const unregKeymap = context.keymap.layer(() => ({
      mode: "global",
      priority: 10,
      commands: [
        {
          id: "splash.configure",
          title: "Splash: Sliders & Reload",
          group: "Splash",
          palette: true,
          slash: { name: "splash", aliases: ["splash-params"] },
          enabled: () => true,
          run: () => openSliderEditor("reload"),
        },
        {
          id: "splash.mparams",
          title: "Splash: Serving Params",
          group: "Splash",
          palette: true,
          slash: { name: "mparams" },
          enabled: () => true,
          run: () => showServingParams(),
        },
        {
          id: "splash.robot",
          title: "Splash: Toggle Robot Animation",
          group: "Splash",
          palette: true,
          slash: { name: "robot", aliases: ["splash-robot"] },
          enabled: () => true,
          run: () => toggleRobotAnimation(),
        },
      ],
      bindings: [],
    }))
    if (typeof unregKeymap === "function") disposers.push(unregKeymap)

    const unregSlot = context.ui.slot({
      append: "sidebar.content",
      render: (slotProps) => {
        const sid = () => slotProps?.sessionID
        if (slotProps?.sessionID) activeSessionID = slotProps.sessionID
        const s = () => sys()
        const st = () => state()
        const prog = () => st().progress
        const isActive = () => ACTIVE_PHASES.has(prog()?.phase)
        const targetProvider = () => st().defaults?.providerId || "splash"
        const isSplash = () => {
          const id = sid() || activeSessionID
          if (id) {
            try {
              const providerID = context.data?.session?.get?.(id)?.model?.providerID
              if (providerID) return providerID === targetProvider()
            } catch {}
          }
          return splashSelected()
        }
        const showSplash = () =>
          isSplash() || Boolean(st().serving) || st().loading || isActive() || prog()?.phase === "error"
        const celebrating = () => celebrateUntil() > Date.now()
        const toolFailed = () => toolErrorUntil() > Date.now()
        const currentActivity = () => computeSessionActivity(sid() || activeSessionID)
        const robotStage = () =>
          resolveRobotStage({
            phase: prog()?.phase,
            serving: st().serving,
            activity: currentActivity(),
            celebrating: celebrating(),
            sleeping: isSleeping(),
            toolFailed: toolFailed(),
          })
        const robotCaption = () => {
          const stage = robotStage()
          if (stage === "done" && doneQuip()) return doneQuip()
          if (stage === "error" && (toolFailed() || currentActivity() === "tool error")) return "tool failed · oops"
          if (stage === "sleeping") return "zzz... · /robot"
          return `${stage} · /robot`
        }
        const robotRows = () => getRobotFrameRows(robotStage(), robotFrame())

        return (
          <box flexDirection="column" borderStyle="round" paddingX={1} width="100%" overflow="hidden" flexShrink={1} minWidth={0}>
            <text bold wrapMode="none">System</text>
            <text wrapMode="none">{`CPU ${String(Math.round(s().cpuPct)).padStart(3)}% ${renderBar(s().cpuPct, 10)}`}</text>
            <text wrapMode="none">{`RAM ${String(Math.round(s().ramPct)).padStart(3)}% ${renderBar(s().ramPct, 10)}`}</text>
            <text dim wrapMode="none">{`    ${formatGiB(s().ramUsedBytes)} / ${formatGiB(s().ramTotalBytes)}`}</text>
            <Show when={rpcError()}>
              <text dim wrapMode="none">{`RPC: ${String(rpcError()).slice(0, 26)}`}</text>
            </Show>

            <Show when={showSplash()}>
              <box flexDirection="column" marginTop={1} overflow="hidden">
                <text bold wrapMode="none">Splash</text>
                <text wrapMode="none">{`Model: ${shortModel(prog()?.model || st().serving || st().lastLaunchedModel, 20)}`}</text>
                <Show when={isActive()}>
                  <box flexDirection="column">
                    <text wrapMode="none">
                      {`${prog().phase} ${renderBar(prog().percent, 10, spinFrame())}${prog().percent !== null ? ` ${prog().percent}%` : ""}`}
                    </text>
                    <text dim wrapMode="none">{`${prog().message || prog().phase} · ${formatElapsed(prog().elapsedMs)}`}</text>
                  </box>
                </Show>
                <Show when={!isActive() && prog()?.phase === "error"}>
                  <text wrapMode="none">{`Error: ${prog().message}`}</text>
                </Show>
                <Show when={!isActive() && prog()?.phase !== "error"}>
                  <text dim wrapMode="none">{st().serving ? "ready · /mparams · /splash" : "idle · /splash"}</text>
                </Show>
                <Show when={robotEnabled()}>
                  <box flexDirection="column" marginTop={1} overflow="hidden">
                    <Index each={robotRows()}>
                      {(row) => (
                        <text wrapMode="none">
                          <Index each={row()}>
                            {(run) => (
                              <Show when={run().fg || run().bg} fallback={run().text}>
                                <span style={{ fg: run().fg, bg: run().bg }}>{run().text}</span>
                              </Show>
                            )}
                          </Index>
                        </text>
                      )}
                    </Index>
                    <text
                      wrapMode="none"
                      dim={robotStage() !== "done" && robotStage() !== "error"}
                      color={robotStage() === "done" ? "accent" : robotStage() === "error" ? "error" : undefined}
                    >
                      {robotCaption()}
                    </text>
                  </box>
                </Show>
              </box>
            </Show>
          </box>
        )
      },
    })
    if (typeof unregSlot === "function") disposers.push(unregSlot)

    const unregFooterSlot = context.ui.slot({
      append: "prompt.footer",
      render: (slotProps) => {
        const sid = () => slotProps?.sessionID
        const st = () => state()
        const prog = () => st().progress
        const isActive = () => ACTIVE_PHASES.has(prog()?.phase)
        const targetProvider = () => st().defaults?.providerId || "splash"
        const getMessages = () => {
          const id = sid()
          if (!id) return []
          activeSessionID = id
          try {
            return context.data?.session?.message?.list?.(id) ?? []
          } catch {
            return []
          }
        }
        const isSplashSession = () => {
          const id = sid()
          if (!id) return splashSelected()
          try {
            const session = context.data?.session?.get?.(id)
            const providerID = session?.model?.providerID
            if (providerID) return providerID === targetProvider()
          } catch {}
          const messages = getMessages()
          for (let i = messages.length - 1; i >= 0; i--) {
            const msgProvider = messages[i]?.model?.providerID
            if (msgProvider) return msgProvider === targetProvider()
          }
          return splashSelected()
        }
        const showBadge = () => isSplashSession() || isActive()
        const activity = () => {
          const id = sid()
          if (!st().serving || !id) return null
          try {
            const sessionStatus = context.data?.session?.status?.(id)
            return deriveSessionActivity(sessionStatus, getMessages())
          } catch {
            return null
          }
        }
        const reasoningEffort = () => st().defaults?.load?.reasoning_effort || liveDefaults().reasoning_effort || null
        const badge = () =>
          formatModelModeBadge({
            phase: prog()?.phase,
            percent: prog()?.percent,
            serving: st().serving,
            reasoningEffort: reasoningEffort(),
            activity: activity(),
          })

        return (
          <Show when={showBadge()}>
            <box flexShrink={0} overflow="hidden">
              <text wrapMode="none" color={badge().color} dim={badge().dim}>
                {badge().text}
              </text>
            </box>
          </Show>
        )
      },
    })
    if (typeof unregFooterSlot === "function") disposers.push(unregFooterSlot)

    syncState().then(() => {
      if (!disposed && !state().configured && splashSelected()) {
        maybeOpenFirstSetup()
      }
    })

    return () => {
      disposed = true
      for (const dispose of disposers) {
        try {
          dispose()
        } catch {}
      }
    }
  },
})
