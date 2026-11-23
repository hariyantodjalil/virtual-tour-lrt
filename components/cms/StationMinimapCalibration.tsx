"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MinimapDrawing } from "@/components/tour/StationMinimap";
import VirtualTourViewer from "@/components/tour/VirtualTourViewer";
import type { PanoramaScene } from "@/lib/tour-types";
import { floorplanCanvasWidthCss } from "@/lib/station-floorplan";
import type { MinimapAsset, MinimapPoint } from "@/lib/station-minimap";
import { normalizeYaw } from "@/lib/spatial/geometry/spherical";

export type MinimapCalibration = {
  levelId: string;
  sceneId: string;
  sceneTitle: string;
  panorama: PanoramaScene;
};

type Point = Pick<MinimapPoint, "x" | "y">;
type UnitPlacement = {
  id: string;
  spaceId: string | null;
  layerId: string;
  x: number;
  y: number;
  kind: string;
  rotation: number;
  name: string;
  spaceType: string;
  status: string;
};
type CalibrationData = {
  assets: MinimapAsset[];
  selectedSourceKey: string | null;
  pointBySource: Record<string, MinimapPoint | null>;
  unitPlacements?: UnitPlacement[];
};

const center = { x: 0.5, y: 0.5 };
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export default function StationMinimapCalibration({ stationId, selection, onClose, onSave, embedded = false, showPanorama = true, floorplanRevision = 0 }: {
  stationId: string;
  selection: MinimapCalibration;
  onClose: () => void;
  onSave: () => void;
  /** Render panel tanpa Dialog sendiri; dipakai dialog Denah & Minimap bertab. */
  embedded?: boolean;
  showPanorama?: boolean;
  /** Naik setelah Layer & Unit disimpan — refetch icon unit tanpa reset posisi kamera draft. */
  floorplanRevision?: number;
}) {
  const endpoint = `/api/cms/virtual-tour/${encodeURIComponent(stationId)}/minimap`;
  const selectionKey = `${selection.levelId}:${selection.sceneId}`;
  const [data, setData] = useState<CalibrationData | null>(null);
  const [sourceKey, setSourceKey] = useState("");
  const [point, setPoint] = useState<(Point & { yawOffset?: number }) | undefined>();
  const [cursor, setCursor] = useState(center);
  const [step, setStep] = useState<"position" | "direction">("position");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [readySource, setReadySource] = useState("");
  const loadedFor = useRef("");
  const asset = data?.assets.find(item => item.sourceKey === sourceKey);
  const ready = Boolean(asset && readySource === sourceKey);
  const canCalibrate = ready && Boolean(selection.panorama.panoramaUrl);
  const unitMarkers = asset
    ? (data?.unitPlacements ?? [])
        .filter((placement) => placement.layerId === asset.layerId)
        .map((placement) => ({
          id: placement.id,
          x: placement.x / asset.width,
          y: placement.y / asset.height,
          label: placement.name,
          assetKind: placement.kind,
          spaceType: placement.spaceType,
          rotation: placement.rotation,
          available: placement.status === "TERSEDIA",
        }))
    : [];
  const cameraYaw = useRef<number | null>(null);
  const mapPane = useRef<HTMLDivElement>(null);
  const initialYaw = selection.panorama.initialView?.yaw ?? 0;
  const attachPanorama = useCallback((element: HTMLDivElement | null) => {
    if (!element) cameraYaw.current = null;
  }, []);
  const updateCameraYaw = useCallback((yaw: number) => {
    cameraYaw.current = yaw;
    mapPane.current?.style.setProperty("--minimap-yaw", `${yaw}deg`);
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const softRefresh = loadedFor.current === selectionKey;
    const query = new URLSearchParams({
      level: selection.levelId,
      scene: selection.sceneId,
      viewfinder: "1",
    });
    async function load() {
      try {
        const response = await fetch(`${endpoint}?${query}`, { signal: abort.signal });
        if (!response.ok) throw new Error("Gagal memuat denah stasiun.");
        const loaded: CalibrationData = await response.json();
        if (abort.signal.aborted) return;
        setData(loaded);
        if (softRefresh) {
          // Layer & Unit baru disimpan: update acuan unit, pertahankan draft posisi/arah.
          setSourceKey(prev => (
            loaded.assets.some(item => item.sourceKey === prev)
              ? prev
              : loaded.selectedSourceKey ?? (loaded.assets.length === 1 ? loaded.assets[0].sourceKey : "")
          ));
          return;
        }
        const source = loaded.selectedSourceKey ?? (loaded.assets.length === 1 ? loaded.assets[0].sourceKey : "");
        setSourceKey(source);
        setPoint(loaded.pointBySource[source] ?? undefined);
        loadedFor.current = selectionKey;
      } catch {
        if (!abort.signal.aborted) setError("Gagal memuat denah stasiun.");
      }
    }
    void load();
    return () => abort.abort();
  }, [endpoint, selection.levelId, selection.sceneId, selectionKey, floorplanRevision]);

  function selectAsset(source: string) {
    setSourceKey(source);
    setReadySource("");
    setPoint(data?.pointBySource[source] ?? undefined);
    setStep("position");
    setCursor(center);
    setError("");
  }

  function place(target: Point) {
    setError("");
    if (step === "position" || !point) {
      setPoint(target);
      setStep("direction");
      return;
    }
    if (!asset) return;
    const yaw = cameraYaw.current;
    if (yaw === null) {
      setError("Tunggu panorama selesai dimuat sebelum menentukan arah.");
      return;
    }
    const dx = (target.x - point.x) * asset.width;
    const dy = (target.y - point.y) * asset.height;
    if (Math.hypot(dx, dy) < Math.min(asset.width, asset.height) * 0.03) {
      setError("Pilih titik acuan yang lebih jauh dari posisi scene.");
      return;
    }
    const bearing = Math.atan2(dx, -dy) * 180 / Math.PI;
    setPoint({ ...point, yawOffset: normalizeYaw(bearing - yaw) });
  }

  async function save() {
    if (!canCalibrate || point?.yawOffset === undefined || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ levelId: selection.levelId, sceneId: selection.sceneId, sourceKey, point }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(result?.error ?? "Gagal menyimpan minimap.");
        return;
      }
      onSave();
    } catch {
      setError("Koneksi terputus saat menyimpan minimap.");
    } finally {
      setSaving(false);
    }
  }

  const panel = <>
    <div ref={mapPane} className="@container min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {data && data.assets.length > 0 && (
          <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
            Denah lantai
            <select value={sourceKey} onChange={event => selectAsset(event.target.value)} disabled={saving}
              className="h-9 w-full rounded-lg border border-[var(--work-line)] bg-[var(--work-bg)] px-3 text-[var(--work-text)] @[26rem]:w-auto">
              <option value="">Pilih denah</option>
              {data.assets.map(item => {
                const sameName = data.assets.filter(candidate => candidate.name === item.name);
                const occurrence = sameName.indexOf(item) + 1;
                return <option key={item.sourceKey} value={item.sourceKey}>{item.name}{sameName.length > 1 ? ` (${occurrence})` : ""}</option>;
              })}
            </select>
          </label>
        )}
        {asset && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant={step === "position" ? "default" : "outline"}
              onClick={() => setStep("position")} aria-pressed={step === "position"} disabled={!canCalibrate || saving}>
              Posisi scene
            </Button>
            <Button type="button" size="sm" variant={step === "direction" ? "default" : "outline"}
              onClick={() => setStep("direction")} aria-pressed={step === "direction"} disabled={!canCalibrate || !point || saving}>
              Arah pandang
            </Button>
          </div>
        )}
      </div>
      {asset && (
        <p className="text-sm text-[var(--work-muted)]">
          {!selection.panorama.panoramaUrl ? "Muat panorama untuk mengatur posisi dan arah pandang."
            : step === "position"
              ? `Pilih posisi kamera di denah${unitMarkers.length ? ` · ${unitMarkers.length} icon unit sebagai acuan` : ""}.`
              : "Putar panorama sampai bidikan mengarah ke acuan, lalu klik acuan itu di denah."}
        </p>
      )}
      <div className="grid min-w-0 gap-3 @[38rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section aria-label="Panorama 360°" className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-semibold">Panorama 360°</h3>
          <div className="relative h-[clamp(9rem,22dvh,14rem)] @[38rem]:h-auto @[38rem]:min-h-64 @[38rem]:flex-1 overflow-hidden rounded-lg border border-[var(--work-line)] bg-[#0a0f18]">
            {showPanorama && selection.panorama.panoramaUrl && (
              <div ref={attachPanorama} className="h-full">
                <VirtualTourViewer scenes={[selection.panorama]} stationName={selection.sceneTitle}
                  hideSceneBar autoRotateControlContainer={null} onViewYawChange={updateCameraYaw} />
                <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-20 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/90 bg-black/25 shadow-sm">
                  <span className="size-1 rounded-full bg-white" />
                </span>
              </div>
            )}
            {!selection.panorama.panoramaUrl && <p className="grid h-full place-items-center p-4 text-center text-sm text-white">Panorama scene belum tersedia.</p>}
          </div>
        </section>
        <section aria-label="Denah" className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-semibold">Denah</h3>
          <div className="grid flex-1 place-items-center rounded-lg border border-[var(--work-line)] bg-[var(--work-bg)] p-1">
            {!data && !error && <p role="status" className="p-3 text-sm">Memuat denah…</p>}
            {data && data.assets.length === 0 && <p className="p-3 text-sm">Denah stasiun ini belum tersedia.</p>}
            {data && data.assets.length > 0 && !asset && <p className="p-3 text-sm">Pilih denah lantai untuk menempatkan scene.</p>}
            {asset && (
              <div
                className="relative mx-auto overflow-hidden rounded-lg bg-slate-50 ring-1 ring-[var(--work-line)]"
                style={{ aspectRatio: asset.width / asset.height, width: floorplanCanvasWidthCss(asset.width, asset.height) }}>
                {/* Gambar di luar <button disabled> — Chrome mengaburkan isi tombol disabled. */}
                <MinimapDrawing
                  key={sourceKey}
                  asset={asset}
                  point={point}
                  yaw={initialYaw}
                  unitMarkers={unitMarkers}
                  onImageLoad={() => setReadySource(sourceKey)}
                />
                <button type="button" aria-label="Atur titik pada denah. Gunakan tombol panah, lalu Enter untuk memilih."
                  aria-disabled={!canCalibrate || saving}
                  tabIndex={canCalibrate && !saving ? 0 : -1}
                  onKeyDown={event => {
                    if (!canCalibrate || saving) return;
                    const increments: Record<string, Point> = {
                      ArrowLeft: { x: -0.02, y: 0 }, ArrowRight: { x: 0.02, y: 0 },
                      ArrowUp: { x: 0, y: -0.02 }, ArrowDown: { x: 0, y: 0.02 },
                    };
                    const move = increments[event.key];
                    if (!move) return;
                    event.preventDefault();
                    event.stopPropagation();
                    setCursor(prev => ({ x: clamp(prev.x + move.x), y: clamp(prev.y + move.y) }));
                  }}
                  onClick={event => {
                    if (!canCalibrate || saving) return;
                    if (event.detail === 0) { place(cursor); return; }
                    const rect = event.currentTarget.getBoundingClientRect();
                    place({ x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) });
                  }}
                  className={`group absolute inset-0 size-full focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E31E2D] ${
                    canCalibrate && !saving ? "cursor-crosshair" : "pointer-events-none cursor-default"
                  }`}>
                  <span aria-hidden="true" className="pointer-events-none absolute hidden size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black bg-white group-focus-visible:block"
                    style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%` }} />
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>}
    </div>
    <div className="shrink-0 flex flex-row flex-wrap justify-end gap-2 border-t border-[var(--work-line)] px-4 py-3 sm:px-6">
      {!embedded && <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Batal</Button>}
      <Button type="button" onClick={() => void save()} disabled={!canCalibrate || point?.yawOffset === undefined || saving}>
        {saving ? "Menyimpan…" : "Simpan minimap"}
      </Button>
    </div>
  </>;

  if (embedded) return panel;

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="flex max-w-4xl flex-col gap-0 overflow-hidden border border-[var(--work-line)] bg-[var(--work-surface)] p-0 text-[var(--work-text)]">
        <DialogHeader className="shrink-0 border-b border-[var(--work-line)] px-4 py-4 pr-14 text-left sm:px-6 sm:pr-14">
          <DialogTitle>Posisi di minimap</DialogTitle>
          <DialogDescription className="text-[var(--work-muted)]">{selection.sceneTitle}</DialogDescription>
        </DialogHeader>
        {panel}
      </DialogContent>
    </Dialog>
  );
}
