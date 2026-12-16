import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { Icon, SidebarRow, SidebarSeparator } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { BEACON_ICON } from "./icon";
import { TactilePressable } from "./motion";
import { useBeaconSettings } from "./use-beacon";
import { useFleetBeacon } from "./use-fleet-beacon";

export function BeaconSidebarItem({
  theme,
  host,
  currentScreen,
  openScreen,
}: PluginSidebarItemProps) {
  const { snapshot } = useFleetBeacon(host);
  const { strings } = useBeaconSettings();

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
