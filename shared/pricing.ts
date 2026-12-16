import type { BeaconSettingsValues } from "./settings";
import type { UsageRecord } from "./types";

export interface ModelRates {
  input: number;
  cachedInput: number;
  cacheWrite?: number;
  output: number;
  long?: {
    input: number;
    cachedInput: number;
    cacheWrite?: number;
    output: number;
  };
}

// USD / million tokens. Matches Codex Beacon defaults plus common Claude & Gemini models.
export const DEFAULT_MODEL_PRICES: Record<string, ModelRates> = {
  "gpt-6.1-sol": {
    input: 2,
    cachedInput: 0.1,
    cacheWrite: 2.5,
    output: 10,
    long: { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 15 },
  },
  "gpt-6-astra": {
    input: 10,
    cachedInput: 1,
    cacheWrite: 12.5,
    output: 50,
    long: { input: 20, cachedInput: 2, cacheWrite: 25, output: 75 },
  },
  "gpt-6-luna": {
    input: 0.1,
    cachedInput: 0.01,
    cacheWrite: 0.125,
    output: 0.5,
    long: { input: 0.2, cachedInput: 0.02, cacheWrite: 0.25, output: 0.75 },
  },
  "gpt-5.6-sol": {
    input: 4,
    cachedInput: 0.4,
    cacheWrite: 5,
    output: 20,
    long: { input: 8, cachedInput: 0.8, cacheWrite: 10, output: 30 },
  },
  "gpt-5.4": { input: 2.5, cachedInput: 0.25, output: 15 },
  "gpt-5.3-codex": { input: 1.75, cachedInput: 0.175, output: 14 },
  "gpt-5.2-codex": { input: 1.75, cachedInput: 0.175, output: 14 },
  "gpt-5-codex": { input: 1.25, cachedInput: 0.125, output: 10 },
  "gpt-5": { input: 1.25, cachedInput: 0.125, output: 10 },
  "gpt-5-mini": { input: 0.25, cachedInput: 0.025, output: 2 },
  "gpt-4.1": { input: 2, cachedInput: 0.5, output: 8 },
  "gpt-4o": { input: 2.5, cachedInput: 1.25, output: 10 },
  "o3": { input: 2, cachedInput: 0.5, output: 8 },
  "o4-mini": { input: 1.1, cachedInput: 0.275, output: 4.4 },
  "claude-opus-4-6": { input: 15, cachedInput: 1.5, cacheWrite: 18.75, output: 75 },
  "claude-opus-4-5": { input: 15, cachedInput: 1.5, cacheWrite: 18.75, output: 75 },
  "claude-sonnet-4-6": { input: 3, cachedInput: 0.3, cacheWrite: 3.75, output: 15 },
  "claude-sonnet-4-5": { input: 3, cachedInput: 0.3, cacheWrite: 3.75, output: 15 },
  "claude-sonnet-4": { input: 3, cachedInput: 0.3, cacheWrite: 3.75, output: 15 },
  "claude-haiku-4-5": { input: 0.8, cachedInput: 0.08, cacheWrite: 1, output: 4 },
  "gemini-2.5-pro": { input: 1.25, cachedInput: 0.31, output: 10 },
  "gemini-2.5-flash": { input: 0.15, cachedInput: 0.0375, output: 0.6 },
};

const TIER_MULTIPLIERS: Record<string, number> = {
  standard: 1,
  default: 1,
  auto: 1,
  priority: 2,
  fast: 2,
  ultrafast: 6,
  batch: 0.5,
  flex: 0.5,
};

export interface ParsedCustomPrices {
  prices: Record<string, ModelRates>;
  error: string | null;
}

export function parseCustomModelPrices(jsonText: string): ParsedCustomPrices {
  const trimmed = jsonText.trim();
  if (!trimmed || trimmed === "{}") {
    return { prices: {}, error: null };
  }
  try {
    const raw: unknown = JSON.parse(trimmed);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { prices: {}, error: "Custom model prices must be a JSON object." };
    }
    const prices: Record<string, ModelRates> = {};
    for (const [modelName, entry] of Object.entries(raw as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return { prices: {}, error: `Invalid price entry for "${modelName}".` };
      }
      const record = entry as Record<string, unknown>;
      const input = Number(record.input);
      const cachedInput =
        record.cachedInput === undefined ? input : Number(record.cachedInput);
      const output = Number(record.output);
      const cacheWrite =
        record.cacheWrite === undefined ? undefined : Number(record.cacheWrite);
      if (
        !Number.isFinite(input) ||
        input < 0 ||
        !Number.isFinite(cachedInput) ||
        cachedInput < 0 ||
        !Number.isFinite(output) ||
        output < 0 ||
        (cacheWrite !== undefined && (!Number.isFinite(cacheWrite) || cacheWrite < 0))
      ) {
        return { prices: {}, error: `Invalid numeric rate for "${modelName}".` };
      }
      prices[modelName] = { input, cachedInput, cacheWrite, output };
    }
    return { prices, error: null };
  } catch (error) {
    return {
      prices: {},
      error: error instanceof Error ? error.message : "Invalid JSON",
    };
  }
}

function normalizeModelKey(model: string): string {
  const trimmed = model.trim();
  const slashIndex = trimmed.lastIndexOf("/");
  return slashIndex >= 0 ? trimmed.slice(slashIndex + 1) : trimmed;
}

function findDefaultRate(model: string): ModelRates | null {
  const exact = DEFAULT_MODEL_PRICES[model];
  if (exact) return exact;
  const normalized = normalizeModelKey(model);
  if (DEFAULT_MODEL_PRICES[normalized]) return DEFAULT_MODEL_PRICES[normalized];
  // Match dated snapshots like claude-sonnet-4-5-20250929 or gpt-5.3-codex-2026-01-01
  const lower = normalized.toLowerCase();
  const keys = Object.keys(DEFAULT_MODEL_PRICES).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (lower === key || lower.startsWith(`${key}-`) || lower.startsWith(`${key}@`)) {
      return DEFAULT_MODEL_PRICES[key];
    }
  }
  return null;
}

export interface CostEstimateResult {
  amount: number | null;
  source: "provider" | "estimated" | "none";
  reason: string | null;
}

export function estimateTaskCost(
  usage: UsageRecord | null,
  model: string | null,
  serviceTier: string | null,
  settings: Pick<BeaconSettingsValues, "modelPricesJson" | "pricingContext" | "pricingTier">,
): CostEstimateResult {
  if (!usage) {
    return { amount: null, source: "none", reason: "no-usage" };
  }

  const { prices: customPrices } = parseCustomModelPrices(settings.modelPricesJson);
  const normalizedModel = model ? normalizeModelKey(model) : null;
  const hasCustomOverride = Boolean(
    (model && Object.hasOwn(customPrices, model)) ||
      (normalizedModel && Object.hasOwn(customPrices, normalizedModel)),
  );

  // If the provider already reported an exact cost and the user did not override this model's rate, use it.
  if (!hasCustomOverride && usage.providerCostUsd !== null && Number.isFinite(usage.providerCostUsd)) {
    return { amount: usage.providerCostUsd, source: "provider", reason: null };
  }

  const totalTokens = usage.inputTokens + usage.outputTokens;
  if (totalTokens <= 0) {
    return { amount: null, source: "none", reason: "no-usage" };
  }

  if (!model) {
    return { amount: null, source: "none", reason: "no-price" };
  }

  let rates: ModelRates | undefined | null = hasCustomOverride
    ? customPrices[model] ?? (normalizedModel ? customPrices[normalizedModel] : undefined)
    : findDefaultRate(model);

  if (settings.pricingContext === "long" && !hasCustomOverride && rates?.long) {
    rates = rates.long;
  }

  if (!rates) {
    return { amount: null, source: "none", reason: "no-price" };
  }

  const cacheWrite = usage.cacheWriteTokens ?? 0;
  if (cacheWrite > 0 && rates.cacheWrite === undefined) {
    return { amount: null, source: "none", reason: "no-price" };
  }

  const tier =
    settings.pricingTier === "auto"
      ? (serviceTier || "standard").toLowerCase()
      : settings.pricingTier.toLowerCase();
  const multiplier = hasCustomOverride ? 1 : TIER_MULTIPLIERS[tier];
  if (multiplier === undefined) {
    return { amount: null, source: "none", reason: "unknown-tier" };
  }

  const uncachedInput = Math.max(0, usage.inputTokens - usage.cachedInputTokens - cacheWrite);
  const amount =
    ((uncachedInput * rates.input +
      usage.cachedInputTokens * rates.cachedInput +
      cacheWrite * (rates.cacheWrite ?? 0) +
      usage.outputTokens * rates.output) /
      1_000_000) *
    multiplier;

  if (!Number.isFinite(amount)) {
    return { amount: null, source: "none", reason: "unknown" };
  }

  return { amount, source: "estimated", reason: null };
}

export function formatTokensCompact(tokens: number): string {
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return String(Math.round(tokens));
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function formatUsd(amount: number): string {
  if (amount === 0) return "$0.0000";
  if (amount < 0.0001) return "<$0.0001";
  return `$${amount.toFixed(4)}`;
}

export function formatTimestamp(epochMs: number): string {
  const date = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
