/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Track {
  id: string;
  name: string;
  artist: string;
  album?: string;
  duration: number; // in seconds
  bpm: number;
  genre?: string;
  key?: string;
  audioUrl?: string; // local file url or synthesized loop url
  buffer?: AudioBuffer | null;
  peaks?: number[]; // for static preview rendering
  isDemo?: boolean;
}

export interface DeckState {
  id: 'A' | 'B';
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  bpm: number; // current BPM (original_bpm * pitch_factor)
  originalBpm: number;
  pitch: number; // rate change multiplier e.g. 1.0, where 1.0 is +0%
  volume: number; // channel fader value [0, 1]
  track: Track | null;
  isSynced: boolean;
  cuePosition: number | null; // CUE point in seconds
}

export interface MixHistoryItem {
  id: string;
  timestamp: string;
  trackA: string;
  trackB: string;
  duration: string;
  recordingUrl?: string;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
}

export interface EqPreset {
  id: string;
  name: string;
  low: number;
  mid: number;
  high: number;
  isCustom?: boolean;
}

export const FACTORY_PRESETS: EqPreset[] = [
  { id: "flat", name: "Padrão / Flat", low: 0, mid: 0, high: 0 },
  { id: "bass_cut", name: "Corte de Grave", low: -26, mid: 0, high: 0 },
  { id: "vocal_boost", name: "Vocal Boost", low: -12, mid: 6, high: 3 },
  { id: "punch", name: "Punch / Ritmo", low: 6, mid: -3, high: 5 },
  { id: "lofi", name: "Rádio Lo-Fi", low: -26, mid: 4, high: -10 },
  { id: "mid_scoop", name: "Atenuar Médios", low: 4, mid: -8, high: 4 },
];
