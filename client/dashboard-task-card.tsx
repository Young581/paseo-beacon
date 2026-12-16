import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, ProviderIcon } from "@getpaseo/plugin/client/ui";
import { memo } from "react";
import { Text, View } from "react-native";
import type { BeaconStrings } from "../shared/i18n";
import {
  formatNumber,
  formatTimestamp,
  formatTokensCompact,
  formatUsd,
} from "../shared/pricing";
import type { BeaconTask, TaskState } from "../shared/types";
import {
  AnimatedProgressBar,
  ChevronRotate,
  FadeSlideIn,
  PulseDot,
  TactilePressable,
} from "./motion";

function stateColor(state: TaskState, theme: PluginScreenProps["theme"]): string {
  switch (state) {
    case "running":
      return theme.colors.accent;
    case "waiting_approval":
    case "waiting_input":
      return theme.colors.statusWarning;
    case "completed":
      return theme.colors.statusSuccess;
    case "failed":
      return theme.colors.statusDanger;
    case "cancelled":
    case "unknown":
    default:
      return theme.colors.foregroundMuted;
  }
}

function stateIcon(state: TaskState): string {
  switch (state) {
    case "running":
      return "Radio";
    case "waiting_approval":
      return "ShieldAlert";
    case "waiting_input":
      return "HelpCircle";
    case "completed":
      return "CheckCircle2";
    case "failed":
      return "AlertCircle";
    case "cancelled":
      return "CircleSlash";
    case "unknown":
    default:
      return "CircleHelp";
  }
}

export interface DashboardTaskCardProps {
  task: BeaconTask;
  expanded: boolean;
  canOpenAgent: boolean;
  localHostId: string;
  theme: PluginScreenProps["theme"];
  compact: boolean;
  strings: BeaconStrings;
  onToggleExpand: (key: string) => void;
  onOpenAgent: (task: BeaconTask) => void;
  onMarkRead: (task: BeaconTask) => void;
  onDelete: (task: BeaconTask) => void;
  onCopyDetails: (task: BeaconTask) => void;
}

function MetricTile({
  label,
  value,
  muted,
  theme,
}: {
  label: string;
  value: string;
  muted?: boolean;
  theme: PluginScreenProps["theme"];
}) {
  return (
    <View
      style={{
        flexGrow: 1,
        minWidth: 110,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 7,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
        gap: 2,
      }}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>{label}</Text>
      <Text
        style={{
          color: muted ? theme.colors.foregroundMuted : theme.colors.foreground,
          fontSize: theme.fontSize?.sm ?? 12,
          fontWeight: "600",
        }}
      >
        {value}
      </Text>
    </View>
  );
}

export const DashboardTaskCard = memo(function DashboardTaskCard({
  task,
  expanded,
  canOpenAgent,
  localHostId,
  theme,
  compact,
  strings,
  onToggleExpand,
  onOpenAgent,
  onMarkRead,
  onDelete,
  onCopyDetails,
}: DashboardTaskCardProps) {
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;
  const accent = stateColor(task.state, theme);
  const totalTok = task.usage ? task.usage.inputTokens + task.usage.outputTokens : null;

  const ctxUsed = task.usage?.contextWindowUsedTokens ?? null;
  const ctxMax = task.usage?.contextWindowMaxTokens ?? null;
  const ctxPct =
    ctxUsed !== null && ctxMax !== null && ctxMax > 0
      ? Math.min(100, Math.round((ctxUsed / ctxMax) * 100))
      : null;

  const metadataRows: Array<[string, string]> = [
    ...(task.hostLabel ? [[strings.hostLabel, task.hostLabel] as [string, string]] : []),
    ...(task.workspaceName
      ? [[strings.workspaceLabel, task.workspaceName] as [string, string]]
      : []),
    [
      `${strings.providerLabel} / ${strings.modelLabel}`,
      `${task.provider}${task.model ? ` · ${task.model}` : ""}`,
    ],
    [strings.cwdLabel, task.cwd || "-"],
    [strings.agentIdLabel, task.agentId],
    ...(task.turnId ? [[strings.turnIdLabel, task.turnId] as [string, string]] : []),
  ];

  return (
    <View
      style={{
        borderRadius: 11,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderLeftWidth: 3.5,
        borderLeftColor: accent,
        padding: compact ? 12 : 14,
        gap: 8,
        minWidth: 0,
        overflow: "hidden",
      }}
    >
      {/* Row 1: Title + Actions */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
          {task.unread || task.state === "running" ? (
            <PulseDot
              size={8}
              color={accent}
              pulse={task.state === "running" || task.state === "waiting_approval" || task.state === "waiting_input"}
            />
          ) : null}
          <Text
            numberOfLines={2}
            style={{
              color: theme.colors.foreground,
              fontSize: baseFont,
              fontWeight: "600",
              flex: 1,
            }}
          >
            {task.title || strings.unnamedChat}
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {!task.isTest && canOpenAgent ? (
            <TactilePressable
              accessibilityRole="button"
              onPress={() => onOpenAgent(task)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: theme.colors.surface2,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Icon name="ArrowRight" size={12} color={theme.colors.foreground} />
              <Text
                style={{
                  color: theme.colors.foreground,
                  fontSize: smFont,
                  fontWeight: "500",
                }}
              >
                {strings.openChat}
              </Text>
            </TactilePressable>
          ) : null}

          {task.unread ? (
            <TactilePressable
              accessibilityRole="button"
              accessibilityLabel={strings.markRead}
              onPress={() => onMarkRead(task)}
              style={{
                padding: 6,
                borderRadius: 7,
                backgroundColor: theme.colors.surface2,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Icon name="Check" size={13} color={theme.colors.statusSuccess} />
            </TactilePressable>
          ) : null}

          <TactilePressable
            accessibilityRole="button"
            accessibilityLabel={strings.deleteTask}
            onPress={() => onDelete(task)}
            style={{
              padding: 6,
              borderRadius: 7,
              backgroundColor: theme.colors.surface2,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Icon name="Trash2" size={13} color={theme.colors.foregroundMuted} />
          </TactilePressable>
        </View>
      </View>

      {/* Row 2: Provider, Model, Status Light, Round, Tokens, Timestamp */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          {!task.isTest ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <ProviderIcon
                provider={task.provider}
                hostId={task.hostId ?? localHostId}
                size={13}
                color={theme.colors.foregroundMuted}
              />
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                {task.model || task.provider}
              </Text>
            </View>
          ) : null}

          {!task.isTest && task.workspaceName && task.workspaceName !== task.projectName ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 5,
                backgroundColor: theme.colors.surface0,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Icon name="Layers" size={10} color={theme.colors.foregroundMuted} />
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                {task.workspaceName}
              </Text>
            </View>
          ) : null}

          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Icon name={stateIcon(task.state)} size={13} color={accent} />
            <Text style={{ color: accent, fontSize: smFont, fontWeight: "600" }}>
              {strings.stateLabels[task.state]}
            </Text>
          </View>

          {!task.isTest ? (
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
              {strings.roundLabel(task.turnNumber)}
            </Text>
          ) : null}

          {totalTok !== null && totalTok > 0 ? (
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
              {formatTokensCompact(totalTok)} tokens
              {task.estimatedCostUsd !== null ? ` · ${formatUsd(task.estimatedCostUsd)}` : ""}
            </Text>
          ) : null}
        </View>

        <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
          {formatTimestamp(task.updatedAt)}
        </Text>
      </View>

      {/* Pending Permission Banner */}
      {task.pendingPermission ? (
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: 7,
            backgroundColor: theme.colors.surface0,
            borderWidth: 1,
            borderColor: theme.colors.statusWarning,
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
          }}
        >
          <Icon name="ShieldAlert" size={14} color={theme.colors.statusWarning} />
          <Text
            numberOfLines={2}
            style={{ color: theme.colors.foreground, fontSize: smFont, flex: 1 }}
          >
            {strings.pendingPermissionLabel}:{" "}
            {task.pendingPermission.title ||
              task.pendingPermission.description ||
              task.pendingPermission.name}
          </Text>
        </View>
      ) : null}

      {/* Expandable Task Details */}
      {!task.isTest ? (
        <View style={{ gap: 8 }}>
          <TactilePressable
            accessibilityRole="button"
            onPress={() => onToggleExpand(task.key)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              alignSelf: "flex-start",
            }}
          >
            <ChevronRotate
              expanded={expanded}
              size={13}
              color={theme.colors.foregroundMuted}
            />
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
              {expanded ? strings.hideDetails : strings.details}
            </Text>
          </TactilePressable>

          {expanded ? (
            <FadeSlideIn
              offsetY={-4}
              duration={170}
              style={{
                padding: 12,
                borderRadius: 9,
                backgroundColor: theme.colors.surface0,
                borderWidth: 1,
                borderColor: theme.colors.border,
                gap: 12,
                minWidth: 0,
                overflow: "hidden",
              }}
            >
              {task.usage ? (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <MetricTile
                      label={strings.inputTokens}
                      value={`${formatNumber(task.usage.inputTokens)} tokens`}
                      theme={theme}
                    />
                    <MetricTile
                      label={strings.cachedInput}
                      value={`${formatNumber(task.usage.cachedInputTokens)} tokens`}
                      theme={theme}
                    />
                    <MetricTile
                      label={strings.outputTokens}
                      value={`${formatNumber(task.usage.outputTokens)} tokens`}
                      theme={theme}
                    />
                    <MetricTile
                      label={strings.costEstimate}
                      value={
                        task.estimatedCostUsd !== null
                          ? formatUsd(task.estimatedCostUsd)
                          : strings.unpriced
                      }
                      muted={task.estimatedCostUsd === null}
                      theme={theme}
                    />
                  </View>

                  {ctxPct !== null && ctxUsed !== null && ctxMax !== null ? (
                    <View style={{ gap: 4 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                          {strings.contextWindow}
                        </Text>
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                          {formatTokensCompact(ctxUsed)} / {formatTokensCompact(ctxMax)} tokens (
                          {ctxPct}%)
                        </Text>
                      </View>
                      <AnimatedProgressBar
                        percent={ctxPct}
                        color={theme.colors.accent}
                        trackColor={theme.colors.surface2}
                        height={4}
                      />
                    </View>
                  ) : null}
                </View>
              ) : (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: smFont }}>
                  {strings.noUsage}
                </Text>
              )}

              <View
                style={{
                  borderTopWidth: 1,
                  borderColor: theme.colors.border,
                  paddingTop: 10,
                  gap: 6,
                }}
              >
                {metadataRows.map(([label, value]) => (
                  <View
                    key={label}
                    style={{
                      flexDirection: compact ? "column" : "row",
                      alignItems: compact ? "flex-start" : "baseline",
                      gap: compact ? 2 : 12,
                    }}
                  >
                    <Text
                      style={{
                        width: compact ? undefined : 108,
                        flexShrink: 0,
                        color: theme.colors.foregroundMuted,
                        fontSize: 11,
                      }}
                    >
                      {label}
                    </Text>
                    <Text
                      selectable
                      style={{
                        flex: 1,
                        flexShrink: 1,
                        color: theme.colors.foreground,
                        fontSize: smFont,
                      }}
                    >
                      {value}
                    </Text>
                  </View>
                ))}
              </View>

              {task.errorMessage ? (
                <View
                  style={{
                    padding: 8,
                    borderRadius: 6,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: theme.colors.statusDanger,
                  }}
                >
                  <Text
                    selectable
                    style={{ color: theme.colors.statusDanger, fontSize: smFont }}
                  >
                    {strings.errorLabel}: {task.errorMessage}
                  </Text>
                </View>
              ) : null}

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  borderTopWidth: 1,
                  borderColor: theme.colors.border,
                  paddingTop: 8,
                }}
              >
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                  {strings.costDisclaimer}
                </Text>
                <TactilePressable
                  accessibilityRole="button"
                  onPress={() => onCopyDetails(task)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                    borderRadius: 6,
                    backgroundColor: theme.colors.surface2,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Icon name="Copy" size={12} color={theme.colors.foreground} />
                  <Text
                    style={{
                      color: theme.colors.foreground,
                      fontSize: 11,
                      fontWeight: "500",
                    }}
                  >
                    {strings.copyDetails}
                  </Text>
                </TactilePressable>
              </View>
            </FadeSlideIn>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});
