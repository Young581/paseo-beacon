import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const beaconSettingsSchema = z.object({
  language: z.enum(["auto", "zh-CN", "en"]).default("auto"),
  notificationsEnabled: z.boolean().default(true),
  inAppToastEnabled: z.boolean().default(true),
  paused: z.boolean().default(false),
  notifyOnDone: z.boolean().default(true),
  notifyOnQuestion: z.boolean().default(true),
  notifyOnApproval: z.boolean().default(true),
  notifyOnFailed: z.boolean().default(true),
  soundEnabled: z.boolean().default(true),
  soundOnDone: z.boolean().default(true),
  soundOnQuestion: z.boolean().default(true),
  soundOnApproval: z.boolean().default(true),
  soundOnFailed: z.boolean().default(true),
  soundVolume: z.number().int().min(0).max(100).default(100),
  soundFile: z.string().max(2048).default(""),
  soundFileOnDone: z.string().max(2048).default(""),
  soundFileOnQuestion: z.string().max(2048).default(""),
  soundFileOnApproval: z.string().max(2048).default(""),
  soundFileOnFailed: z.string().max(2048).default(""),
  includeBackgroundAgents: z.boolean().default(false),
  pricingContext: z.enum(["short", "long"]).default("short"),
  pricingTier: z
    .enum(["auto", "standard", "priority", "fast", "ultrafast", "batch", "flex"])
    .default("auto"),
  modelPricesJson: z.string().max(32768).default("{}"),
  maxRetainedTasks: z.number().int().min(50).max(2000).default(400),
  usageAutoRefresh: z.boolean().default(true),
  usageRefreshIntervalMin: z.number().int().min(1).max(60).default(5),
  usageRefreshAfterTurn: z.boolean().default(true),
  usageIncludeRemoteHosts: z.boolean().default(true),
  usageShowUnavailable: z.boolean().default(false),
  usageShowInSidebar: z.boolean().default(true),
});

export type BeaconSettingsValues = z.infer<typeof beaconSettingsSchema>;

export const beaconSettings = defineSettings({
  id: "beacon",
  scope: "host",
  version: 1,
  schema: beaconSettingsSchema,
});

export const DEFAULT_BEACON_SETTINGS: BeaconSettingsValues = beaconSettingsSchema.parse({});
