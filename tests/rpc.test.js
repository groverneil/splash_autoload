import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"
import { emptyConfig } from "../params.js"

// Stub OpenCode's runtime-only `@opencode/plugin/rpc` module so we can inspect the contract in Node.
const stubUrl =
  "data:text/javascript," + encodeURIComponent("export const Rpc = { define: (def) => def };")

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@opencode/plugin/rpc") {
      return { url: stubUrl, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})

const { SplashAutoload } = await import("../rpc.js")

test("SplashAutoload RPC contract exposes expected methods and events", () => {
  assert.equal(SplashAutoload.id, "splash-autoload")
  assert.deepEqual(Object.keys(SplashAutoload.methods).sort(), [
    "getServingParams",
    "getState",
    "getSystemStats",
    "reload",
    "saveDefaults",
    "setUiFlags",
    "skipSetup",
  ])
  assert.deepEqual(Object.keys(SplashAutoload.events).sort(), [
    "config.updated",
    "load.progress",
    "setup.needed",
  ])
})

test("SplashAutoload configSchema matches emptyConfig() keys strictly", () => {
  const schema = SplashAutoload.methods.getState.output.properties.defaults
  const cfg = emptyConfig()

  assert.equal(schema.additionalProperties, false)
  assert.deepEqual([...schema.required].sort(), Object.keys(cfg).sort())
  assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(cfg).sort())

  assert.equal(schema.properties.server.additionalProperties, false)
  assert.deepEqual([...schema.properties.server.required].sort(), Object.keys(cfg.server).sort())
  assert.deepEqual(Object.keys(schema.properties.server.properties).sort(), Object.keys(cfg.server).sort())

  assert.equal(schema.properties.ui.additionalProperties, false)
  assert.deepEqual([...schema.properties.ui.required].sort(), Object.keys(cfg.ui).sort())
  assert.deepEqual(Object.keys(schema.properties.ui.properties).sort(), Object.keys(cfg.ui).sort())
  assert.equal(SplashAutoload.methods.setUiFlags.output.properties.defaults, schema)
})
