import { Rpc } from "@opencode/plugin/rpc"

const nullableString = { type: ["string", "null"] }
const nullableNumber = { type: ["number", "null"] }

const paramMapSchema = {
  type: "object",
  additionalProperties: { type: ["string", "number", "null"] },
}

const serverConfigSchema = {
  type: "object",
  properties: {
    url: { type: "string" },
    command: { type: "array", items: { type: "string" } },
    modelDir: { type: "string" },
    extraArgs: { type: "array", items: { type: "string" } },
    draftModels: { type: "object", additionalProperties: { type: "string" } },
    startTimeoutMs: { type: "number" },
    stopTimeoutMs: { type: "number" },
    requestTimeoutMs: { type: "number" },
    busyWaitSeconds: { type: "number" },
  },
  required: [
    "url",
    "command",
    "modelDir",
    "extraArgs",
    "draftModels",
    "startTimeoutMs",
    "stopTimeoutMs",
    "requestTimeoutMs",
    "busyWaitSeconds",
  ],
  additionalProperties: false,
}

const uiConfigSchema = {
  type: "object",
  properties: {
    robotAnimation: { type: "boolean" },
  },
  required: ["robotAnimation"],
  additionalProperties: false,
}

const configSchema = {
  type: "object",
  properties: {
    version: { type: "number" },
    providerId: { type: "string" },
    server: serverConfigSchema,
    ui: uiConfigSchema,
    sampling: paramMapSchema,
    load: paramMapSchema,
  },
  required: ["version", "providerId", "server", "ui", "sampling", "load"],
  additionalProperties: false,
}

const progressSchema = {
  type: "object",
  properties: {
    model: nullableString,
    phase: {
      type: "string",
      enum: ["idle", "waiting", "unloading", "saving", "starting", "loading", "warming", "ready", "error"],
    },
    stepsDone: nullableNumber,
    stepsTotal: nullableNumber,
    percent: nullableNumber,
    message: { type: "string" },
    elapsedMs: { type: "number" },
    startedAt: nullableNumber,
  },
  required: ["model", "phase", "stepsDone", "stepsTotal", "percent", "message", "elapsedMs", "startedAt"],
  additionalProperties: false,
}

const systemStatsSchema = {
  type: "object",
  properties: {
    cpuPct: { type: "number" },
    ramUsedBytes: { type: "number" },
    ramTotalBytes: { type: "number" },
    ramPct: { type: "number" },
    source: { type: "string" },
    updatedAt: { type: "number" },
  },
  required: ["cpuPct", "ramUsedBytes", "ramTotalBytes", "ramPct", "source", "updatedAt"],
  additionalProperties: false,
}

export const SplashAutoload = Rpc.define({
  id: "splash-autoload",
  methods: {
    getState: {
      input: { type: "object", additionalProperties: false },
      output: {
        type: "object",
        properties: {
          configured: { type: "boolean" },
          configPath: { type: "string" },
          defaults: configSchema,
          lastLaunchedModel: nullableString,
          lastLaunchedArgs: { type: "array", items: { type: "string" } },
          serving: nullableString,
          loading: { type: "boolean" },
          progress: progressSchema,
          system: systemStatsSchema,
        },
        required: [
          "configured",
          "configPath",
          "defaults",
          "lastLaunchedModel",
          "lastLaunchedArgs",
          "serving",
          "loading",
          "progress",
          "system",
        ],
        additionalProperties: false,
      },
    },
    saveDefaults: {
      input: {
        type: "object",
        properties: {
          sampling: paramMapSchema,
          load: paramMapSchema,
        },
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          configured: { type: "boolean" },
          configPath: { type: "string" },
          defaults: configSchema,
        },
        required: ["configured", "configPath", "defaults"],
        additionalProperties: false,
      },
      errors: {
        invalid_params: {
          type: "object",
          properties: { errors: { type: "array", items: { type: "string" } } },
          required: ["errors"],
          additionalProperties: false,
        },
      },
    },
    skipSetup: {
      input: { type: "object", additionalProperties: false },
      output: {
        type: "object",
        properties: {
          configured: { type: "boolean" },
          configPath: { type: "string" },
          defaults: configSchema,
        },
        required: ["configured", "configPath", "defaults"],
        additionalProperties: false,
      },
    },
    reload: {
      input: {
        type: "object",
        properties: {
          model: nullableString,
          sampling: paramMapSchema,
          load: paramMapSchema,
          persist: { type: "boolean" },
        },
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          model: { type: "string" },
          args: { type: "array", items: { type: "string" } },
          defaults: configSchema,
          serving: nullableString,
          reloaded: { type: "boolean" },
        },
        required: ["model", "args", "defaults", "serving", "reloaded"],
        additionalProperties: false,
      },
      errors: {
        invalid_params: {
          type: "object",
          properties: { errors: { type: "array", items: { type: "string" } } },
          required: ["errors"],
          additionalProperties: false,
        },
        not_splash_model: {
          type: "object",
          properties: { model: { type: "string" } },
          required: ["model"],
          additionalProperties: false,
        },
        reload_failed: {
          type: "object",
          properties: { message: { type: "string" } },
          required: ["message"],
          additionalProperties: false,
        },
      },
    },
    getServingParams: {
      input: { type: "object", additionalProperties: false },
      output: {
        type: "object",
        properties: {
          url: { type: "string" },
          configPath: { type: "string" },
          configured: { type: "boolean" },
          serving: nullableString,
          modelInfo: { type: ["object", "null"] },
          status: { type: ["object", "null"] },
          defaults: configSchema,
          lastLaunchedModel: nullableString,
          lastLaunchedArgs: { type: "array", items: { type: "string" } },
          launchedByPlugin: { type: "boolean" },
        },
        required: [
          "url",
          "configPath",
          "configured",
          "serving",
          "modelInfo",
          "status",
          "defaults",
          "lastLaunchedModel",
          "lastLaunchedArgs",
          "launchedByPlugin",
        ],
        additionalProperties: false,
      },
    },
    getSystemStats: {
      input: { type: "object", additionalProperties: false },
      output: systemStatsSchema,
    },
    setUiFlags: {
      input: {
        type: "object",
        properties: {
          robotAnimation: { type: "boolean" },
        },
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          configured: { type: "boolean" },
          configPath: { type: "string" },
          defaults: configSchema,
        },
        required: ["configured", "configPath", "defaults"],
        additionalProperties: false,
      },
    },
  },
  events: {
    "load.progress": { schema: progressSchema },
    "config.updated": {
      schema: {
        type: "object",
        properties: {
          configured: { type: "boolean" },
          defaults: configSchema,
        },
        required: ["configured", "defaults"],
        additionalProperties: false,
      },
    },
    "setup.needed": {
      schema: {
        type: "object",
        properties: {
          model: { type: "string" },
        },
        required: ["model"],
        additionalProperties: false,
      },
    },
  },
})
