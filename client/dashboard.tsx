import type { PluginScreenProps } from "@getpaseo/plugin/client";
import {
  Icon,
  Loading,
  ProviderIcon,
  ScrollView,
  copyText,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { BeaconStrings } from "../shared/i18n";
import {
  formatNumber,
  formatTimestamp,
  formatTokensCompact,
  formatUsd,
} from "../shared/pricing";
import { computeUsageTotals } from "../shared/task-utils";
import { type BeaconTask, type ProjectGroup, isTaskBlocked } from "../shared/types";
import { DashboardProjectNav } from "./dashboard-project-nav";
import { DashboardTaskCard } from "./dashboard-task-card";
import { BEACON_ICON } from "./icon";
import { FadeSlideIn, PulseDot, SpinningIcon, TactilePressable } from "./motion";
import { BeaconSettingsPanel } from "./settings-panel";
import { BeaconUsagePanel } from "./usage-panel";
import { useBeaconActions, useBeaconSettings } from "./use-beacon";
import {
  deleteRemoteTasks,
  markRemoteTasksRead,
  useFleetBeacon,
} from "./use-fleet-beacon";
import { disableScrollAnchoringOnRef } from "./web";

type PageTab = "overview" | "usage" | "management";
type StateFilter = "all" | "running" | "blocked" | "completed" | "failed" | "unread";

function buildCopyableDetails(task: BeaconTask, strings: BeaconStrings): string {
  const lines = [
    `${task.title || strings.unnamedChat} (${strings.roundLabel(task.turnNumber)})`,
    `${strings.stateLabels[task.state]} · ${task.unread ? strings.unread : "Read"}`,
    ...(task.hostLabel ? [`${strings.hostLabel}: ${task.hostLabel}`] : []),
    `${strings.providerLabel}: ${task.provider}${task.model ? ` / ${task.model}` : ""}`,
    `${strings.cwdLabel}: ${task.cwd || "-"}`,
    `${strings.agentIdLabel}: ${task.agentId}`,
  ];
  if (task.turnId) lines.push(`${strings.turnIdLabel}: ${task.turnId}`);
  if (task.usage) {
    const total = task.usage.inputTokens + task.usage.outputTokens;
    lines.push(
      `${strings.tokenSummary}: ${formatNumber(total)} tokens (${strings.inputTokens} ${formatNumber(task.usage.inputTokens)}, ${strings.cachedInput} ${formatNumber(task.usage.cachedInputTokens)}, ${strings.outputTokens} ${formatNumber(task.usage.outputTokens)})`,
    );
  }
  if (task.estimatedCostUsd !== null) {
    lines.push(`${strings.costEstimate}: ${formatUsd(task.estimatedCostUsd)}`);
  }
  if (task.pendingPermission) {
    lines.push(
      `${strings.pendingPermissionLabel}: ${task.pendingPermission.title || task.pendingPermission.name}`,
    );
  }
  if (task.errorMessage) {
    lines.push(`${strings.errorLabel}: ${task.errorMessage}`);
  }
  lines.push(formatTimestamp(task.updatedAt));
  return lines.join("\n");
}

export function BeaconDashboardScreen(props: PluginScreenProps) {
  const { theme, layout, host, params, navigation } = props;
  const toast = useToast();
  const { settings, locale, strings, patchSettings } = useBeaconSettings();
  const { snapshot, hosts, onlineHostsCount, isLoading, liveStatus, refreshRemoteHosts } =
    useFleetBeacon(host, { live: true });
  const { syncMutation, markReadMutation, deleteMutation, previewSound } = useBeaconActions(
    host.id,
  );

  const initialTab: PageTab =
    params.tab === "management" ? "management" : params.tab === "usage" ? "usage" : "overview";
  const [pageTab, setPageTab] = useState<PageTab>(initialTab);
  useEffect(() => {
    if (params.tab === "usage" || params.tab === "management" || params.tab === "overview") {
      setPageTab(params.tab);
    }
  }, [params.tab]);

  const [selectedHostId, setSelectedHostId] = useState<string>("all");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [expandedProjectIds, setExpandedProjectIds] = useState<Record<string, boolean>>({});
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const scrollViewRef = useRef<unknown>(null);

  useEffect(() => {
    disableScrollAnchoringOnRef(scrollViewRef.current);
  }, []);

  const toggleExpand = useCallback((key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const toggleProjectExpand = useCallback((projectId: string, currentlyExpanded: boolean) => {
    setExpandedProjectIds((prev) => ({ ...prev, [projectId]: !currentlyExpanded }));
  }, []);

  const handleSelectHost = useCallback((hostId: string) => {
    setSelectedHostId(hostId);
    setSelectedProjectId(null);
    setSelectedWorkspaceId(null);
    setSelectedAgentId(null);
  }, []);

  const handleSelectProject = useCallback((projectId: string | null) => {
    setSelectedProjectId(projectId);
    setSelectedWorkspaceId(null);
    setSelectedAgentId(null);
  }, []);

  const handleSelectWorkspace = useCallback((projectId: string, workspaceId: string | null) => {
    setSelectedProjectId(projectId);
    setSelectedWorkspaceId(workspaceId);
    setSelectedAgentId(null);
  }, []);

  const handleSelectConversation = useCallback((projectId: string, agentId: string | null) => {
    setSelectedProjectId(projectId);
    setSelectedWorkspaceId(null);
    setSelectedAgentId(agentId);
  }, []);

  const resetFilters = useCallback(() => {
    setSelectedHostId("all");
    setSelectedProjectId(null);
    setSelectedWorkspaceId(null);
    setSelectedAgentId(null);
    setStateFilter("all");
    setProviderFilter("all");
    setSearchQuery("");
  }, []);

  const hasMultipleHosts = hosts.length > 1;

  const visibleSidebarProjects = useMemo<ProjectGroup[]>(() => {
    if (!snapshot) return [];
    if (selectedHostId === "all") return snapshot.projects;
    return snapshot.projects.filter((p) => (p.hostId ?? host.id) === selectedHostId);
  }, [snapshot, selectedHostId, host.id]);

  const scopedTaskCount = useMemo(
    () =>
      visibleSidebarProjects
        .filter((p) => !p.isTest)
        .reduce((sum, p) => sum + p.tasks.length, 0),
    [visibleSidebarProjects],
  );

  const scopedSummary = useMemo(() => {
    const selectedProject = selectedProjectId
      ? visibleSidebarProjects.find((p) => p.id === selectedProjectId) ?? null
      : null;

    const scopedTasks = selectedProject
      ? selectedAgentId
        ? selectedProject.tasks.filter((t) => t.agentId === selectedAgentId)
        : selectedWorkspaceId
          ? selectedProject.tasks.filter((t) => t.workspaceId === selectedWorkspaceId)
          : selectedProject.tasks
      : visibleSidebarProjects.filter((p) => !p.isTest).flatMap((p) => p.tasks);

    const activeHost =
      selectedHostId !== "all" ? hosts.find((h) => h.serverId === selectedHostId) ?? null : null;
    const hostPrefix = activeHost
      ? activeHost.isLocal
        ? strings.localHostShort
        : activeHost.label
      : null;

    const realProjectsCount = visibleSidebarProjects.filter((p) => !p.isTest).length;
    const usage = computeUsageTotals(scopedTasks);

    let primaryLabel: string;
    let primaryValue: number;
    let primarySub: string;

    if (selectedProject) {
      if (selectedWorkspaceId) {
        const wsConvs = selectedProject.conversations.filter(
          (c) => c.workspaceId === selectedWorkspaceId,
        );
        const wsName =
          wsConvs[0]?.workspaceName ||
          scopedTasks[0]?.workspaceName ||
          selectedProject.title;
        primaryLabel = `${selectedProject.title} · ${wsName}`;
        primaryValue = scopedTasks.length;
        primarySub = strings.tabsCount(wsConvs.length);
      } else {
        primaryLabel = selectedProject.isTest ? strings.testGroupTitle : selectedProject.title;
        primaryValue = scopedTasks.length;
        primarySub = selectedProject.isTest
          ? strings.tasksCount(scopedTasks.length)
          : selectedAgentId
            ? strings.tasksCount(scopedTasks.length)
            : strings.conversationsCount(selectedProject.conversations.length);
      }
    } else {
      primaryLabel = hostPrefix ? `${hostPrefix} · ${strings.projects}` : strings.projects;
      primaryValue = realProjectsCount;
      primarySub = strings.tasksCount(scopedTasks.length);
    }

    return {
      primaryLabel,
      primaryValue,
      primarySub,
      running: scopedTasks.filter((t) => t.state === "running").length,
      blocked: scopedTasks.filter((t) => isTaskBlocked(t.state)).length,
      completed: scopedTasks.filter((t) => t.state === "completed").length,
      failed: scopedTasks.filter((t) => t.state === "failed" || t.state === "cancelled").length,
      unread: scopedTasks.filter((t) => t.unread).length,
      tokens: usage.tokens,
      costUsd: usage.costUsd,
      metered: usage.metered,
    };
  }, [
    hosts,
    selectedAgentId,
    selectedHostId,
    selectedProjectId,
    selectedWorkspaceId,
    strings,
    visibleSidebarProjects,
  ]);

  const hasActiveFilters =
    selectedHostId !== "all" ||
    selectedProjectId !== null ||
    selectedWorkspaceId !== null ||
    selectedAgentId !== null ||
    stateFilter !== "all" ||
    providerFilter !== "all" ||
    searchQuery.trim().length > 0;

  const listTransitionKey = `${selectedHostId}|${selectedProjectId ?? "all"}|${selectedWorkspaceId ?? "all"}|${selectedAgentId ?? "all"}|${stateFilter}|${providerFilter}`;

  const filteredProjects = useMemo<ProjectGroup[]>(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();

    return snapshot.projects
      .filter((project) => {
        if (selectedHostId !== "all" && (project.hostId ?? host.id) !== selectedHostId) {
          return false;
        }
        if (selectedProjectId && project.id !== selectedProjectId) return false;
        return true;
      })
      .map((project) => {
        const matchingTasks = project.tasks.filter((task) => {
          if (selectedWorkspaceId && task.workspaceId !== selectedWorkspaceId) return false;
          if (selectedAgentId && task.agentId !== selectedAgentId) return false;
          if (providerFilter !== "all" && task.provider !== providerFilter) return false;

          if (stateFilter === "running" && task.state !== "running") return false;
          if (stateFilter === "blocked" && !isTaskBlocked(task.state)) return false;
          if (stateFilter === "completed" && task.state !== "completed") return false;
          if (
            stateFilter === "failed" &&
            task.state !== "failed" &&
            task.state !== "cancelled"
          ) {
            return false;
          }
          if (stateFilter === "unread" && !task.unread) return false;

          if (q) {
            const haystack = [
              task.title,
              task.projectName,
              task.workspaceName,
              task.hostLabel ?? "",
              task.provider,
              task.model ?? "",
              task.cwd,
              task.pendingPermission?.title ?? "",
              task.pendingPermission?.name ?? "",
            ]
              .join(" ")
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });

        if (selectedAgentId) {
          matchingTasks.sort((a, b) => b.turnNumber - a.turnNumber || b.updatedAt - a.updatedAt);
        }

        return { ...project, tasks: matchingTasks, totals: computeUsageTotals(matchingTasks) };
      })
      .filter((project) => project.tasks.length > 0);
  }, [
    snapshot,
    host.id,
    selectedHostId,
    selectedProjectId,
    selectedWorkspaceId,
    selectedAgentId,
    stateFilter,
    providerFilter,
    searchQuery,
  ]);

  const handleMarkTaskRead = useCallback(
    (task: BeaconTask) => {
      const targetHostId = task.hostId ?? host.id;
      if (targetHostId === host.id) {
        markReadMutation.mutate({ keys: [task.key] });
      } else {
        markRemoteTasksRead([task.key], new Map([[task.key, task.updatedAt]]));
      }
    },
    [host.id, markReadMutation],
  );

  const handleMarkAllRead = useCallback(() => {
    const unreadTotal = snapshot?.totals.unread ?? 0;
    if (unreadTotal <= 0) return;
    markReadMutation.mutate({ all: true });
    if (snapshot) {
      const remoteTasks = snapshot.projects
        .flatMap((p) => p.tasks)
        .filter((t) => (t.hostId ?? host.id) !== host.id && t.unread);
      if (remoteTasks.length > 0) {
        markRemoteTasksRead(
          remoteTasks.map((t) => t.key),
          new Map(remoteTasks.map((t) => [t.key, t.updatedAt])),
        );
      }
    }
    toast.show(strings.markedAllReadToast, { variant: "success", durationMs: 1500 });
  }, [host.id, markReadMutation, snapshot, strings.markedAllReadToast, toast]);

  const handleClearTestRecords = useCallback(
    (keys: string[]) => {
      if (keys.length === 0) return;
      deleteMutation.mutate(
        { keys },
        {
          onSuccess: () =>
            toast.show(strings.clearedToast, { variant: "info", durationMs: 1500 }),
        },
      );
    },
    [deleteMutation, strings.clearedToast, toast],
  );

  const handleDeleteTask = useCallback(
    (task: BeaconTask) => {
      const targetHostId = task.hostId ?? host.id;
      if (targetHostId === host.id) {
        deleteMutation.mutate({ keys: [task.key] });
      } else {
        deleteRemoteTasks([task.key]);
      }
    },
    [deleteMutation, host.id],
  );

  const handleOpenAgent = useCallback(
    (task: BeaconTask) => {
      if (task.isTest) return;
      const targetHostId = task.hostId ?? host.id;
      if (task.unread) {
        if (targetHostId === host.id) {
          markReadMutation.mutate({ agentId: task.agentId });
        } else {
          markRemoteTasksRead([task.key], new Map([[task.key, task.updatedAt]]));
        }
      }
      if (navigation?.openAgent) {
        navigation.openAgent({ agentId: task.agentId, serverId: targetHostId });
      }
    },
    [host.id, markReadMutation, navigation],
  );

  const handleOpenWorkspace = useCallback(
    (workspaceId: string | null, targetHostId?: string) => {
      if (!workspaceId || !navigation?.openWorkspace) return;
      navigation.openWorkspace({ workspaceId, serverId: targetHostId ?? host.id });
    },
    [host.id, navigation],
  );

  const handlePreviewSound = useCallback(async () => {
    try {
      const res = await previewSound("done");
      if (res.warning) {
        toast.show(res.warning, { variant: "warning", durationMs: 3200 });
      } else {
        toast.show(strings.soundPlayedToast, { variant: "info", durationMs: 1600 });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  }, [previewSound, strings.soundPlayedToast, toast]);

  const handleToggleLanguage = useCallback(() => {
    void patchSettings({ language: locale === "zh-CN" ? "en" : "zh-CN" });
  }, [locale, patchSettings]);

  const handleCopyDetails = useCallback(
    (task: BeaconTask) => {
      void copyText(buildCopyableDetails(task, strings))
        .then(() => toast.show(strings.copiedToast, { variant: "success", durationMs: 1600 }))
        .catch(() => toast.error("Copy failed"));
    },
    [strings, toast],
  );

  const pad = layout.compact ? 14 : 24;
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;
  const lgFont = theme.fontSize?.lg ?? 16;
  const xlFont = theme.fontSize?.xl ?? 20;
  const xxlFont = theme.fontSize?.["2xl"] ?? 24;

  const totals = snapshot?.totals;
  const totalTasksCount = totals?.tasks ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <ScrollView
        ref={(node) => {
          scrollViewRef.current = node;
          disableScrollAnchoringOnRef(node);
        }}
        style={{ flex: 1 }}
      >
        <View
          style={{
            padding: pad,
            gap: layout.compact ? 16 : 20,
            maxWidth: 1320,
            width: "100%",
            alignSelf: "center",
          }}
        >
          {/* Top Brand & Utility Bar */}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon icon={BEACON_ICON} size={18} color={theme.colors.statusSuccess} />
              </View>
              <View>
                <Text
                  style={{ color: theme.colors.foreground, fontSize: lgFont, fontWeight: "700" }}
                >
                  {strings.brand}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                  <PulseDot
                    size={7}
                    pulse={liveStatus === "live"}
                    color={
                      liveStatus === "live"
                        ? theme.colors.statusSuccess
                        : theme.colors.statusWarning
                    }
                  />
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                    {liveStatus === "live" ? strings.connectedLive : strings.reconnecting} ·{" "}
                    {hasMultipleHosts
                      ? strings.hostsSummary(onlineHostsCount, hosts.length)
                      : host.label}
                  </Text>
                </View>
              </View>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <TactilePressable
                accessibilityRole="button"
                accessibilityLabel={strings.syncNow}
                disabled={syncMutation.isPending}
                onPress={() => {
                  void refreshRemoteHosts();
                  syncMutation.mutate(undefined, {
                    onSuccess: () =>
                      toast.show(strings.syncedToast, { variant: "success", durationMs: 1600 }),
                  });
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  opacity: syncMutation.isPending ? 0.7 : 1,
                }}
              >
                <SpinningIcon
                  name="RefreshCw"
                  size={14}
                  color={theme.colors.foreground}
                  spinning={syncMutation.isPending}
                />
                {!layout.compact ? (
                  <Text style={{ color: theme.colors.foreground, fontSize: smFont }}>
                    {strings.syncNow}
                  </Text>
                ) : null}
              </TactilePressable>

              <TactilePressable
                accessibilityRole="button"
                accessibilityLabel={strings.previewSound}
                onPress={() => void handlePreviewSound()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Icon name="Volume2" size={14} color={theme.colors.foreground} />
                {!layout.compact ? (
                  <Text style={{ color: theme.colors.foreground, fontSize: smFont }}>
                    {strings.soundButton} ({settings.soundVolume}%)
                  </Text>
                ) : null}
              </TactilePressable>

              <TactilePressable
                accessibilityRole="button"
                accessibilityLabel={strings.languageLabel}
                onPress={handleToggleLanguage}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Icon name="Languages" size={14} color={theme.colors.foreground} />
                <Text
                  style={{ color: theme.colors.foreground, fontSize: smFont, fontWeight: "600" }}
                >
                  {locale === "zh-CN" ? "中" : "EN"}
                </Text>
              </TactilePressable>
            </View>
          </View>

          {/* Primary Page Tabs */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(
                [
                  { id: "overview", label: strings.tabOverview, icon: "LayoutGrid" },
                  { id: "usage", label: strings.tabUsage, icon: "Gauge" },
                  { id: "management", label: strings.tabManagement, icon: "SlidersHorizontal" },
                ] as const
              ).map((tab) => {
                const active = pageTab === tab.id;
                return (
                  <TactilePressable
                    key={tab.id}
                    accessibilityRole="button"
                    onPress={() => setPageTab(tab.id)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 7,
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: 9,
                      backgroundColor: active ? theme.colors.surface2 : theme.colors.surface1,
                      borderWidth: 1,
                      borderColor: active ? theme.colors.accent : theme.colors.border,
                    }}
                  >
                    <Icon
                      name={tab.icon}
                      size={15}
                      color={active ? theme.colors.foreground : theme.colors.foregroundMuted}
                    />
                    <Text
                      style={{
                        color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                        fontSize: baseFont,
                        fontWeight: active ? "600" : "400",
                      }}
                    >
                      {tab.label}
                    </Text>
                  </TactilePressable>
                );
              })}
            </View>
          </ScrollView>

          {pageTab === "management" ? (
            <FadeSlideIn key="tab-management" offsetY={6} duration={180}>
              <BeaconSettingsPanel {...props} />
            </FadeSlideIn>
          ) : pageTab === "usage" ? (
            <FadeSlideIn key="tab-usage" offsetY={6} duration={180}>
              <BeaconUsagePanel {...props} />
            </FadeSlideIn>
          ) : isLoading && !snapshot ? (
            <View style={{ minHeight: 240, justifyContent: "center" }}>
              <Loading />
            </View>
          ) : (
            <FadeSlideIn key="tab-overview" offsetY={6} duration={180} style={{ gap: 16 }}>
              {/* Compact Subtitle (no duplicate page title above KPI cards) */}
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                {strings.dashboardSubtitle}
              </Text>

              {/* Paused Banner */}
              {settings.paused ? (
                <FadeSlideIn offsetY={-4} duration={160}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 10,
                      padding: 12,
                      borderRadius: 10,
                      backgroundColor: theme.colors.surface1,
                      borderWidth: 1,
                      borderColor: theme.colors.statusWarning,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                      <Icon name="BellOff" size={16} color={theme.colors.statusWarning} />
                      <Text style={{ color: theme.colors.foreground, fontSize: smFont, flex: 1 }}>
                        {strings.pausedBanner}
                      </Text>
                    </View>
                    <TactilePressable
                      accessibilityRole="button"
                      onPress={() => void patchSettings({ paused: false })}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 6,
                        backgroundColor: theme.colors.accent,
                      }}
                    >
                      <Text
                        style={{
                          color: theme.colors.accentForeground,
                          fontSize: smFont,
                          fontWeight: "600",
                        }}
                      >
                        {strings.resumeAlerts}
                      </Text>
                    </TactilePressable>
                  </View>
                </FadeSlideIn>
              ) : null}

              {/* 4-Card Scoped KPI Summary Row */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                <View
                  style={{
                    flex: 1,
                    minWidth: layout.compact ? 140 : 180,
                    padding: 15,
                    borderRadius: 12,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    gap: 4,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}
                  >
                    {scopedSummary.primaryLabel}
                  </Text>
                  <Text
                    style={{ color: theme.colors.foreground, fontSize: xxlFont, fontWeight: "700" }}
                  >
                    {scopedSummary.primaryValue}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}
                  >
                    {scopedSummary.primarySub}
                  </Text>
                </View>

                <TactilePressable
                  accessibilityRole="button"
                  onPress={() =>
                    setStateFilter((prev) => (prev === "running" ? "all" : "running"))
                  }
                  style={{
                    flex: 1,
                    minWidth: layout.compact ? 140 : 180,
                    padding: 15,
                    borderRadius: 12,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor:
                      stateFilter === "running" ? theme.colors.accent : theme.colors.border,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                      {strings.running}
                    </Text>
                    {scopedSummary.running > 0 ? (
                      <PulseDot size={6} color={theme.colors.accent} pulse />
                    ) : null}
                  </View>
                  <Text
                    style={{
                      color:
                        scopedSummary.running > 0
                          ? theme.colors.accent
                          : theme.colors.foreground,
                      fontSize: xxlFont,
                      fontWeight: "700",
                    }}
                  >
                    {scopedSummary.running}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}
                  >
                    {strings.runningSubSummary(scopedSummary.completed, scopedSummary.failed)}
                  </Text>
                </TactilePressable>

                <TactilePressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = scopedSummary.blocked > 0 ? "blocked" : "unread";
                    setStateFilter((prev) => (prev === target ? "all" : target));
                  }}
                  style={{
                    flex: 1,
                    minWidth: layout.compact ? 140 : 180,
                    padding: 15,
                    borderRadius: 12,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor:
                      stateFilter === "blocked" || stateFilter === "unread"
                        ? theme.colors.statusWarning
                        : theme.colors.border,
                    gap: 4,
                  }}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                    {strings.blocked}
                  </Text>
                  <Text
                    style={{
                      color:
                        scopedSummary.blocked > 0
                          ? theme.colors.statusWarning
                          : theme.colors.foreground,
                      fontSize: xxlFont,
                      fontWeight: "700",
                    }}
                  >
                    {scopedSummary.blocked}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}
                  >
                    {strings.unreadCount(scopedSummary.unread)}
                  </Text>
                </TactilePressable>

                <View
                  style={{
                    flex: 1,
                    minWidth: layout.compact ? 140 : 180,
                    padding: 15,
                    borderRadius: 12,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    gap: 4,
                  }}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                    {strings.trackedTokensTitle}
                  </Text>
                  <Text
                    style={{ color: theme.colors.foreground, fontSize: xxlFont, fontWeight: "700" }}
                  >
                    {scopedSummary.tokens ? formatTokensCompact(scopedSummary.tokens) : "0"}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}
                  >
                    {strings.trackedTokensSub(
                      scopedSummary.metered,
                      scopedSummary.costUsd !== null ? formatUsd(scopedSummary.costUsd) : null,
                    )}
                  </Text>
                </View>
              </View>

              {/* Main Content Split */}
              <View
                style={{
                  flexDirection: layout.compact ? "column" : "row",
                  alignItems: "flex-start",
                  gap: 18,
                }}
              >
                <DashboardProjectNav
                  theme={theme}
                  layout={layout}
                  localHostId={host.id}
                  strings={strings}
                  hosts={hosts}
                  hasMultipleHosts={hasMultipleHosts}
                  projects={visibleSidebarProjects}
                  scopedTaskCount={scopedTaskCount}
                  selectedHostId={selectedHostId}
                  selectedProjectId={selectedProjectId}
                  selectedWorkspaceId={selectedWorkspaceId}
                  selectedAgentId={selectedAgentId}
                  expandedProjectIds={expandedProjectIds}
                  onSelectHost={handleSelectHost}
                  onSelectProject={handleSelectProject}
                  onSelectWorkspace={handleSelectWorkspace}
                  onSelectConversation={handleSelectConversation}
                  onToggleProjectExpand={toggleProjectExpand}
                />

                {/* Right Column: Search, Unified Filter Row & Task List */}
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    ...(layout.compact ? { width: "100%" } : {}),
                    gap: 12,
                  }}
                >
                  {/* Search + Quick Controls */}
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <View
                      style={{
                        flex: 1,
                        minWidth: 200,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 9,
                        backgroundColor: theme.colors.surface1,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      }}
                    >
                      <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
                      <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder={strings.searchPlaceholder}
                        placeholderTextColor={theme.colors.foregroundMuted}
                        style={{
                          flex: 1,
                          color: theme.colors.foreground,
                          fontSize: smFont,
                          padding: 0,
                        }}
                      />
                      {searchQuery ? (
                        <Pressable accessibilityRole="button" onPress={() => setSearchQuery("")}>
                          <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
                        </Pressable>
                      ) : null}
                    </View>

                    <TactilePressable
                      accessibilityRole="button"
                      onPress={() => void patchSettings({ paused: !settings.paused })}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 9,
                        backgroundColor: settings.paused
                          ? theme.colors.surface2
                          : theme.colors.surface1,
                        borderWidth: 1,
                        borderColor: settings.paused
                          ? theme.colors.statusWarning
                          : theme.colors.border,
                      }}
                    >
                      <Icon
                        name={settings.paused ? "Play" : "Pause"}
                        size={13}
                        color={
                          settings.paused ? theme.colors.statusWarning : theme.colors.foreground
                        }
                      />
                      <Text
                        style={{
                          color: settings.paused
                            ? theme.colors.statusWarning
                            : theme.colors.foreground,
                          fontSize: smFont,
                        }}
                      >
                        {settings.paused ? strings.resumeAlerts : strings.pauseAlerts}
                      </Text>
                    </TactilePressable>

                    <TactilePressable
                      accessibilityRole="button"
                      accessibilityLabel={strings.markAllRead}
                      disabled={(totals?.unread ?? 0) === 0}
                      onPress={handleMarkAllRead}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 9,
                        backgroundColor: theme.colors.surface1,
                        borderWidth: 1,
                        borderColor:
                          (totals?.unread ?? 0) > 0
                            ? theme.colors.statusSuccess
                            : theme.colors.border,
                        opacity: (totals?.unread ?? 0) === 0 ? 0.5 : 1,
                      }}
                    >
                      <Icon
                        name="CheckCheck"
                        size={14}
                        color={
                          (totals?.unread ?? 0) > 0
                            ? theme.colors.statusSuccess
                            : theme.colors.foregroundMuted
                        }
                      />
                      {!layout.compact ? (
                        <Text
                          style={{
                            color:
                              (totals?.unread ?? 0) > 0
                                ? theme.colors.foreground
                                : theme.colors.foregroundMuted,
                            fontSize: smFont,
                          }}
                        >
                          {strings.markAllRead}
                          {(totals?.unread ?? 0) > 0 ? ` (${totals?.unread})` : ""}
                        </Text>
                      ) : null}
                    </TactilePressable>
                  </View>

                  {/* Unified Single-Row Filter Bar */}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {(
                        [
                          { id: "all", label: strings.all },
                          { id: "running", label: strings.running },
                          { id: "blocked", label: strings.blocked },
                          { id: "completed", label: strings.completed },
                          { id: "failed", label: strings.failedOrCancelled },
                          { id: "unread", label: strings.unread },
                        ] as const
                      ).map((chip) => {
                        const active = stateFilter === chip.id;
                        return (
                          <TactilePressable
                            key={chip.id}
                            accessibilityRole="button"
                            onPress={() =>
                              setStateFilter((prev) =>
                                chip.id === "all" || prev === chip.id ? "all" : chip.id,
                              )
                            }
                            style={{
                              paddingHorizontal: 11,
                              paddingVertical: 6,
                              borderRadius: 7,
                              backgroundColor: active
                                ? theme.colors.surface2
                                : theme.colors.surface1,
                              borderWidth: 1,
                              borderColor: active ? theme.colors.accent : theme.colors.border,
                            }}
                          >
                            <Text
                              style={{
                                color: active
                                  ? theme.colors.foreground
                                  : theme.colors.foregroundMuted,
                                fontSize: smFont,
                                fontWeight: active ? "600" : "400",
                              }}
                            >
                              {chip.label}
                            </Text>
                          </TactilePressable>
                        );
                      })}

                      {(snapshot?.providers.length ?? 0) > 1 ? (
                        <>
                          <View
                            style={{
                              width: 1,
                              height: 18,
                              backgroundColor: theme.colors.border,
                              marginHorizontal: 4,
                            }}
                          />
                          {(snapshot?.providers ?? []).map((p) => {
                            const active = providerFilter === p.provider;
                            return (
                              <TactilePressable
                                key={p.provider}
                                accessibilityRole="button"
                                onPress={() => setProviderFilter(active ? "all" : p.provider)}
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 5,
                                  paddingHorizontal: 10,
                                  paddingVertical: 6,
                                  borderRadius: 7,
                                  backgroundColor: active
                                    ? theme.colors.surface2
                                    : theme.colors.surface1,
                                  borderWidth: 1,
                                  borderColor: active ? theme.colors.accent : theme.colors.border,
                                }}
                              >
                                <ProviderIcon
                                  provider={p.provider}
                                  hostId={host.id}
                                  size={13}
                                  color={
                                    active
                                      ? theme.colors.foreground
                                      : theme.colors.foregroundMuted
                                  }
                                />
                                <Text
                                  style={{
                                    color: active
                                      ? theme.colors.foreground
                                      : theme.colors.foregroundMuted,
                                    fontSize: smFont,
                                    fontWeight: active ? "600" : "400",
                                  }}
                                >
                                  {p.provider}
                                </Text>
                              </TactilePressable>
                            );
                          })}
                        </>
                      ) : null}

                      {hasActiveFilters ? (
                        <TactilePressable
                          accessibilityRole="button"
                          onPress={resetFilters}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                            paddingHorizontal: 9,
                            paddingVertical: 6,
                            borderRadius: 7,
                            backgroundColor: theme.colors.surface1,
                            borderWidth: 1,
                            borderColor: theme.colors.border,
                          }}
                        >
                          <Icon name="RotateCcw" size={12} color={theme.colors.accent} />
                          <Text
                            style={{
                              color: theme.colors.accent,
                              fontSize: smFont,
                              fontWeight: "600",
                            }}
                          >
                            {strings.resetFilters}
                          </Text>
                        </TactilePressable>
                      ) : null}
                    </View>
                  </ScrollView>

                  {/* Task Groups (smooth transition on scope/filter switch, zero vertical jump) */}
                  <FadeSlideIn key={listTransitionKey} offsetY={5} duration={150}>
                    {filteredProjects.length === 0 ? (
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
                      <Icon icon={BEACON_ICON} size={28} color={theme.colors.foregroundMuted} />
                      <Text
                        style={{
                          color: theme.colors.foreground,
                          fontSize: lgFont,
                          fontWeight: "600",
                        }}
                      >
                        {totalTasksCount === 0 ? strings.emptyTitle : strings.noMatches}
                      </Text>
                      <Text
                        style={{
                          color: theme.colors.foregroundMuted,
                          fontSize: smFont,
                          textAlign: "center",
                        }}
                      >
                        {totalTasksCount === 0 ? strings.emptySubtitle : strings.dashboardSubtitle}
                      </Text>
                      {totalTasksCount > 0 ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={resetFilters}
                          style={{
                            marginTop: 4,
                            paddingHorizontal: 14,
                            paddingVertical: 7,
                            borderRadius: 8,
                            backgroundColor: theme.colors.accent,
                          }}
                        >
                          <Text
                            style={{
                              color: theme.colors.accentForeground,
                              fontSize: smFont,
                              fontWeight: "600",
                            }}
                          >
                            {strings.resetFilters}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : (
                    <View style={{ gap: 18 }}>
                      {filteredProjects.map((project) => (
                        <View key={project.id} style={{ gap: 10 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                              flexWrap: "wrap",
                              gap: 8,
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                              <Icon
                                name={project.isTest ? "FlaskConical" : "Folder"}
                                size={15}
                                color={theme.colors.foregroundMuted}
                              />
                              <Text
                                style={{
                                  color: theme.colors.foreground,
                                  fontSize: baseFont,
                                  fontWeight: "700",
                                }}
                              >
                                {project.isTest ? strings.testGroupTitle : project.title}
                              </Text>
                              {project.workspaceId &&
                              !project.isTest &&
                              navigation?.openWorkspace ? (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={strings.openWorkspace}
                                  onPress={() =>
                                    handleOpenWorkspace(project.workspaceId, project.hostId)
                                  }
                                  style={{
                                    padding: 4,
                                    borderRadius: 6,
                                    backgroundColor: theme.colors.surface1,
                                    borderWidth: 1,
                                    borderColor: theme.colors.border,
                                  }}
                                >
                                  <Icon
                                    name="ExternalLink"
                                    size={12}
                                    color={theme.colors.foregroundMuted}
                                  />
                                </Pressable>
                              ) : null}
                              {hasMultipleHosts && project.hostLabel && !project.isTest ? (
                                <View
                                  style={{
                                    flexDirection: "row",
                                    alignItems: "center",
                                    gap: 4,
                                    paddingHorizontal: 7,
                                    paddingVertical: 2,
                                    borderRadius: 6,
                                    backgroundColor: theme.colors.surface1,
                                    borderWidth: 1,
                                    borderColor: theme.colors.border,
                                  }}
                                >
                                  <Icon
                                    name="Server"
                                    size={11}
                                    color={theme.colors.foregroundMuted}
                                  />
                                  <Text
                                    style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}
                                  >
                                    {project.hostId === host.id
                                      ? strings.localHostShort
                                      : project.hostLabel}
                                  </Text>
                                </View>
                              ) : null}
                              <View
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 2,
                                  borderRadius: 999,
                                  backgroundColor: theme.colors.surface2,
                                }}
                              >
                                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                                  {project.tasks.length}
                                </Text>
                              </View>
                            </View>

                            {project.isTest ? (
                              <TactilePressable
                                accessibilityRole="button"
                                onPress={() =>
                                  handleClearTestRecords(project.tasks.map((t) => t.key))
                                }
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 4,
                                  paddingHorizontal: 8,
                                  paddingVertical: 4,
                                  borderRadius: 6,
                                  backgroundColor: theme.colors.surface1,
                                  borderWidth: 1,
                                  borderColor: theme.colors.border,
                                }}
                              >
                                <Icon name="Trash2" size={11} color={theme.colors.foregroundMuted} />
                                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                                  {strings.clearTestRecords}
                                </Text>
                              </TactilePressable>
                            ) : project.totals.tokens !== null ? (
                              <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                                {formatTokensCompact(project.totals.tokens)} tokens
                                {project.totals.costUsd !== null
                                  ? ` · ${formatUsd(project.totals.costUsd)}`
                                  : ""}
                              </Text>
                            ) : null}
                          </View>

                          {project.tasks.map((task) => (
                            <DashboardTaskCard
                              key={task.key}
                              task={task}
                              expanded={Boolean(expandedKeys[task.key])}
                              canOpenAgent={Boolean(navigation?.openAgent)}
                              localHostId={host.id}
                              theme={theme}
                              compact={layout.compact}
                              strings={strings}
                              onToggleExpand={toggleExpand}
                              onOpenAgent={handleOpenAgent}
                              onMarkRead={handleMarkTaskRead}
                              onDelete={handleDeleteTask}
                              onCopyDetails={handleCopyDetails}
                            />
                          ))}
                        </View>
                      ))}
                    </View>
                  )}
                  </FadeSlideIn>

                  <Text
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: smFont,
                      marginTop: 8,
                      textAlign: "center",
                    }}
                  >
                    {strings.footerHint}
                  </Text>
                </View>
              </View>
            </FadeSlideIn>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
