import { Plugin } from "@opencode/plugin"
import { createEnsure, real } from "./ensure.js"
import { DEFAULT_PROVIDER_ID, getDefaultConfigPath, loadConfig, saveConfig, validateParams } from "./params.js"
import { SplashAutoload } from "./rpc.js"
import { createSysMon } from "./sysmon.js"

function createSetupGate() {
  let waiters = []
  return {
    wait() {
      return new Promise((resolve) => {
        waiters.push(resolve)
      })
    },
    release() {
      const pending = waiters
      waiters = []
      for (const resolve of pending) resolve()
    },
  }
}

export default Plugin.define({
  id: "splash-autoload",
  async setup(ctx) {
    let registration = null
    const setupGate = createSetupGate()
    const sysmon = createSysMon()

    const emit = (eventName, payload) => {
      try {
        registration?.events?.emit?.(eventName, payload)?.catch?.(() => {})
      } catch {}
    }

    const ensure = createEnsure(real, {
      onProgress: (progress) => emit("load.progress", progress),
    })

    const buildState = async () => {
      const cfg = loadConfig(getDefaultConfigPath())
      const snap = ensure.getSnapshot()
      const serving = (await real.serving(cfg.config.server)) ?? null
      const system = await sysmon.sample()
      return {
        configured: cfg.configured,
        configPath: cfg.configPath,
        defaults: cfg.config,
        lastLaunchedModel: snap.lastLaunchedModel,
        lastLaunchedArgs: snap.lastLaunchedArgs,
        serving,
        loading: snap.loading,
        progress: snap.progress,
        system,
      }
    }

    registration = await ctx.rpc.register(SplashAutoload, {
      async getState() {
        return buildState()
      },
      async saveDefaults(input, rpcCtx) {
        const check = validateParams(input)
        if (!check.ok) {
          return rpcCtx.error("invalid_params", check.errors.join("\n"), { errors: check.errors })
        }
        const saved = saveConfig(check.config, getDefaultConfigPath())
        setupGate.release()
        emit("config.updated", { configured: true, defaults: saved.config })
        return {
          configured: true,
          configPath: saved.configPath,
          defaults: saved.config,
        }
      },
      async skipSetup() {
        const saved = saveConfig({ sampling: {}, load: {} }, getDefaultConfigPath())
        setupGate.release()
        emit("config.updated", { configured: true, defaults: saved.config })
        return {
          configured: true,
          configPath: saved.configPath,
          defaults: saved.config,
        }
      },
      async reload(input, rpcCtx) {
        const check = validateParams({ sampling: input?.sampling, load: input?.load })
        if (!check.ok) {
          return rpcCtx.error("invalid_params", check.errors.join("\n"), { errors: check.errors })
        }
        try {
          const result = await ensure.reload({
            model: input?.model ?? undefined,
            sampling: check.config.sampling,
            load: check.config.load,
            persist: input?.persist !== false,
          })
          if (input?.persist !== false) {
            setupGate.release()
            emit("config.updated", { configured: true, defaults: result.defaults })
          }
          return {
            model: result.model,
            args: result.args,
            defaults: result.defaults,
            serving: result.serving ?? null,
            reloaded: Boolean(result.reloaded),
          }
        } catch (err) {
          if (err?.code === "invalid_params") {
            return rpcCtx.error("invalid_params", err.message, { errors: err.errors ?? [err.message] })
          }
          if (err?.code === "not_splash_model") {
            return rpcCtx.error("not_splash_model", err.message, { model: err.model ?? "" })
          }
          return rpcCtx.error("reload_failed", err.message, { message: err.message })
        }
      },
      async getServingParams() {
        const cfg = loadConfig(getDefaultConfigPath())
        const snap = ensure.getSnapshot()
        const server = cfg.config.server
        const [modelsResp, statusResp] = await Promise.all([real.models(server), real.status(server)])
        const modelInfo = modelsResp?.data?.[0] ?? null
        const serving = modelInfo?.id ?? null
        const launchedByPlugin = Boolean(serving && snap.lastLaunchedModel === serving)
        return {
          url: server.url,
          configPath: cfg.configPath,
          configured: cfg.configured,
          serving,
          modelInfo,
          status: statusResp ?? null,
          defaults: cfg.config,
          lastLaunchedModel: snap.lastLaunchedModel,
          lastLaunchedArgs: snap.lastLaunchedArgs,
          launchedByPlugin,
        }
      },
      async getSystemStats() {
        return sysmon.sample()
      },
      async setUiFlags(input) {
        const current = loadConfig(getDefaultConfigPath()).config
        const nextUi = {
          ...current.ui,
          ...(typeof input?.robotAnimation === "boolean" ? { robotAnimation: input.robotAnimation } : {}),
        }
        const saved = saveConfig(
          {
            ui: nextUi,
            sampling: current.sampling,
            load: current.load,
          },
          getDefaultConfigPath(),
        )
        emit("config.updated", { configured: true, defaults: saved.config })
        return {
          configured: true,
          configPath: saved.configPath,
          defaults: saved.config,
        }
      },
    })

    // Strict Splash-only hook: never runs for cloud models and never mutates request payloads.
    const providerId = loadConfig(getDefaultConfigPath()).config.providerId || DEFAULT_PROVIDER_ID
    await ctx.session.hook(
      "model.request",
      async (event) => {
        if (event?.model?.providerID && event.model.providerID !== providerId) return
        const cfg = loadConfig(getDefaultConfigPath())
        if (!cfg.configured && registration) {
          emit("setup.needed", { model: event.model.id })
          await setupGate.wait()
        }
        await ensure(event.model.id)
      },
      { providerID: providerId },
    )

    return () => {
      setupGate.release()
      registration?.dispose?.()
    }
  },
})
