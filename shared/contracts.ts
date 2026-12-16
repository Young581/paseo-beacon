import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
import {
  alertScenarioSchema,
  beaconLiveEventSchema,
  beaconSnapshotSchema,
  usageSnapshotSchema,
} from "./types";

export const getSnapshotRpc = defineRpc({
  name: "beacon.snapshot",
  input: z.object({}),
  output: beaconSnapshotSchema,
});

export const syncNowRpc = defineRpc({
  name: "beacon.sync",
  input: z.object({}),
  output: beaconSnapshotSchema,
});

export const markReadRpc = defineRpc({
  name: "beacon.mark_read",
  input: z.object({
    keys: z.array(z.string()).optional(),
    agentId: z.string().optional(),
    all: z.boolean().optional(),
  }),
  output: beaconSnapshotSchema,
});

export const deleteTasksRpc = defineRpc({
  name: "beacon.delete_tasks",
  input: z.object({
    keys: z.array(z.string()).optional(),
    clearRead: z.boolean().optional(),
    clearAll: z.boolean().optional(),
  }),
  output: beaconSnapshotSchema,
});

export const testAlertRpc = defineRpc({
  name: "beacon.test_alert",
  input: z.object({
    scenario: alertScenarioSchema.default("test"),
    withNotification: z.boolean().default(true),
    withSound: z.boolean().default(true),
  }),
  output: z.object({
    ok: z.boolean(),
    notificationStatus: z
      .enum(["sent", "suppressed", "deduplicated", "rate_limited", "skipped", "error"])
      .default("skipped"),
    error: z.string().nullable().default(null),
  }),
});

export const getAudioRpc = defineRpc({
  name: "beacon.get_audio",
  input: z.object({
    scenario: alertScenarioSchema.default("done"),
  }),
  output: z.object({
    base64: z.string(),
    mimeType: z.string(),
    source: z.enum(["custom", "builtin"]),
    fileName: z.string().nullable().default(null),
    warning: z.string().nullable().default(null),
  }),
});

export const validateSoundFileRpc = defineRpc({
  name: "beacon.validate_sound",
  input: z.object({
    path: z.string(),
  }),
  output: z.object({
    valid: z.boolean(),
    fileName: z.string().nullable().default(null),
    error: z.string().nullable().default(null),
  }),
});

export const getUsageSnapshotRpc = defineRpc({
  name: "beacon.usage.snapshot",
  input: z.object({}),
  output: usageSnapshotSchema,
});

export const refreshUsageRpc = defineRpc({
  name: "beacon.usage.refresh",
  input: z.object({
    force: z.boolean().default(true),
  }),
  output: usageSnapshotSchema,
});

export const beaconStreamSub = defineSubscription({
  name: "beacon.stream",
  input: z.object({
    includeSoundEvents: z.boolean().default(false),
  }),
  event: beaconLiveEventSchema,
});
