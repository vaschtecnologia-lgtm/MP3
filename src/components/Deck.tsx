/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Disc, 
  HelpCircle,
  Clock, 
  Activity
} from "lucide-react";
import { Track, DeckState } from "../types";
import { audioEngine } from "../utils/audioEngine";

interface DeckProps {
  id: 'A' | 'B';
  deckState: DeckState;
  onUpdateState: (id: 'A' | 'B', updates: Partial<DeckState>) => void;
  oppositeDeck: DeckState;
  masterDeckId: 'A' | 'B' | null;
  onToggleMasterDeck: (id: 'A' | 'B') => void;
  isSatellite?: boolean;
  receivedSpectrum?: number[];
  onSatelliteEvent?: (action: string, value?: any) => void;
}

export default function Deck({
  id,
  deckState,
  onUpdateState,
  oppositeDeck,
  masterDeckId,
  onToggleMasterDeck,
  isSatellite = false,
  receivedSpectrum,
  onSatelliteEvent
}: DeckProps) {
  const [rotation, setRotation] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);
  const spectrumAnimationRef = useRef<number | null>(null);

  const { isPlaying, currentTime, duration, pitch, originalBpm, track, bpm, cuePosition } = deckState;

  // Sync state tracking from global audioEngine (only on main host)
  useEffect(() => {
    if (isSatellite) return;

    let lastTime = performance.now();
    
    const updateTimeTick = () => {
      if (isPlaying) {
        const currentSampleTime = audioEngine.getCurrentTime(id);
        const now = performance.now();
        const delta = (now - lastTime) / 1000;
        lastTime = now;
        
        // Spin the jog wheel based on tempo speed
        setRotation(prev => (prev + delta * 95 * pitch) % 360);
        onUpdateState(id, { currentTime: currentSampleTime });
      } else {
        lastTime = performance.now();
      }
      animationRef.current = requestAnimationFrame(updateTimeTick);
    };

    animationRef.current = requestAnimationFrame(updateTimeTick);
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [isPlaying, pitch, isSatellite]);

  // Satellite Platter rotation spinning
  useEffect(() => {
    if (!isSatellite) return;
    if (!isPlaying) return;

    let lastTime = performance.now();
    let frameId: number | null = null;

    const spinPlatter = () => {
      const now = performance.now();
      const delta = (now - lastTime) / 1000;
      lastTime = now;
      setRotation(prev => (prev + delta * 95 * pitch) % 360);
      frameId = requestAnimationFrame(spinPlatter);
    };

    frameId = requestAnimationFrame(spinPlatter);
    return () => {
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [isPlaying, pitch, isSatellite]);

  // Redraw Waveform Canvas when track is loaded or current time updates
  useEffect(() => {
    drawWaveform();
  }, [track, currentTime, duration]);

  // Real-time audio spectrum visualization loop using AnalyserNode or receivedSpectrum props
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (isSatellite) {
      // SATELLITE DRAWING PATH
      const drawSatelliteSpectrum = () => {
        spectrumAnimationRef.current = requestAnimationFrame(drawSatelliteSpectrum);

        const width = canvas.width;
        const height = canvas.height;

        ctx.fillStyle = "#0a0a0a";
        ctx.fillRect(0, 0, width, height);

        // Gridlines
        ctx.strokeStyle = "rgba(136, 136, 136, 0.05)";
        ctx.lineWidth = 1;
        for (let i = 1; i <= 3; i++) {
          const y = (height / 4) * i;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        for (let i = 1; i < 10; i++) {
          const x = (width / 10) * i;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }

        if (!track) {
          ctx.strokeStyle = "rgba(136, 136, 136, 0.12)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, height - 3);
          ctx.lineTo(width, height - 3);
          ctx.stroke();
          return;
        }

        const dataArray = receivedSpectrum || [];
        const bufferLength = dataArray.length || 64;
        const visualizedBins = Math.floor(bufferLength * 0.85);
        if (visualizedBins === 0) return;
        const barWidth = width / visualizedBins;

        for (let i = 0; i < visualizedBins; i++) {
          const value = dataArray[i] || 0;
          const percent = value / 255;
          const boostedPercent = Math.min(1.0, percent * (1.0 + (visualizedBins - i) / visualizedBins * 0.45));
          const barHeight = Math.max(2, boostedPercent * (height - 6));
          const x = i * barWidth;
          const y = height - barHeight - 2;

          const segments = 12;
          const gap = 1;
          const totalHeight = barHeight;
          const segmentHeight = Math.max(1, (totalHeight - (segments - 1) * gap) / segments);

          for (let s = 0; s < segments; s++) {
            const segY = height - 2 - (s + 1) * (segmentHeight + gap);
            if (segY < y) break;
            
            const segPercent = s / segments;
            if (segPercent > 0.85) {
              ctx.fillStyle = "#ff2a85";
            } else if (segPercent > 0.6) {
              ctx.fillStyle = "#00f5d4";
            } else {
              ctx.fillStyle = "#00d4ff";
            }

            if (typeof ctx.roundRect === "function") {
              ctx.beginPath();
              ctx.roundRect(x + 1.2, segY, barWidth - 2.4, segmentHeight, 0.5);
              ctx.fill();
            } else {
              ctx.fillRect(x + 1.2, segY, barWidth - 2.4, segmentHeight);
            }
          }
        }
      };

      drawSatelliteSpectrum();
      return () => {
        if (spectrumAnimationRef.current) cancelAnimationFrame(spectrumAnimationRef.current);
      };
    }

    // MAIN CONTROLLER DRAWING PATH (Original Analyser Node Logic)
    const analyser = audioEngine.getAnalyser(id);
    if (!analyser) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const drawSpectrum = () => {
      spectrumAnimationRef.current = requestAnimationFrame(drawSpectrum);

      const width = canvas.width;
      const height = canvas.height;

      // Clear background with rich dark gray
      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(0, 0, width, height);

      // Draw horizontal reference decibel lines
      ctx.strokeStyle = "rgba(136, 136, 136, 0.05)";
      ctx.lineWidth = 1;
      const decibelLinesCount = 3;
      for (let i = 1; i <= decibelLinesCount; i++) {
        const y = (height / (decibelLinesCount + 1)) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Draw vertical grid channels
      const gridChannels = 10;
      for (let i = 1; i < gridChannels; i++) {
        const x = (width / gridChannels) * i;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      if (!track) {
        // Draw flat baseline when offline or idle
        ctx.strokeStyle = "rgba(136, 136, 136, 0.12)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, height - 3);
        ctx.lineTo(width, height - 3);
        ctx.stroke();
        return;
      }

      if (isPlaying) {
        analyser.getByteFrequencyData(dataArray);
      } else {
        // Slowly natural decay when track is paused
        for (let i = 0; i < bufferLength; i++) {
          dataArray[i] = Math.max(0, dataArray[i] - 3.5);
        }
      }

      // We only visualize standard active bins (ignoring ultra-high noise frequency brackets)
      const visualizedBins = Math.floor(bufferLength * 0.85); // roughly ~54 active bars
      const barWidth = width / visualizedBins;

      for (let i = 0; i < visualizedBins; i++) {
        const value = dataArray[i];
        const percent = value / 255;
        // Boost low-mids to make visualization more satisfyingly dramatic and responsive
        const boostedPercent = Math.min(1.0, percent * (1.0 + (visualizedBins - i) / visualizedBins * 0.45));
        const barHeight = Math.max(2, boostedPercent * (height - 6));
        const x = i * barWidth;
        const y = height - barHeight - 2;

        // Custom stylized LED physical columns setup
        const segments = 12;
        const gap = 1;
        const totalHeight = barHeight;
        const segmentHeight = Math.max(1, (totalHeight - (segments - 1) * gap) / segments);

        for (let s = 0; s < segments; s++) {
          const segY = height - 2 - (s + 1) * (segmentHeight + gap);
          if (segY < y) break; // End segments beyond peak amplitude
          
          const segPercent = s / segments;
          if (segPercent > 0.85) {
            ctx.fillStyle = "#ff2a85"; // Hot pink clip ceiling
          } else if (segPercent > 0.6) {
            ctx.fillStyle = "#00f5d4"; // Bright neon mint
          } else {
            ctx.fillStyle = "#00d4ff"; // Standard cyber-cyber blue theme
          }

          if (typeof ctx.roundRect === "function") {
            ctx.beginPath();
            ctx.roundRect(x + 1.2, segY, barWidth - 2.4, segmentHeight, 0.5);
            ctx.fill();
          } else {
            ctx.fillRect(x + 1.2, segY, barWidth - 2.4, segmentHeight);
          }
        }
      }
    };

    drawSpectrum();

    return () => {
      if (spectrumAnimationRef.current) {
        cancelAnimationFrame(spectrumAnimationRef.current);
      }
    };
  }, [track, isPlaying, isSatellite, receivedSpectrum]);

  const drawWaveform = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Clear Waveform canvas
    ctx.clearRect(0, 0, width, height);

    // Draw grid background
    ctx.fillStyle = "#151515";
    ctx.fillRect(0, 0, width, height);
    
    // Draw tiny beat gridlines
    ctx.strokeStyle = "rgba(136, 136, 136, 0.12)";
    ctx.lineWidth = 1;
    const gridCols = 16;
    for (let i = 0; i < gridCols; i++) {
      const idxX = (width / gridCols) * i;
      ctx.beginPath();
      ctx.moveTo(idxX, 0);
      ctx.lineTo(idxX, height);
      ctx.stroke();
    }

    if (!track || !track.peaks || track.peaks.length === 0) {
      // Draw empty placeholder text
      ctx.fillStyle = "#666666";
      ctx.font = "10px monospace";
      ctx.textAlign = "center";
      ctx.fillText("NENHUMA MÚSICA CARREGADA", width / 2, height / 2 + 3);
      return;
    }

    const peaks = track.peaks;
    const numBars = peaks.length;
    const barWidth = width / numBars;
    const progressLimit = duration > 0 ? currentTime / duration : 0;

    // Draw static soundwave columns
    for (let i = 0; i < numBars; i++) {
      const peakVal = peaks[i]; // value usually from 0.0 to 1.0
      const barHeight = peakVal * (height * 0.78);
      const startX = i * barWidth;
      const startY = (height - barHeight) / 2;

      // Color mapping: if elapsed path, paint neon blue, else dark zinc
      const isPlayed = (i / numBars) <= progressLimit;
      if (isPlayed) {
        ctx.fillStyle = "#00d4ff"; // neon cyan for both representing the theme color
      } else {
        ctx.fillStyle = "rgba(136, 136, 136, 0.35)";
      }

      ctx.fillRect(startX + 0.5, startY, barWidth - 1, barHeight);
    }

    // Draw CUE point vertical indicator if defined
    if (cuePosition !== null && duration > 0) {
      const cueX = (cuePosition / duration) * width;
      ctx.strokeStyle = "#eab308"; // Amber CUE Indicator
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cueX, 0);
      ctx.lineTo(cueX, height);
      ctx.stroke();
      
      ctx.fillStyle = "#eab308";
      ctx.font = "bold 8px monospace";
      ctx.fillText("CUE", cueX + 3, 10);
    }

    // Draw moving current playhead vertical red bar
    const currentX = progressLimit * width;
    ctx.strokeStyle = "#ef4444"; // Red needle
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(currentX, 0);
    ctx.lineTo(currentX, height);
    ctx.stroke();
  };

  // Waveform Click Seeker mapping
  const handleWaveformSelection = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!track || duration === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const normalizedPercent = clickX / rect.width;
    const targetSeconds = normalizedPercent * duration;

    if (isSatellite && onSatelliteEvent) {
      onSatelliteEvent("SEEK", targetSeconds);
      return;
    }

    audioEngine.seek(id, targetSeconds, () => {
      onUpdateState(id, { isPlaying: false, currentTime: duration });
    });
    onUpdateState(id, { currentTime: targetSeconds });
  };

  const handlePlayToggle = () => {
    if (!track) return;
    
    if (isSatellite && onSatelliteEvent) {
      onSatelliteEvent("PLAY_TOGGLE");
      return;
    }

    if (isPlaying) {
      audioEngine.pause(id);
      onUpdateState(id, { isPlaying: false });
    } else {
      audioEngine.play(id, currentTime, () => {
        onUpdateState(id, { isPlaying: false, currentTime: duration });
      });
      onUpdateState(id, { isPlaying: true });
    }
  };

  const handleCueButton = () => {
    if (!track) return;

    if (isSatellite && onSatelliteEvent) {
      onSatelliteEvent("CUE");
      return;
    }

    if (isPlaying) {
      // If playing, pause and jump back to the set cuePosition or home
      audioEngine.pause(id);
      const targetTime = cuePosition !== null ? cuePosition : 0;
      audioEngine.seek(id, targetTime, () => {
        onUpdateState(id, { isPlaying: false, currentTime: duration });
      });
      onUpdateState(id, { isPlaying: false, currentTime: targetTime });
    } else {
      // If paused, set CUE point to current position
      onUpdateState(id, { cuePosition: currentTime });
    }
  };

  const handleCueRecall = () => {
    if (isSatellite && onSatelliteEvent) {
      onSatelliteEvent("CUE_RECALL");
      return;
    }

    const targetTime = cuePosition !== null ? cuePosition : 0;
    audioEngine.seek(id, targetTime, () => {
      onUpdateState(id, { isPlaying: false, currentTime: duration });
    });
    onUpdateState(id, { currentTime: targetTime });
  };

  // Sync pitch with the opposite deck in the mix!
  const handleBpmSync = () => {
    if (!track || !oppositeDeck.track) return;

    if (isSatellite && onSatelliteEvent) {
      onSatelliteEvent("BPM_SYNC");
      return;
    }
    
    // Calculate pitch multiplier to align current deck original BPM to the opposite deck's running BPM
    const targetBpm = oppositeDeck.bpm;
    const requiredPitchMultiplier = targetBpm / originalBpm;
    
    audioEngine.setPitch(id, requiredPitchMultiplier);
    onUpdateState(id, { 
      pitch: requiredPitchMultiplier, 
      bpm: targetBpm, 
      isSynced: true 
    });
  };

  // Pitch Fader slider handler (-10% to +10%)
  const handlePitchMultiplier = (e: React.ChangeEvent<HTMLInputElement>) => {
    const pitchVal = parseFloat(e.target.value); // range e.g. 0.90 to 1.10

    if (isSatellite && onSatelliteEvent) {
      onSatelliteEvent("PITCH_CHANGE", pitchVal);
      return;
    }

    audioEngine.setPitch(id, pitchVal);
    
    onUpdateState(id, {
      pitch: pitchVal,
      bpm: Math.round(originalBpm * pitchVal * 100) / 100,
      isSynced: false
    });
  };

  const resetPitch = () => {
    if (isSatellite && onSatelliteEvent) {
      onSatelliteEvent("RESET_PITCH");
      return;
    }

    audioEngine.setPitch(id, 1.0);
    onUpdateState(id, {
      pitch: 1.0,
      bpm: originalBpm,
      isSynced: false
    });
  };

  // Duration formatting (M:SS)
  const formatTimeSeconds = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remaining = Math.floor(secs % 60);
    return `${mins}:${remaining < 10 ? "0" : ""}${remaining}`;
  };

  const timeRemainingSeconds = duration - currentTime;
  const pitchPercent = ((pitch - 1.0) * 100).toFixed(2);

  return (
    <div 
      id={`deck-panel-${id}`}
      className="bg-[#0c0c0c] border border-[#222] rounded-lg p-5 flex flex-col h-full shadow-2xl relative select-none"
    >
      {/* Decorative Deck Label */}
      <div className="absolute top-2.5 right-4 flex items-center gap-1.5 z-20">
        <button
          id={`btn-master-toggle-${id}`}
          onClick={() => {
            if (isSatellite && onSatelliteEvent) {
              onSatelliteEvent("TOGGLE_MASTER");
            } else {
              onToggleMasterDeck(id);
            }
          }}
          title={masterDeckId === id ? "Desativar Master Clock" : "Definir como Master Clock"}
          className={`text-[8px] font-mono font-black px-1.5 py-0.5 rounded tracking-wider uppercase transition-all duration-150 border cursor-pointer ${
            masterDeckId === id
              ? "bg-[#ff2a85]/15 text-[#ff2a85] border-[#ff2a85]/55 shadow-sm shadow-[#ff2a85]/20 animate-pulse"
              : "bg-[#111] text-zinc-500 border-[#222] hover:text-zinc-[#00d4ff] hover:border-[#00d4ff]/30"
          }`}
        >
          {masterDeckId === id ? "● MASTER" : "SET MASTER"}
        </button>
        <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded tracking-widest bg-cyan-950/80 text-[#00d4ff] border border-[#00d4ff]/30 uppercase">
          DECK {id}
        </span>
      </div>

      {/* Track Display Head / Track Details Panel */}
      <div className="mb-4 bg-[#111] border border-[#222] p-3.5 rounded-lg flex flex-col gap-1 structure">
        {track ? (
          <div>
            <div className="flex justify-between items-start gap-4">
              <h3 className="text-sm font-sans font-extrabold text-[#00d4ff] truncate w-2/3 uppercase tracking-tight">
                {track.name}
              </h3>
              <div className="text-right">
                <span className="text-xs font-mono font-bold text-white bg-[#00d4ff]/10 px-2 py-0.5 rounded-sm border border-[#00d4ff]/20">
                  {track.key || "8A"}
                </span>
              </div>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">{track.artist}</p>
          </div>
        ) : (
          <div className="py-2 text-center">
            <p className="text-xs font-semibold text-zinc-500 tracking-wider">DECK DESINFECTADO / CARREGUE UMA MÚSICA</p>
          </div>
        )}

        {/* Time Counters */}
        <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-[#222] text-center">
          <div className="text-left">
            <span className="text-[9px] font-mono text-zinc-500 block">ELAPSED</span>
            <span className="text-sm font-mono font-bold text-zinc-300">{formatTimeSeconds(currentTime)}</span>
          </div>
          <div>
            <span className="text-[9px] font-mono text-zinc-400 block flex items-center justify-center gap-1">
              <Clock className="w-2.5 h-2.5 text-[#00d4ff]" /> REMAIN
            </span>
            <span className="text-sm font-mono font-bold text-[#00d4ff]">-{formatTimeSeconds(Math.max(0, timeRemainingSeconds))}</span>
          </div>
          <div className="text-right">
            <span className="text-[9px] font-mono text-zinc-500 block">TOTAL TEMPO</span>
            <span className="text-sm font-mono font-bold text-zinc-300">{formatTimeSeconds(duration)}</span>
          </div>
        </div>
      </div>

      {/* BPM Meter Indicators / DJ Meta Details */}
      <div className="mb-4 flex items-center justify-between bg-[#111]/40 border border-[#222] p-2.5 rounded-md">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#00d4ff] animate-pulse" />
          <div>
            <span className="text-[9px] font-mono text-zinc-500 block leading-tight">VELOCIDADE ATUAL</span>
            <span className="text-sm font-mono font-bold text-[#00d4ff]">
              {originalBpm > 0 ? bpm.toFixed(2) : "00.0"}{" "}
              <span className="text-[10px] text-zinc-400 font-normal">BPM</span>
            </span>
          </div>
        </div>

        <div className="text-right">
          <span className="text-[9px] font-mono text-zinc-500 block leading-tight">ORIGINAL: {originalBpm} BPM</span>
          <span className={`text-[11px] font-mono font-bold p-0.5 rounded ${
            parseFloat(pitchPercent) > 0 ? "text-emerald-400" : parseFloat(pitchPercent) < 0 ? "text-red-400" : "text-zinc-400"
          }`}>
            {parseFloat(pitchPercent) >= 0 ? "+" : ""}{pitchPercent}%
          </span>
        </div>
      </div>

      {/* Waveform Visualization Canvas Container */}
      <div className="mb-4 relative">
        <canvas
          id={`waveform-canvas-${id}`}
          ref={canvasRef}
          onClick={handleWaveformSelection}
          className="w-full h-18 rounded border border-[#222] cursor-pointer shadow-inner block"
          width={400}
          height={72}
        />
        <div className="absolute top-1 left-2 pointer-events-none">
          <span className="text-[8px] font-mono text-zinc-650 tracking-wider">INTERACTIVE WAVEFORM PREVIEW</span>
        </div>
      </div>

      {/* Real-time Spectrum Visualizer */}
      <div className="mb-4 relative">
        <canvas
          id={`spectrum-canvas-${id}`}
          ref={spectrumCanvasRef}
          className="w-full h-14 rounded border border-[#222] bg-[#0a0a0a] block"
          width={400}
          height={56}
        />
        <div className="absolute top-1 left-2 pointer-events-none">
          <span className="text-[8px] font-mono text-[#00d4ff]/60 tracking-wider">REAL-TIME SPECTRUM FREQUENCY LEDS</span>
        </div>
      </div>

      {/* Main Hardware Deck Layout: Jog Wheel, Pitch slider & Pads */}
      <div className="grid grid-cols-5 md:grid-cols-4 gap-4 items-center flex-1">
        {/* Jog Wheel Panel (cols 2 on md, or 3 on standard) */}
        <div className="col-span-3 flex flex-col items-center justify-center relative">
          <div 
            id={`jog-wheel-${id}`}
            style={{ transform: `rotate(${rotation}deg)` }}
            className="w-36 h-36 md:w-40 md:h-40 rounded-full border-8 border-[#222] bg-[#050505] flex items-center justify-center shadow-xl relative cursor-grab active:cursor-grabbing transition-transform duration-75 shadow-[inset_0_0_12px_rgba(0,212,255,0.06)] group hover:border-[#00d4ff]/40"
          >
            {/* Concentric rings design */}
            <div className="absolute inset-3 border border-dashed rounded-full border-[#00d4ff]/15" />
                       <div className={`absolute inset-8 border-4 border-[#222] rounded-full bg-[#111]/90 shadow flex items-center justify-center ${
              isPlaying ? "animate-spin-slow" : ""
            }`}>
              <Disc className="w-8 h-8 text-[#00d4ff]" />
              
              {/* Spinning marker line */}
              <div className="absolute top-0 bottom-0 left-1/2 w-[2px] bg-[#00d4ff] shadow-[0_0_6px_#00d4ff] transform origin-center" />
            </div>

            {/* Simulated vinyl gloss reflection overlay */}
            <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-transparent via-white/5 to-transparent pointer-events-none" />
          </div>
          
          <div className="absolute bottom-2 pointer-events-none">
            <span className="text-[8px] font-bold font-mono tracking-widest text-[#00d4ff]/50">JOG WHEEL {id}</span>
          </div>
        </div>

        {/* Pitch / Tempo slider panel */}
        <div className="col-span-2 md:col-span-1 flex flex-col items-center justify-center h-full h-36 md:h-40 relative">
          {masterDeckId && masterDeckId !== id && (
            <div className="absolute inset-0 bg-[#0c0c0c]/95 rounded-md border border-[#ff2a85]/30 flex flex-col items-center justify-center text-center p-1.5 z-10 select-none">
              <span className="text-[8px] font-mono font-black text-[#ff2a85] uppercase tracking-wider animate-pulse mb-0.5">SLAVE SYNC</span>
              <span className="text-[7px] font-mono text-zinc-400 leading-tight">LOCKED TO MASTER</span>
            </div>
          )}
          <span className="text-[8px] font-bold font-mono text-zinc-500 tracking-wider mb-1">TEMPO SLIDER</span>
          
          <div className="flex-1 flex items-center justify-center relative w-full h-28">
            <input
              id={`pitch-fader-${id}`}
              type="range"
              min="0.90"
              max="1.10"
              step="0.001"
              value={pitch}
              onChange={handlePitchMultiplier}
              className="vertical-slider w-2 h-26 rounded-lg appearance-none cursor-pointer border border-[#222] outline-none accent-[#00d4ff]"
              style={{
                writingMode: "bt-lr",
                WebkitAppearance: "slider-vertical",
                height: "100px"
              }}
            />
          </div>

          <button
            id={`reset-pitch-btn-${id}`}
            onClick={resetPitch}
            title="Resetar velocidade"
            className="mt-1 p-1 bg-[#111] hover:bg-zinc-800 hover:text-white rounded text-[8px] font-mono font-bold text-zinc-400 border border-[#222] uppercase flex items-center gap-1 transition"
          >
            <RotateCcw className="w-2.5 h-2.5" /> RESET
          </button>
        </div>
      </div>

      {/* Bottom control pads: SYNC, CUE, PLAY, PAUSE */}
      <div className="mt-5 grid grid-cols-4 gap-2 pt-4 border-t border-[#222]">
        {/* Sync Match Button */}
        <button
          id={`btn-sync-${id}`}
          onClick={handleBpmSync}
          disabled={!track || !oppositeDeck.track}
          className={`h-11 rounded border font-sans font-bold text-xs tracking-wider transition uppercase flex flex-col items-center justify-center gap-0.5 ${
            deckState.isSynced || (masterDeckId && masterDeckId !== id)
              ? "bg-[#00d4ff] text-black border-[#00d4ff] shadow-md shadow-cyan-500/20 font-black"
              : "bg-[#111] hover:bg-[#222] text-[#00d4ff] border-[#222] disabled:opacity-30 disabled:hover:bg-[#111]"
          }`}
        >
          <span className="text-[10px]">SYNC</span>
          <span className="text-[8px] font-mono text-black leading-tight opacity-80 font-extrabold">
            {masterDeckId && masterDeckId !== id ? "MASTER AUTO" : "BEAT MATCH"}
          </span>
        </button>

        {/* CUE recall / helper */}
        <button
          id={`btn-cue-rec-${id}`}
          onClick={handleCueRecall}
          disabled={!track}
          title="Ir para o Ponto CUE"
          className="h-11 rounded border bg-[#111] hover:bg-[#222] text-zinc-300 border-[#222] disabled:opacity-30 font-sans font-bold text-xs flex items-center justify-center"
        >
          <HelpCircle className="w-3.5 h-3.5 text-[#00d4ff] mr-1" />
          RECALL
        </button>

        {/* Core CUE Trigger Button */}
        <button
          id={`btn-cue-${id}`}
          onClick={handleCueButton}
          disabled={!track}
          className={`h-11 rounded-lg border font-sans font-black text-sm tracking-widest transition duration-75 uppercase flex items-center justify-center ${
            cuePosition !== null
              ? "bg-yellow-950 text-yellow-400 border-yellow-600 shadow-inner"
              : "bg-[#111] hover:bg-[#222] text-zinc-100 border-[#222]"
          }`}
        >
          CUE
        </button>

        {/* Master Play / Pause circular hardware-like metallic button */}
        <button
          id={`btn-play-${id}`}
          onClick={handlePlayToggle}
          disabled={!track}
          className={`h-11 rounded-full font-serif font-black text-sm transition duration-150 uppercase flex items-center justify-center border-2 ${
            isPlaying
              ? "bg-red-950/80 border-red-500 text-red-400 hover:bg-red-900/80 shadow shadow-red-950"
              : "bg-cyan-950/80 border-[#00d4ff] text-[#00d4ff] hover:bg-cyan-900/80 shadow shadow-cyan-950"
          }`}
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>
      </div>
    </div>
  );
}
