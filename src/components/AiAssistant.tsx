/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from "react";
import { 
  Sparkles, 
  Loader2, 
  Compass, 
  HelpCircle, 
  Maximize2,
  Mic, 
  MessageSquare,
  Bookmark
} from "lucide-react";
import { Track } from "../types";

interface AiAssistantProps {
  tracks: Track[];
  currentDeckA: Track | null;
  currentDeckB: Track | null;
}

export default function AiAssistant({
  tracks,
  currentDeckA,
  currentDeckB
}: AiAssistantProps) {
  const [response, setResponse] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab ] = useState<"playlist" | "transition" | "advice">("transition");

  const handleAiAnalysis = async (type: "playlist" | "transition" | "advice") => {
    setLoading(true);
    setResponse("");
    setActiveTab(type);

    try {
      const res = await fetch("/api/gemini/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tracks: tracks.map(t => ({ name: t.name, artist: t.artist, bpm: t.bpm, key: t.key, genre: t.genre })),
          currentDeckA: currentDeckA ? { name: currentDeckA.name, bpm: currentDeckA.bpm } : null,
          currentDeckB: currentDeckB ? { name: currentDeckB.name, bpm: currentDeckB.bpm } : null,
          requestType: type
        })
      });

      const data = await res.json();
      if (res.ok) {
        setResponse(data.result);
      } else {
        setResponse(data.error || "Erro ao consultar o assistente de IA. Certifique-se de que a API Key externa esteja configurada.");
      }
    } catch (e: any) {
      console.error("AI client error", e);
      setResponse("Erro de rede ao conectar à rota de IA. Por favor, tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  const getPlaceholderText = () => {
    switch(activeTab) {
      case "playlist":
        return "Clique para gerar o setlist ideal ordenando de forma crescente o nível de energia e BPM...";
      case "transition":
        return "Clique para obter um plano detalhado de mixagem e uso dos EQs entre as duas músicas carregadas...";
      case "advice":
        return "Aconselhe e obtenha sacadas de palco, truques harmônicos e de ganho para as músicas atuais...";
    }
  };

  return (
    <div 
      id="ai-dj-companion"
      className="bg-[#0c0c0c] border border-[#222] rounded-lg p-5 flex flex-col h-full shadow-2xl relative"
    >
      {/* Title */}
      <div className="flex items-center justify-between pb-3 border-b border-[#222] mb-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded bg-[#00d4ff]/10 border border-[#00d4ff]/30">
            <Sparkles className="w-5 h-5 text-[#00d4ff] animate-pulse" />
          </div>
          <div>
            <h2 className="text-sm font-sans font-extrabold text-zinc-150 tracking-tight">
              ASSISTENTE DE IA INTELIGENTE [GEMINI API]
            </h2>
            <p className="text-[10px] text-zinc-400">Feedback acústico, beatmatching e planejamento de set harmônico.</p>
          </div>
        </div>
      </div>

      {/* Selector Tabs */}
      <div className="grid grid-cols-3 gap-1.5 mb-4 bg-[#111] p-1 rounded border border-[#222]">
        <button
          id="btn-ai-transition"
          onClick={() => handleAiAnalysis("transition")}
          disabled={loading}
          className={`py-1.5 rounded text-[10px] font-mono font-bold tracking-wide transition ${
            activeTab === "transition"
              ? "bg-[#00d4ff] text-black shadow-inner font-extrabold"
              : "text-zinc-400 hover:text-zinc-250 hover:bg-[#0c0c0c]/40"
          }`}
        >
          GUIA TRANSIÇÃO
        </button>
        <button
          id="btn-ai-playlist"
          onClick={() => handleAiAnalysis("playlist")}
          disabled={loading}
          className={`py-1.5 rounded text-[10px] font-mono font-bold tracking-wide transition ${
            activeTab === "playlist"
              ? "bg-[#00d4ff] text-black shadow-inner font-extrabold"
              : "text-zinc-400 hover:text-zinc-250 hover:bg-[#0c0c0c]/40"
          }`}
        >
          SETLIST RECOMENDADO
        </button>
        <button
          id="btn-ai-advice"
          onClick={() => handleAiAnalysis("advice")}
          disabled={loading}
          className={`py-1.5 rounded text-[10px] font-mono font-bold tracking-wide transition ${
            activeTab === "advice"
              ? "bg-[#00d4ff] text-black shadow-inner font-extrabold"
              : "text-zinc-400 hover:text-zinc-250 hover:bg-[#0c0c0c]/40"
          }`}
        >
          DICAS DE PERFORMANCE
        </button>
      </div>

      {/* Primary Action Button */}
      <button
        id="btn-ai-trigger-action"
        disabled={loading || tracks.length === 0}
        onClick={() => handleAiAnalysis(activeTab)}
        className="w-full py-2 bg-[#00d4ff] hover:bg-cyan-400 disabled:bg-zinc-800 disabled:text-zinc-500 rounded text-xs font-black text-black shadow flex items-center justify-center gap-1.5 transition uppercase tracking-wider"
      >
        {loading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
            <span>DJ AI ESTÁ ANALISANDO SUAS ONDAS...</span>
          </>
        ) : (
          <>
            <MessageSquare className="w-3.5 h-3.5" />
            <span>SOLICITAR CONSULTORIA TÉCNICA</span>
          </>
        )}
      </button>

      {/* Output Console Pane */}
      <div className="mt-4 flex-1 overflow-y-auto max-h-[175px] min-h-[120px] bg-[#050505] p-3.5 rounded border border-[#222] flex flex-col font-mono text-[11px] leading-relaxed text-zinc-300">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center text-zinc-500 animate-pulse py-4">
            <Loader2 className="w-7 h-7 text-[#00d4ff] animate-spin mb-2" />
            <p>CONECTANDO AO CÉREBRO DIGITAL GEMINI...</p>
            <p className="text-[9px] text-zinc-500 mt-1">Computando frequências, alinhando batidas e extraindo harmônicos.</p>
          </div>
        ) : response ? (
          <div className="whitespace-pre-line text-zinc-200">
            {response}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center text-zinc-500 py-4">
            <Compass className="w-8 h-8 text-zinc-700" />
            <p className="max-w-[260px] text-[10px]">
              {getPlaceholderText()}
            </p>
            {tracks.length === 0 && (
              <span className="text-[9px] text-red-500 font-bold uppercase mt-1 tracking-wider">Carregue ou crie beats para iniciar</span>
            )}
          </div>
        )}
      </div>

    </div>
  );
}
