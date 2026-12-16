import type { AlertScenario } from "../shared/types";

export type AudioPlayFn = (source: { base64: string; mimeType: string }) => Promise<void>;

const hostPlayers = new Map<string, AudioPlayFn>();
let defaultPlayer: AudioPlayFn | null = null;

export function registerAudioPlayer(hostId: string | null, playAudio: AudioPlayFn): () => void {
  if (hostId) {
    hostPlayers.set(hostId, playAudio);
  }
  defaultPlayer = playAudio;
  return () => {
    if (hostId && hostPlayers.get(hostId) === playAudio) {
      hostPlayers.delete(hostId);
    }
    if (defaultPlayer === playAudio) {
      defaultPlayer = null;
    }
  };
}

export async function playClientAudio(
  hostId: string | undefined,
  source: { base64: string; mimeType: string },
): Promise<void> {
  const player = (hostId ? hostPlayers.get(hostId) : undefined) ?? defaultPlayer;
  if (!player) {
    throw new Error("Audio playback is not available on this host.");
  }
  await player(source);
}

export type PreviewAudioHandler = (scenario: AlertScenario) => Promise<{ warning?: string | null }>;
