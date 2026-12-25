/**
 * Typed contract between the WAVEROOM React UI and the future desktop preload.
 * Browser/PWA builds intentionally have no native bridge.
 */

export type WaveCoreCueId = string;

export interface WaveCoreStatus {
  ready: boolean;
  backend: 'WASAPI' | 'ASIO' | 'unknown';
  sampleRate?: number;
  outputDevice?: string;
}

export interface WaveCoreCueStatus {
  id: WaveCoreCueId;
  playing: boolean;
  gain: number;
}

export interface WaveCoreBridge {
  getStatus(): Promise<WaveCoreStatus>;
  loadCue(id: WaveCoreCueId, filePath: string, streamFromDisk?: boolean): Promise<void>;
  unloadCue(id: WaveCoreCueId): Promise<void>;
  playCue(id: WaveCoreCueId): Promise<void>;
  stopCue(id: WaveCoreCueId): Promise<void>;
  setCueGain(id: WaveCoreCueId, gain: number): Promise<void>;
  fadeCue(id: WaveCoreCueId, from: number, to: number, durationMs: number): Promise<void>;
  setCueLooping(id: WaveCoreCueId, looping: boolean): Promise<void>;
  setMasterGain(gain: number): Promise<void>;
  getCueStatus(id: WaveCoreCueId): Promise<WaveCoreCueStatus>;
}

declare global {
  interface Window {
    wavecore?: WaveCoreBridge;
  }
}

export function getWaveCoreBridge(): WaveCoreBridge | null {
  if (typeof window === 'undefined') return null;
  return window.wavecore ?? null;
}

export function isNativeWaveCoreAvailable(): boolean {
  return getWaveCoreBridge() !== null;
}
