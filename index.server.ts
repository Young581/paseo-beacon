import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  beaconStreamSub,
  deleteTasksRpc,
  getAudioRpc,
  getSnapshotRpc,
  getUsageSnapshotRpc,
  markReadRpc,
  refreshUsageRpc,
  syncNowRpc,
  testAlertRpc,
  validateSoundFileRpc,
} from "./shared/contracts";
import { beaconSettings } from "./shared/settings";
import { loadScenarioAudio, validateSoundFile } from "./server/audio";
import { BeaconStore } from "./server/store";
import { BeaconTracker } from "./server/tracker";
import { UsageRefresher } from "./server/usage";

export default function contribute(server: PluginServerContext) {
  const store = new BeaconStore();
  const usageRefresher = new UsageRefresher((usage) => {
    store.broadcastUsage(usage);
  });
  const tracker = new BeaconTracker(server, store, () => {
    usageRefresher.schedulePostTurnRefresh();
  });
  const settingsHandle = server.registerSettings(beaconSettings);

  let initialSyncDone = false;

  const stopSettingsSub = settingsHandle.subscribe((state) => {
    if (state.status === "ready") {
      store.updateSettings(state.values);
      usageRefresher.updateSettings(state.values);
    }
  });

  const readyPromise = (async () => {
    await store.load();
    const currentSettings = await settingsHandle.read();
    if (currentSettings.status === "ready") {
      store.updateSettings(currentSettings.values);
      usageRefresher.updateSettings(currentSettings.values);
    }
    usageRefresher.start();
  })();

  tracker.registerHooks();

  server.handle(getSnapshotRpc, async (_input, { paseo }) => {
    await readyPromise;
    if (!initialSyncDone) {
      initialSyncDone = true;
      await tracker.syncFromDaemon(paseo);
    }
    return store.getSnapshot();
  });

  server.handle(syncNowRpc, async (_input, { paseo }) => {
    await readyPromise;
    initialSyncDone = true;
    await tracker.syncFromDaemon(paseo);
    return store.getSnapshot();
  });

  server.handle(markReadRpc, async (input) => {
    await readyPromise;
    return store.markRead(input);
  });

  server.handle(deleteTasksRpc, async (input) => {
    await readyPromise;
    return store.deleteTasks(input);
  });

  server.handle(testAlertRpc, async (input) => {
    await readyPromise;
    return tracker.triggerTestAlert(input);
  });

  server.handle(getAudioRpc, async ({ scenario }) => {
    await readyPromise;
    return loadScenarioAudio(store.getSettings(), scenario);
  });

  server.handle(validateSoundFileRpc, async ({ path }) => {
    return validateSoundFile(path);
  });

  server.handle(getUsageSnapshotRpc, async () => {
    await readyPromise;
    return usageRefresher.getSnapshot();
  });

  server.handle(refreshUsageRpc, async ({ force }) => {
    await readyPromise;
    return usageRefresher.refresh({ force });
  });

  server.handle(beaconStreamSub, async ({ includeSoundEvents }, { paseo, push, signal }) => {
    await readyPromise;
    if (!initialSyncDone) {
      initialSyncDone = true;
      void tracker.syncFromDaemon(paseo);
    }
    if (signal.aborted) {
      return () => {};
    }
    const unsub = store.addSubscriber({
      includeSoundEvents,
      push,
    });
    void push({ type: "usage", usage: usageRefresher.getSnapshot() }).catch(() => {});
    return () => {
      unsub();
    };
  });

  return async () => {
    stopSettingsSub();
    usageRefresher.dispose();
    tracker.dispose();
    await store.flush();
  };
}
