import type { PluginWorkspaceRowBadgeItemProps } from "@getpaseo/plugin/client";
import { WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import { useBeaconSettings, useBeaconSnapshot } from "./use-beacon";

export function WorkspaceBeaconBadge({ workspaceId }: PluginWorkspaceRowBadgeItemProps) {
  const { strings } = useBeaconSettings();
  const { snapshot } = useBeaconSnapshot();

  const badge = snapshot?.workspaceBadges?.[workspaceId];
  if (!badge) return null;

  if (badge.approvalCount > 0) {
    const extra = badge.runningCount > 0 ? ` · ${strings.badgeRunning(badge.runningCount)}` : "";
    return (
      <WorkspaceRowBadge
        icon="ShieldAlert"
        label={`${strings.badgeApproval(badge.approvalCount)}${extra}`}
        tone="warning"
      />
    );
  }

  if (badge.questionCount > 0) {
    const extra = badge.runningCount > 0 ? ` · ${strings.badgeRunning(badge.runningCount)}` : "";
    return (
      <WorkspaceRowBadge
        icon="HelpCircle"
        label={`${strings.badgeQuestion(badge.questionCount)}${extra}`}
        tone="warning"
      />
    );
  }

  if (badge.runningCount > 0) {
    // When another agent tab inside the same workspace already finished unread, surface both counts.
    const extra = badge.unreadCount > 0 ? ` · ${strings.badgeUnread(badge.unreadCount)}` : "";
    return (
      <WorkspaceRowBadge
        icon="Radio"
        label={`${strings.badgeRunning(badge.runningCount)}${extra}`}
        tone="info"
      />
    );
  }

  if (badge.failedCount > 0 && badge.unreadCount > 0) {
    return (
      <WorkspaceRowBadge
        icon="AlertCircle"
        label={strings.badgeFailed(badge.failedCount)}
        tone="danger"
      />
    );
  }

  if (badge.unreadCount > 0) {
    return (
      <WorkspaceRowBadge
        icon="BellRing"
        label={strings.badgeUnread(badge.unreadCount)}
        tone="success"
      />
    );
  }

  return null;
}
