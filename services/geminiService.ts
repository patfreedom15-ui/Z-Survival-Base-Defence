import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const getDayNarrative = async (day: number, isNight: boolean, survivorsHealth: number, baseStatus: string): Promise<string> => {
  try {
    const prompt = `
      Contexte: Jeu de survie zombie "Z-Survival".
      Situation actuelle:
      - Jour: ${day}
      - Moment: ${isNight ? "La nuit tombe (Vague de zombies)" : "Le soleil se lève (Phase de collecte)"}
      - Santé du joueur: ${survivorsHealth}%
      - État de la base: ${baseStatus}
      
      Tâche: Génère une phrase courte (max 20 mots), atmosphérique et immersive en français pour décrire la situation. 
      Si c'est la nuit, sois menaçant. Si c'est le jour, sois encourageant mais prudent.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingBudget: 0 } // Speed over deep thought
      }
    });

    return response.text?.trim() || "Survivre à tout prix...";
  } catch (error) {
    console.error("Gemini narrative failed", error);
    return isNight ? "Ils arrivent..." : "Un nouveau jour se lève.";
  }
};
