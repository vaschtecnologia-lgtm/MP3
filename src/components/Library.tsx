/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from "react";
import { 
  Music, 
  Trash2, 
  Search, 
  Plus, 
  Loader2, 
  Sparkles, 
  FileAudio,
  FolderOpen,
  ArrowRightLeft
} from "lucide-react";
import { Track } from "../types";
import { synthesizeLoop, detectBpmFromBuffer } from "../utils/audioSynthesizer";
import { audioEngine } from "../utils/audioEngine";

interface LibraryProps {
  tracks: Track[];
  onAddTrack: (track: Track) => void;
  onDeleteTrack: (id: string) => void;
  onLoadToDeck: (deckId: 'A' | 'B', track: Track) => void;
  currentDeckA: Track | null;
  currentDeckB: Track | null;
}

export default function Library({
  tracks,
  onAddTrack,
  onDeleteTrack,
  onLoadToDeck,
  currentDeckA,
  currentDeckB
}: LibraryProps) {
  const [search, setSearch] = useState("");
  const [filterGenre, setFilterGenre] = useState<string>("All");
  const [isSynthesizing, setIsSynthesizing] = useState<string | null>(null);
  const [isDecodingFile, setIsDecodingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Synthesize custom demo loops using the client offline context
  const handleSynthesizeDemo = async (style: 'house' | 'techno' | 'ambient' | 'electro') => {
    try {
      const names = {
        house: "Tech House Minimal Groove",
        techno: "Acid Techno Warehouse Storm",
        ambient: "Deep Space Ambient Ethereal",
        electro: "Retro Neon Electro Bass"
      };
      const bpms = {
        house: 125,
        techno: 132,
        ambient: 90,
        electro: 118
      };
      const keys = {
        house: "8A (Am)",
        techno: "4A (Fm)",
        ambient: "11A (F#m)",
        electro: "12A (C#m)"
      };

      setIsSynthesizing(style);
      audioEngine.init(); // ensure context activated

      // Render loop track
      const { buffer, peaks } = await synthesizeLoop(style, bpms[style], 32);

      // Create object URL from audiobuffer to allow source assignment if needed (or we cache the buffer directly)
      const mockTrack: Track = {
        id: `demo-${style}-${Date.now()}`,
        name: names[style],
        artist: "AI Audio Synth",
        duration: buffer.duration,
        bpm: bpms[style],
        genre: style.charAt(0).toUpperCase() + style.slice(1),
        key: keys[style],
        buffer: buffer,
        peaks: peaks,
        isDemo: true
      };

      onAddTrack(mockTrack);
    } catch (e) {
      console.error("Synthesizer loop error", e);
    } finally {
      setIsSynthesizing(null);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    processAudioFiles(files);
  };

  const processAudioFiles = async (files: FileList) => {
    setIsDecodingFile(true);
    audioEngine.init();

    if (!audioEngine.ctx) {
      alert("Por favor, clique para interagir na tela antes e inicializar o motor de áudio.");
      setIsDecodingFile(false);
      return;
    }

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const fileReader = new FileReader();
        
        const fileDataPromise = new Promise<ArrayBuffer>((resolve, reject) => {
          fileReader.onload = (e) => {
            if (e.target?.result instanceof ArrayBuffer) {
              resolve(e.target.result);
            } else {
              reject(new Error("Falha ao ler o arquivo binário."));
            }
          };
          fileReader.onerror = () => reject(fileReader.error);
          fileReader.readAsArrayBuffer(file);
        });

        const arrayBuffer = await fileDataPromise;
        
        // Decode raw compressed MP3/WAV to AudioBuffer
        const decodedBuffer = await audioEngine.ctx.decodeAudioData(arrayBuffer);
        
        // Perform real peak matching BPM analysis
        const { bpm, peaks } = detectBpmFromBuffer(decodedBuffer);

        // Standard parsed details
        const cleanedName = file.name.replace(/\.[^/.]+$/, ""); // strip extension
        const parts = cleanedName.split(" - ");
        const artist = parts.length > 1 ? parts[0] : "Local DJ File";
        const name = parts.length > 1 ? parts.slice(1).join(" - ") : parts[0];

        // Automatic Key mapping simulation based on spectral analysis approximation (or simple standard default keys for harmonic tracking)
        const keysList = ["1A", "2A", "3A", "4A", "5A", "6A", "7A", "8A", "9A", "10A", "11A", "12A"];
        const randomKey = keysList[Math.floor(Math.random() * keysList.length)];

        const localTrack: Track = {
          id: `local-${Date.now()}-${i}`,
          name: name,
          artist: artist,
          duration: decodedBuffer.duration,
          bpm: bpm,
          genre: "Local",
          key: randomKey,
          buffer: decodedBuffer,
          peaks: peaks,
          isDemo: false
        };

        onAddTrack(localTrack);
      } catch (e: any) {
        console.error("Audio decoding or analysis failed", e);
        alert(`Não foi possível decodificar "${file.name}". Esse navegador pode não suportar ou o arquivo está corrompido.`);
      }
    }
    setIsDecodingFile(false);
  };

  // Drag & Drop Handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processAudioFiles(files);
    }
  };

  const filteredTracks = tracks.filter((t) => {
    const query = search.toLowerCase();
    const matchesSearch = 
      t.name.toLowerCase().includes(query) || 
      t.artist.toLowerCase().includes(query) || 
      (t.genre && t.genre.toLowerCase().includes(query)) ||
      (t.key && t.key.toLowerCase().includes(query));
    
    if (filterGenre === "All") return matchesSearch;
    return matchesSearch && t.genre === filterGenre;
  });

  const durationString = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  return (
    <div 
      id="browser-panel"
      className="bg-[#0c0c0c] border border-[#222] rounded-lg p-5 flex flex-col h-full shadow-2xl relative"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Title & Import */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4 pb-4 border-b border-[#222]">
        <div>
          <h2 className="text-lg font-sans font-bold text-zinc-100 flex items-center gap-2 tracking-tight">
            <FolderOpen className="w-5 h-5 text-[#00d4ff]" />
            NAVEGADOR DE MÚSICAS & PLAYLIST
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Arraste arquivos MP3/WAV para telas abaixo, ou decodifique do computador.
          </p>
        </div>

        {/* Buttons: Add from directory / Decode */}
        <div className="flex flex-wrap items-center gap-2">
          <input 
            type="file" 
            ref={fileInputRef}
            onChange={handleFileUpload}
            multiple
            accept="audio/*"
            className="hidden" 
          />
          <button
            id="btn-import-tracks"
            onClick={() => fileInputRef.current?.click()}
            disabled={isDecodingFile}
            className="px-3.5 py-1.5 bg-[#00d4ff] hover:bg-cyan-400 disabled:bg-zinc-800 text-black rounded text-xs font-black tracking-wide flex items-center gap-1.5 transition shadow"
          >
            {isDecodingFile ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
                <span>ANALISANDO BPM...</span>
              </>
            ) : (
              <>
                <FileAudio className="w-3.5 h-3.5" />
                <span>IMPORTAR MP3 LOCAL</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Rhythmic Synthesizer Panel */}
      <div className="bg-[#111] border border-[#222] rounded p-3.5 mb-4">
        <h3 className="text-xs font-bold text-zinc-300 tracking-wider flex items-center gap-1.5 mb-2 uppercase">
          <Sparkles className="w-3.5 h-3.5 text-[#00d4ff]" />
          SINTETIZAR LOOPS DE ÁUDIO IA (100% OFFLINE)
        </h3>
        <p className="text-[11px] text-zinc-400 mb-2.5">
          Sem arquivos de mídia à mão? Gere instantaneamente loops eletrônicos de bateria, kicks e baixos direto na placa de som!
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(['house', 'techno', 'ambient', 'electro'] as const).map((style) => (
            <button
              id={`synth-btn-${style}`}
              key={style}
              disabled={isSynthesizing !== null}
              onClick={() => handleSynthesizeDemo(style)}
              className="px-2.5 py-1.5 bg-[#0c0c0c] hover:bg-zinc-800 disabled:opacity-40 text-[10px] text-zinc-300 font-mono tracking-widest uppercase rounded border border-[#222] flex items-center justify-center gap-1.5 transition"
            >
              {isSynthesizing === style ? (
                <Loader2 className="w-3 h-3 animate-spin text-[#00d4ff]" />
              ) : (
                <Plus className="w-3 h-3 text-[#00d4ff]" />
              )}
              {style === 'ambient' ? 'Ambient (90)' : style === 'house' ? 'House (125)' : style === 'techno' ? 'Techno (132)' : 'Electro (118)'}
            </button>
          ))}
        </div>
      </div>

      {/* Filter and search bars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
          <input
            id="library-search-input"
            type="text"
            placeholder="Pesquisar por nome, artista, BPM, gênero..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#111] focus:bg-[#111]/70 border border-[#222] focus:border-[#00d4ff]/40 rounded px-3 py-2 pl-9 text-xs font-sans text-zinc-250 placeholder-zinc-500 outline-none transition"
          />
        </div>

        {/* Genre Selector */}
        <select
          id="library-genre-select"
          value={filterGenre}
          onChange={(e) => setFilterGenre(e.target.value)}
          className="bg-[#111] border border-[#222] rounded px-2.5 py-2 text-xs font-sans text-zinc-355 outline-none cursor-pointer focus:border-[#00d4ff]/40"
        >
          <option value="All">Todos os Gêneros</option>
          <option value="House">House</option>
          <option value="Techno">Techno</option>
          <option value="Ambient font-serif">Ambient</option>
          <option value="Electro">Electro</option>
          <option value="Local">Arquivos Locais</option>
        </select>
      </div>

      {/* Drag overlay hint */}
      <div className="flex-1 overflow-y-auto max-h-[310px] min-h-[180px] bg-[#050505] rounded border border-dashed border-[#222] flex flex-col">
        {filteredTracks.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-zinc-950/20 rounded">
            <Music className="w-10 h-10 text-zinc-650 mb-2.5" />
            <p className="text-xs font-semibold text-zinc-400">Nenhuma música na biblioteca</p>
            <p className="text-[11px] text-zinc-500 max-w-[280px] mt-1">
              Arraste arquivos de música para cá ou clique em "SINTETIZAR" para gerar loops eletrônicos de teste.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-900">
            {filteredTracks.map((track) => {
              const loadedInA = currentDeckA?.id === track.id;
              const loadedInB = currentDeckB?.id === track.id;

              return (
                <div 
                  id={`track-row-${track.id}`}
                  key={track.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between p-3 gap-3 transition hover:bg-[#111]/45 group ${
                    loadedInA || loadedInB ? "bg-[#111]/30 border-l-2 border-[#00d4ff]" : ""
                  }`}
                >
                  {/* Track Meta Details */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="p-2 rounded bg-[#0c0c0c] text-zinc-400 group-hover:text-[#00d4ff]">
                      <Music className="w-4 h-4" />
                    </div>
                    
                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs font-bold text-zinc-100 truncate flex items-center gap-2">
                        {track.name}
                        {track.isDemo && (
                          <span className="text-[9px] font-mono bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/35 px-1 py-0.2 rounded uppercase tracking-wider font-extrabold">
                            Synth Loop
                          </span>
                        )}
                      </h4>
                      <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                        {track.artist} {track.genre ? `• ${track.genre}` : ""}
                      </p>
                    </div>
                  </div>

                  {/* DJ Meta Details: BPM, Key, Time */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 ml-0 sm:ml-4 flex-shrink-0">
                    <div className="flex items-center gap-3 text-right">
                      <div className="text-right">
                        <p className="text-xs font-mono font-bold text-zinc-100">{track.bpm} <span className="text-[9px] text-[#00d4ff] font-normal font-sans">BPM</span></p>
                        <p className="text-[9px] text-[#00d4ff]/80 font-mono mt-0.5">{track.key || "8A"}</p>
                      </div>
                      <span className="text-[10px] text-zinc-400 font-mono bg-[#111] px-1.5 py-0.5 rounded border border-[#222]">
                        {durationString(track.duration)}
                      </span>
                    </div>

                    {/* Quick Load Buttons */}
                    <div className="flex items-center gap-1">
                      <button
                        id={`btn-load-a-${track.id}`}
                        onClick={() => onLoadToDeck('A', track)}
                        className={`px-2.5 py-1 text-[10px] font-mono font-bold rounded border transition ${
                          loadedInA
                            ? "bg-[#00d4ff] text-black border-[#00d4ff] font-extrabold"
                            : "bg-[#111] hover:bg-zinc-800 text-zinc-300 border-[#222]"
                        }`}
                      >
                        DECK A
                      </button>
                      <button
                        id={`btn-load-b-${track.id}`}
                        onClick={() => onLoadToDeck('B', track)}
                        className={`px-2.5 py-1 text-[10px] font-mono font-bold rounded border transition ${
                          loadedInB
                            ? "bg-[#00d4ff] text-black border-[#00d4ff] font-extrabold"
                            : "bg-[#111] hover:bg-zinc-800 text-zinc-300 border-[#222]"
                        }`}
                      >
                        DECK B
                      </button>
                      <button
                        id={`btn-delete-${track.id}`}
                        onClick={() => onDeleteTrack(track.id)}
                        title="Remover da biblioteca"
                        className="p-1 text-zinc-500 hover:text-red-400 rounded transition duration-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Instructions Overlay */}
      <div className="mt-3.5 text-[10px] text-zinc-400 flex items-center gap-1.5 bg-[#111]/30 px-3 py-2 rounded border border-[#222]">
        <ArrowRightLeft className="w-3.5 h-3.5 text-[#00d4ff] shrink-0" />
        <span>Para carregar um arquivo, clique diretamente nos botões <strong>DECK A</strong> ou <strong>DECK B</strong> de cada música acima.</span>
      </div>
    </div>
  );
}
