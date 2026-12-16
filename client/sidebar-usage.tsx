import type {
  PluginIconProps,
  PluginPopoverProps,
  PluginSidebarItemProps,
} from "@getpaseo/plugin/client";
import {
  Icon,
  ProviderIcon,
  ScrollView,
  SidebarRow,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { type ComponentType, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { formatTimestamp } from "../shared/pricing";
import type { UsageWindowView } from "../shared/types";
import {
  deduplicateAccountReports,
  formatCompactSidebarUsageLabel,
  formatResetCountdown,
  windowRemainingPct,
} from "../shared/usage-utils";
import { AnimatedProgressBar, FadeSlideIn, SpinningIcon, TactilePressable } from "./motion";
import { useBeaconSettings } from "./use-beacon";
import { useBeaconUsage } from "./use-usage";

export function resolveRemainingToneColor(
  remPct: number,
  tone: UsageWindowView["tone"],
  theme: { colors: { statusDanger: string; statusWarning: string; statusSuccess: string } },
): string {
  if (tone === "danger" || remPct <= 10) return theme.colors.statusDanger;
  if (tone === "warning" || remPct <= 25) return theme.colors.statusWarning;
  return theme.colors.statusSuccess;
}

function formatBalanceAmount(amount: number | null, unit: string): string {
  if (amount === null) return "-";
  if (unit === "usd") return `$${amount.toFixed(2)}`;
  return `${Math.round(amount * 100) / 100} ${unit}`;
}

function FocusedProviderUsagePopover({
  targetStableKey,
  theme,
  host,
  close,
  openScreen,
}: PluginPopoverProps & { targetStableKey: string }) {
  const toast = useToast();
  const { settings, locale, strings } = useBeaconSettings();
  const { usage, refreshing, refreshNow } = useBeaconUsage();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  const entry = useMemo(() => {
    const deduped = deduplicateAccountReports(usage?.reports ?? [], host.id, false);
    return deduped.find((e) => e.stableKey === targetStableKey) ?? deduped[0] ?? null;
  }, [usage?.reports, host.id, targetStableKey]);

  const handleRefresh = async () => {
    try {
      await refreshNow(true);
      toast.show(strings.usageRefreshedToast, { variant: "success", durationMs: 1500 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  if (!entry) {
    return (
      <View style={{ padding: 18, backgroundColor: theme.colors.surface1 }}>
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: theme.fontSize?.sm ?? 12,
            textAlign: "center",
          }}
        >
          {strings.usageNoReports}
        </Text>
      </View>
    );
  }

  const { report, showHostDisambiguator } = entry;
  const subMeta = report.accountLabel
    ? report.accountLabel
    : showHostDisambiguator
      ? report.hostId === host.id
        ? strings.localHostShort
        : report.hostLabel
      : null;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface1 }}>
      {/* Focused Account Header */}
      <View
        style={{
          paddingHorizontal: 14,
          paddingVertical: 11,
          borderBottomWidth: 1,
          borderColor: theme.colors.border,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
          <ProviderIcon
            provider={report.sourceId}
            hostId={host.id}
            size={16}
            color={theme.colors.foreground}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.foreground,
                  fontSize: theme.fontSize?.base ?? 14,
                  fontWeight: "700",
                }}
              >
                {report.sourceLabel}
              </Text>
              {report.planLabel ? (
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 1,
                    borderRadius: 999,
                    backgroundColor: theme.colors.surface2,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: 10,
                      fontWeight: "600",
                    }}
                  >
                    {report.planLabel}
                  </Text>
                </View>
              ) : null}
            </View>
            {subMeta ? (
              <Text
                numberOfLines={1}
                style={{ color: theme.colors.foregroundMuted, fontSize: 11, marginTop: 1 }}
              >
                {subMeta}
              </Text>
            ) : null}
          </View>
        </View>

        <TactilePressable
          accessibilityRole="button"
          accessibilityLabel={strings.usageRefreshNow}
          disabled={refreshing}
          onPress={() => void handleRefresh()}
          style={{
            padding: 6,
            borderRadius: 7,
            backgroundColor: theme.colors.surface2,
            borderWidth: 1,
            borderColor: theme.colors.border,
            opacity: refreshing ? 0.6 : 1,
          }}
        >
          <SpinningIcon
            name="RefreshCw"
            size={13}
            color={theme.colors.foreground}
            spinning={refreshing}
          />
        </TactilePressable>
      </View>

      {/* Clean Single-Account Quota Windows */}
      <ScrollView style={{ flex: 1 }}>
        <FadeSlideIn offsetY={4} duration={150} style={{ padding: 14, gap: 11 }}>
          {report.windows.map((win) => {
            const rem = windowRemainingPct(win);
            const barColor = resolveRemainingToneColor(rem, win.tone, theme);
            const reset = formatResetCountdown(win.resetsAt, locale, nowMs, { compact: true });
            return (
              <View key={win.id} style={{ gap: 4 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.foreground,
                      fontSize: theme.fontSize?.sm ?? 12,
                      fontWeight: "500",
                      flex: 1,
                    }}
                  >
                    {win.label}
                  </Text>
                  <Text style={{ color: barColor, fontSize: theme.fontSize?.sm ?? 12, fontWeight: "700" }}>
                    {Math.round(rem)}% {strings.usageRemaining}
                  </Text>
                </View>

                <AnimatedProgressBar
                  percent={rem}
                  color={barColor}
                  trackColor={theme.colors.surface2}
                  height={6}
                />

                {reset ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>{reset}</Text>
                ) : null}
              </View>
            );
          })}

          {report.balances.length > 0 || report.details.length > 0 ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 6,
                paddingTop: 6,
                borderTopWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              {report.balances.map((bal) => (
                <View
                  key={bal.id}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: theme.colors.surface0,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10 }}>
                    {bal.label}
                  </Text>
                  <Text style={{ color: theme.colors.foreground, fontSize: 11, fontWeight: "600" }}>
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
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: theme.colors.surface0,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10 }}>
                    {det.label}
                  </Text>
                  <Text style={{ color: theme.colors.foreground, fontSize: 11, fontWeight: "600" }}>
                    {det.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </FadeSlideIn>
      </ScrollView>

      {/* Subtle Footer Metadata + Quick Link */}
      <View
        style={{
          paddingHorizontal: 14,
          paddingVertical: 9,
          borderTopWidth: 1,
          borderColor: theme.colors.border,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 11, flex: 1 }}>
          {settings.usageAutoRefresh
            ? `${strings.usageAutoEveryMin(settings.usageRefreshIntervalMin)}${
                usage?.updatedAt ? ` · ${formatTimestamp(usage.updatedAt)}` : ""
              }`
            : usage?.updatedAt
              ? `${strings.usageLastUpdated} ${formatTimestamp(usage.updatedAt)}`
              : strings.usageManualOnly}
        </Text>
        <TactilePressable
          accessibilityRole="button"
          onPress={() => {
            close();
            openScreen({ screenId: "dashboard", params: { tab: "usage" } });
          }}
          style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingVertical: 2 }}
        >
          <Text style={{ color: theme.colors.accent, fontSize: 11, fontWeight: "600" }}>
            {strings.tabUsage}
          </Text>
          <Icon name="ArrowUpRight" size={12} color={theme.colors.accent} />
        </TactilePressable>
      </View>
    </View>
  );
}

function createFocusedUsagePopover(targetStableKey: string): ComponentType<PluginPopoverProps> {
  return function ScopedUsagePopover(props: PluginPopoverProps) {
    return <FocusedProviderUsagePopover {...props} targetStableKey={targetStableKey} />;
  };
}

// Module-level cache keeps icon component identities stable across renders so SidebarRow never remounts/flickers.
const providerGlyphCache = new Map<string, ComponentType<PluginIconProps>>();

function getProviderRowIcon(provider: string, hostId: string): ComponentType<PluginIconProps> {
  const key = `${hostId}::${provider}`;
  let glyph = providerGlyphCache.get(key);
  if (!glyph) {
    glyph = function ProviderRowGlyph({ size, color }: PluginIconProps) {
      return <ProviderIcon provider={provider} hostId={hostId} size={size} color={color} />;
    };
    providerGlyphCache.set(key, glyph);
  }
  return glyph;
}

export function BeaconSidebarUsageItem({
  theme,
  host,
  currentScreen,
  openScreen,
  openPopover,
}: PluginSidebarItemProps) {
  const toast = useToast();
  const { settings, locale, strings } = useBeaconSettings();
  const { usage, refreshing, refreshNow } = useBeaconUsage();

  const deduped = useMemo(
    () => deduplicateAccountReports(usage?.reports ?? [], host.id, false),
    [usage?.reports, host.id],
  );

  if (!settings.usageShowInSidebar) return null;
  if (deduped.length === 0) return null;

  const isUsageOpen =
    currentScreen?.screenId === "dashboard" && currentScreen.params?.tab === "usage";

  const handleHeaderRefresh = async () => {
    try {
      await refreshNow(true);
      toast.show(strings.usageRefreshedToast, { variant: "success", durationMs: 1500 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <>
      <SidebarRow
        id="usage-header"
        icon="Gauge"
        label={strings.usageRemainingTitle}
        active={isUsageOpen}
        onPress={() => openScreen({ screenId: "dashboard", params: { tab: "usage" } })}
        trailing={
          <TactilePressable
            accessibilityRole="button"
            accessibilityLabel={strings.usageRefreshNow}
            disabled={refreshing}
            onPress={() => void handleHeaderRefresh()}
            style={{
              padding: 4,
              borderRadius: 6,
              opacity: refreshing ? 0.55 : 0.9,
            }}
          >
            <SpinningIcon
              name="RefreshCw"
              size={13}
              color={theme.colors.foregroundMuted}
              spinning={refreshing}
            />
          </TactilePressable>
        }
      />

      {deduped.slice(0, 4).map((entry) => {
        const { stableKey, report } = entry;
        const primary = report.windows.filter((w) => w.summary);
        const chosen = (primary.length > 0 ? primary : report.windows).slice(0, 2);
        const minRem = Math.min(...chosen.map(windowRemainingPct), 100);
        const dotColor = resolveRemainingToneColor(minRem, "default", theme);
        const label = formatCompactSidebarUsageLabel(entry, host.id, locale);

        return (
          <SidebarRow
            key={stableKey}
            id={`usage-${stableKey}`}
            icon={getProviderRowIcon(report.sourceId, host.id)}
            label={label}
            onPress={() => openPopover(createFocusedUsagePopover(stableKey))}
            trailing={
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 999,
                  backgroundColor: dotColor,
                }}
              />
            }
          />
        );
      })}
    </>
  );
}
