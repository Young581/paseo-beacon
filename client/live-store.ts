import { useSyncExternalStore } from "react";
import type { BeaconSnapshot, UsageSnapshot } from "../shared/types";

export type LiveStreamStatus = "connecting" | "live" | "closed" | "error";

export interface BeaconLiveState {
  snapshot: BeaconSnapshot | null;
  usage: UsageSnapshot | null;
  status: LiveStreamStatus;
}

class BeaconLiveStore {
  private state: BeaconLiveState = {
    snapshot: null,
    usage: null,
    status: "connecting",
  };
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): BeaconLiveState => this.state;

  setStatus(status: LiveStreamStatus): void {
    if (this.state.status === status) return;
    this.state = { ...this.state, status };
    this.emit();
  }

  setSnapshot(snapshot: BeaconSnapshot): void {
    this.state = { ...this.state, snapshot, status: "live" };
    this.emit();
  }

  setUsage(usage: UsageSnapshot): void {
    this.state = { ...this.state, usage, status: "live" };
    this.emit();
  }

  reset(): void {
    this.state = { snapshot: null, usage: null, status: "connecting" };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const beaconLiveStore = new BeaconLiveStore();

export function useBeaconLiveState(): BeaconLiveState {
  return useSyncExternalStore(beaconLiveStore.subscribe, beaconLiveStore.getState);
}
