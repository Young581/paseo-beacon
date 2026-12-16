import { useRpc } from "@getpaseo/plugin/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getUsageSnapshotRpc, refreshUsageRpc } from "../shared/contracts";
import type { UsageSnapshot } from "../shared/types";
import { beaconLiveStore, useBeaconLiveState } from "./live-store";

export const BEACON_USAGE_QUERY_KEY = ["paseo-beacon", "usage"] as const;

export function useBeaconUsage() {
  const queryClient = useQueryClient();
  const live = useBeaconLiveState();
  const fetchUsage = useRpc(getUsageSnapshotRpc);
  const refreshUsage = useRpc(refreshUsageRpc);

  const query = useQuery<UsageSnapshot>({
    queryKey: BEACON_USAGE_QUERY_KEY,
    enabled: live.usage === null,
    staleTime: 15_000,
    queryFn: async () => {
      const next = await fetchUsage({});
      beaconLiveStore.setUsage(next);
      return next;
    },
  });

  const refreshMutation = useMutation({
    mutationFn: (force: boolean = true) => refreshUsage({ force }),
    onSuccess: (next) => {
      beaconLiveStore.setUsage(next);
      queryClient.setQueryData(BEACON_USAGE_QUERY_KEY, next);
    },
  });

  const current = live.usage ?? query.data ?? null;

  return {
    usage: current,
    isLoading: current === null && query.isLoading,
    refreshing: Boolean(current?.refreshing) || refreshMutation.isPending,
    refreshNow: (force = true) => refreshMutation.mutateAsync(force),
  };
}
