import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseJsonRequest } from "@/lib/api-validation";
import { z } from "zod";

type Params = { params: Promise<{ stationId: string }> };

export const dynamic = "force-dynamic";
export const revalidate = 0;

const defaultSceneSchema = z
  .object({
    sceneId: z.string().trim().min(1).max(128).nullable(),
  })
  .strict();

/** Ambil data StationVirtualTour (defaultSceneId + editorSettings) untuk stasiun. */
export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { stationId } = await params;
  const record = await prisma.stationVirtualTour.findUnique({ where: { stationId } });
  return NextResponse.json({ data: record?.data ?? {} }, {
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" },
  });
}

/** Set scene awal (defaultSceneId) di StationVirtualTour.data. */
export async function PUT(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { stationId } = await params;
  const parsed = await parseJsonRequest(request, defaultSceneSchema);
  if (!parsed.success) return parsed.response;

  const { sceneId } = parsed.data;

  if (sceneId !== null) {
    const scene = await prisma.virtualTourScene.findUnique({
      where: { stationId_sceneId: { stationId, sceneId } },
      select: { sceneId: true },
    });
    if (!scene) {
      return NextResponse.json({ error: "Scene tidak ditemukan untuk stasiun ini" }, { status: 404 });
    }
  }

  const existing = await prisma.stationVirtualTour.findUnique({ where: { stationId } });
  const existingData = (existing?.data ?? {}) as Record<string, unknown>;
  const record = await prisma.stationVirtualTour.upsert({
    where: { stationId },
    create: { stationId, data: { defaultSceneId: sceneId } },
    update: { data: { ...existingData, defaultSceneId: sceneId } },
  });

  return NextResponse.json({ data: record.data }, {
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" },
  });
}
