import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import {
  Icon,
  SidebarRow,
  SidebarSeparator,
  type ToastVariant,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useEffect } from "react";
import { Text, View } from "react-native";
import type { AlertScenario } from "../shared/types";
import { BEACON_ICON } from "./icon";
import { useBeaconLiveState } from "./live-store";
import { TactilePressable } from "./motion";
import { useBeaconSettings } from "./use-beacon";
import { useFleetBeacon } from "./use-fleet-beacon";

const shownAlertToastIds = new Set<string>();

function toastVariantForScenario(scenario: AlertScenario): ToastVariant {
  switch (scenario) {
    case "done":
      return "success";
    case "approval":
    case "question":
      return "warning";
    case "failed":
      return "error";
    case "test":
    default:
      return "info";
  }
}

export function BeaconSidebarItem({
  theme,
  host,
  currentScreen,
  openScreen,
}: PluginSidebarItemProps) {
  const toast = useToast();
  const { lastAlert } = useBeaconLiveState();
  const { snapshot } = useFleetBeacon(host);
  const { strings } = useBeaconSettings();

  // Always-mounted in-app notification fallback: guarantees visible alerts inside Paseo
  // even when OS notifications are unavailable (e.g. Linux without a DBus daemon or macOS DND).
  useEffect(() => {
    if (!lastAlert) return;
    if (shownAlertToastIds.has(lastAlert.eventId)) return;
    shownAlertToastIds.add(lastAlert.eventId);
    if (shownAlertToastIds.size > 100) {
      const oldest = shownAlertToastIds.values().next().value;
      if (oldest) shownAlertToastIds.delete(oldest);
    }
    const message = lastAlert.body ? `${lastAlert.title} — ${lastAlert.body}` : lastAlert.title;
    toast.show(message, {
      variant: toastVariantForScenario(lastAlert.scenario),
      durationMs: 4200,
    });
  }, [lastAlert, toast]);

  const blocked = snapshot?.totals.blocked ?? 0;
  const unread = snapshot?.totals.unread ?? 0;
  const running = snapshot?.totals.running ?? 0;

  const badgeCount = blocked > 0 ? blocked : unread > 0 ? unread : running;
  const badgeColor =
    blocked > 0
      ? theme.colors.statusWarning
      : unread > 0
        ? theme.colors.statusSuccess
        : theme.colors.accent;

  const isDashboard = currentScreen?.screenId === "dashboard";
  const currentTab = currentScreen?.params?.tab;
  const isOverviewActive = isDashboard && currentTab !== "usage" && currentTab !== "management";
  const isManagementActive = isDashboard && currentTab === "management";

  return (
    <>
      <SidebarSeparator />
      <SidebarRow
        id="beacon-dashboard"
        icon={BEACON_ICON}
        label={strings.brand}
        active={isOverviewActive}
        onPress={() => openScreen({ screenId: "dashboard", params: { tab: "overview" } })}
        trailing={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {badgeCount > 0 ? (
              <View
                style={{
                  minWidth: 18,
                  height: 18,
                  paddingHorizontal: 5,
                  borderRadius: 999,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: badgeColor,
                }}
              >
                <Text
                  style={{
                    color: theme.colors.accentForeground,
                    fontSize: 11,
                    fontWeight: "700",
                  }}
                >
                  {badgeCount > 99 ? "99+" : badgeCount}
                </Text>
              </View>
            ) : null}
            <TactilePressable
              accessibilityRole="button"
              accessibilityLabel={strings.tabManagement}
              onPress={() => openScreen({ screenId: "dashboard", params: { tab: "management" } })}
              style={{
                padding: 4,
                borderRadius: 6,
                backgroundColor: isManagementActive ? theme.colors.surface2 : "transparent",
              }}
            >
              <Icon
                name="SlidersHorizontal"
                size={13}
                color={isManagementActive ? theme.colors.accent : theme.colors.foregroundMuted}
              />
            </TactilePressable>
          </View>
        }
      />
    </>
  );
}
