import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  getSmartMatchAiSettings,
  updateSmartMatchAiSettings,
} from "@/lib/smart-match-ai-settings";
import {
  OLLAMA_MATCH_MODELS,
  OPENROUTER_CHAT_MODELS,
  OPENROUTER_DECISIONS_MODELS,
  smartMatchAiOptions,
} from "@/lib/smart-match-models";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const settings = await getSmartMatchAiSettings();
  return NextResponse.json(
    {
      settings,
      catalog: {
        ollama: OLLAMA_MATCH_MODELS,
        openrouterChat: OPENROUTER_CHAT_MODELS,
        openrouterDecisions: OPENROUTER_DECISIONS_MODELS,
        /** @deprecated */
        openrouter: OPENROUTER_CHAT_MODELS,
      },
      localOnly: process.env.NODE_ENV === "development",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (auth.user.role !== "ADMIN" && auth.user.role !== "EDITOR") {
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json(
      { error: "Model lab hanya bisa diubah di environment local/development." },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const parsed = smartMatchAiOptions.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload model tidak valid." }, { status: 400 });
    }
    const settings = await updateSmartMatchAiSettings(parsed.data, auth.user.email);
    return NextResponse.json({
      message: "Pengaturan model Smart Match disimpan.",
      settings,
    });
  } catch (error) {
    console.error("[Smart Match settings]", error);
    return NextResponse.json({ error: "Gagal menyimpan pengaturan model." }, { status: 500 });
  }
}
