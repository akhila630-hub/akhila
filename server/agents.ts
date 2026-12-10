import { GoogleGenAI, Type } from '@google/genai';
import fs from 'node:fs';
import path from 'node:path';

const MODEL = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function readLocalImageAsInlinePart(imageUrl?: string | null) {
  if (!imageUrl) return null;
  try {
    let resolvedPath: string | null = null;
    if (imageUrl.startsWith('/api/uploads/')) {
      const filename = path.basename(imageUrl);
      const uploadsDir = path.resolve(process.cwd(), 'uploads');
      const candidate = path.resolve(uploadsDir, filename);
      if (candidate.startsWith(uploadsDir + path.sep) && fs.existsSync(candidate)) {
        resolvedPath = candidate;
      }
    } else if (imageUrl.startsWith('/src/assets/images/')) {
      const filename = path.basename(imageUrl);
      const assetsDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
      const candidate = path.resolve(assetsDir, filename);
      if (candidate.startsWith(assetsDir + path.sep) && fs.existsSync(candidate)) {
        resolvedPath = candidate;
      }
    }

    if (!resolvedPath) return null;
    const ext = path.extname(resolvedPath).toLowerCase();
    const mimeType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const data = fs.readFileSync(resolvedPath).toString('base64');
    return { inlineData: { mimeType, data } };
  } catch {
    return null;
  }
}

export interface LostAnalysis {
  normalized_category: string;
  primary_colors: string[];
  brand_or_model: string;
  distinctive_features: string[];
  keywords: string[];
  search_summary: string;
}

export interface FoundAnalysis {
  normalized_category: string;
  primary_colors: string[];
  brand_or_model: string;
  public_safe_summary: string;
  hidden_identifying_traits: string[];
  keywords: string[];
}

export interface MatchScoreResult {
  overall_score: number;
  text_score: number;
  visual_score: number;
  location_score: number;
  date_score: number;
  category_score: number;
  reasoning: string;
}

export interface VerificationQuestion {
  id: string;
  question: string;
  hint: string;
}

export interface VerificationEvaluation {
  approved: boolean;
  confidence: number;
  explanation: string;
}

/**
 * Agent 1 – Lost Item Agent
 * Extracts structured attributes from the lost item's image + text description.
 */
export async function runLostItemAgent(input: {
  title: string;
  category: string;
  description: string;
  location: string;
  lost_date: string;
  image_url?: string;
}): Promise<LostAnalysis> {
  const ai = getAiClient();
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  const imgPart = readLocalImageAsInlinePart(input.image_url);
  if (imgPart) parts.push(imgPart);

  parts.push({
    text: `You are Agent 1 (Lost Item Agent) in The Lost & Found Detective platform.
Analyze the submitted lost item report and image (if provided) to extract accurate, searchable structured attributes.
Title: ${input.title}
Category: ${input.category}
Description: ${input.description}
Location Lost: ${input.location}
Date Lost: ${input.lost_date}

Return concise JSON strictly matching the schema.`,
  });

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: { parts },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          normalized_category: { type: Type.STRING },
          primary_colors: { type: Type.ARRAY, items: { type: Type.STRING } },
          brand_or_model: { type: Type.STRING },
          distinctive_features: { type: Type.ARRAY, items: { type: Type.STRING } },
          keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
          search_summary: { type: Type.STRING },
        },
        required: [
          'normalized_category',
          'primary_colors',
          'brand_or_model',
          'distinctive_features',
          'keywords',
          'search_summary',
        ],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text) as LostAnalysis;
}

/**
 * Agent 2 – Found Item Agent
 * Extracts public-safe summary while strictly isolating hidden identifying traits
 * for future ownership verification.
 */
export async function runFoundItemAgent(input: {
  title: string;
  category: string;
  public_description: string;
  private_details: string;
  location: string;
  found_date: string;
  image_url?: string;
}): Promise<FoundAnalysis> {
  const ai = getAiClient();
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  const imgPart = readLocalImageAsInlinePart(input.image_url);
  if (imgPart) parts.push(imgPart);

  parts.push({
    text: `You are Agent 2 (Found Item Agent) in The Lost & Found Detective platform.
Analyze this found item submission and image (if provided).
CRITICAL PRIVACY RULE:
- "public_safe_summary" must describe only general non-identifying appearance so random visitors cannot fake a claim. NEVER include serial numbers, contents, initials, exact stickers, or private markings in public_safe_summary.
- "hidden_identifying_traits" must list 2-5 specific private identifying details (from private_details and fine visual observations) to be kept strictly server-side for ownership verification questions.

Title: ${input.title}
Category: ${input.category}
Public Description: ${input.public_description}
Private Finder Notes: ${input.private_details}
Location Found: ${input.location}
Date Found: ${input.found_date}`,
  });

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: { parts },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          normalized_category: { type: Type.STRING },
          primary_colors: { type: Type.ARRAY, items: { type: Type.STRING } },
          brand_or_model: { type: Type.STRING },
          public_safe_summary: { type: Type.STRING },
          hidden_identifying_traits: { type: Type.ARRAY, items: { type: Type.STRING } },
          keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'normalized_category',
          'primary_colors',
          'brand_or_model',
          'public_safe_summary',
          'hidden_identifying_traits',
          'keywords',
        ],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text) as FoundAnalysis;
}

/**
 * Agent 3 – Matching Agent
 * Compares a Lost Item with a Found Item across image, description, category, location, and date.
 */
export async function runMatchingAgent(
  lostItem: {
    id: number;
    title: string;
    category: string;
    description: string;
    lost_date: string;
    lost_time: string;
    location: string;
    image_url?: string;
    ai_analysis_json: string;
  },
  foundItem: {
    id: number;
    title: string;
    category: string;
    public_description: string;
    private_details: string;
    found_date: string;
    found_time: string;
    location: string;
    image_url?: string;
    ai_analysis_json: string;
  }
): Promise<MatchScoreResult> {
  const ai = getAiClient();
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  const lostImg = readLocalImageAsInlinePart(lostItem.image_url);
  if (lostImg) {
    parts.push({ text: 'Image 1 (Lost Item Photo):' });
    parts.push(lostImg);
  }

  const foundImg = readLocalImageAsInlinePart(foundItem.image_url);
  if (foundImg) {
    parts.push({ text: 'Image 2 (Found Item Photo):' });
    parts.push(foundImg);
  }

  parts.push({
    text: `You are Agent 3 (Matching Agent) in The Lost & Found Detective platform.
Compare the following Lost Item and Found Item records across five dimensions (each 0 to 100):
- text_score: description & feature alignment
- visual_score: visual similarity from images (or inferred visual description if an image is missing)
- location_score: geographic/building proximity on campus or public venue
- date_score: chronological plausibility (note: found date should normally be on or shortly after lost date; if found much earlier than lost, reduce date_score)
- category_score: exact or closely related item category match
- overall_score: calibrated weighted match confidence (0-100). If the items are clearly different objects (e.g. wallet vs laptop), overall_score MUST be below 25.

IMPORTANT PRIVACY RULE FOR "reasoning":
Write a clear 2-sentence explanation of why these records might or might not match. NEVER reveal private_details or hidden_identifying_traits from the Found Item in the reasoning text! Also remind that ownership still requires verification.

LOST ITEM #${lostItem.id}:
Title: ${lostItem.title}
Category: ${lostItem.category}
Description: ${lostItem.description}
Date/Time: ${lostItem.lost_date} ${lostItem.lost_time || ''}
Location: ${lostItem.location}
Agent 1 Analysis: ${lostItem.ai_analysis_json}

FOUND ITEM #${foundItem.id}:
Title: ${foundItem.title}
Category: ${foundItem.category}
Public Description: ${foundItem.public_description}
Private Details (internal matching only - DO NOT LEAK in reasoning): ${foundItem.private_details}
Date/Time: ${foundItem.found_date} ${foundItem.found_time || ''}
Location: ${foundItem.location}
Agent 2 Analysis: ${foundItem.ai_analysis_json}`,
  });

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: { parts },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overall_score: { type: Type.INTEGER },
          text_score: { type: Type.INTEGER },
          visual_score: { type: Type.INTEGER },
          location_score: { type: Type.INTEGER },
          date_score: { type: Type.INTEGER },
          category_score: { type: Type.INTEGER },
          reasoning: { type: Type.STRING },
        },
        required: [
          'overall_score',
          'text_score',
          'visual_score',
          'location_score',
          'date_score',
          'category_score',
          'reasoning',
        ],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as MatchScoreResult;
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  return {
    overall_score: clamp(parsed.overall_score),
    text_score: clamp(parsed.text_score),
    visual_score: clamp(parsed.visual_score),
    location_score: clamp(parsed.location_score),
    date_score: clamp(parsed.date_score),
    category_score: clamp(parsed.category_score),
    reasoning: String(parsed.reasoning || 'Compared descriptions, visual attributes, location, and timestamps.'),
  };
}

/**
 * Agent 4A – Verification Question Generator
 * Generates 3 tailored ownership questions using the Found Item's hidden details
 * WITHOUT leaking the answers inside the questions.
 */
export async function generateVerificationQuestions(input: {
  lostTitle: string;
  lostDescription: string;
  foundTitle: string;
  foundPublicDescription: string;
  foundPrivateDetails: string;
  foundAiAnalysisJson: string;
}): Promise<VerificationQuestion[]> {
  const ai = getAiClient();

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: `You are Agent 4 (Verification & Notification Agent) in The Lost & Found Detective platform.
Generate exactly 3 targeted, fair ownership verification questions to confirm whether the claimant is the rightful owner of the found item.

STRICT RULES:
1. Base the questions on the Found Item's private_details and hidden_identifying_traits.
2. NEVER reveal the answer or give away specific private details inside the question text (e.g., ask "What specific cards or receipts were inside the wallet?" instead of "Was there a Bean & Leaf card inside?").
3. Keep questions concise, natural, and answerable by the true owner in 1-2 sentences.

Lost Report Title: ${input.lostTitle}
Lost Report Description: ${input.lostDescription}
Found Item Public Summary: ${input.foundPublicDescription}
Found Item Hidden Private Details: ${input.foundPrivateDetails}
Found Item Agent 2 Analysis: ${input.foundAiAnalysisJson}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            question: { type: Type.STRING },
            hint: { type: Type.STRING },
          },
          required: ['id', 'question', 'hint'],
        },
      },
    },
  });

  const text = (response.text ?? '[]').trim();
  const parsed = JSON.parse(text) as VerificationQuestion[];
  return parsed.slice(0, 3);
}

/**
 * Agent 4B – Verification Evaluator
 * Compares claimant answers against hidden ground-truth details of the Found Item.
 */
export async function evaluateVerificationAnswers(input: {
  foundTitle: string;
  foundPublicDescription: string;
  foundPrivateDetails: string;
  foundAiAnalysisJson: string;
  qaPairs: Array<{ question: string; answer: string }>;
}): Promise<VerificationEvaluation> {
  const ai = getAiClient();

  const formattedQa = input.qaPairs
    .map((p, idx) => `Q${idx + 1}: ${p.question}\nClaimant Answer ${idx + 1}: ${p.answer}`)
    .join('\n\n');

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: `You are Agent 4 (Verification & Notification Agent) evaluating an ownership claim.
Compare the claimant's answers against the hidden ground-truth facts of the Found Item.
- Approve ONLY if the claimant demonstrates genuine, specific knowledge consistent with the hidden details (minor wording differences or partial recall of 2 out of 3 details is acceptable if clearly authentic; vague guesses or contradictions MUST be denied).
- NEVER leak exact unmentioned private details in the explanation if denied!

Found Item: ${input.foundTitle}
Public Description: ${input.foundPublicDescription}
Hidden Ground-Truth Private Details: ${input.foundPrivateDetails}
Hidden Agent 2 Analysis: ${input.foundAiAnalysisJson}

Claimant Q&A Responses:
${formattedQa}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          approved: { type: Type.BOOLEAN },
          confidence: { type: Type.INTEGER },
          explanation: { type: Type.STRING },
        },
        required: ['approved', 'confidence', 'explanation'],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as VerificationEvaluation;
  return {
    approved: Boolean(parsed.approved),
    confidence: Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 0))),
    explanation: String(parsed.explanation || 'Verification responses evaluated against hidden item records.'),
  };
}
