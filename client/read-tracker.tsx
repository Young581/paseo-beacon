import {
  type PluginComposerPillItemProps,
  useRpc,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { markReadRpc } from "../shared/contracts";
import type { BeaconSnapshot, BeaconTask } from "../shared/types";
import { BEACON_SNAPSHOT_QUERY_KEY, useBeaconSnapshot } from "./use-beacon";
import { beaconLiveStore } from "./live-store";
import {
  getLastActivityTimestamp,
  isWindowFocusedAndVisible,
  isWindowVisible,
  subscribeWindowActivity,
} from "./web";

// Require move/focus activity to happen slightly after task arrival; explicit wheel/click/key is immediate.
const MOVE_ACTIVITY_GRACE_MS = 200;
// A tab switch counts as human-initiated when the user interacted recently (avoids cold-boot false reads).
const SWITCH_ACTIVITY_WINDOW_MS = 15_000;

export function AgentReadWatcher({ workspaceId, agentId, layout }: PluginComposerPillItemProps) {
  const queryClient = useQueryClient();
  const markRead = useRpc(markReadRpc);
  const { snapshot } = useBeaconSnapshot({ live: true });

  // Determine whether this specific agent tab is the actively focused tab in its workspace
  // (handles multiple agent tabs per workspace, file/terminal tabs, and split panes).
  const isFocusedTab = useWorkspaceLayout(workspaceId, (state) => {
    if (state.tabs.length === 0) return true;
    if (!state.focusedTabId) return false;
    const focused = state.tabs.find((tab) => tab.id === state.focusedTabId);
    if (!focused) return false;
    if (state.focusedPaneId) {
      const focusedPane = state.panes.find((p) => p.id === state.focusedPaneId);
      if (focusedPane && focusedPane.activeTabId && focusedPane.activeTabId !== focused.id) {
        return false;
      }
    }
    if (typeof focused.params?.agentId === "string") {
      return focused.params.agentId === agentId;
    }
    // Only fall back when there is a single main pane AND at most one agent tab in the workspace.
    const mainPanes = state.panes.filter((p) => p.kind === "main");
    const agentTabs = state.tabs.filter((t) => t.panelId === "paseo/agent");
    if (mainPanes.length <= 1 && agentTabs.length <= 1 && focused.panelId === "paseo/agent") {
      return true;
    }
    return false;
  });

  const unreadTasks = useMemo<BeaconTask[]>(() => {
    if (!snapshot || !agentId) return [];
    const list: BeaconTask[] = [];
    for (const proj of snapshot.projects) {
      if (proj.isTest) continue;
      for (const task of proj.tasks) {
        if (task.agentId === agentId && task.unread) {
          list.push(task);
        }
      }
    }
    return list;
  }, [snapshot, agentId]);

  const unreadTasksRef = useRef<BeaconTask[]>(unreadTasks);
  unreadTasksRef.current = unreadTasks;

  const isFocusedTabRef = useRef<boolean>(isFocusedTab);
  const tabEnteredAtRef = useRef<number>(Date.now());
  const inFlightKeysRef = useRef<Set<string>>(new Set());

  const acknowledgeKeys = (keys: string[]) => {
    const fresh = keys.filter((k) => !inFlightKeysRef.current.has(k));
    if (fresh.length === 0) return;
    for (const key of fresh) inFlightKeysRef.current.add(key);

    void markRead({ keys: fresh })
      .then((nextSnapshot: BeaconSnapshot) => {
        beaconLiveStore.setSnapshot(nextSnapshot);
        queryClient.setQueryData(BEACON_SNAPSHOT_QUERY_KEY, nextSnapshot);
      })
      .catch(() => {
        // Ignore transient RPC errors; next activity or switch retries.
      })
      .finally(() => {
        for (const key of fresh) inFlightKeysRef.current.delete(key);
      });
  };

  // Rule 1: Switching into this agent tab (mount or focusedTab transition false -> true)
  // immediately marks already-existing unread tasks as read, provided the user is present.
  useEffect(() => {
    const prevFocused = isFocusedTabRef.current;
    isFocusedTabRef.current = isFocusedTab;

    if (!isFocusedTab) return;
    if (!prevFocused) {
      tabEnteredAtRef.current = Date.now();
    }

    if (!isWindowFocusedAndVisible()) return;
    const now = Date.now();
    const lastActivity = getLastActivityTimestamp();
    const humanRecentlyActive =
      layout.platform !== "web" ||
      (lastActivity > 0 && now - lastActivity <= SWITCH_ACTIVITY_WINDOW_MS);
    if (!humanRecentlyActive) return;

    // Only consume tasks that were ALREADY unread before/at tab entry, never future arrivals.
    const enteredAt = tabEnteredAtRef.current;
    const preExistingUnread = unreadTasksRef.current
      .filter((t) => t.updatedAt <= enteredAt)
      .map((t) => t.key);

    if (preExistingUnread.length > 0) {
      acknowledgeKeys(preExistingUnread);
    }
  }, [agentId, isFocusedTab, layout.platform, unreadTasks.length]);

  // Rule 2: While ALREADY sitting on this agent tab, newly arrived unread tasks stay UNREAD
  // until real user activity occurs AFTER arrival:
  // - Wheel / scroll works even when the Paseo window is unfocused (as long as visible).
  // - Click / key / mouse move / focus requires the Paseo window to be visible & focused.
  useEffect(() => {
    const unsubscribe = subscribeWindowActivity((event) => {
      if (!isFocusedTabRef.current) return;

      if (event.kind === "wheel") {
        if (!isWindowVisible()) return;
      } else {
        if (!isWindowFocusedAndVisible()) return;
      }

      const graceMs = event.kind === "wheel" || event.kind === "input" ? 0 : MOVE_ACTIVITY_GRACE_MS;

      const eligibleKeys = unreadTasksRef.current
        .filter((task) => {
          if (task.updatedAt <= tabEnteredAtRef.current) return true;
          return event.at >= task.updatedAt + graceMs;
        })
        .map((task) => task.key);

      if (eligibleKeys.length > 0) {
        acknowledgeKeys(eligibleKeys);
      }
    });

    return () => unsubscribe();
  }, [agentId]);

  // Invisible watcher — renders nothing so the composer pill track stays completely clean.
  return null;
}
