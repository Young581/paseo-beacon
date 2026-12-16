import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, ProviderIcon, ScrollView } from "@getpaseo/plugin/client/ui";
import { memo } from "react";
import { Text, View } from "react-native";
import type { BeaconStrings } from "../shared/i18n";
import type { ProjectGroup } from "../shared/types";
import { ChevronRotate, FadeSlideIn, TactilePressable } from "./motion";
import type { HostSummaryItem } from "./use-fleet-beacon";

export interface DashboardProjectNavProps {
  theme: PluginScreenProps["theme"];
  layout: PluginScreenProps["layout"];
  localHostId: string;
  strings: BeaconStrings;
  hosts: HostSummaryItem[];
  hasMultipleHosts: boolean;
  projects: ProjectGroup[];
  scopedTaskCount: number;
  selectedHostId: string;
  selectedProjectId: string | null;
  selectedWorkspaceId: string | null;
  selectedAgentId: string | null;
  expandedProjectIds: Record<string, boolean>;
  onSelectHost: (hostId: string) => void;
  onSelectProject: (projectId: string | null) => void;
  onSelectWorkspace: (projectId: string, workspaceId: string | null) => void;
  onSelectConversation: (projectId: string, agentId: string | null) => void;
  onToggleProjectExpand: (projectId: string, currentlyExpanded: boolean) => void;
}

function HostSegmentedControl({
  theme,
  strings,
  hosts,
  selectedHostId,
  onSelectHost,
}: {
  theme: PluginScreenProps["theme"];
  strings: BeaconStrings;
  hosts: HostSummaryItem[];
  selectedHostId: string;
  onSelectHost: (hostId: string) => void;
}) {
  const smFont = theme.fontSize?.sm ?? 12;
  return (
    <View
      style={{
        flexDirection: "row",
        padding: 3,
        borderRadius: 9,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
        gap: 3,
      }}
    >
      <TactilePressable
        accessibilityRole="button"
        onPress={() => onSelectHost("all")}
        style={{
          flex: 1,
          paddingVertical: 6,
          paddingHorizontal: 6,
          borderRadius: 6,
          alignItems: "center",
          backgroundColor: selectedHostId === "all" ? theme.colors.surface2 : "transparent",
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            color:
              selectedHostId === "all" ? theme.colors.foreground : theme.colors.foregroundMuted,
            fontSize: smFont,
            fontWeight: selectedHostId === "all" ? "600" : "400",
          }}
        >
          {strings.all}
        </Text>
      </TactilePressable>

      {hosts.map((h) => {
        const active = selectedHostId === h.serverId;
        return (
          <TactilePressable
            key={h.serverId}
            accessibilityRole="button"
            onPress={() => onSelectHost(h.serverId)}
            style={{
              flex: 1,
              flexDirection: "row",
              justifyContent: "center",
              alignItems: "center",
              gap: 5,
              paddingVertical: 6,
              paddingHorizontal: 6,
              borderRadius: 6,
              backgroundColor: active ? theme.colors.surface2 : "transparent",
            }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor:
                  h.status === "online"
                    ? theme.colors.statusSuccess
                    : theme.colors.foregroundMuted,
              }}
            />
            <Text
              numberOfLines={1}
              style={{
                color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                fontSize: smFont,
                fontWeight: active ? "600" : "400",
              }}
            >
              {h.isLocal ? strings.localHostShort : h.label}
            </Text>
          </TactilePressable>
        );
      })}
    </View>
  );
}

export const DashboardProjectNav = memo(function DashboardProjectNav({
  theme,
  layout,
  localHostId,
  strings,
  hosts,
  hasMultipleHosts,
  projects,
  scopedTaskCount,
  selectedHostId,
  selectedProjectId,
  selectedWorkspaceId,
  selectedAgentId,
  expandedProjectIds,
  onSelectHost,
  onSelectProject,
  onSelectWorkspace,
  onSelectConversation,
  onToggleProjectExpand,
}: DashboardProjectNavProps) {
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  if (layout.compact) {
    return (
      <View style={{ width: "100%", gap: 10 }}>
        {hasMultipleHosts ? (
          <HostSegmentedControl
            theme={theme}
            strings={strings}
            hosts={hosts}
            selectedHostId={selectedHostId}
            onSelectHost={onSelectHost}
          />
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TactilePressable
              accessibilityRole="button"
              onPress={() => onSelectProject(null)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 8,
                backgroundColor: !selectedProjectId
                  ? theme.colors.surface2
                  : theme.colors.surface1,
                borderWidth: 1,
                borderColor: !selectedProjectId ? theme.colors.accent : theme.colors.border,
              }}
            >
              <Text
                style={{
                  color: theme.colors.foreground,
                  fontSize: smFont,
                  fontWeight: !selectedProjectId ? "600" : "400",
                }}
              >
                {strings.allProjects} ({scopedTaskCount})
              </Text>
            </TactilePressable>

            {projects.map((proj) => {
              const active = selectedProjectId === proj.id;
              return (
                <TactilePressable
                  key={proj.id}
                  accessibilityRole="button"
                  onPress={() => onSelectProject(proj.id)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 8,
                    backgroundColor: active ? theme.colors.surface2 : theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: active ? theme.colors.accent : theme.colors.border,
                  }}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                      fontSize: smFont,
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {proj.isTest ? strings.testGroupTitle : proj.title} ({proj.tasks.length})
                  </Text>
                </TactilePressable>
              );
            })}
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ width: 260, flexShrink: 0, gap: 10 }}>
      <Text
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: smFont,
          fontWeight: "600",
          paddingHorizontal: 4,
        }}
      >
        {strings.projectsAndChats}
      </Text>

      {hasMultipleHosts ? (
        <HostSegmentedControl
          theme={theme}
          strings={strings}
          hosts={hosts}
          selectedHostId={selectedHostId}
          onSelectHost={onSelectHost}
        />
      ) : null}

      <TactilePressable
        accessibilityRole="button"
        onPress={() => onSelectProject(null)}
        style={{
          padding: 11,
          borderRadius: 10,
          backgroundColor: !selectedProjectId ? theme.colors.surface2 : theme.colors.surface1,
          borderWidth: 1,
          borderColor: !selectedProjectId ? theme.colors.accent : theme.colors.border,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon
            name="LayoutGrid"
            size={15}
            color={!selectedProjectId ? theme.colors.foreground : theme.colors.foregroundMuted}
          />
          <Text
            style={{
              color: theme.colors.foreground,
              fontSize: baseFont,
              fontWeight: !selectedProjectId ? "600" : "500",
            }}
          >
            {strings.allProjects}
          </Text>
        </View>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
          {scopedTaskCount}
        </Text>
      </TactilePressable>

      {projects.map((proj) => {
        const isProjSelected =
          selectedProjectId === proj.id && !selectedWorkspaceId && !selectedAgentId;
        const hasSelectedChild =
          selectedProjectId === proj.id &&
          (selectedWorkspaceId !== null || selectedAgentId !== null);
        const hasMultipleConvs = proj.conversations.length > 1;
        const defaultOpen = hasMultipleConvs && (hasSelectedChild || proj.active || proj.unread);
        const isExpanded =
          hasMultipleConvs &&
          (expandedProjectIds[proj.id] !== undefined ? expandedProjectIds[proj.id] : defaultOpen);

        // Group conversations by workspace so projects with multiple workspaces (and multiple tabs
        // inside each workspace) stay visually organized instead of flattened.
        const workspaceGroups: Array<{
          key: string;
          workspaceId: string | null;
          workspaceName: string;
          conversations: ProjectGroup["conversations"];
        }> = [];
        if (isExpanded && proj.conversations.length > 0) {
          const wsBucket = new Map<string, (typeof workspaceGroups)[number]>();
          for (const conv of proj.conversations) {
            const wsKey = conv.workspaceId || conv.workspaceName || "__default__";
            let group = wsBucket.get(wsKey);
            if (!group) {
              group = {
                key: wsKey,
                workspaceId: conv.workspaceId ?? null,
                workspaceName: conv.workspaceName || proj.title,
                conversations: [],
              };
              wsBucket.set(wsKey, group);
              workspaceGroups.push(group);
            }
            group.conversations.push(conv);
          }
        }
        const showWorkspaceHeaders =
          workspaceGroups.length > 1 ||
          (workspaceGroups.length === 1 &&
            Boolean(workspaceGroups[0].workspaceName) &&
            workspaceGroups[0].workspaceName !== proj.title);

        return (
          <View
            key={proj.id}
            style={{
              borderRadius: 10,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor:
                isProjSelected || hasSelectedChild ? theme.colors.accent : theme.colors.border,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: isProjSelected ? theme.colors.surface2 : "transparent",
                paddingRight: 8,
              }}
            >
              <TactilePressable
                accessibilityRole="button"
                scaleOnPress={0.99}
                onPress={() => onSelectProject(proj.id)}
                style={{
                  flex: 1,
                  paddingLeft: 10,
                  paddingRight: 6,
                  paddingVertical: 10,
                  gap: 2,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                  <Icon
                    name={proj.isTest ? "FlaskConical" : "Folder"}
                    size={14}
                    color={
                      proj.blockedCount > 0
                        ? theme.colors.statusWarning
                        : proj.runningCount > 0
                          ? theme.colors.accent
                          : theme.colors.foregroundMuted
                    }
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.foreground,
                      fontSize: baseFont,
                      fontWeight: isProjSelected ? "700" : "600",
                      flex: 1,
                    }}
                  >
                    {proj.isTest ? strings.testGroupTitle : proj.title}
                  </Text>
                </View>
                {hasMultipleHosts &&
                selectedHostId === "all" &&
                proj.hostLabel &&
                !proj.isTest ? (
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: 11,
                      paddingLeft: 21,
                    }}
                  >
                    {proj.hostId === localHostId ? strings.localHostShort : proj.hostLabel}
                  </Text>
                ) : null}
              </TactilePressable>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                {proj.unread ? (
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 999,
                      backgroundColor: theme.colors.statusWarning,
                    }}
                  />
                ) : null}
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                  {proj.tasks.length}
                </Text>
                {hasMultipleConvs ? (
                  <TactilePressable
                    accessibilityRole="button"
                    onPress={() => onToggleProjectExpand(proj.id, isExpanded)}
                    style={{ padding: 4, borderRadius: 5 }}
                  >
                    <ChevronRotate
                      expanded={isExpanded}
                      size={13}
                      color={theme.colors.foregroundMuted}
                    />
                  </TactilePressable>
                ) : null}
              </View>
            </View>

            {isExpanded && workspaceGroups.length > 0 ? (
              <FadeSlideIn
                offsetY={-4}
                duration={155}
                style={{
                  borderTopWidth: 1,
                  borderColor: theme.colors.border,
                  paddingVertical: 4,
                }}
              >
                {workspaceGroups.map((wsGroup, groupIdx) => {
                  const wsActive =
                    selectedProjectId === proj.id &&
                    selectedWorkspaceId !== null &&
                    selectedWorkspaceId === wsGroup.workspaceId &&
                    !selectedAgentId;
                  return (
                    <View
                      key={`${proj.id}:ws:${wsGroup.key}`}
                      style={
                        groupIdx > 0 && showWorkspaceHeaders
                          ? {
                              borderTopWidth: 1,
                              borderColor: theme.colors.border,
                              marginTop: 3,
                              paddingTop: 3,
                            }
                          : undefined
                      }
                    >
                      {showWorkspaceHeaders && wsGroup.workspaceId ? (
                        <TactilePressable
                          accessibilityRole="button"
                          scaleOnPress={0.99}
                          onPress={() =>
                            onSelectWorkspace(proj.id, wsActive ? null : wsGroup.workspaceId)
                          }
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 6,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            backgroundColor: wsActive ? theme.colors.surface2 : "transparent",
                          }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flex: 1 }}>
                            <Icon
                              name="Layers"
                              size={11}
                              color={wsActive ? theme.colors.accent : theme.colors.foregroundMuted}
                            />
                            <Text
                              numberOfLines={1}
                              style={{
                                color: wsActive
                                  ? theme.colors.foreground
                                  : theme.colors.foregroundMuted,
                                fontSize: 11,
                                fontWeight: "600",
                                flex: 1,
                              }}
                            >
                              {wsGroup.workspaceName}
                            </Text>
                          </View>
                          {wsGroup.conversations.length > 1 ? (
                            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10 }}>
                              {strings.tabsCount(wsGroup.conversations.length)}
                            </Text>
                          ) : null}
                        </TactilePressable>
                      ) : null}

                      {wsGroup.conversations.map((conv) => {
                        const convActive = selectedAgentId === conv.agentId;
                        return (
                          <TactilePressable
                            key={`${proj.id}:${conv.agentId}`}
                            accessibilityRole="button"
                            scaleOnPress={0.99}
                            onPress={() =>
                              onSelectConversation(proj.id, convActive ? null : conv.agentId)
                            }
                            style={{
                              paddingLeft: showWorkspaceHeaders ? 18 : 12,
                              paddingRight: 12,
                              paddingVertical: 6,
                              backgroundColor: convActive ? theme.colors.surface2 : "transparent",
                              gap: 2,
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <ProviderIcon
                                provider={conv.provider}
                                hostId={proj.hostId ?? localHostId}
                                size={13}
                                color={theme.colors.foregroundMuted}
                              />
                              <Text
                                numberOfLines={1}
                                style={{
                                  color: theme.colors.foreground,
                                  fontSize: smFont,
                                  fontWeight: convActive || conv.unread ? "600" : "400",
                                  flex: 1,
                                }}
                              >
                                {conv.title || strings.unnamedChat}
                              </Text>
                              {conv.unread ? (
                                <View
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: 999,
                                    backgroundColor: theme.colors.statusSuccess,
                                  }}
                                />
                              ) : null}
                            </View>
                            <Text
                              style={{
                                color: theme.colors.foregroundMuted,
                                fontSize: 11,
                                paddingLeft: 19,
                              }}
                            >
                              {strings.roundsCount(conv.roundCount)}
                            </Text>
                          </TactilePressable>
                        );
                      })}
                    </View>
                  );
                })}
              </FadeSlideIn>
            ) : null}
          </View>
        );
      })}
    </View>
  );
});
