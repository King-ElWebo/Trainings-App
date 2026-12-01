import { GoogleGenAI, Type, type Part } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";

export const maxDuration = 60;

const aiItemSchema = z.object({
  name: z.string().min(1),
  amountG: z.number().nonnegative(),
  kcal: z.number().nonnegative(),
  protein: z.number().nonnegative(),
  carbs: z.number().nonnegative(),
  fat: z.number().nonnegative(),
  fiber: z.number().nonnegative(),
  sugar: z.number().nonnegative(),
  salt: z.number().nonnegative(),
  confidence: z.enum(["high", "medium", "low"]),
});

const aiScanResultSchema = z.object({
  mealName: z.string().min(1),
  notes: z.string(),
  items: z.array(aiItemSchema).min(1),
});

export type AiScanResult = z.infer<typeof aiScanResultSchema>;

const SYSTEM_PROMPT = `Du bist ein präziser deutschsprachiger Ernährungs- und Makro-Analyst.
Analysiere die bereitgestellten Eingaben (Foto, Sprachmemo und/oder Textbeschreibung einer Mahlzeit) und zerlege die Mahlzeit realistisch in ihre Einzelzutaten.
Regeln:
1. Berücksichtige auch versteckte Kalorien wie Bratöl, Butter, Dressings oder Saucen, wenn sie sichtbar sind oder erwähnt wurden.
2. Wenn der Nutzer konkrete Grammangaben nennt (z. B. "200g Hühnerbrust", "80g Reis roh"), halte dich strikt an diese Mengenangaben.
3. Schätze bei fehlenden Grammangaben realistische Alltagsportionen in Gramm und setze \`confidence\` ehrlich ("high", "medium" oder "low").
4. Alle Nährwerte (\`kcal\`, \`protein\`, \`carbs\`, \`fat\`, \`fiber\`, \`sugar\`, \`salt\`) gelten für die angegebene \`amountG\`-Menge (nicht pro 100g).
5. Antworte ausschließlich auf Deutsch und exakt im vorgegebenen JSON-Schema.`;

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY ist nicht konfiguriert. Bitte trage deinen Google AI Studio Key in .env.local (oder den Vercel Environment Variables) ein.",
        },
        { status: 503 },
      );
    }

    const formData = await request.formData();
    const imageEntry = formData.get("image");
    const audioEntry = formData.get("audio");
    const textEntry = formData.get("text");

    const textPrompt =
      typeof textEntry === "string" ? textEntry.trim() : "";

    const parts: Part[] = [];

    if (imageEntry instanceof File && imageEntry.size > 0) {
      const buf = Buffer.from(await imageEntry.arrayBuffer());
      parts.push({
        inlineData: {
          mimeType: imageEntry.type || "image/jpeg",
          data: buf.toString("base64"),
        },
      });
    }

    if (audioEntry instanceof File && audioEntry.size > 0) {
      const buf = Buffer.from(await audioEntry.arrayBuffer());
      const cleanMime = (audioEntry.type || "audio/webm").split(";")[0];
      parts.push({
        inlineData: {
          mimeType: cleanMime,
          data: buf.toString("base64"),
        },
      });
    }

    if (textPrompt) {
      parts.push({
        text: `Nutzerbeschreibung: ${textPrompt}`,
      });
    } else if (parts.length > 0) {
      parts.push({
        text: "Bitte analysiere die gezeigte/gesprochene Mahlzeit und zerlege sie in Einzelzutaten mit Nährwerten.",
      });
    }

    if (parts.length === 0) {
      return NextResponse.json(
        {
          error:
            "Bitte mindestens ein Foto, eine Sprachaufnahme oder eine Textbeschreibung angeben.",
        },
        { status: 400 },
      );
    }

    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            mealName: { type: Type.STRING },
            notes: { type: Type.STRING },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  amountG: { type: Type.NUMBER },
                  kcal: { type: Type.NUMBER },
                  protein: { type: Type.NUMBER },
                  carbs: { type: Type.NUMBER },
                  fat: { type: Type.NUMBER },
                  fiber: { type: Type.NUMBER },
                  sugar: { type: Type.NUMBER },
                  salt: { type: Type.NUMBER },
                  confidence: {
                    type: Type.STRING,
                    enum: ["high", "medium", "low"],
                  },
                },
                required: [
                  "name",
                  "amountG",
                  "kcal",
                  "protein",
                  "carbs",
                  "fat",
                  "fiber",
                  "sugar",
                  "salt",
                  "confidence",
                ],
              },
            },
          },
          required: ["mealName", "notes", "items"],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "KI-Modell hat keine Antwort geliefert." },
        { status: 502 },
      );
    }

    const parsedJson: unknown = JSON.parse(rawText);
    const validated = aiScanResultSchema.safeParse(parsedJson);

    if (!validated.success) {
      return NextResponse.json(
        {
          error: "KI-Antwort entsprach nicht dem erwarteten Format.",
          details: validated.error.flatten(),
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      result: validated.data,
    });
  } catch (error) {
    console.error("AI-Scan-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "KI-Analyse fehlgeschlagen.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
