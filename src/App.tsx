/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from "react";
import { 
  Disc, 
  Sliders, 
  Volume2, 
  Play, 
  Pause, 
  RotateCcw, 
  HelpCircle, 
  Sparkles, 
  Download, 
  Keyboard, 
  History, 
  Music,
  Radio,
  Clock,
  Settings,
  Monitor,
  HelpCircle as ShieldAlert
} from "lucide-react";
import { Track, DeckState, MixHistoryItem, EqPreset, FACTORY_PRESETS } from "./types";
import Deck from "./components/Deck";
import Mixer from "./components/Mixer";
import Library from "./components/Library";
import AiAssistant from "./components/AiAssistant";
import { audioEngine } from "./utils/audioEngine";
import SatelliteDeckView from "./components/SatelliteDeckView";

// Initial Deck States
const initialDeckState = (id: 'A' | 'B', defaultBpm: number): DeckState => ({
  id,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  bpm: defaultBpm,
  originalBpm: defaultBpm,
  pitch: 1.0,
  volume: 0.8,
  track: null,
  isSynced: false,
  cuePosition: null
});

export default function App() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [deckA, setDeckA] = useState<DeckState>(initialDeckState('A', 125));
  const [deckB, setDeckB] = useState<DeckState>(initialDeckState('B', 132));
  
  // Mixer Levels Global Context State
  const [crossfader, setCrossfader] = useState<number>(0); // range [-1, 1]
  const [volumeA, setVolumeA] = useState<number>(0.8);
  const [volumeB, setVolumeB] = useState<number>(0.8);
  const [trimA, setTrimA] = useState<number>(1.0);
  const [trimB, setTrimB] = useState<number>(1.0);

  const [eqA, setEqA] = useState({ low: 0, mid: 0, high: 0 });
  const [eqB, setEqB] = useState({ low: 0, mid: 0, high: 0 });

  // Header Quick EQ Presets state
  const [activeEqTarget, setActiveEqTarget] = useState<'AMBOS' | 'A' | 'B'>('AMBOS');
  const [activeEqPresetId, setActiveEqPresetId] = useState<string>("flat");
  const [headerCustomPresets, setHeaderCustomPresets] = useState<EqPreset[]>([]);

  useEffect(() => {
    const loadCustomPresets = () => {
      try {
        const saved = localStorage.getItem("rekordbox_eq_presets");
        if (saved) {
          setHeaderCustomPresets(JSON.parse(saved));
        }
      } catch (e) {
        console.error("Failed to parse custom eq presets:", e);
      }
    };
    loadCustomPresets();
    window.addEventListener("storage", loadCustomPresets);
    return () => window.removeEventListener("storage", loadCustomPresets);
  }, []);

  const handleApplyEqPreset = (preset: EqPreset, target: 'AMBOS' | 'A' | 'B' = activeEqTarget) => {
    setActiveEqPresetId(preset.id);

    if (target === 'A' || target === 'AMBOS') {
      audioEngine.setEq('A', 'low', preset.low);
      audioEngine.setEq('A', 'mid', preset.mid);
      audioEngine.setEq('A', 'high', preset.high);
      setEqA({ low: preset.low, mid: preset.mid, high: preset.high });
    }

    if (target === 'B' || target === 'AMBOS') {
      audioEngine.setEq('B', 'low', preset.low);
      audioEngine.setEq('B', 'mid', preset.mid);
      audioEngine.setEq('B', 'high', preset.high);
      setEqB({ low: preset.low, mid: preset.mid, high: preset.high });
    }
  };

  // Master Clock Sync State
  const [masterDeckId, setMasterDeckId] = useState<'A' | 'B' | null>(null);

  // Multi-Monitor Modal State
  const [showMultiMonitorModal, setShowMultiMonitorModal] = useState(false);

  // Recorder states
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingBlobUrl, setRecordingBlobUrl] = useState<string | null>(null);
  const [mixHistory, setMixHistory] = useState<MixHistoryItem[]>([]);

  // Auto Mix tracking
  const [isAutoMixing, setIsAutoMixing] = useState(false);
  const [autoMixDuration, setAutoMixDuration] = useState<number>(4); // Default 4 seconds for a tighter transition
  const [autoMixThreshold, setAutoMixThreshold] = useState<number>(6); // Default 6 seconds threshold
  const autoMixIntervalRef = useRef<number | null>(null);

  const autoMixDurationRef = useRef(autoMixDuration);
  const autoMixThresholdRef = useRef(autoMixThreshold);
  useEffect(() => { autoMixDurationRef.current = autoMixDuration; }, [autoMixDuration]);
  useEffect(() => { autoMixThresholdRef.current = autoMixThreshold; }, [autoMixThreshold]);

  // Digital clock
  const [timeString, setTimeString] = useState<string>("");

  useEffect(() => {
    // Local clock ticking
    const interval = setInterval(() => {
      const now = new Date();
      setTimeString(now.toLocaleTimeString("pt-BR", { hour12: false }));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Update recording timer
  useEffect(() => {
    let interval: number | null = null;
    if (isRecording) {
      interval = window.setInterval(() => {
        setRecordingSeconds(sec => sec + 1);
      }, 1000);
    } else {
      setRecordingSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecording]);

  // Global Audio Initialization Gesture Safeguard
  const handleInteractionWake = () => {
    try {
      audioEngine.init();
    } catch (e) {
      console.error("Context start failed", e);
    }
  };

  // Keyboard Shortcuts DJ Listener
  useEffect(() => {
    const handleShortcuts = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT' || activeEl.tagName === 'TEXTAREA')) {
        return; // ignore when typing
      }

      switch (e.key.toLowerCase()) {
        // Spacebar acts as play/pause for active deck
        case " ":
          e.preventDefault();
          if (deckA.track && !deckB.track) {
            triggerPlayToggle('A');
          } else if (deckB.track && !deckA.track) {
            triggerPlayToggle('B');
          }
          break;
        // Deck A keys
        case "q":
          if (deckA.track) triggerPlayToggle('A');
          break;
        case "w":
          if (deckA.track) {
            const cueTarget = deckA.cuePosition !== null ? deckA.cuePosition : 0;
            audioEngine.seek('A', cueTarget);
            setDeckA(prev => ({ ...prev, currentTime: cueTarget }));
          }
          break;
        // Deck B keys
        case "o":
          if (deckB.track) triggerPlayToggle('B');
          break;
        case "p":
          if (deckB.track) {
            const cueTarget = deckB.cuePosition !== null ? deckB.cuePosition : 0;
            audioEngine.seek('B', cueTarget);
            setDeckB(prev => ({ ...prev, currentTime: cueTarget }));
          }
          break;
        // Crossfader controls
        case "arrowleft":
          e.preventDefault();
          setCrossfader(prev => {
            const nextVal = Math.max(-1.0, prev - 0.1);
            audioEngine.setCrossfader(nextVal);
            return nextVal;
          });
          break;
        case "arrowright":
          e.preventDefault();
          setCrossfader(prev => {
            const nextVal = Math.min(1.0, prev + 0.1);
            audioEngine.setCrossfader(nextVal);
            return nextVal;
          });
          break;
      }
    };

    window.addEventListener("keydown", handleShortcuts);
    return () => window.removeEventListener("keydown", handleShortcuts);
  }, [deckA, deckB]);

  const triggerPlayToggle = (deckId: 'A' | 'B') => {
    const activeDeck = deckId === 'A' ? deckA : deckB;
    if (!activeDeck.track) return;

    if (activeDeck.isPlaying) {
      audioEngine.pause(deckId);
      if (deckId === 'A') setDeckA(prev => ({ ...prev, isPlaying: false }));
      else setDeckB(prev => ({ ...prev, isPlaying: false }));
    } else {
      audioEngine.play(deckId, activeDeck.currentTime, () => {
        if (deckId === 'A') setDeckA(prev => ({ ...prev, isPlaying: false, currentTime: prev.duration }));
        else setDeckB(prev => ({ ...prev, isPlaying: false, currentTime: prev.duration }));
      });
      if (deckId === 'A') setDeckA(prev => ({ ...prev, isPlaying: true }));
      else setDeckB(prev => ({ ...prev, isPlaying: true }));
    }
  };

  // --- ACTIONS ---

  const handleAddTrack = (track: Track) => {
    setTracks(prev => {
      // Avoid duplicate keys
      if (prev.find(t => t.id === track.id)) return prev;
      return [...prev, track];
    });
  };

  const handleDeleteTrack = (id: string) => {
    setTracks(prev => prev.filter(t => t.id !== id));
    // Clear cue state from decks if that track was deleted
    if (deckA.track?.id === id) setDeckA(initialDeckState('A', 125));
    if (deckB.track?.id === id) setDeckB(initialDeckState('B', 132));
  };

  const handleLoadToDeck = (deckId: 'A' | 'B', track: Track) => {
    handleInteractionWake();
    if (track.buffer) {
      audioEngine.loadTrack(deckId, track.buffer);
    }

    let calculatedPitch = deckId === 'A' ? deckA.pitch : deckB.pitch;
    let calculatedBpm = track.bpm * calculatedPitch;
    let isSynced = false;

    if (masterDeckId) {
      if (masterDeckId === 'A' && deckId === 'B') {
        calculatedBpm = deckA.bpm;
        calculatedPitch = deckA.bpm / track.bpm;
        audioEngine.setPitch('B', calculatedPitch);
        isSynced = true;
      } else if (masterDeckId === 'B' && deckId === 'A') {
        calculatedBpm = deckB.bpm;
        calculatedPitch = deckB.bpm / track.bpm;
        audioEngine.setPitch('A', calculatedPitch);
        isSynced = true;
      }
    }

    const updates = {
      track: track,
      duration: track.duration,
      currentTime: 0,
      originalBpm: track.bpm,
      bpm: calculatedBpm,
      pitch: calculatedPitch,
      isSynced: isSynced,
      cuePosition: 0
    };

    if (deckId === 'A') {
      setDeckA(prev => ({ ...prev, ...updates }));
    } else {
      setDeckB(prev => ({ ...prev, ...updates }));
    }
  };

  const handleDeckUpdate = (id: 'A' | 'B', updates: Partial<DeckState>) => {
    if (id === 'A') {
      setDeckA(prev => ({ ...prev, ...updates }));
    } else {
      setDeckB(prev => ({ ...prev, ...updates }));
    }
  };

  // Ref buffers to allow watchdog timers to reference freshest state without stale closures
  const deckARef = useRef(deckA);
  const deckBRef = useRef(deckB);
  const tracksRef = useRef(tracks);
  const masterDeckIdRef = useRef(masterDeckId);
  const crossfaderRef = useRef(crossfader);
  const volumeARef = useRef(volumeA);
  const volumeBRef = useRef(volumeB);

  useEffect(() => { deckARef.current = deckA; }, [deckA]);
  useEffect(() => { deckBRef.current = deckB; }, [deckB]);
  useEffect(() => { tracksRef.current = tracks; }, [tracks]);
  useEffect(() => { masterDeckIdRef.current = masterDeckId; }, [masterDeckId]);
  useEffect(() => { crossfaderRef.current = crossfader; }, [crossfader]);
  useEffect(() => { volumeARef.current = volumeA; }, [volumeA]);
  useEffect(() => { volumeBRef.current = volumeB; }, [volumeB]);

  // --- SATELLITE EXECUTOR FOR EVENTS ---
  const executeSatelliteAction = (id: 'A' | 'B', action: string, value?: any) => {
    const freshDeck = id === 'A' ? deckARef.current : deckBRef.current;
    const oppositeDeck = id === 'A' ? deckBRef.current : deckARef.current;

    switch (action) {
      case "PLAY_TOGGLE": {
        if (!freshDeck.track) return;
        if (freshDeck.isPlaying) {
          audioEngine.pause(id);
          handleDeckUpdate(id, { isPlaying: false });
        } else {
          audioEngine.play(id, freshDeck.currentTime, () => {
            handleDeckUpdate(id, { isPlaying: false, currentTime: freshDeck.duration });
          });
          handleDeckUpdate(id, { isPlaying: true });
        }
        break;
      }
      case "SEEK": {
        if (!freshDeck.track || freshDeck.duration === 0) return;
        const targetSeconds = value as number;
        audioEngine.seek(id, targetSeconds, () => {
          handleDeckUpdate(id, { isPlaying: false, currentTime: freshDeck.duration });
        });
        handleDeckUpdate(id, { currentTime: targetSeconds });
        break;
      }
      case "CUE": {
        if (!freshDeck.track) return;
        if (freshDeck.isPlaying) {
          audioEngine.pause(id);
          const targetTime = freshDeck.cuePosition !== null ? freshDeck.cuePosition : 0;
          audioEngine.seek(id, targetTime, () => {
            handleDeckUpdate(id, { isPlaying: false, currentTime: freshDeck.duration });
          });
          handleDeckUpdate(id, { isPlaying: false, currentTime: targetTime });
        } else {
          handleDeckUpdate(id, { cuePosition: freshDeck.currentTime });
        }
        break;
      }
      case "CUE_RECALL": {
        const targetTime = freshDeck.cuePosition !== null ? freshDeck.cuePosition : 0;
        audioEngine.seek(id, targetTime, () => {
          handleDeckUpdate(id, { isPlaying: false, currentTime: freshDeck.duration });
        });
        handleDeckUpdate(id, { currentTime: targetTime });
        break;
      }
      case "BPM_SYNC": {
        if (!freshDeck.track || !oppositeDeck.track) return;
        const targetBpm = oppositeDeck.bpm;
        const requiredPitchMultiplier = targetBpm / freshDeck.originalBpm;
        audioEngine.setPitch(id, requiredPitchMultiplier);
        handleDeckUpdate(id, {
          pitch: requiredPitchMultiplier,
          bpm: targetBpm,
          isSynced: true
        });
        break;
      }
      case "PITCH_CHANGE": {
        const pitchVal = value as number;
        audioEngine.setPitch(id, pitchVal);
        handleDeckUpdate(id, {
          pitch: pitchVal,
          bpm: Math.round(freshDeck.originalBpm * pitchVal * 100) / 100,
          isSynced: false
        });
        break;
      }
      case "RESET_PITCH": {
        audioEngine.setPitch(id, 1.0);
        handleDeckUpdate(id, {
          pitch: 1.0,
          bpm: freshDeck.originalBpm,
          isSynced: false
        });
        break;
      }
      case "TOGGLE_MASTER": {
        setMasterDeckId(prev => prev === id ? null : id);
        break;
      }
      default:
        break;
    }
  };

  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  // Initialize BroadcastChannel safely
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    
    try {
      const bc = new BroadcastChannel("rekordbox_sync");
      broadcastChannelRef.current = bc;

      bc.onmessage = (event) => {
        const data = event.data;
        if (!data || !data.type) return;

        if (data.type === "SATELLITE_OPEN") {
          bc.postMessage({
            type: "STATE_UPDATE",
            deckA: deckARef.current,
            deckB: deckBRef.current,
            masterDeckId: masterDeckIdRef.current,
            crossfader: crossfaderRef.current,
            volumeA: volumeARef.current,
            volumeB: volumeBRef.current
          });
        } else if (data.type === "ACTION") {
          const { id, action, value } = data;
          executeSatelliteAction(id, action, value);
        }
      };

      return () => {
        try {
          bc.close();
        } catch (e) {}
      };
    } catch (e) {
      console.warn("BroadcastChannel restricted or not supported", e);
    }
  }, []);

  // Broadcast state changes automatically
  useEffect(() => {
    if (broadcastChannelRef.current) {
      try {
        broadcastChannelRef.current.postMessage({
          type: "STATE_UPDATE",
          deckA,
          deckB,
          masterDeckId,
          crossfader,
          volumeA,
          volumeB
        });
      } catch (e) {}
    }
  }, [deckA, deckB, masterDeckId, crossfader, volumeA, volumeB]);

  // --- MASTER CLOCK BPM SYNC OBSERVER ---
  useEffect(() => {
    if (!masterDeckId) return;

    if (masterDeckId === 'A') {
      // Deck A is Master, Deck B is Follower
      if (deckB.track) {
        const targetBpm = deckA.bpm;
        const requiredPitch = targetBpm / deckB.originalBpm;
        if (Math.abs(deckB.pitch - requiredPitch) > 0.0005 || deckB.bpm !== targetBpm || !deckB.isSynced) {
          audioEngine.setPitch('B', requiredPitch);
          setDeckB(prev => ({
            ...prev,
            pitch: requiredPitch,
            bpm: targetBpm,
            isSynced: true
          }));
        }
      }
    } else {
      // Deck B is Master, Deck A is Follower
      if (deckA.track) {
        const targetBpm = deckB.bpm;
        const requiredPitch = targetBpm / deckA.originalBpm;
        if (Math.abs(deckA.pitch - requiredPitch) > 0.0005 || deckA.bpm !== targetBpm || !deckA.isSynced) {
          audioEngine.setPitch('A', requiredPitch);
          setDeckA(prev => ({
            ...prev,
            pitch: requiredPitch,
            bpm: targetBpm,
            isSynced: true
          }));
        }
      }
    }
  }, [masterDeckId, deckA.bpm, deckA.originalBpm, deckA.track, deckB.bpm, deckB.originalBpm, deckB.track]);

  // --- AUTOMATIC CONTINUOUS REMIX TRANSITIONS ---
  const runAutoMixTransition = (sourceDeckId: 'A' | 'B', targetDeckId: 'A' | 'B') => {
    handleInteractionWake();
    
    const sourceDeckState = sourceDeckId === 'A' ? deckARef.current : deckBRef.current;
    const targetDeckState = targetDeckId === 'A' ? deckARef.current : deckBRef.current;

    if (!sourceDeckState.track || !targetDeckState.track) return;

    // 1. MATCH BPMS (Syncing pitch of both tracks precisely)
    const runningBpm = sourceDeckState.bpm;
    const targetOriginalBpm = targetDeckState.originalBpm;
    const matchedPitch = runningBpm / targetOriginalBpm;

    audioEngine.setPitch(targetDeckId, matchedPitch);
    if (targetDeckId === 'A') {
      setDeckA(prev => ({ ...prev, pitch: matchedPitch, bpm: runningBpm, isSynced: true }));
    } else {
      setDeckB(prev => ({ ...prev, pitch: matchedPitch, bpm: runningBpm, isSynced: true }));
    }

    // 2. PLAY NEXT TRACK IMMEDIATELY (Ready for the crossfade)
    audioEngine.play(targetDeckId, 0, () => {
      if (targetDeckId === 'A') {
        setDeckA(prev => ({ ...prev, isPlaying: false, currentTime: prev.duration }));
      } else {
        setDeckB(prev => ({ ...prev, isPlaying: false, currentTime: prev.duration }));
      }
    });

    if (targetDeckId === 'A') {
      setDeckA(prev => ({ ...prev, isPlaying: true, currentTime: 0 }));
    } else {
      setDeckB(prev => ({ ...prev, isPlaying: true, currentTime: 0 }));
    }

    // 3. FADE OVER DYNAMIC TIMEFRAME & SMOOTH EQUALIZATION (Cut clashing bass)
    if (autoMixIntervalRef.current) {
      clearInterval(autoMixIntervalRef.current);
    }

    const durationSeconds = autoMixDurationRef.current;
    const stepDurationMs = 50; // Faster 50ms updates for fluid crossfader curve
    const steps = Math.max(10, Math.floor((durationSeconds * 1000) / stepDurationMs));
    let currentStep = 0;

    const startCrossfader = sourceDeckId === 'A' ? -1.0 : 1.0;
    const endCrossfader = sourceDeckId === 'A' ? 1.0 : -1.0;
    const crossfaderSpan = endCrossfader - startCrossfader;

    autoMixIntervalRef.current = window.setInterval(() => {
      currentStep++;
      const progress = currentStep / steps; // 0.0 to 1.0

      // A. Slide Crossfader
      const nextCrossfaderVal = startCrossfader + (crossfaderSpan * progress);
      audioEngine.setCrossfader(nextCrossfaderVal);
      setCrossfader(nextCrossfaderVal);

      // B. Blended EQ transitions
      if (progress < 0.5) {
        // Drop outgoing lows and highs
        const outgoingDecibelCut = Math.round(-26 * (progress * 2));
        audioEngine.setEq(sourceDeckId, 'low', outgoingDecibelCut);
        audioEngine.setEq(sourceDeckId, 'high', Math.round(-12 * progress));
        audioEngine.setEq(targetDeckId, 'low', -18); // incoming thin start
      } else {
        // Pull down mids on old track, restore bass on new track
        const transitionShift = (progress - 0.5) * 2;
        audioEngine.setEq(sourceDeckId, 'low', -26);
        audioEngine.setEq(sourceDeckId, 'mid', Math.round(-20 * transitionShift));
        
        audioEngine.setEq(targetDeckId, 'low', Math.round(-18 + (18 * transitionShift))); // full bass restore
        audioEngine.setEq(targetDeckId, 'high', 0);
      }

      // Synchronize transient visual state in React
      if (sourceDeckId === 'A') {
        setEqA({ 
          low: progress < 0.5 ? Math.round(-26 * (progress * 2)) : -26, 
          mid: progress < 0.5 ? 0 : Math.round(-20 * ((progress - 0.5) * 2)), 
          high: Math.round(-12 * progress) 
        });
        setEqB({ 
          low: progress < 0.5 ? -18 : Math.round(-18 + (18 * ((progress - 0.5) * 2))), 
          mid: 0, 
          high: 0 
        });
      } else {
        setEqB({ 
          low: progress < 0.5 ? Math.round(-26 * (progress * 2)) : -26, 
          mid: progress < 0.5 ? 0 : Math.round(-20 * ((progress - 0.5) * 2)), 
          high: Math.round(-12 * progress) 
        });
        setEqA({ 
          low: progress < 0.5 ? -18 : Math.round(-18 + (18 * ((progress - 0.5) * 2))), 
          mid: 0, 
          high: 0 
        });
      }

      if (currentStep >= steps) {
        if (autoMixIntervalRef.current) clearInterval(autoMixIntervalRef.current);

        // Turn off outgoing deck and clean its channel strips
        audioEngine.stop(sourceDeckId);
        audioEngine.setEq(sourceDeckId, 'low', 0);
        audioEngine.setEq(sourceDeckId, 'mid', 0);
        audioEngine.setEq(sourceDeckId, 'high', 0);
        audioEngine.setCrossfader(endCrossfader);

        if (sourceDeckId === 'A') {
          setDeckA(prev => ({ ...prev, isPlaying: false, currentTime: 0, isSynced: false }));
          setEqA({ low: 0, mid: 0, high: 0 });
        } else {
          setDeckB(prev => ({ ...prev, isPlaying: false, currentTime: 0, isSynced: false }));
          setEqB({ low: 0, mid: 0, high: 0 });
        }

        if (targetDeckId === 'A') {
          setDeckA(prev => ({ ...prev, isPlaying: true, isSynced: true }));
          setEqA({ low: 0, mid: 0, high: 0 });
          setMasterDeckId(prev => prev ? 'A' : null);
        } else {
          setDeckB(prev => ({ ...prev, isPlaying: true, isSynced: true }));
          setEqB({ low: 0, mid: 0, high: 0 });
          setMasterDeckId(prev => prev ? 'B' : null);
        }

        // --- INTELLIGENT AUTO-LOAD NEXT PLAYLIST TRACK ---
        // Find next track not loaded on the now-active target deck
        const activeTrackId = targetDeckState.track?.id || "";
        const nextTrack = tracksRef.current.find(tItem => 
          tItem.id !== activeTrackId && 
          tItem.id !== sourceDeckState.track?.id
        );

        if (nextTrack && nextTrack.buffer) {
          console.log(`[AutoMix] Automatically loading next playlist track onto idle Deck ${sourceDeckId}:`, nextTrack.name);
          audioEngine.loadTrack(sourceDeckId, nextTrack.buffer);
          const updates = {
            track: nextTrack,
            duration: nextTrack.duration,
            currentTime: 0,
            originalBpm: nextTrack.bpm,
            bpm: nextTrack.bpm * (sourceDeckId === 'A' ? deckA.pitch : deckB.pitch),
            cuePosition: 0,
            isPlaying: false
          };
          if (sourceDeckId === 'A') {
            setDeckA(prev => ({ ...prev, ...updates }));
          } else {
            setDeckB(prev => ({ ...prev, ...updates }));
          }
        }

        // Add to history list
        const item: MixHistoryItem = {
          id: `mix-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString("pt-BR"),
          trackA: sourceDeckState.track?.name || "Desconhecido",
          trackB: targetDeckState.track?.name || "Desconhecido",
          duration: `${sourceDeckState.track?.bpm} -> ${targetDeckState.track?.bpm} BPM (${autoMixDurationRef.current}s)`
        };
        setMixHistory(prev => [item, ...prev]);
        console.log("[AutoMix] Transition complete, decks ready.");
      }
    }, stepDurationMs);
  };

  // Toggles continuous automix mode
  const handleAutoMix = () => {
    handleInteractionWake();

    if (isAutoMixing) {
      setIsAutoMixing(false);
      if (autoMixIntervalRef.current) {
        clearInterval(autoMixIntervalRef.current);
      }
      return;
    }

    setIsAutoMixing(true);

    // If both loaded, match BPMs immediately
    if (deckA.track && deckB.track) {
      const activeId = deckB.isPlaying ? 'B' : 'A';
      const idleId = activeId === 'A' ? 'B' : 'A';
      const activeBpm = activeId === 'A' ? deckA.bpm : deckB.bpm;
      const idleOriginalBpm = idleId === 'A' ? deckA.originalBpm : deckB.originalBpm;
      const matchedPitchVal = activeBpm / idleOriginalBpm;

      audioEngine.setPitch(idleId, matchedPitchVal);
      if (idleId === 'A') {
        setDeckA(prev => ({ ...prev, pitch: matchedPitchVal, bpm: activeBpm, isSynced: true }));
      } else {
        setDeckB(prev => ({ ...prev, pitch: matchedPitchVal, bpm: activeBpm, isSynced: true }));
      }
    }

    // Begin playing first deck if silent
    if (!deckA.isPlaying && !deckB.isPlaying) {
      if (deckA.track) {
        triggerPlayToggle('A');
      } else if (deckB.track) {
        triggerPlayToggle('B');
      }
    }
  };

  // Endless Sentinel Gapless Auto-remixer loop
  useEffect(() => {
    if (!isAutoMixing) return;

    const interval = setInterval(() => {
      const dA = deckARef.current;
      const dB = deckBRef.current;

      // Start playing if nothing is playing
      if (!dA.isPlaying && !dB.isPlaying) {
        if (dA.track) {
          triggerPlayToggle('A');
        } else if (dB.track) {
          triggerPlayToggle('B');
        }
        return;
      }

      // If Deck A is playing and reaching its final threshold seconds
      if (dA.isPlaying && dA.track && dA.duration > 15) {
        const remainingTime = dA.duration - dA.currentTime;
        if (remainingTime <= autoMixThresholdRef.current && dB.track && !dB.isPlaying) {
          console.log("[Watchdog] Ending Deck A, triggering crossfade to Deck B");
          runAutoMixTransition('A', 'B');
        }
      }

      // If Deck B is playing and reaching its final threshold seconds
      if (dB.isPlaying && dB.track && dB.duration > 15) {
        const remainingTime = dB.duration - dB.currentTime;
        if (remainingTime <= autoMixThresholdRef.current && dA.track && !dA.isPlaying) {
          console.log("[Watchdog] Ending Deck B, triggering crossfade to Deck A");
          runAutoMixTransition('B', 'A');
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isAutoMixing]);

  // --- RECORDING SESSION MANAGER ---

  const handleStartRecording = () => {
    handleInteractionWake();
    try {
      audioEngine.startRecording();
      setIsRecording(true);
      setRecordingBlobUrl(null);
    } catch (e) {
      console.error(e);
      alert("Falha ao inicializar o gravador.");
    }
  };

  const handleStopRecording = async () => {
    try {
      const audioBlob = await audioEngine.stopRecording();
      const localUrl = URL.createObjectURL(audioBlob);
      setRecordingBlobUrl(localUrl);
      setIsRecording(false);
    } catch (e) {
      console.error(e);
      alert("Nenhum dado gravado.");
      setIsRecording(false);
    }
  };

  const getFormatRecordTimer = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  // Check URL parameters for Multi-Monitor display routing
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const urlView = params.get("view");

  if (urlView === "deckA") {
    return <SatelliteDeckView side="A" />;
  }
  if (urlView === "deckB") {
    return <SatelliteDeckView side="B" />;
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#e0e0e0] flex flex-col font-sans relative antialiased leading-relaxed" onClick={handleInteractionWake}>
      
      {/* PROFESSIONAL Pioneer DJ HEADER / APP BAR */}
      <header className="bg-[#111] border-b border-[#222] px-6 py-2.5 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xl relative z-10">
        {/* Brand visual alignment */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="relative flex items-center justify-center h-8 w-8 bg-cyan-950/80 rounded border border-[#00d4ff] shadow-lg shadow-cyan-500/20">
              <Disc className="w-4 h-4 text-[#00d4ff] rotate-animation" />
              <div className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-red-500 animate-ping" />
            </div>
            <div>
              <h1 className="text-sm font-sans font-black tracking-widest text-zinc-100 flex items-center gap-1.5 leading-none uppercase">
                REKORDBOX <span className="text-[#00d4ff] font-light">MIXER</span>
              </h1>
              <p className="text-[9px] font-mono text-zinc-500 tracking-wider mt-0.5 uppercase">PIONEER DJ CONTROL CONSOLE v2.6</p>
            </div>
          </div>

          {/* Simulate upper menu choices from Professional Polish design */}
          <div className="hidden lg:flex items-center gap-4 text-[10px] uppercase font-bold text-zinc-500 border-l border-[#222] pl-6">
            <span className="hover:text-white cursor-pointer transition">File</span>
            <span className="hover:text-white cursor-pointer transition">Edit</span>
            <span className="hover:text-white cursor-pointer transition">View</span>
            <span className="text-[#00d4ff] font-extrabold cursor-pointer transition">Auto Mix</span>
          </div>
        </div>

        {/* LED Master Clock / Status banner */}
        <div className="flex items-center gap-4 flex-wrap">
          
          {/* CPU / Latency Metrics simulation */}
          <div className="hidden sm:flex items-center gap-3 text-[10px] font-mono text-[#00d4ff] bg-zinc-900/60 border border-[#222] px-2.5 py-1 rounded">
            <span>CPU: 12%</span>
            <span className="text-zinc-600">|</span>
            <span>BUFFER: 5ms</span>
          </div>

          {/* MULTI-MONITOR TRIGGER BUTTON */}
          <button
            id="btn-multi-monitor"
            onClick={() => setShowMultiMonitorModal(true)}
            className="flex items-center gap-1.5 bg-[#00d4ff]/15 hover:bg-[#00d4ff]/25 text-[#00d4ff] border border-[#00d4ff]/35 hover:border-[#00d4ff]/60 px-3 py-1 rounded text-[10px] uppercase font-bold tracking-wider font-mono transition cursor-pointer"
            title="Separar Decks em Múltiplos Monitores (Monitor 1 & 2)"
          >
            <Monitor className="w-3.5 h-3.5 text-[#00d4ff]" />
            Multi-Telas (Dual PC)
          </button>

          {/* QUICK ACCESS EQ PRESETS HEADER BAR */}
          <div id="quick-eq-header-presets" className="flex items-center gap-1.5 bg-[#0a0a0a] border border-[#222] p-1 rounded-md shadow-inner">
            <div className="flex items-center gap-1 px-1 text-[9px] font-mono text-zinc-400 font-bold uppercase tracking-wider">
              <Sliders className="w-3 h-3 text-[#00d4ff]" />
              <span className="hidden sm:inline">EQ:</span>
            </div>

            {/* Target Deck selector toggle (AMBOS, A, B) */}
            <div className="flex bg-[#141414] rounded p-0.5 border border-[#222]">
              {(['AMBOS', 'A', 'B'] as const).map(target => (
                <button
                  key={target}
                  id={`btn-quick-eq-target-${target.toLowerCase()}`}
                  onClick={() => setActiveEqTarget(target)}
                  className={`px-1.5 py-0.5 text-[8px] font-mono font-bold rounded uppercase transition cursor-pointer ${
                    activeEqTarget === target
                      ? "bg-[#00d4ff] text-black shadow-sm"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                  title={`Aplicar presets de EQ em ${target === 'AMBOS' ? 'Ambos os Decks' : `Deck ${target}`}`}
                >
                  {target}
                </button>
              ))}
            </div>

            {/* Direct One-Click Preset Buttons */}
            <div className="flex items-center gap-1 flex-wrap">
              {FACTORY_PRESETS.slice(0, 3).map(preset => {
                const isActive = activeEqPresetId === preset.id;
                const displayName = preset.id === 'flat' ? 'Full Range' : preset.name.split('/')[0].trim();
                return (
                  <button
                    key={preset.id}
                    id={`btn-quick-eq-${preset.id}`}
                    onClick={() => handleApplyEqPreset(preset)}
                    className={`px-2 py-0.5 text-[9px] font-mono font-bold rounded uppercase border transition cursor-pointer flex items-center gap-1 ${
                      isActive
                        ? "bg-[#00d4ff]/20 text-[#00d4ff] border-[#00d4ff] shadow-sm shadow-[#00d4ff]/20"
                        : "bg-[#111] hover:bg-[#1a1a1a] text-zinc-300 border-[#2a2a2a] hover:border-[#333]"
                    }`}
                    title={`Aplicar ${preset.name} (${preset.low}dB / ${preset.mid}dB / ${preset.high}dB)`}
                  >
                    {displayName}
                  </button>
                );
              })}

              {/* Quick Select dropdown for additional factory & user-saved custom presets */}
              <select
                id="select-quick-eq-more"
                value={FACTORY_PRESETS.some(p => p.id === activeEqPresetId) || headerCustomPresets.some(p => p.id === activeEqPresetId) ? activeEqPresetId : ""}
                onChange={(e) => {
                  const allPresets = [...FACTORY_PRESETS, ...headerCustomPresets];
                  const found = allPresets.find(p => p.id === e.target.value);
                  if (found) handleApplyEqPreset(found);
                }}
                className="bg-[#111] hover:bg-[#1a1a1a] text-zinc-300 border border-[#2a2a2a] text-[9px] font-mono font-bold rounded px-1.5 py-0.5 outline-none cursor-pointer uppercase"
                title="Mais Presets de EQ (Inclui criados/salvos)"
              >
                <option value="" disabled>+ Presets</option>
                <optgroup label="Fábrica">
                  {FACTORY_PRESETS.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
                {headerCustomPresets.length > 0 && (
                  <optgroup label="Criados pelo Usuário">
                    {headerCustomPresets.map(p => (
                      <option key={p.id} value={p.id}>
                        ⭐ {p.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {/* DIGITAL SYS CLOCK */}
          <div className="bg-[#0c0c0c] border border-[#222] px-3 py-1 rounded flex items-center gap-2">
            <Clock className="w-3 h-3 text-[#00d4ff]" />
            <span className="text-xs font-mono font-bold text-[#00d4ff] tracking-wider">
              {timeString || "00:00:00"}
            </span>
          </div>

          {/* ACTIVE MIX SESSION RECORDER */}
          <div className="bg-[#0c0c0c] border border-[#222] px-3 py-1 rounded flex items-center gap-3">
            {isRecording ? (
              <div className="flex items-center gap-2 animate-pulse">
                <div className="h-2 w-2 rounded-full bg-red-500 shadow shadow-red-500" />
                <span className="text-[10px] font-mono text-red-400 font-bold uppercase">GRAVANDO {getFormatRecordTimer(recordingSeconds)}</span>
              </div>
            ) : (
              <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-wide"> GRAVAÇÃO DE SET</span>
            )}
            
            <div className="flex items-center gap-1.5">
              {!isRecording ? (
                <button
                  id="btn-rec-start"
                  onClick={handleStartRecording}
                  className="px-2 py-0.5 bg-red-950/80 hover:bg-red-900 text-red-400 border border-red-850 text-[9px] font-mono font-bold rounded uppercase tracking-wider transition"
                >
                  REC
                </button>
              ) : (
                <button
                  id="btn-rec-stop"
                  onClick={handleStopRecording}
                  className="px-2 py-0.5 bg-zinc-805 hover:bg-zinc-700 text-zinc-100 border border-zinc-650 text-[9px] font-mono font-bold rounded uppercase tracking-wider transition"
                >
                  SALVAR
                </button>
              )}

              {recordingBlobUrl && (
                <a
                  id="btn-rec-download"
                  href={recordingBlobUrl}
                  download="setlist-dj-mix.webm"
                  className="p-1 bg-cyan-950 hover:bg-cyan-900 text-cyan-400 border border-cyan-800/80 rounded transition"
                  title="Baixar Set Gravado"
                >
                  <Download className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

        </div>
      </header>

      {/* DETAILED KEYBOARD SHORTCUTS DRAWER */}
      <div className="bg-[#0c0c0c]/80 border-b border-[#222] py-1.5 px-6 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
        <div className="flex items-center gap-2">
          <Keyboard className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span className="font-mono text-[9px] uppercase tracking-wide">Atalhos Físicos:</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[9px]">
          <span><kbd className="bg-zinc-900 text-zinc-350 px-1 py-0.2 rounded border border-zinc-800">Q</kbd> PLAY/PAUSE DECK A</span>
          <span><kbd className="bg-zinc-900 text-zinc-350 px-1 py-0.2 rounded border border-zinc-800">W</kbd> RETORNO CUE DECK A</span>
          <span><kbd className="bg-zinc-900 text-zinc-350 px-1 py-0.2 rounded border border-zinc-800">O</kbd> PLAY/PAUSE DECK B</span>
          <span><kbd className="bg-zinc-900 text-zinc-350 px-1 py-0.2 rounded border border-zinc-800">P</kbd> RETORNO CUE DECK B</span>
          <span><kbd className="bg-zinc-900 text-zinc-350 px-1.5 py-0.2 rounded border border-zinc-800">← →</kbd> AJUSTE CROSSFADER</span>
        </div>
      </div>

      {/* CORE DECKS & MIXER INTERACTIVE STAGE */}
      <main className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch max-w-7xl mx-auto w-full">
        
        {/* DECK A LAYER */}
        <div className="lg:col-span-4 h-full">
          <Deck
            id="A"
            deckState={deckA}
            onUpdateState={handleDeckUpdate}
            oppositeDeck={deckB}
            masterDeckId={masterDeckId}
            onToggleMasterDeck={(deckId) => setMasterDeckId(prev => prev === deckId ? null : deckId)}
          />
        </div>

        {/* CENTRAL HARDWARE MIXER CHANNEL STRIP */}
        <div className="lg:col-span-4 h-full">
          <Mixer
            onAutoMixTrigger={handleAutoMix}
            isAutoMixing={isAutoMixing}
            crossfader={crossfader}
            onCrossfaderChange={setCrossfader}
            volumeA={volumeA}
            volumeB={volumeB}
            onVolumeChange={(deck, val) => deck === 'A' ? setVolumeA(val) : setVolumeB(val)}
            eqFiltersA={eqA}
            eqFiltersB={eqB}
            onEqChange={(deck, band, val) => {
              if (deck === 'A') setEqA(prev => ({ ...prev, [band]: val }));
              else setEqB(prev => ({ ...prev, [band]: val }));
            }}
            onTrimChange={(deck, val) => deck === 'A' ? setTrimA(val) : setTrimB(val)}
            trimA={trimA}
            trimB={trimB}
            hasTrackA={deckA.track !== null}
            hasTrackB={deckB.track !== null}
            autoMixDuration={autoMixDuration}
            onAutoMixDurationChange={setAutoMixDuration}
            autoMixThreshold={autoMixThreshold}
            onAutoMixThresholdChange={setAutoMixThreshold}
          />
        </div>

        {/* DECK B LAYER */}
        <div className="lg:col-span-4 h-full">
          <Deck
            id="B"
            deckState={deckB}
            onUpdateState={handleDeckUpdate}
            oppositeDeck={deckA}
            masterDeckId={masterDeckId}
            onToggleMasterDeck={(deckId) => setMasterDeckId(prev => prev === deckId ? null : deckId)}
          />
        </div>

        {/* BOTTOM SECTION: FILE BROWSER LIBRARY & GEMINI INTEGRATION */}
        <div className="lg:col-span-7 h-full">
          <Library
            tracks={tracks}
            onAddTrack={handleAddTrack}
            onDeleteTrack={handleDeleteTrack}
            onLoadToDeck={handleLoadToDeck}
            currentDeckA={deckA.track}
            currentDeckB={deckB.track}
          />
        </div>

        {/* GEMINI COMPANION INTELLIGENT SIDEBAR */}
        <div className="lg:col-span-5 h-full flex flex-col">
          <AiAssistant
            tracks={tracks}
            currentDeckA={deckA.track}
            currentDeckB={deckB.track}
          />
          
          {/* SESSIONS HISTORY TAPE TRACKS */}
          <div className="bg-[#111] border border-[#222] rounded-lg p-4 mt-4 select-none">
            <h3 className="text-xs font-mono font-bold text-zinc-400 tracking-wider uppercase mb-2.5 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-zinc-400" />
              REGISTRO DE TRANSIÇÕES (HISTÓRICO)
            </h3>
            
            <div className="overflow-y-auto max-h-[85px] text-[10px] text-zinc-500 font-mono space-y-1.5 divide-y divide-zinc-900">
              {mixHistory.length === 0 ? (
                <div className="text-center py-2 italic text-zinc-650">Nenhuma transição registrada nesta sessão.</div>
              ) : (
                mixHistory.map((item) => (
                  <div key={item.id} className="pt-1.5 flex justify-between items-center gap-3">
                    <span className="truncate text-zinc-300">{item.trackA} ➔ {item.trackB}</span>
                    <span className="text-zinc-500">{item.duration} @ {item.timestamp}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

      </main>

      {/* Bottom Status Bar from Polish design */}
      <footer className="h-7 bg-[#00d4ff] text-black flex items-center px-6 justify-between text-[10px] font-bold uppercase tracking-wider relative z-10 shadow-lg">
        <div className="flex gap-6">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-black animate-pulse"></span>
            RECORDING: {isRecording ? "ON" : "OFF"}
          </span>
          <span className="hidden sm:inline">MASTER VOLUME: -3.2 DB</span>
        </div>
        <div className="flex gap-6">
          <span>AUTO MIX: {isAutoMixing ? "ACTIVE" : "READY"}</span>
          <span className="hidden sm:inline">BEAT MATCHING: HIGH ACCURACY</span>
        </div>
      </footer>

      {/* MULTI-MONITOR MODAL CONTROL PANEL */}
      {showMultiMonitorModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in" onClick={() => setShowMultiMonitorModal(false)}>
          <div 
            className="bg-[#0c0c0c] border-2 border-[#00d4ff]/40 rounded-xl p-6 max-w-lg w-full shadow-[0_0_50px_rgba(0,212,255,0.25)] relative select-none" 
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#222]/60 pb-4 mb-4">
              <div className="flex items-center gap-2">
                <Monitor className="w-5 h-5 text-[#00d4ff] animate-pulse" />
                <h2 className="text-sm font-sans font-black uppercase tracking-widest text-zinc-100">
                  CONFIGURAÇÃO DUAL-MONITOR (MULTI-TELAS)
                </h2>
              </div>
              <button 
                onClick={() => setShowMultiMonitorModal(false)}
                className="text-zinc-500 hover:text-white cursor-pointer font-bold text-xs uppercase"
              >
                FECHAR ✕
              </button>
            </div>

            {/* Instruction body */}
            <div className="space-y-4 font-sans text-xs text-zinc-300 leading-relaxed mb-6 bg-[#050505] p-5 rounded-lg border border-[#222]">
              <p className="font-extrabold text-[#00d4ff] uppercase tracking-wide">
                Como expandir os decks para dois monitores no seu PC:
              </p>
              <ol className="list-decimal list-inside space-y-3.5 text-zinc-400">
                <li>
                  Clique nos botões de link abaixo para abrir o <strong className="text-white">Deck A</strong> e o <strong className="text-white">Deck B</strong> em janelas separadas.
                </li>
                <li>
                  Arraste a janela do <strong className="text-[#00d4ff]">DECK A</strong> para o seu <strong className="font-bold text-white uppercase text-[10px]">Monitor 1 (Esquerda)</strong>.
                </li>
                <li>
                  Arraste a janela do <strong className="text-[#00d4ff]">DECK B</strong> para o seu <strong className="font-bold text-white uppercase text-[10px]">Monitor 2 (Direita)</strong>.
                </li>
                <li>
                  Aperte a tecla <kbd className="bg-zinc-800 border border-zinc-700 text-white px-2 py-0.5 rounded text-[10px]">F11</kbd> em cada uma das telas para entrar em **Tela Cheia**!
                </li>
              </ol>
              <div className="border-t border-[#1a1a1a] pt-3.5 mt-2.5 text-[10px] text-zinc-500 leading-normal uppercase">
                ⚙️ O Áudio principal e a Biblioteca de músicas ficam nesta aba Controladora central. As telas externas se comunicam perfeitamente sem atraso, sincronizando os pratos rotativos, faders e níveis rítmicos de LEDs!
              </div>
            </div>

            {/* Action buttons */}
            <div className="grid grid-cols-2 gap-4">
              <a
                href={`${window.location.pathname}?view=deckA`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowMultiMonitorModal(false)}
                className="bg-[#111] hover:bg-[#00d4ff]/10 text-[#00d4ff] hover:text-white border border-[#222] hover:border-[#00d4ff] py-3 rounded-lg text-[10px] font-bold font-mono tracking-wider uppercase text-center transition flex flex-col items-center justify-center gap-1.5 shadow-md"
              >
                <span>💻 COPIAR DECK A DETACH</span>
                <span className="text-[8px] font-normal text-zinc-500 uppercase">(ABRIR MONITOR 1)</span>
              </a>

              <a
                href={`${window.location.pathname}?view=deckB`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowMultiMonitorModal(false)}
                className="bg-[#111] hover:bg-[#00d4ff]/10 text-[#00d4ff] hover:text-white border border-[#222] hover:border-[#00d4ff] py-3 rounded-lg text-[10px] font-bold font-mono tracking-wider uppercase text-center transition flex flex-col items-center justify-center gap-1.5 shadow-md"
              >
                <span>💻 COPIAR DECK B DETACH</span>
                <span className="text-[8px] font-normal text-zinc-500 uppercase">(ABRIR MONITOR 2)</span>
              </a>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
