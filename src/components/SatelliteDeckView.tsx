/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from "react";
import { Monitor, RefreshCw, X } from "lucide-react";
import { DeckState, Track } from "../types";
import Deck from "./Deck";

interface SatelliteDeckViewProps {
  side: 'A' | 'B';
}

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

export default function SatelliteDeckView({ side }: SatelliteDeckViewProps) {
  const [deckA, setDeckA] = useState<DeckState>(initialDeckState('A', 125));
  const [deckB, setDeckB] = useState<DeckState>(initialDeckState('B', 132));
  const [masterDeckId, setMasterDeckId] = useState<'A' | 'B' | null>(null);
  const [spectrumData, setSpectrumData] = useState<number[]>(new Array(64).fill(0));
  const [isConnected, setIsConnected] = useState(false);
  
  const bcRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;

    try {
      // Instantiate Sync channel
      const bc = new BroadcastChannel("rekordbox_sync");
      bcRef.current = bc;

      // Handshake
      try {
        bc.postMessage({ type: "SATELLITE_OPEN", viewMode: `deck${side}` });
      } catch (e) {}

      // Try requesting state periodically if still not connected
      const interval = setInterval(() => {
        if (!isConnected && bcRef.current) {
          try {
            bcRef.current.postMessage({ type: "SATELLITE_OPEN", viewMode: `deck${side}` });
          } catch (e) {}
        }
      }, 1500);

      bc.onmessage = (event) => {
        const data = event.data;
        if (!data || !data.type) return;

        if (data.type === "STATE_UPDATE") {
          if (data.deckA) setDeckA(data.deckA);
          if (data.deckB) setDeckB(data.deckB);
          if (data.masterDeckId !== undefined) setMasterDeckId(data.masterDeckId);
          setIsConnected(true);
        } else if (data.type === "SPECTRUM_UPDATE") {
          if (data.id === side && data.spectrum) {
            setSpectrumData(data.spectrum);
          }
        }
      };

      return () => {
        clearInterval(interval);
        try {
          bc.close();
        } catch (e) {}
      };
    } catch (e) {
      console.warn("BroadcastChannel not supported in satellite view", e);
    }
  }, [side, isConnected]);

  // Dispatch events back to host controller
  const handleSatelliteEvent = (action: string, value?: any) => {
    if (bcRef.current) {
      try {
        bcRef.current.postMessage({
          type: "ACTION",
          id: side,
          action,
          value
        });
      } catch (e) {}
    }
  };

  const handleClose = () => {
    window.close();
  };

  const currentDeckState = side === 'A' ? deckA : deckB;
  const oppositeDeckState = side === 'A' ? deckB : deckA;

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col font-sans select-none overflow-x-hidden">
      {/* Upper professional monitoring strip */}
      <header className="h-12 bg-[#0d0d0d] border-b border-[#1a1a1a] px-6 py-2 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-3">
          <Monitor className="w-4 h-4 text-[#00d4ff] animate-pulse" />
          <div className="flex flex-col">
            <span className="text-[10px] font-mono tracking-widest font-black uppercase text-zinc-100 flex items-center gap-2">
              SATELLITE OUT {side} <span className="h-1.5 w-1.5 rounded-full bg-[#00d4ff] animate-ping" />
            </span>
            <span className="text-[8px] font-mono text-zinc-500 tracking-wider uppercase leading-none">
              MONITOR DE DESEMPENHO DJ DE ALTA PRECISÃO
            </span>
          </div>
        </div>

        {/* Sync Connection Glow Badge */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-[#111] border border-[#222] px-3 py-1 rounded text-[9px] font-mono">
            <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? "bg-emerald-500" : "bg-red-500 animate-pulse"}`} />
            <span className="text-zinc-400 uppercase">
              {isConnected ? "LINK COM CONTROLADOR: ATIVO" : "AGUARDANDO HOST CONTROLADOR..."}
            </span>
          </div>

          <div className="hidden sm:block text-[8px] font-mono text-zinc-400 max-w-[280px] leading-tight text-right uppercase">
            Mova para o Monitor {side === 'A' ? '1' : '2'} & aperte F11 para tela cheia
          </div>

          {/* Close Window Button */}
          <button 
            onClick={handleClose}
            className="p-1 px-1.5 bg-[#111] border border-[#222] text-zinc-400 hover:text-white rounded transition cursor-pointer"
            title="Fechar monitor"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Screen Body: Scaled up full layout */}
      <main className="flex-1 p-6 flex flex-col items-center justify-center max-w-4xl mx-auto w-full">
        <div className="w-full h-full max-w-2xl transform transition-transform duration-300">
          <Deck
            id={side}
            deckState={currentDeckState}
            onUpdateState={(id, updates) => {
              // Map any manual triggers back to the parent
              Object.keys(updates).forEach(key => {
                handleSatelliteEvent(`UPDATE_${key.toUpperCase()}`, (updates as any)[key]);
              });
            }}
            oppositeDeck={oppositeDeckState}
            masterDeckId={masterDeckId}
            onToggleMasterDeck={() => handleSatelliteEvent("TOGGLE_MASTER")}
            isSatellite={true}
            receivedSpectrum={spectrumData}
            onSatelliteEvent={handleSatelliteEvent}
          />
        </div>
      </main>

      {/* Footer Status Panel */}
      <footer className="h-6 bg-[#00d4ff] text-black font-mono text-[9px] font-black uppercase flex items-center justify-between px-6 tracking-wider">
        <span>DECK MONITOR {side === 'A' ? 'UM' : 'DOIS'} ATIVO</span>
        <span>MODO GERAL: REMOTO (SATELLITE INTERFACE)</span>
      </footer>
    </div>
  );
}
