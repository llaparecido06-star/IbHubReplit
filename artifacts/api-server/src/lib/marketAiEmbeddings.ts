import OpenAI from "openai";
import { PROVIDER_TIMEOUTS_MS } from "./providerTimeouts.js";

const EMBEDDING_MODEL = "text-embedding-3-small";
let embeddingsClient: OpenAI | null = null;

function getEmbeddingsClient(): OpenAI {
  if (embeddingsClient) return embeddingsClient;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Embeddings da IA de Mercado indisponíveis: configure OPENAI_API_KEY nos Secrets.",
    );
  }

  // Replit's AI Integrations proxy supports chat, but not the embeddings API.
  // Embeddings therefore use the direct OpenAI key rather than the chat proxy.
  embeddingsClient = new OpenAI({ apiKey, timeout: PROVIDER_TIMEOUTS_MS.openAi });
  return embeddingsClient;
}

export async function createMarketAiEmbeddings(input: string | string[]): Promise<number[][]> {
  const response = await getEmbeddingsClient().embeddings.create({
    model: EMBEDDING_MODEL,
    input,
  });
  return response.data.map((item) => item.embedding);
}