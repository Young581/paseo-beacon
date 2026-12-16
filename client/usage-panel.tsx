import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Icon, Loading, ProviderIcon, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { formatTimestamp } from "../shared/pricing";
import {
  type DeduplicatedUsageEntry,
  deduplicateAccountReports,
  formatRefreshCountdown,
  formatResetCountdown,
  windowRemainingPct,
} from "../shared/usage-utils";
import { AnimatedProgressBar, PulseDot, SpinningIcon, TactilePressable } from "./motion";
import { resolveRemainingToneColor } from "./sidebar-usage";
import { useBeaconSettings } from "./use-beacon";
import { useBeaconUsage } from "./use-usage";

const INTERVAL_OPTIONS = [1, 2, 5, 10, 15, 30] as const;

function formatBalanceAmount(
  amount: number | null,
  unit: string,
): string {
  if (amount === null) return "-";
  if (unit === "usd") return `$${amount.toFixed(2)}`;
  return `${Math.round(amount * 100) / 100} ${unit}`;
}

export function BeaconUsagePanel({ theme, layout, host }: PluginSurfaceProps) {
  const toast = useToast();
  const { settings, locale, strings, patchSettings } = useBeaconSettings();
  const { usage, isLoading, refreshing, refreshNow } = useBeaconUsage();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Tick every 5s so the next-refresh countdown and reset timers stay alive.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;
  const lgFont = theme.fontSize?.lg ?? 16;

  const allReports = usage?.reports ?? [];

  const { visibleReports, hiddenUnavailableCount } = useMemo(() => {
    const dedupedAll = deduplicateAccountReports(allReports, host.id, true);
    const unavailable = dedupedAll.filter((e) => e.report.status !== "available");
    const visible = settings.usageShowUnavailable
      ? dedupedAll
      : dedupedAll.filter((e) => e.report.status === "available");
    return {
      visibleReports: visible,
      hiddenUnavailableCount: settings.usageShowUnavailable ? 0 : unavailable.length,
    };
  }, [allReports, host.id, settings.usageShowUnavailable]);

  const handleManualRefresh = async () => {
    try {
      await refreshNow(true);
      toast.show(strings.usageRefreshedToast, { variant: "success", durationMs: 1800 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  if (isLoading && !usage) {
    return (
      <View style={{ minHeight: 240, justifyContent: "center" }}>
        <Loading />
      </View>
    );
  }

  const nextRefreshLabel = settings.usageAutoRefresh
    ? formatRefreshCountdown(usage?.nextAutoRefreshAt ?? null, locale, nowMs)
    : null;

  return (
    <View style={{ gap: 16 }}>
      {/* Compact Subtitle */}
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
        {strings.usageSubtitle}
      </Text>

      {/* Auto-Refresh Control Bar */}
      <View
        style={{
          padding: 14,
          borderRadius: 12,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
          gap: 12,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <TactilePressable
              accessibilityRole="button"
              onPress={() => void patchSettings({ usageAutoRefresh: !settings.usageAutoRefresh })}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 11,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: settings.usageAutoRefresh
                  ? theme.colors.surface2
                  : theme.colors.surface0,
                borderWidth: 1,
                borderColor: settings.usageAutoRefresh
                  ? theme.colors.statusSuccess
                  : theme.colors.border,
              }}
            >
              <PulseDot
                size={8}
                pulse={settings.usageAutoRefresh}
                color={
                  settings.usageAutoRefresh
                    ? theme.colors.statusSuccess
                    : theme.colors.foregroundMuted
                }
              />
              <Text
                style={{
                  color: theme.colors.foreground,
                  fontSize: smFont,
                  fontWeight: "600",
                }}
              >
                {strings.usageAutoRefreshLabel}
              </Text>
            </TactilePressable>

            <TactilePressable
              accessibilityRole="button"
              onPress={() =>
                void patchSettings({ usageRefreshAfterTurn: !settings.usageRefreshAfterTurn })
              }
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: settings.usageRefreshAfterTurn
                  ? theme.colors.surface2
                  : theme.colors.surface0,
                borderWidth: 1,
                borderColor: settings.usageRefreshAfterTurn
                  ? theme.colors.accent
                  : theme.colors.border,
              }}
            >
              <Icon
                name="Zap"
                size={13}
                color={
                  settings.usageRefreshAfterTurn
                    ? theme.colors.accent
                    : theme.colors.foregroundMuted
                }
              />
              <Text style={{ color: theme.colors.foreground, fontSize: smFont }}>
                {strings.usageAfterTurnLabel}
              </Text>
            </TactilePressable>
          </View>

          <TactilePressable
            accessibilityRole="button"
            disabled={refreshing}
            onPress={() => void handleManualRefresh()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 8,
              backgroundColor: theme.colors.accent,
              opacity: refreshing ? 0.72 : 1,
            }}
          >
            <SpinningIcon
              name="RefreshCw"
              size={14}
              color={theme.colors.accentForeground}
              spinning={refreshing}
            />
            <Text
              style={{
                color: theme.colors.accentForeground,
                fontSize: smFont,
                fontWeight: "600",
              }}
            >
              {refreshing ? strings.usageRefreshing : strings.usageRefreshNow}
            </Text>
          </TactilePressable>
        </View>

        {/* Interval Pills + Status Timestamps */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            paddingTop: 8,
            borderTopWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
              {strings.usageIntervalLabel}:
            </Text>
            {INTERVAL_OPTIONS.map((min) => {
              const active = settings.usageRefreshIntervalMin === min;
              return (
                <TactilePressable
                  key={min}
                  accessibilityRole="button"
                  disabled={!settings.usageAutoRefresh}
                  onPress={() => void patchSettings({ usageRefreshIntervalMin: min })}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: active ? theme.colors.accent : theme.colors.surface2,
                    borderWidth: 1,
                    borderColor: active ? theme.colors.accent : theme.colors.border,
                    opacity: settings.usageAutoRefresh ? 1 : 0.45,
                  }}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.accentForeground : theme.colors.foreground,
                      fontSize: smFont,
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {min}m
                  </Text>
                </TactilePressable>
              );
            })}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            {usage?.updatedAt ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                {strings.usageLastUpdated}: {formatTimestamp(usage.updatedAt)}
              </Text>
            ) : null}
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
              {nextRefreshLabel
                ? `${strings.usageNextRefresh}: ${nextRefreshLabel}`
                : strings.usageManualOnly}
            </Text>
          </View>
        </View>
      </View>

      {/* Quota Cards */}
      {visibleReports.length === 0 ? (
        <View
          style={{
            padding: 32,
            borderRadius: 12,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            alignItems: "center",
            gap: 10,
          }}
        >
          <Icon name="Gauge" size={28} color={theme.colors.foregroundMuted} />
          <Text style={{ color: theme.colors.foreground, fontSize: lgFont, fontWeight: "600" }}>
            {strings.usageNoReports}
          </Text>
          <Text
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: smFont,
              textAlign: "center",
            }}
          >
            {strings.usageNoReportsHint}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          {visibleReports.map(({ stableKey, report, showHostDisambiguator }: DeduplicatedUsageEntry) => (
            <View
              key={stableKey}
              style={{
                borderRadius: 12,
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor:
                  report.status === "available"
                    ? theme.colors.border
                    : theme.colors.statusWarning,
                padding: layout.compact ? 14 : 16,
                gap: 12,
              }}
            >
              {/* Card Header */}
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
                  <ProviderIcon
                    provider={report.sourceId}
                    hostId={host.id}
                    size={18}
                    color={theme.colors.foreground}
                  />
                  <Text style={{ color: theme.colors.foreground, fontSize: lgFont, fontWeight: "700" }}>
                    {report.sourceLabel}
                  </Text>

                  {report.planLabel ? (
                    <View
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                        borderRadius: 999,
                        backgroundColor: theme.colors.surface2,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      }}
                    >
                      <Text style={{ color: theme.colors.foreground, fontSize: 11, fontWeight: "600" }}>
                        {report.planLabel}
                      </Text>
                    </View>
                  ) : null}

                  {showHostDisambiguator ? (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderRadius: 6,
                        backgroundColor: theme.colors.surface0,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      }}
                    >
                      <Icon name="Server" size={11} color={theme.colors.foregroundMuted} />
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                        {report.hostId === host.id ? strings.localHostShort : report.hostLabel}
                      </Text>
                    </View>
                  ) : null}

                  {report.accountLabel ? (
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                      {report.accountLabel}
                    </Text>
                  ) : null}
                </View>

                {report.fetchedAt ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                    {formatTimestamp(Date.parse(report.fetchedAt) || Date.now())}
                  </Text>
                ) : null}
              </View>

              {/* Status Problem Banner */}
              {report.status !== "available" ? (
                <View
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    backgroundColor: theme.colors.surface0,
                    borderWidth: 1,
                    borderColor: theme.colors.statusWarning,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Icon name="AlertTriangle" size={14} color={theme.colors.statusWarning} />
                  <Text style={{ color: theme.colors.foreground, fontSize: smFont, flex: 1 }}>
                    {report.problemText || report.status}
                  </Text>
                </View>
              ) : null}

              {/* Quota Windows with Progress Bars */}
              {report.windows.length > 0 ? (
                <View style={{ gap: 10 }}>
                  {report.windows.map((win) => {
                    const remPct = windowRemainingPct(win);
                    const usedPct = Math.max(0, 100 - remPct);
                    const barColor = resolveRemainingToneColor(remPct, win.tone, theme);
                    const resetText = formatResetCountdown(win.resetsAt, locale, nowMs);

                    return (
                      <View
                        key={win.id}
                        style={{
                          padding: 10,
                          borderRadius: 9,
                          backgroundColor: theme.colors.surface0,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                          gap: 6,
                        }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: 6,
                          }}
                        >
                          <Text
                            style={{
                              color: theme.colors.foreground,
                              fontSize: baseFont,
                              fontWeight: "600",
                            }}
                          >
                            {win.label}
                          </Text>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                            <Text style={{ color: barColor, fontSize: smFont, fontWeight: "700" }}>
                              {strings.usageRemaining} {remPct.toFixed(1)}%
                            </Text>
                            <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                              ({strings.usageUsed} {usedPct.toFixed(1)}%)
                            </Text>
                          </View>
                        </View>

                        {/* Bar represents REMAINING quota: 100% remaining = full bar, used portion is empty */}
                        <AnimatedProgressBar
                          percent={remPct}
                          color={barColor}
                          trackColor={theme.colors.surface2}
                          height={7}
                        />

                        {resetText ? (
                          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                            {strings.usageResetsIn(resetText)}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {/* Balances & Details */}
              {report.balances.length > 0 || report.details.length > 0 ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {report.balances.map((bal) => (
                    <View
                      key={bal.id}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 8,
                        backgroundColor: theme.colors.surface0,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      }}
                    >
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                        {bal.label}
                      </Text>
                      <Text
                        style={{
                          color:
                            bal.tone === "danger"
                              ? theme.colors.statusDanger
                              : bal.tone === "warning"
                                ? theme.colors.statusWarning
                                : theme.colors.foreground,
                          fontSize: smFont,
                          fontWeight: "600",
                        }}
                      >
                        {bal.remaining !== null
                          ? `${strings.usageRemaining} ${formatBalanceAmount(bal.remaining, bal.unit)}`
                          : formatBalanceAmount(bal.used, bal.unit)}
                      </Text>
                    </View>
                  ))}

                  {report.details.map((det) => (
                    <View
                      key={det.id}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 8,
                        backgroundColor: theme.colors.surface0,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      }}
                    >
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                        {det.label}
                      </Text>
                      <Text style={{ color: theme.colors.foreground, fontSize: smFont, fontWeight: "600" }}>
                        {det.value}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}

      {/* Toggle Unavailable Reports */}
      {(hiddenUnavailableCount > 0 || settings.usageShowUnavailable) ? (
        <TactilePressable
          accessibilityRole="button"
          onPress={() =>
            void patchSettings({ usageShowUnavailable: !settings.usageShowUnavailable })
          }
          style={{
            alignSelf: "center",
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 8,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
            {settings.usageShowUnavailable
              ? strings.usageShowUnavailableLabel
              : strings.usageUnavailableCount(hiddenUnavailableCount)}
          </Text>
        </TactilePressable>
      ) : null}
    </View>
  );
}
