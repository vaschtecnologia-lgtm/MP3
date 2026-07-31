/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { 
  Sliders, 
  Sparkles, 
  Activity, 
  Maximize2,
  Plus,
  Trash2
} from "lucide-react";
import { audioEngine } from "../utils/audioEngine";
import { EqPreset, FACTORY_PRESETS } from "../types";

interface MixerProps {
  onAutoMixTrigger: () => void;
  isAutoMixing: boolean;
  crossfader: number;
  onCrossfaderChange: (val: number) => void;
  volumeA: number;
  volumeB: number;
  onVolumeChange: (deck: 'A' | 'B', val: number) => void;
  eqFiltersA: { low: number; mid: number; high: number };
  eqFiltersB: { low: number; mid: number; high: number };
  onEqChange: (deck: 'A' | 'B', band: 'low' | 'mid' | 'high', val: number) => void;
  onTrimChange: (deck: 'A' | 'B', val: number) => void;
  trimA: number;
  trimB: number;
  hasTrackA: boolean;
  hasTrackB: boolean;
  autoMixDuration: number;
  onAutoMixDurationChange: (val: number) => void;
  autoMixThreshold: number;
  onAutoMixThresholdChange: (val: number) => void;
}

export default function Mixer({
  onAutoMixTrigger,
  isAutoMixing,
  crossfader,
  onCrossfaderChange,
  volumeA,
  volumeB,
  onVolumeChange,
  eqFiltersA,
  eqFiltersB,
  onEqChange,
  onTrimChange,
  trimA,
  trimB,
  hasTrackA,
  hasTrackB,
  autoMixDuration,
  onAutoMixDurationChange,
  autoMixThreshold,
  onAutoMixThresholdChange
}: MixerProps) {
  // Local VU levels for updating live
  const [vuLevels, setVuLevels] = useState({ deckA: 0, deckB: 0, master: 0 });
  const meterLoopRef = useRef<number | null>(null);

  // EQ Presets custom state & handlers
  const [customPresets, setCustomPresets] = useState<EqPreset[]>(() => {
    try {
      const saved = localStorage.getItem("rekordbox_eq_presets");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("rekordbox_eq_presets", JSON.stringify(customPresets));
    } catch (e) {
      console.error("Erro ao salvar presets de EQ no localStorage:", e);
    }
  }, [customPresets]);

  const [saveName, setSaveName] = useState("");
  const [saveSource, setSaveSource] = useState<'A' | 'B'>('A');
  const [showSaveForm, setShowSaveForm] = useState(false);

  const applyPreset = (deck: 'A' | 'B', low: number, mid: number, high: number) => {
    audioEngine.setEq(deck, 'low', low);
    onEqChange(deck, 'low', low);
    
    audioEngine.setEq(deck, 'mid', mid);
    onEqChange(deck, 'mid', mid);
    
    audioEngine.setEq(deck, 'high', high);
    onEqChange(deck, 'high', high);
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveName.trim()) return;

    const sourceFilters = saveSource === 'A' ? eqFiltersA : eqFiltersB;
    const newPreset: EqPreset = {
      id: "custom_" + Date.now(),
      name: saveName.trim(),
      low: sourceFilters.low,
      mid: sourceFilters.mid,
      high: sourceFilters.high,
      isCustom: true
    };

    setCustomPresets(prev => [newPreset, ...prev]);
    setSaveName("");
    setShowSaveForm(false);
  };

  const handleDeletePreset = (presetId: string) => {
    setCustomPresets(prev => prev.filter(p => p.id !== presetId));
  };

  const renderCurvePreview = (low: number, mid: number, high: number) => {
    const getPercent = (val: number) => {
      const minVal = -26;
      const maxVal = 12;
      const percentage = ((val - minVal) / (maxVal - minVal)) * 100;
      return `${Math.max(15, Math.min(100, percentage))}%`;
    };

    return (
      <div className="flex items-end gap-0.5 h-5 w-6 bg-zinc-950/60 p-0.5 rounded border border-zinc-800/40">
        <div 
          style={{ height: getPercent(low) }} 
          className="w-1.5 bg-[#00d4ff] rounded-t-sm" 
          title={`Low: ${low}dB`}
        />
        <div 
          style={{ height: getPercent(mid) }} 
          className="w-1.5 bg-[#00f5d4] rounded-t-sm" 
          title={`Mid: ${mid}dB`}
        />
        <div 
          style={{ height: getPercent(high) }} 
          className="w-1.5 bg-[#ff2a85] rounded-t-sm" 
          title={`High: ${high}dB`}
        />
      </div>
    );
  };

  // Monitor VU Meter peaks
  useEffect(() => {
    const updateVus = () => {
      const levels = audioEngine.getLevels();
      
      // Add a slight decay envelope to keep VU fluctuation silky smooth
      setVuLevels(prev => ({
        deckA: Math.max(levels.deckA, prev.deckA * 0.82),
        deckB: Math.max(levels.deckB, prev.deckB * 0.82),
        master: Math.max(levels.master, prev.master * 0.85)
      }));
      meterLoopRef.current = requestAnimationFrame(updateVus);
    };

    meterLoopRef.current = requestAnimationFrame(updateVus);
    return () => {
      if (meterLoopRef.current) cancelAnimationFrame(meterLoopRef.current);
    };
  }, []);

  // Convert VU decimal [0,1] to pixel height indices
  const renderMeterBars = (level: number) => {
    const totalBars = 12;
    const activeThreshold = Math.round(level * totalBars);
    const barsList = [];

    for (let i = totalBars - 1; i >= 0; i--) {
      const isActive = i < activeThreshold;
      let barColorClass = "bg-zinc-800/40";
      
      if (isActive) {
        if (i >= 10) {
          barColorClass = "bg-red-500 shadow-sm shadow-red-500/50"; // Red clipping peak
        } else if (i >= 7) {
          barColorClass = "bg-yellow-500 shadow-sm shadow-yellow-500/50"; // Yellow hot gain
        } else {
          barColorClass = "bg-cyan-500 shadow-sm shadow-cyan-500/30"; // Cool neon blue
        }
      }

      barsList.push(
        <div 
          key={i} 
          className={`h-1.5 w-4 rounded-sm transition-all duration-75 ${barColorClass}`} 
        />
      );
    }
    return barsList;
  };

  const handleCrossfaderInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    audioEngine.setCrossfader(val);
    onCrossfaderChange(val);
  };

  const handleVolumeInputChange = (deck: 'A' | 'B', e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    audioEngine.setVolume(deck, val);
    onVolumeChange(deck, val);
  };

  const handleEqSliderChange = (deck: 'A' | 'B', band: 'low' | 'mid' | 'high', e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10); // decibels -26 -> +12
    audioEngine.setEq(deck, band, val);
    onEqChange(deck, band, val);
  };

  const handleTrimInputChange = (deck: 'A' | 'B', e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value); // gain multiplier 0.0 -> 1.5
    audioEngine.setTrim(deck, val);
    onTrimChange(deck, val);
  };

  const killEq = (deck: 'A' | 'B', band: 'low' | 'mid' | 'high') => {
    audioEngine.setEq(deck, band, -26);
    onEqChange(deck, band, -26);
  };

  const resetEq = (deck: 'A' | 'B', band: 'low' | 'mid' | 'high') => {
    audioEngine.setEq(deck, band, 0);
    onEqChange(deck, band, 0);
  };

  return (
    <div 
      id="mixer-central-panel"
      className="bg-[#0c0c0c] border border-[#222] rounded-lg p-5 flex flex-col h-full shadow-2xl relative select-none"
    >
      {/* Name banner */}
      <div className="text-center pb-3 border-b border-[#222]">
        <h2 className="text-xs font-mono font-bold text-zinc-450 tracking-widest flex items-center justify-center gap-1.5 uppercase">
          <Sliders className="w-3.5 h-3.5 text-[#00d4ff]" />
          PIONEER CONTROL INTERFACES / CENTRAL MIXER
        </h2>
      </div>

      {/* Primary Mixing columns (Channel A, VU LED strip, Channel B) */}
      <div className="grid grid-cols-7 gap-3 mt-4 flex-1 items-stretch">
        
        {/* --- DECK A EQ COLUMN --- */}
        <div className="col-span-3 flex flex-col items-center justify-start bg-[#111]/90 border border-[#222] p-2.5 rounded-lg text-center gap-4">
          <span className="text-[10px] font-mono font-extrabold text-[#00d4ff] tracking-wider uppercase">CH A MIX</span>

          {/* TRIM / GAIN Knob-slider */}
          <div className="w-full">
            <div className="flex justify-between items-center px-1">
              <span className="text-[9px] font-mono text-zinc-550">TRIM</span>
              <span className="text-[9px] font-mono font-bold text-zinc-300">x{trimA.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min="0.0"
              max="1.5"
              step="0.05"
              value={trimA}
              onChange={(e) => handleTrimInputChange('A', e)}
              className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer outline-none mt-1 accent-[#00d4ff]"
            />
          </div>

          {/* EQ: HIGH (Agudos) */}
          <div className="w-full">
            <div className="flex justify-between items-center px-1">
              <span className="text-[9px] font-mono text-zinc-400">HIGH</span>
              <span className="text-[9px] font-mono text-zinc-350">{eqFiltersA.high}dB</span>
            </div>
            <input
              type="range"
              min="-26"
              max="12"
              step="1"
              value={eqFiltersA.high}
              onChange={(e) => handleEqSliderChange('A', 'high', e)}
              className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer mt-1 accent-[#00d4ff]"
            />
            <div className="flex gap-1 justify-center mt-1">
              <button 
                onClick={() => killEq('A', 'high')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-800 text-red-400 rounded border border-[#222]"
              >
                CUT
              </button>
              <button 
                onClick={() => resetEq('A', 'high')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-805 text-zinc-400 rounded border border-[#222]"
              >
                0dB
              </button>
            </div>
          </div>

          {/* EQ: MID (Médios) */}
          <div className="w-full">
            <div className="flex justify-between items-center px-1">
              <span className="text-[9px] font-mono text-zinc-400">MID</span>
              <span className="text-[9px] font-mono text-zinc-350">{eqFiltersA.mid}dB</span>
            </div>
            <input
              type="range"
              min="-26"
              max="12"
              step="1"
              value={eqFiltersA.mid}
              onChange={(e) => handleEqSliderChange('A', 'mid', e)}
              className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer mt-1 accent-[#00d4ff]"
            />
            <div className="flex gap-1 justify-center mt-1">
              <button 
                onClick={() => killEq('A', 'mid')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-800 text-red-400 rounded border border-[#222]"
              >
                CUT
              </button>
              <button 
                onClick={() => resetEq('A', 'mid')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-805 text-zinc-400 rounded border border-[#222]"
              >
                0dB
              </button>
            </div>
          </div>

          {/* EQ: LOW (Graves) */}
          <div className="w-full">
            <div className="flex justify-between items-center px-1">
              <span className="text-[9px] font-mono text-[#00d4ff] font-bold">LOW</span>
              <span className="text-[9px] font-mono text-zinc-350">{eqFiltersA.low}dB</span>
            </div>
            <input
              type="range"
              min="-26"
              max="12"
              step="1"
              value={eqFiltersA.low}
              onChange={(e) => handleEqSliderChange('A', 'low', e)}
              className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer mt-1 accent-[#00d4ff]"
            />
            <div className="flex gap-1 justify-center mt-1">
              <button 
                onClick={() => killEq('A', 'low')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-800 text-red-400 rounded border border-[#222]"
              >
                CUT
              </button>
              <button 
                onClick={() => resetEq('A', 'low')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-805 text-zinc-400 rounded border border-[#222]"
              >
                0dB
              </button>
            </div>
          </div>

          {/* CHANNEL A VOLUME SLIDER (Fader vertical) */}
          <div className="flex flex-col items-center flex-1 justify-end w-full pt-4 border-t border-[#222] mt-2">
            <span className="text-[8px] font-mono text-zinc-500 mb-1">FADER CH A</span>
            <div className="h-24 flex items-center justify-center relative">
              <input
                id="fader-volume-a"
                type="range"
                min="0.0"
                max="1.0"
                step="0.01"
                value={volumeA}
                onChange={(e) => handleVolumeInputChange('A', e)}
                style={{
                  writingMode: "bt-lr",
                  WebkitAppearance: "slider-vertical",
                  height: "80px"
                }}
                className="cursor-pointer accent-[#00d4ff] focus:outline-none"
              />
            </div>
          </div>

        </div>

        {/* --- VU LEVEL METER STRIPS (Center column of Mixer) --- */}
        <div className="col-span-1 flex items-stretch gap-1.5 justify-center bg-[#050505] border border-[#222] p-2.5 rounded-lg relative">
          
          {/* VU Left */}
          <div className="flex flex-col justify-between items-center h-full gap-0.5">
            <span className="text-[7px] font-mono text-zinc-500">A</span>
            <div className="flex flex-col gap-0.5 items-center flex-1 justify-center">
              {renderMeterBars(vuLevels.deckA)}
            </div>
            <span className="text-[7px] text-transparent">A</span>
          </div>

          {/* VU Middle: Master */}
          <div className="flex flex-col justify-between items-center h-full gap-0.5 px-0.5 border-l border-r border-[#222]/50">
            <span className="text-[7px] font-mono text-[#00d4ff] font-extrabold">MST</span>
            <div className="flex flex-col gap-0.5 items-center flex-1 justify-center">
              {renderMeterBars(vuLevels.master)}
            </div>
            <span className="text-[7px] text-transparent">T</span>
          </div>

          {/* VU Right */}
          <div className="flex flex-col justify-between items-center h-full gap-0.5">
            <span className="text-[7px] font-mono text-zinc-500">B</span>
            <div className="flex flex-col gap-0.5 items-center flex-1 justify-center">
              {renderMeterBars(vuLevels.deckB)}
            </div>
            <span className="text-[7px] text-transparent">B</span>
          </div>
          
          <div className="absolute top-[47%] left-0 right-0 py-0.5 pointer-events-none bg-[#050505] border-t border-b border-[#222]">
            <span className="text-[7px] font-mono text-zinc-500 block text-center tracking-widest uppercase">VU dB</span>
          </div>
        </div>

        {/* --- DECK B EQ COLUMN --- */}
        <div className="col-span-3 flex flex-col items-center justify-start bg-[#111]/90 border border-[#222] p-2.5 rounded-lg text-center gap-4">
          <span className="text-[10px] font-mono font-extrabold text-[#00d4ff] tracking-wider uppercase">CH B MIX</span>

          {/* TRIM / GAIN Knob-slider */}
          <div className="w-full">
            <div className="flex justify-between items-center px-1">
              <span className="text-[9px] font-mono text-zinc-500">TRIM</span>
              <span className="text-[9px] font-mono font-bold text-zinc-300">x{trimB.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min="0.0"
              max="1.5"
              step="0.05"
              value={trimB}
              onChange={(e) => handleTrimInputChange('B', e)}
              className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer outline-none mt-1 accent-[#00d4ff]"
            />
          </div>

          {/* EQ: HIGH (Agudos) */}
          <div className="w-full">
            <div className="flex justify-between items-center px-1">
              <span className="text-[9px] font-mono text-zinc-400">HIGH</span>
              <span className="text-[9px] font-mono text-zinc-350">{eqFiltersB.high}dB</span>
            </div>
            <input
              type="range"
              min="-26"
              max="12"
              step="1"
              value={eqFiltersB.high}
              onChange={(e) => handleEqSliderChange('B', 'high', e)}
              className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer mt-1 accent-[#00d4ff]"
            />
            <div className="flex gap-1 justify-center mt-1">
              <button 
                onClick={() => killEq('B', 'high')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-800 text-red-400 rounded border border-[#222]"
              >
                CUT
              </button>
              <button 
                onClick={() => resetEq('B', 'high')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-805 text-zinc-400 rounded border border-[#222]"
              >
                0dB
              </button>
            </div>
          </div>

          {/* EQ: MID (Médios) */}
          <div className="w-full">
            <div className="flex justify-between items-center px-1">
              <span className="text-[9px] font-mono text-zinc-400">MID</span>
              <span className="text-[9px] font-mono text-zinc-350">{eqFiltersB.mid}dB</span>
            </div>
            <input
              type="range"
              min="-26"
              max="12"
              step="1"
              value={eqFiltersB.mid}
              onChange={(e) => handleEqSliderChange('B', 'mid', e)}
              className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer mt-1 accent-[#00d4ff]"
            />
            <div className="flex gap-1 justify-center mt-1">
              <button 
                onClick={() => killEq('B', 'mid')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-800 text-red-400 rounded border border-[#222]"
              >
                CUT
              </button>
              <button 
                onClick={() => resetEq('B', 'mid')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-805 text-zinc-400 rounded border border-[#222]"
              >
                0dB
              </button>
            </div>
          </div>

          {/* EQ: LOW (Graves) */}
          <div className="w-full">
            <div className="flex justify-between items-center px-1">
              <span className="text-[9px] font-mono text-[#00d4ff] font-bold">LOW</span>
              <span className="text-[9px] font-mono text-zinc-350">{eqFiltersB.low}dB</span>
            </div>
            <input
              type="range"
              min="-26"
              max="12"
              step="1"
              value={eqFiltersB.low}
              onChange={(e) => handleEqSliderChange('B', 'low', e)}
              className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer mt-1 accent-[#00d4ff]"
            />
            <div className="flex gap-1 justify-center mt-1">
              <button 
                onClick={() => killEq('B', 'low')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-800 text-red-400 rounded border border-[#222]"
              >
                CUT
              </button>
              <button 
                onClick={() => resetEq('B', 'low')} 
                className="text-[8px] font-mono px-1 py-0.2 bg-[#0c0c0c] hover:bg-zinc-805 text-zinc-400 rounded border border-[#222]"
              >
                0dB
              </button>
            </div>
          </div>

          {/* CHANNEL B VOLUME SLIDER (Fader vertical) */}
          <div className="flex flex-col items-center flex-1 justify-end w-full pt-4 border-t border-[#222] mt-2">
            <span className="text-[8px] font-mono text-zinc-500 mb-1">FADER CH B</span>
            <div className="h-24 flex items-center justify-center relative">
              <input
                id="fader-volume-b"
                type="range"
                min="0.0"
                max="1.0"
                step="0.01"
                value={volumeB}
                onChange={(e) => handleVolumeInputChange('B', e)}
                style={{
                  writingMode: "bt-lr",
                  WebkitAppearance: "slider-vertical",
                  height: "80px"
                }}
                className="cursor-pointer accent-[#00d4ff] focus:outline-none"
              />
            </div>
          </div>

        </div>

      </div>

      {/* --- EQ PRESETS SECTION --- */}
      <div id="eq-presets-panel" className="mt-5 bg-[#111] border border-[#222] rounded-lg p-3.5 space-y-3 shadow-inner">
        <div className="flex items-center justify-between border-b border-[#222]/80 pb-2">
          <div className="flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-[#00d4ff]" />
            <span className="text-[10px] font-mono font-black text-zinc-300 tracking-wider uppercase">
              🎛️ PRESETS DE EQUALIZAÇÃO (EQ)
            </span>
          </div>
          <button
            id="btn-eq-preset-save-trigger"
            onClick={() => setShowSaveForm(!showSaveForm)}
            className="flex items-center gap-1 bg-[#00d4ff]/10 hover:bg-[#00d4ff]/20 text-[#00d4ff] border border-[#00d4ff]/30 px-2 py-0.5 rounded text-[9px] font-mono font-bold tracking-wider uppercase transition cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Salvar Atual
          </button>
        </div>

        {/* Save Preset Form slide-down */}
        {showSaveForm && (
          <form id="form-eq-preset-save" onSubmit={handleSavePreset} className="bg-[#050505] border border-[#222] p-2.5 rounded-md space-y-2.5">
            <div className="text-[9px] font-mono text-zinc-400 uppercase font-bold tracking-wide">
              Salvar curva EQ atual como Preset:
            </div>
            
            <div className="grid grid-cols-3 gap-2 items-center">
              <div className="col-span-2">
                <input
                  id="input-eq-preset-name"
                  type="text"
                  placeholder="Nome do preset..."
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  className="w-full bg-[#111] border border-[#333] text-zinc-200 text-[10px] font-mono rounded px-2 py-1 outline-none focus:border-[#00d4ff]"
                  required
                />
              </div>
              <div className="col-span-1">
                <select
                  id="select-eq-preset-source"
                  value={saveSource}
                  onChange={(e) => setSaveSource(e.target.value as 'A' | 'B')}
                  className="w-full bg-[#111] border border-[#333] text-zinc-300 text-[10px] font-mono rounded px-1 py-1 outline-none cursor-pointer text-center"
                >
                  <option value="A">Canal A</option>
                  <option value="B">Canal B</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <button
                id="btn-eq-preset-save-cancel"
                type="button"
                onClick={() => {
                  setShowSaveForm(false);
                  setSaveName("");
                }}
                className="text-[9px] font-mono px-2 py-1 rounded bg-[#111] border border-[#222] text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                id="btn-eq-preset-save-confirm"
                type="submit"
                className="text-[9px] font-mono px-2 py-1 rounded bg-[#00d4ff] text-black font-black uppercase hover:bg-white transition cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </form>
        )}

        {/* Presets Grid */}
        <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
          {/* Factory Presets */}
          {FACTORY_PRESETS.map((preset) => (
            <div 
              key={preset.id} 
              id={`preset-card-factory-${preset.id}`}
              className="bg-[#050505] border border-[#222] p-2 rounded flex flex-col justify-between gap-2.5 hover:border-[#222]/80 transition"
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  {renderCurvePreview(preset.low, preset.mid, preset.high)}
                  <span className="text-[10px] font-mono text-zinc-300 font-bold truncate uppercase" title={preset.name}>
                    {preset.name}
                  </span>
                </div>
              </div>

              {/* Action buttons to apply to A, B, or BOTH */}
              <div className="flex items-center gap-1 border-t border-[#111] pt-1.5">
                <span className="text-[8px] font-mono text-zinc-500 uppercase tracking-wide mr-auto">APLICAR:</span>
                <button
                  id={`btn-apply-eq-A-${preset.id}`}
                  onClick={() => applyPreset('A', preset.low, preset.mid, preset.high)}
                  title="Aplicar no Canal A"
                  className="text-[9px] font-mono px-1.5 py-0.5 rounded border border-[#00d4ff]/30 hover:border-[#00d4ff] text-[#00d4ff] bg-transparent hover:bg-[#00d4ff]/10 font-bold transition cursor-pointer"
                >
                  CH A
                </button>
                <button
                  id={`btn-apply-eq-B-${preset.id}`}
                  onClick={() => applyPreset('B', preset.low, preset.mid, preset.high)}
                  title="Aplicar no Canal B"
                  className="text-[9px] font-mono px-1.5 py-0.5 rounded border border-[#00d4ff]/30 hover:border-[#00d4ff] text-[#00d4ff] bg-transparent hover:bg-[#00d4ff]/10 font-bold transition cursor-pointer"
                >
                  CH B
                </button>
                <button
                  id={`btn-apply-eq-both-${preset.id}`}
                  onClick={() => {
                    applyPreset('A', preset.low, preset.mid, preset.high);
                    applyPreset('B', preset.low, preset.mid, preset.high);
                  }}
                  title="Aplicar em Ambos"
                  className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#00d4ff]/15 border border-[#00d4ff]/40 hover:bg-[#00d4ff] hover:text-black text-[#00d4ff] font-bold transition cursor-pointer"
                >
                  AMBOS
                </button>
              </div>
            </div>
          ))}

          {/* Custom Presets */}
          {customPresets.map((preset) => (
            <div 
              key={preset.id} 
              id={`preset-card-custom-${preset.id}`}
              className="bg-[#050505]/90 border border-[#00d4ff]/25 p-2 rounded flex flex-col justify-between gap-2.5 relative group hover:border-[#00d4ff]/50 transition"
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  {renderCurvePreview(preset.low, preset.mid, preset.high)}
                  <span className="text-[10px] font-mono text-cyan-300 font-bold truncate uppercase" title={preset.name}>
                    {preset.name}
                  </span>
                </div>
                <button
                  id={`btn-delete-eq-${preset.id}`}
                  onClick={() => handleDeletePreset(preset.id)}
                  title="Excluir preset salvo"
                  className="text-zinc-500 hover:text-red-400 p-0.5 rounded transition cursor-pointer opacity-80 hover:opacity-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Action buttons to apply to A, B, or BOTH */}
              <div className="flex items-center gap-1 border-t border-[#111] pt-1.5">
                <span className="text-[8px] font-mono text-zinc-500 uppercase tracking-wide mr-auto font-semibold">APLICAR:</span>
                <button
                  id={`btn-apply-eq-A-${preset.id}`}
                  onClick={() => applyPreset('A', preset.low, preset.mid, preset.high)}
                  title="Aplicar no Canal A"
                  className="text-[9px] font-mono px-1.5 py-0.5 rounded border border-[#00d4ff]/30 hover:border-[#00d4ff] text-[#00d4ff] bg-transparent hover:bg-[#00d4ff]/10 font-bold transition cursor-pointer"
                >
                  CH A
                </button>
                <button
                  id={`btn-apply-eq-B-${preset.id}`}
                  onClick={() => applyPreset('B', preset.low, preset.mid, preset.high)}
                  title="Aplicar no Canal B"
                  className="text-[9px] font-mono px-1.5 py-0.5 rounded border border-[#00d4ff]/30 hover:border-[#00d4ff] text-[#00d4ff] bg-transparent hover:bg-[#00d4ff]/10 font-bold transition cursor-pointer"
                >
                  CH B
                </button>
                <button
                  id={`btn-apply-eq-both-${preset.id}`}
                  onClick={() => {
                    applyPreset('A', preset.low, preset.mid, preset.high);
                    applyPreset('B', preset.low, preset.mid, preset.high);
                  }}
                  title="Aplicar em Ambos"
                  className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#00d4ff]/15 border border-[#00d4ff]/40 hover:bg-[#00d4ff] hover:text-black text-[#00d4ff] font-bold transition cursor-pointer"
                >
                  AMBOS
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* --- HARDWARE CROSSFADER (Horizontal Slide) --- */}
      <div className="mt-6 pt-5 border-t border-[#222] flex flex-col items-center text-center">
        <div className="flex justify-between items-center w-52 text-[8px] font-bold font-mono text-zinc-500 mb-1.5 tracking-wider uppercase">
          <span>LEFT: DECK A</span>
          <span>CROSSFADER</span>
          <span>RIGHT: DECK B</span>
        </div>
        
        <div className="relative w-56 flex items-center h-10 bg-[#111] border border-[#222] rounded px-2.5 shadow-inner">
          <input
            id="slider-crossfader"
            type="range"
            min="-1.0"
            max="1.0"
            step="0.01"
            value={crossfader}
            onChange={handleCrossfaderInputChange}
            className="w-full h-1.5 bg-zinc-950 rounded appearance-none cursor-ew-resize outline-none accent-zinc-100"
          />
          {/* Tick indicator at center zero */}
          <div className="absolute left-[50%] h-3 w-[2px] bg-zinc-750/85 z-0 pointer-events-none" />
        </div>
        
        <span className="text-[9px] font-mono text-[#00d4ff] mt-1">Posição: {crossfader === 0 ? "Centro" : crossfader < 0 ? `DECK A (${Math.round(Math.abs(crossfader) * 100)}%)` : `DECK B (${Math.round(crossfader * 100)}%)`}</span>
      </div>

      {/* --- AUTOMATIC IA MIXING SYSTEM (AUTO MIX TOGGLE) --- */}
      <div className="mt-5 bg-[#111] border border-[#222] shadow rounded-lg p-3">
        <button
          id="btn-automix-toggle"
          disabled={!hasTrackA || !hasTrackB}
          onClick={onAutoMixTrigger}
          className={`w-full py-2.5 px-3.5 rounded font-sans font-black text-xs tracking-widest transition uppercase flex items-center justify-center gap-2 border ${
            isAutoMixing
              ? "bg-[#00d4ff] border-[#00d4ff] text-black shadow-md font-black"
              : "bg-[#0c0c0c] border-[#222] hover:bg-zinc-800 text-white shadow hover:text-[#00d4ff] disabled:opacity-30 disabled:border-[#222] disabled:text-zinc-500 disabled:pointer-events-none"
          }`}
        >
          <Sparkles className={`w-4 h-4 ${isAutoMixing ? "animate-spin text-black" : "text-[#00d4ff]"}`} />
          {isAutoMixing ? "AUTO MIXING ATIVO..." : "INICIAR SYNC AUTO MIX"}
        </button>
        <p className="text-[10px] text-zinc-400 mt-2 text-center leading-normal">
          {!hasTrackA || !hasTrackB ? (
            <span className="text-red-400 font-bold">Carregue músicas nos Deck A e B para ativar a mixagem inteligente</span>
          ) : (
            "Mescla automaticamente os BPMs, sincroniza compassos e executa um crossfade constante."
          )}
        </p>

        {hasTrackA && hasTrackB && (
          <div className="mt-4 border-t border-[#222]/80 pt-3.5 space-y-3.5">
            <span className="text-[10px] font-mono font-black text-[#00d4ff] tracking-wider uppercase block">
              🎛️ CONTROLES DE RITMO / ESPAÇO
            </span>

            {/* Slider 1: Transition Duration */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono">
                <span className="text-zinc-400">Tempo de Mixagem (Fade):</span>
                <span className="text-[#00d4ff] font-bold">{autoMixDuration}s</span>
              </div>
              <input
                type="range"
                min="2"
                max="12"
                step="1"
                value={autoMixDuration}
                onChange={(e) => onAutoMixDurationChange(parseInt(e.target.value, 10))}
                className="w-full h-1 bg-zinc-950 rounded appearance-none cursor-ew-resize outline-none accent-[#00d4ff]"
              />
              <span className="text-[9px] text-zinc-500 block leading-tight">
                Duração da fusão. Menores valores dão mais ritmo e impacto.
              </span>
            </div>

            {/* Slider 2: Trigger Threshold */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono">
                <span className="text-zinc-400">Iniciar Transição no fim:</span>
                <span className="text-[#00d4ff] font-bold">{autoMixThreshold}s antes</span>
              </div>
              <input
                type="range"
                min="3"
                max="15"
                step="1"
                value={autoMixThreshold}
                onChange={(e) => onAutoMixThresholdChange(parseInt(e.target.value, 10))}
                className="w-full h-1 bg-zinc-950 rounded appearance-none cursor-ew-resize outline-none accent-[#00d4ff]"
              />
              <span className="text-[9px] text-zinc-500 block leading-tight">
                Dispara antes de acabar. Reduza para eliminar tempos mortos de silêncio.
              </span>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
