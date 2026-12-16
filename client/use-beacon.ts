import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import {
  deleteTasksRpc,
  getAudioRpc,
  getSnapshotRpc,
  markReadRpc,
  syncNowRpc,
  testAlertRpc,
  validateSoundFileRpc,
} from "../shared/contracts";
import { getStrings, resolveLocale } from "../shared/i18n";
import {
  type BeaconSettingsValues,
  DEFAULT_BEACON_SETTINGS,
  beaconSettings,
} from "../shared/settings";
import type { AlertScenario, BeaconSnapshot } from "../shared/types";
import { playClientAudio } from "./audio-bridge";
import { beaconLiveStore, useBeaconLiveState } from "./live-store";

export const BEACON_SNAPSHOT_QUERY_KEY = ["paseo-beacon", "snapshot"] as const;

export function useBeaconSettings() {
  const state = useSettings(beaconSettings);
  const values: BeaconSettingsValues =
    state.status === "ready" ? state.values : DEFAULT_BEACON_SETTINGS;
  const locale = resolveLocale(values.language);
  const strings = useMemo(() => getStrings(locale), [locale]);

  const patchSettings = useCallback(
    async (patch: Partial<BeaconSettingsValues>): Promise<boolean> => {
      if (state.status !== "ready") return false;
      return state.save({ ...state.values, ...patch }, state.revision);
    },
    [state],
  );

  return {
    settingsState: state,
    settings: values,
    locale,
    strings,
    patchSettings,
  };
}

export function useBeaconSnapshot(_options?: { live?: boolean }) {
  const live = useBeaconLiveState();
  const fetchSnapshot = useRpc(getSnapshotRpc);

  // Fallback one-shot fetch only if the single shared stream has not delivered the initial snapshot yet.
  const query = useQuery<BeaconSnapshot>({
    queryKey: BEACON_SNAPSHOT_QUERY_KEY,
    enabled: live.snapshot === null,
    staleTime: 15_000,
    queryFn: async () => {
      const snap = await fetchSnapshot({});
      beaconLiveStore.setSnapshot(snap);
      return snap;
    },
  });

  return {
    snapshot: live.snapshot ?? query.data ?? null,
    isLoading: live.snapshot === null && query.isLoading,
    error: query.error,
    liveStatus: live.status,
    refetch: query.refetch,
  };
}

export function useBeaconActions(hostId?: string) {
  const queryClient = useQueryClient();
  const syncRpc = useRpc(syncNowRpc);
  const markRead = useRpc(markReadRpc);
  const deleteTasks = useRpc(deleteTasksRpc);
  const testAlert = useRpc(testAlertRpc);
  const getAudio = useRpc(getAudioRpc);
  const validateSound = useRpc(validateSoundFileRpc);

  const updateCache = useCallback(
    (snapshot: BeaconSnapshot) => {
      beaconLiveStore.setSnapshot(snapshot);
      queryClient.setQueryData(BEACON_SNAPSHOT_QUERY_KEY, snapshot);
    },
    [queryClient],
  );

  const syncMutation = useMutation({
    mutationFn: () => syncRpc({}),
    onSuccess: updateCache,
  });

  const markReadMutation = useMutation({
    mutationFn: (input: { keys?: string[]; agentId?: string; all?: boolean }) => markRead(input),
    onSuccess: updateCache,
  });

  const deleteMutation = useMutation({
    mutationFn: (input: { keys?: string[]; clearRead?: boolean; clearAll?: boolean }) =>
      deleteTasks(input),
    onSuccess: updateCache,
  });

  const testAlertMutation = useMutation({
    mutationFn: (input: {
      scenario: AlertScenario;
      withNotification?: boolean;
      withSound?: boolean;
    }) =>
      testAlert({
        scenario: input.scenario,
        withNotification: input.withNotification ?? true,
        withSound: input.withSound ?? true,
      }),
  });

  const previewSound = useCallback(
    async (scenario: AlertScenario): Promise<{ warning: string | null }> => {
      const audio = await getAudio({ scenario });
      await playClientAudio(hostId, { base64: audio.base64, mimeType: audio.mimeType });
      return { warning: audio.warning ?? null };
    },
    [getAudio, hostId],
  );

  return {
    syncMutation,
    markReadMutation,
    deleteMutation,
    testAlertMutation,
    previewSound,
    validateSound,
  };
}
