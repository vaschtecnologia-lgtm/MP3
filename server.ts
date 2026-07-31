/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// API endpoint for Gemini DJ Assistant
app.post("/api/gemini/analyze", async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(400).json({ error: "A chave de API GEMINI_API_KEY não está configurada no servidor." });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });

    const { tracks, currentDeckA, currentDeckB, requestType } = req.body;

    if (!tracks || tracks.length === 0) {
      return res.status(400).json({ error: "Nenhuma música carregada na biblioteca para análise." });
    }

    const trackDetailsString = tracks.map((t: any) => 
      `- "${t.name}" de ${t.artist} (${t.bpm} BPM, Tom/Key: ${t.key || "Não definido"}, Gênero: ${t.genre || "Geral"})`
    ).join("\n");

    let prompt = "";
    if (requestType === "playlist") {
      prompt = `A partir desta lista de músicas disponíveis na biblioteca de DJ do usuário:
${trackDetailsString}

Crie uma playlist recomendada em sequência ideal para DJ. Organize-as de forma que o fluxo de energia suba gradativamente (misturando BPMs de forma harmônica ou coerente). Justifique brevemente cada transição individual em 1 frase curta. 
Escreva em Português do Brasil com linguagem divertida de DJ profissional.`;
    } else if (requestType === "transition") {
      const ta = currentDeckA ? `"${currentDeckA.name}" (${currentDeckA.bpm} BPM)` : "Nenhuma";
      const tb = currentDeckB ? `"${currentDeckB.name}" (${currentDeckB.bpm} BPM)` : "Nenhuma";
      
      prompt = `O DJ tem as seguintes músicas carregadas nos decks agora:
- DECK A: ${ta}
- DECK B: ${tb}

Apresente um plano passo a passo cirúrgico e de alto nível (mantenha curto, máximo 4 pontos objetivos) sobre como fazer a transição perfeita entre elas usando o Equalizador de 3 canais (Graves, Médios, Agudos) e o Crossfader. 
Ajuste os BPMs correspondentes se necessário para mantê-las em harmonia. Escreva de forma profissional e objetiva, ideal para ler em tempo de performance.`;
    } else {
      prompt = `Com o seguinte repertório carregado no mixer:
${trackDetailsString}

Dê um conselho curto, motivador de performance (máximo de 3 parágrafos curtos) no estilo de um produtor veterano (ex: David Guetta ou DJ Alok) dando feedback sobre o repertório atual de músicas e como levantar a pista.`;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "Você é o 'DJ AI Companion', um assistente expert de performance ao vivo de DJ, mestre do beatmatching, DJing harmônico de Rekordbox e transições complexas.",
        temperature: 0.8,
      }
    });

    res.json({ result: response.text });
  } catch (error: any) {
    console.error("Gemini route error:", error);
    res.status(500).json({ error: `Erro na análise do assistente de IA: ${error?.message || error}` });
  }
});

// Setup Vite Dev Server / Static production serves
async function start() {
  if (process.env.NODE_ENV !== "production") {
    console.log("Starting server in development mode with Vite middleware...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    console.log("Starting server in production mode...");
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`DJ Applet running on http://0.0.0.0:${PORT}`);
  });
}

start();
