import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  beaconStreamSub,
  getAudioRpc,
  markReadRpc,
  testAlertRpc,
} from "./shared/contracts";
import { registerAudioPlayer } from "./client/audio-bridge";
import { BeaconDashboardScreen } from "./client/dashboard";
import { BEACON_ICON } from "./client/icon";
import { beaconLiveStore } from "./client/live-store";
import { AgentReadWatcher } from "./client/read-tracker";
import { BeaconSettingsPanel } from "./client/settings-panel";
import { BeaconSidebarItem } from "./client/sidebar-item";
import { BeaconSidebarUsageItem } from "./client/sidebar-usage";
import { subscribeWindowActivity } from "./client/web";
import { WorkspaceBeaconBadge } from "./client/workspace-badge";

export default function contribute(client: PluginClientContext) {
  const cleanups: Array<() => void> = [];

  cleanups.push(registerAudioPlayer(null, (source) => client.playAudio(source)));

  // Start capturing mouse/keyboard/focus activity immediately so tab switches have fresh timestamps.
  cleanups.push(subscribeWindowActivity(() => {}));

  cleanups.push(
    client.addScreen({
      id: "dashboard",
      title: "Paseo Beacon",
      Component: BeaconDashboardScreen,
    }),
  );

  if (typeof client.addComposerPillItem === "function") {
    cleanups.push(
      client.addComposerPillItem({
        id: "read-watcher",
        title: "Paseo Beacon Read Tracker",
        Component: AgentReadWatcher,
      }),
    );
  }

  cleanups.push(
    client.addSidebarFooterItem({
      id: "beacon",
      title: "Paseo Beacon",
      Component: BeaconSidebarItem,
    }),
  );

  cleanups.push(
    client.addSidebarFooterItem({
      id: "beacon-usage",
      title: "Paseo Beacon Usage",
      Component: BeaconSidebarUsageItem,
    }),
  );

  if (typeof client.addWorkspaceRowBadgeItem === "function") {
    cleanups.push(
      client.addWorkspaceRowBadgeItem({
        id: "beacon-status",
        title: "Paseo Beacon",
        icon: BEACON_ICON,
        Component: WorkspaceBeaconBadge,
      }),
    );
  }

  cleanups.push(
    client.addSettingsScreen({
      id: "settings",
      title: "Paseo Beacon",
      icon: BEACON_ICON,
      Component: BeaconSettingsPanel,
    }),
  );

  cleanups.push(
    client.addCommandCenterItem({
      id: "open-dashboard",
      title: "Open Paseo Beacon Dashboard",
      icon: BEACON_ICON,
      context: "global",
      keywords: ["beacon", "codex", "tasks", "monitor", "alerts", "灯塔", "仪表盘"],
      onSelect({ openScreen }) {
        openScreen({ screenId: "dashboard", params: { tab: "overview" } });
      },
    }),
  );

  cleanups.push(
    client.addCommandCenterItem({
      id: "open-usage",
      title: "Open Paseo Beacon Usage & Quotas",
      icon: "Gauge",
      context: "global",
      keywords: ["beacon", "usage", "quota", "limit", "credits", "用量", "配额", "额度"],
      onSelect({ openScreen }) {
        openScreen({ screenId: "dashboard", params: { tab: "usage" } });
      },
    }),
  );

  cleanups.push(
    client.addCommandCenterItem({
      id: "mark-all-read",
      title: "Paseo Beacon: Mark All Tasks Read",
      icon: "CheckCheck",
      context: "global",
      keywords: ["beacon", "read", "unread", "clear", "灯塔", "已读"],
      async onSelect({ rpc }) {
        await rpc(markReadRpc, { all: true });
      },
    }),
  );

  cleanups.push(
    client.addCommandCenterItem({
      id: "test-alert",
      title: "Paseo Beacon: Test Notification and Chime",
      icon: "BellRing",
      context: "global",
      keywords: ["beacon", "test", "sound", "notification", "灯塔", "测试", "提示音"],
      async onSelect({ rpc }) {
        await rpc(testAlertRpc, {
          scenario: "test",
          withNotification: true,
          withSound: true,
        });
      },
    }),
  );

  cleanups.push(
    client.addSlashCommand({
      name: "beacon",
      description: "Open Paseo Beacon dashboard, usage quotas, or quick actions",
      argumentHint: "[usage|settings|read|test]",
      context: "workspace",
      async onSubmit({ args, openScreen, openSettings, rpc }) {
        const cmd = args.trim().toLowerCase();
        if (cmd === "usage") {
          openScreen({ screenId: "dashboard", params: { tab: "usage" } });
          return;
        }
        if (cmd === "settings") {
          openSettings("settings");
          return;
        }
        if (cmd === "read") {
          await rpc(markReadRpc, { all: true });
          return;
        }
        if (cmd === "test") {
          await rpc(testAlertRpc, {
            scenario: "test",
            withNotification: true,
            withSound: true,
          });
          return;
        }
        openScreen({ screenId: "dashboard" });
      },
    }),
  );

  cleanups.push(
    client.onNotificationOpen(({ event, openScreen, navigation, rpc }) => {
      const agentId = typeof event.data?.agentId === "string" ? event.data.agentId : null;
      if (agentId) {
        void rpc(markReadRpc, { agentId }).catch(() => {});
        navigation.openAgent({ agentId });
      } else {
        openScreen({ screenId: "dashboard" });
      }
    }),
  );

  // Single shared daemon subscription: feeds live task snapshots, usage quotas, and sound alerts
  // across every surface without opening duplicate streams per mounted component.
  const seenSoundEvents = new Set<string>();
  const liveSub = client.subscribe(
    beaconStreamSub,
    { includeSoundEvents: true },
    (event) => {
      if (event.type === "snapshot") {
        beaconLiveStore.setSnapshot(event.snapshot);
        return;
      }
      if (event.type === "usage") {
        beaconLiveStore.setUsage(event.usage);
        return;
      }
      if (event.type === "alert_toast") {
        beaconLiveStore.setAlert({
          eventId: event.eventId,
          scenario: event.scenario,
          title: event.title,
          body: event.body,
          taskKey: event.taskKey,
          agentId: event.agentId,
        });
        return;
      }
      if (event.type !== "play_sound") return;
      if (seenSoundEvents.has(event.eventId)) return;
      seenSoundEvents.add(event.eventId);
      if (seenSoundEvents.size > 100) {
        const oldest = seenSoundEvents.values().next().value;
        if (oldest) seenSoundEvents.delete(oldest);
      }
      void client
        .rpc(getAudioRpc, { scenario: event.scenario })
        .then((audio) => client.playAudio({ base64: audio.base64, mimeType: audio.mimeType }))
        .catch(() => {
          // Ignore autoplay restrictions or unloaded audio playback errors.
        });
    },
    {
      onClosed({ error }) {
        beaconLiveStore.setStatus(error ? "error" : "closed");
      },
    },
  );
  void liveSub.ready
    .then(() => beaconLiveStore.setStatus("live"))
    .catch(() => beaconLiveStore.setStatus("error"));
  cleanups.push(() => {
    liveSub();
    beaconLiveStore.reset();
  });

  return () => {
    for (const stop of cleanups.reverse()) {
      try {
        stop();
      } catch {
        // Ignore cleanup errors.
      }
    }
  };
}
