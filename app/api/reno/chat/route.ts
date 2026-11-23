import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  stepCountIs,
  streamText,
  type ModelMessage,
} from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { NextRequest, NextResponse } from "next/server";
import { requireRole, type UserRole } from "@/lib/auth";
import { parseJsonRequest } from "@/lib/api-validation";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { renoInstructionsWithContext } from "@/lib/reno-explain";
import { getRenoCatalogContext } from "@/lib/reno-catalog.server";
import { redactRenoText, renoChatRequestSchema } from "@/lib/reno-request";
import { consumeAiProviderBudget, consumeRenoQuota } from "@/lib/ai-usage-budget.server";
import {
  classifyRenoUserMessage,
  extractLatestUserText,
  isRenoJailbreakText,
  renoGuardRefusal,
  wrapRenoAssistantContent,
  wrapRenoUserContent,
} from "@/lib/reno-guard";
import { isRenoHybridSafeChipId, resolveRenoHybridReply } from "@/lib/reno-hybrid";
import { renoChatTools } from "@/lib/reno-tools";
import { defaultModelForTier, resolveOllamaModel, resolveOpenRouterModel } from "@/lib/smart-match-models";

export const maxDuration = 30;

const roles: UserRole[] = ["MITRA", "ADMIN", "EDITOR"];
const privateHeaders = { "Cache-Control": "private, no-store" };

/** ~5 turn terakhir — hemat TTFT tanpa memotong konteks chip naratif. */
const RENO_CHAT_HISTORY_LIMIT = 10;

function openRouterClient(apiKey: string) {
  return createOpenAI({
    apiKey,
    baseURL: "https://openrouter.ai/api/v1",
    name: "openrouter",
  });
}

function ollamaClient(apiKey: string) {
  return createOpenAI({
    apiKey,
    baseURL: "https://ollama.com/v1",
    name: "ollama",
  });
}

function resolveChatModel() {
  const openRouterKey = process.env.OPEN_ROUTER_API_KEY?.trim();
  if (openRouterKey) {
    const modelId = resolveOpenRouterModel("google/gemini-3.1-flash-lite", undefined, "chat");
    return {
      model: openRouterClient(openRouterKey).chat(modelId),
      modelId,
      provider: "openrouter" as const,
    };
  }

  const ollamaKey = process.env.OLLAMA_API_KEY?.trim();
  if (ollamaKey) {
    const modelId = resolveOllamaModel(undefined) || defaultModelForTier("ollama", "low");
    return {
      model: ollamaClient(ollamaKey).chat(modelId),
      modelId,
      provider: "ollama" as const,
    };
  }

  return null;
}

function renoTextResponse(text: string) {
  const id = generateId();
  return createUIMessageStreamResponse({
    headers: privateHeaders,
    stream: createUIMessageStream({
      execute({ writer }) {
        writer.write({ type: "start" });
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: text });
        writer.write({ type: "text-end", id });
        writer.write({ type: "finish" });
      },
    }),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, roles);
  if ("error" in auth) {
    return NextResponse.json({ error: "LOGIN_REQUIRED" }, { status: auth.status, headers: privateHeaders });
  }

  const limit = consumeRateLimit(request, "reno-chat", {
    limit: 20,
    windowMs: 60_000,
    subject: auth.user.userId,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "RATE_LIMIT" },
      { status: 429, headers: { ...privateHeaders, ...rateLimitHeaders(limit) } },
    );
  }

  const parsed = await parseJsonRequest(request, renoChatRequestSchema, 48_000);
  if (!parsed.success) return parsed.response;

  const messages = parsed.data.messages;
  const language = parsed.data.language ?? "id";
  const latestUserText = extractLatestUserText(messages);
  const hasConversation =
    messages.some((message) => message.role === "assistant")
    || messages.filter((message) => message.role === "user").length > 1;

  // Scan seluruh pesan user di history untuk jailbreak tersembunyi di turn sebelumnya.
  for (const message of messages) {
    if (message.role !== "user") continue;
    const text = redactRenoText(
      message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n").trim(),
    );
    if (text && isRenoJailbreakText(text)) {
      return renoTextResponse(renoGuardRefusal("jailbreak", language));
    }
  }

  const guard = classifyRenoUserMessage(latestUserText, { hasConversation });
  if (!guard.allow) {
    return renoTextResponse(renoGuardRefusal(guard.reason, language));
  }

  try {
    const catalog = await getRenoCatalogContext(
      parsed.data.matchContext?.matches.map(unit => unit.id) ?? [],
      parsed.data.unitFocus?.id,
    );

    // Kuota harian dihitung untuk semua balasan Reno (termasuk hybrid tanpa LLM).
    const quota = await consumeRenoQuota(auth.user.userId);
    if (!quota.allowed) {
      return NextResponse.json({ error: "DAILY_LIMIT" }, {
        status: 429,
        headers: { ...privateHeaders, "Retry-After": String(quota.retryAfter) },
      });
    }

    const chipId = parsed.data.chipId?.trim();
    if (chipId && isRenoHybridSafeChipId(chipId)) {
      const hybrid = resolveRenoHybridReply({ chipId, matchContext: catalog.matchContext, language });
      if (hybrid) return renoTextResponse(hybrid.text);
    }

    const chatModel = resolveChatModel();
    if (!chatModel) {
      return NextResponse.json({ error: "RENO_UNAVAILABLE" }, { status: 503, headers: privateHeaders });
    }

    const providerBudget = await consumeAiProviderBudget(chatModel.provider);
    if (!providerBudget.allowed) {
      return NextResponse.json({ error: "RENO_UNAVAILABLE" }, {
        status: 503,
        headers: { ...privateHeaders, "Retry-After": String(providerBudget.retryAfter) },
      });
    }

    // Sertakan user + assistant (teks) agar follow-up chip naratif tetap koheren.
    // Assistant dari klien dibungkus sebagai untrusted — anti prompt-injection multi-turn.
    const modelMessages = messages.slice(-RENO_CHAT_HISTORY_LIMIT).flatMap<ModelMessage>((message) => {
      if (message.role !== "user" && message.role !== "assistant") return [];
      const text = redactRenoText(
        message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n").trim(),
      );
      if (!text) return [];
      if (message.role === "user") {
        return [{ role: "user", content: wrapRenoUserContent(text) }];
      }
      return [{ role: "assistant", content: wrapRenoAssistantContent(text) }];
    });

    const result = streamText({
      model: chatModel.model,
      instructions: renoInstructionsWithContext(catalog.matchContext, language, catalog.unitFocus),
      messages: modelMessages,
      tools: renoChatTools(),
      // 1 tool call + jawaban teks (showRecommendedUnit / offerPortalActions).
      stopWhen: stepCountIs(2),
      maxRetries: 0,
      streamRetries: 0,
      abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]),
      onError: () => { console.warn("[Reno] Provider stream failed"); },
      maxOutputTokens: 500,
    });

    return result.toUIMessageStreamResponse({
      headers: privateHeaders,
      sendReasoning: false,
      onError: () => "RENO_STREAM_FAILED",
    });
  } catch {
    return NextResponse.json(
      { error: "RENO_STREAM_FAILED" },
      { status: 503, headers: privateHeaders },
    );
  }
}
