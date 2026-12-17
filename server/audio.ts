import { access, readFile, stat } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BeaconSettingsValues } from "../shared/settings";
import type { AlertScenario } from "../shared/types";

const SAMPLE_RATE = 44100;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

interface NoteSpec {
  freq: number;
  startSec: number;
  durationSec: number;
  gain?: number;
}

const SCENARIO_MELODIES: Record<AlertScenario, NoteSpec[]> = {
  done: [
    { freq: 523.25, startSec: 0.0, durationSec: 0.16, gain: 0.45 }, // C5
    { freq: 659.25, startSec: 0.11, durationSec: 0.18, gain: 0.5 }, // E5
    { freq: 783.99, startSec: 0.22, durationSec: 0.34, gain: 0.55 }, // G5
  ],
  approval: [
    { freq: 440.0, startSec: 0.0, durationSec: 0.16, gain: 0.5 }, // A4
    { freq: 587.33, startSec: 0.14, durationSec: 0.18, gain: 0.55 }, // D5
    { freq: 440.0, startSec: 0.36, durationSec: 0.15, gain: 0.45 }, // A4
    { freq: 587.33, startSec: 0.49, durationSec: 0.24, gain: 0.55 }, // D5
  ],
  question: [
    { freq: 587.33, startSec: 0.0, durationSec: 0.18, gain: 0.45 }, // D5
    { freq: 783.99, startSec: 0.16, durationSec: 0.3, gain: 0.52 }, // G5
  ],
  failed: [
    { freq: 415.3, startSec: 0.0, durationSec: 0.2, gain: 0.48 }, // Ab4
    { freq: 311.13, startSec: 0.18, durationSec: 0.34, gain: 0.52 }, // Eb4
  ],
  test: [
    { freq: 659.25, startSec: 0.0, durationSec: 0.14, gain: 0.45 }, // E5
    { freq: 987.77, startSec: 0.12, durationSec: 0.28, gain: 0.5 }, // B5
  ],
};

function encodePcm16Wav(samples: Int16Array, sampleRate: number): Buffer {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buffer.writeUInt16LE(2, 32); // Block align
  buffer.writeUInt16LE(16, 34); // Bits per sample
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples.length; i++) {
    buffer.writeInt16LE(samples[i], 44 + i * 2);
  }
  return buffer;
}

export function synthesizeBeaconChimeWav(scenario: AlertScenario, volumePercent: number): Buffer {
  const clampedVol = Math.max(0, Math.min(100, Math.round(volumePercent))) / 100;
  const notes = SCENARIO_MELODIES[scenario] ?? SCENARIO_MELODIES.done;
  const totalDurationSec =
    Math.max(...notes.map((n) => n.startSec + n.durationSec)) + 0.08;
  const totalSamples = Math.ceil(totalDurationSec * SAMPLE_RATE);
  const mix = new Float32Array(totalSamples);

  for (const note of notes) {
    const startIdx = Math.floor(note.startSec * SAMPLE_RATE);
    const len = Math.floor(note.durationSec * SAMPLE_RATE);
    const noteGain = (note.gain ?? 0.5) * clampedVol;
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= totalSamples) break;
      const t = i / SAMPLE_RATE;
      const progress = i / Math.max(1, len - 1);
      // Smooth attack (10ms) and exponential bell-like decay
      const attack = Math.min(1, t / 0.01);
      const decay = Math.exp(-3.4 * progress) * (1 - Math.pow(progress, 6));
      const envelope = attack * decay;
      const fundamental = Math.sin(2 * Math.PI * note.freq * t);
      const overtone = 0.25 * Math.sin(2 * Math.PI * note.freq * 2 * t);
      const shimmer = 0.08 * Math.sin(2 * Math.PI * note.freq * 3 * t);
      mix[idx] += (fundamental + overtone + shimmer) * envelope * noteGain;
    }
  }

  const pcm = new Int16Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const sample = Math.max(-0.98, Math.min(0.98, mix[i]));
    pcm[i] = Math.round(sample * 32767);
  }
  return encodePcm16Wav(pcm, SAMPLE_RATE);
}

function scalePcm16WavIfPossible(raw: Buffer, volumePercent: number): Buffer {
  if (volumePercent >= 100) return raw;
  const scale = Math.max(0, Math.min(100, volumePercent)) / 100;
  if (raw.length < 44) return raw;
  if (raw.toString("ascii", 0, 4) !== "RIFF" || raw.toString("ascii", 8, 12) !== "WAVE") {
    return raw;
  }

  // Walk RIFF chunks to verify PCM 16-bit and find the "data" chunk.
  let offset = 12;
  let audioFormat = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= raw.length) {
    const chunkId = raw.toString("ascii", offset, offset + 4);
    const chunkSize = raw.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    if (chunkId === "fmt " && chunkStart + 16 <= raw.length) {
      audioFormat = raw.readUInt16LE(chunkStart);
      bitsPerSample = raw.readUInt16LE(chunkStart + 14);
    } else if (chunkId === "data") {
      dataOffset = chunkStart;
      dataSize = Math.min(chunkSize, raw.length - chunkStart);
      break;
    }
    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || dataOffset < 0 || dataSize < 2) {
    return raw;
  }

  const out = Buffer.from(raw);
  const end = dataOffset + dataSize - 1;
  for (let i = dataOffset; i < end; i += 2) {
    const v = out.readInt16LE(i);
    const scaled = Math.max(-32768, Math.min(32767, Math.round(v * scale)));
    out.writeInt16LE(scaled, i);
  }
  return out;
}

export function expandUserAudioPath(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

export function validateSoundPathSyntax(value: string): { valid: boolean; error?: string } {
  const trimmed = expandUserAudioPath(value);
  if (!trimmed) return { valid: true };
  if (trimmed.length > 2048 || /["\u0000-\u001f\u007f]/u.test(trimmed)) {
    return { valid: false, error: "Invalid audio path characters." };
  }
  if (!path.isAbsolute(trimmed) || /^[\\/]{2}/u.test(trimmed)) {
    return { valid: false, error: "Audio path must be a local absolute path." };
  }
  if (!/\.(wav|mp3)$/iu.test(trimmed)) {
    return { valid: false, error: "Only .wav and .mp3 files are supported." };
  }
  return { valid: true };
}

export async function validateSoundFile(value: string): Promise<{
  valid: boolean;
  fileName: string | null;
  error: string | null;
}> {
  const trimmed = expandUserAudioPath(value);
  if (!trimmed) {
    return { valid: true, fileName: null, error: null };
  }
  const syntax = validateSoundPathSyntax(trimmed);
  if (!syntax.valid) {
    return { valid: false, fileName: null, error: syntax.error ?? "Invalid path" };
  }
  try {
    const info = await stat(trimmed);
    if (!info.isFile() || info.size <= 0) {
      return { valid: false, fileName: null, error: "File does not exist or is empty." };
    }
    if (info.size > MAX_AUDIO_BYTES) {
      return { valid: false, fileName: null, error: "Audio file exceeds the 10 MiB limit." };
    }
    await access(trimmed, fsConstants.R_OK);
    return { valid: true, fileName: path.basename(trimmed), error: null };
  } catch {
    return { valid: false, fileName: null, error: "Cannot read audio file on daemon host." };
  }
}

export function resolveConfiguredSoundPath(
  settings: BeaconSettingsValues,
  scenario: AlertScenario,
): string {
  let override = "";
  if (scenario === "done") override = settings.soundFileOnDone;
  else if (scenario === "question") override = settings.soundFileOnQuestion;
  else if (scenario === "approval") override = settings.soundFileOnApproval;
  else if (scenario === "failed") override = settings.soundFileOnFailed;
  return expandUserAudioPath(override || settings.soundFile || "");
}

export async function loadScenarioAudio(
  settings: BeaconSettingsValues,
  scenario: AlertScenario,
): Promise<{
  base64: string;
  mimeType: string;
  source: "custom" | "builtin";
  fileName: string | null;
  warning: string | null;
}> {
  const volume = settings.soundVolume;
  const configured = resolveConfiguredSoundPath(settings, scenario);

  if (configured) {
    const check = await validateSoundFile(configured);
    if (check.valid) {
      try {
        const raw = await readFile(configured);
        const isMp3 = /\.mp3$/iu.test(configured);
        const processed = isMp3 ? raw : scalePcm16WavIfPossible(raw, volume);
        return {
          base64: processed.toString("base64"),
          mimeType: isMp3 ? "audio/mpeg" : "audio/wav",
          source: "custom",
          fileName: check.fileName,
          warning: null,
        };
      } catch (error) {
        const fallback = synthesizeBeaconChimeWav(scenario, volume);
        return {
          base64: fallback.toString("base64"),
          mimeType: "audio/wav",
          source: "builtin",
          fileName: null,
          warning: `Failed to read custom audio (${error instanceof Error ? error.message : String(error)}); fell back to built-in chime.`,
        };
      }
    }
    const fallback = synthesizeBeaconChimeWav(scenario, volume);
    return {
      base64: fallback.toString("base64"),
      mimeType: "audio/wav",
      source: "builtin",
      fileName: null,
      warning: `${check.error ?? "Invalid custom audio"}; fell back to built-in chime.`,
    };
  }

  const wav = synthesizeBeaconChimeWav(scenario, volume);
  return {
    base64: wav.toString("base64"),
    mimeType: "audio/wav",
    source: "builtin",
    fileName: null,
    warning: null,
  };
}
