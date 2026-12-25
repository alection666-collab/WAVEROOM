/**
 * Narrow, typed API exposed by the WAVEROOM desktop preload.
 * The browser/PWA build intentionally has no native process bridge.
 */
export interface WaveCorePickedFile { filePath: string; name: string; size: number; }
export interface WaveCoreFolderScan {
  folderPath: string;
  files: WaveCorePickedFile[];
  truncated: boolean;
}
export interface WaveCoreStatus {
  ready: boolean;
  backend: 'WASAPI' | 'ASIO' | 'unknown';
  playbackDeviceName?: string;
  sampleRate?: number;
  channels?: number;
  error?: string;
}
export interface WaveCoreCueStatus {
  id: string; playing: boolean; gain: number; positionSeconds: number; durationSeconds: number;
}
export interface WaveCoreBridge {
  getStatus(): Promise<WaveCoreStatus>;
  pickAudioFiles(): Promise<WaveCorePickedFile[]>;
  getLocalLibraryFolder(): Promise<string>;
  pickLocalLibraryFolder(): Promise<WaveCoreFolderScan | null>;
  scanLocalLibraryFolder(folderPath: string): Promise<WaveCoreFolderScan>;
  loadCue(id: string, filePath: string, streamFromDisk?: boolean): Promise<void>;
  unloadCue(id: string): Promise<void>;
  playCue(id: string): Promise<void>;
  pauseCue(id: string): Promise<void>;
  stopCue(id: string): Promise<void>;
  seekCue(id: string, positionSeconds: number): Promise<void>;
  setCueGain(id: string, gain: number): Promise<void>;
  fadeCue(id: string, from: number, to: number, durationMs: number, startIfStopped?: boolean): Promise<void>;
  setCueLooping(id: string, looping: boolean): Promise<void>;
  setMasterGain(gain: number): Promise<void>;
  getCueStatus(id: string): Promise<WaveCoreCueStatus>;
  stopAll(): Promise<void>;
}
declare global { interface Window { wavecore?: WaveCoreBridge; } }
export function getWaveCoreBridge(): WaveCoreBridge | null {
  if (typeof window === 'undefined') return null;
  return window.wavecore ?? null;
}
export function isNativeWaveCoreAvailable(): boolean { return getWaveCoreBridge() !== null; }
