"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { ImageIcon, LayoutGrid, Map as MapIcon, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cmsUi } from "@/lib/cms-ui";
import { getS3ProxyUrl } from "@/lib/s3-utils";
import StationFloorplanEditor from "@/components/cms/StationFloorplanEditor";
import StationMinimapCalibration, { type MinimapCalibration } from "@/components/cms/StationMinimapCalibration";

type Tab = "layer" | "scene";

export type MapDialogScene = {
  sceneId: string;
  title: string;
  levelId: string;
  levelLabel: string;
  areaLabel?: string | null;
  thumbnailUrl?: string | null;
  panoramaUrl: string;
};

const TABS: { id: Tab; label: string; icon: typeof MapIcon }[] = [
  { id: "layer", label: "Layer & Unit", icon: LayoutGrid },
  { id: "scene", label: "Posisi Scene", icon: MapIcon },
];

/**
 * Satu pintu untuk denah stasiun: layer/pin unit (StationFloorplanEditor)
 * dan penempatan scene di minimap (StationMinimapCalibration).
 * Datanya tetap dua endpoint terpisah; hanya permukaan dialognya disatukan.
 */
export default function StationMapDialog({
  stationId,
  open,
  onClose,
  stationName,
  minimapSelection,
  scenes = [],
  onSelectScene,
  onMinimapSaved,
}: {
  stationId: string;
  open: boolean;
  onClose: () => void;
  stationName?: string;
  /** Konteks scene aktif untuk tab Posisi Scene; null bila belum ada scene terpilih. */
  minimapSelection: MinimapCalibration | null;
  /** Daftar scene editor — untuk ganti scene tanpa tutup dialog. */
  scenes?: MapDialogScene[];
  onSelectScene?: (sceneId: string) => void;
  onMinimapSaved?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("layer");
  /** Naik setelah Layer & Unit tersimpan agar tab Posisi Scene refetch icon unit. */
  const [floorplanRevision, setFloorplanRevision] = useState(0);
  const [sceneQuery, setSceneQuery] = useState("");
  const canOpenSceneTab = Boolean(minimapSelection) || scenes.length > 0;

  const groupedScenes = useMemo(() => {
    const q = sceneQuery.trim().toLowerCase();
    const filtered = scenes.filter((scene) => {
      if (!q) return true;
      return (
        scene.title.toLowerCase().includes(q)
        || scene.sceneId.toLowerCase().includes(q)
        || scene.levelLabel.toLowerCase().includes(q)
        || (scene.areaLabel ?? "").toLowerCase().includes(q)
      );
    });
    const byLevel = new Map<string, { levelId: string; levelLabel: string; items: MapDialogScene[] }>();
    for (const scene of filtered) {
      const existing = byLevel.get(scene.levelId);
      if (existing) {
        existing.items.push(scene);
      } else {
        byLevel.set(scene.levelId, {
          levelId: scene.levelId,
          levelLabel: scene.levelLabel,
          items: [scene],
        });
      }
    }
    return [...byLevel.values()];
  }, [scenes, sceneQuery]);

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className={`flex max-h-[min(92dvh,56rem)] w-[calc(100vw-1rem)] max-w-7xl flex-col gap-0 overflow-hidden border p-0 ${cmsUi.modal}`}>
        <DialogHeader className={`shrink-0 border-b px-4 py-4 pr-14 text-left sm:px-6 sm:pr-14 ${cmsUi.hairline}`}>
          <DialogTitle>Denah stasiun</DialogTitle>
          <DialogDescription className={cmsUi.muted}>
            {stationName ?? "Denah lantai, pin unit komersial, dan posisi scene di minimap"}
          </DialogDescription>
        </DialogHeader>

        <div className={`flex shrink-0 flex-wrap items-center gap-1.5 border-b px-4 py-2 sm:px-6 ${cmsUi.hairline}`}
          role="tablist" aria-label="Bagian denah stasiun">
          {TABS.map(item => {
            const active = tab === item.id;
            const disabled = item.id === "scene" && !canOpenSceneTab;
            const Icon = item.icon;
            return <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`map-panel-${item.id}`}
              id={`map-tab-${item.id}`}
              disabled={disabled}
              title={disabled ? "Belum ada scene untuk dikalibrasi." : undefined}
              onClick={() => setTab(item.id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D81435] disabled:cursor-not-allowed disabled:opacity-40 ${
                active
                  ? "bg-[#D81435] text-white"
                  : "bg-[var(--work-subtle)] text-[var(--work-muted)] hover:text-[var(--work-text)]"
              }`}
            >
              <Icon aria-hidden="true" className="size-3.5" />
              {item.label}
            </button>;
          })}
        </div>

        <div id={`map-panel-${tab}`} role="tabpanel" aria-labelledby={`map-tab-${tab}`}
          className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Kedua panel tetap ter-mount agar pin/posisi yang belum disimpan tidak hilang saat pindah tab. */}
          <div className={tab === "layer" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <StationFloorplanEditor
              stationId={stationId}
              open={open}
              onClose={onClose}
              embedded
              onFloorplanSaved={() => setFloorplanRevision(n => n + 1)}
            />
          </div>
          <div className={tab === "scene" ? "flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row" : "hidden"}>
            {scenes.length > 0 && (
              <aside
                aria-label="Daftar scene"
                className={`flex max-h-32 shrink-0 flex-col border-b md:max-h-none md:w-[clamp(11rem,18vw,16.5rem)] md:border-r md:border-b-0 ${cmsUi.hairline}`}
              >
                <div className="shrink-0 space-y-2 border-b px-3 py-2.5 sm:px-3" style={{ borderColor: "var(--work-line)" }}>
                  <p className="hidden text-xs font-semibold text-[var(--work-text)] md:block">Scene</p>
                  <label className="relative block">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--work-muted)]" />
                    <input
                      type="search"
                      aria-label="Cari scene"
                      value={sceneQuery}
                      onChange={(event) => setSceneQuery(event.target.value)}
                      placeholder="Cari scene…"
                      className="h-8 w-full rounded-lg border border-[var(--work-line)] bg-[var(--work-bg)] pl-8 pr-2 text-xs text-[var(--work-text)] placeholder:text-[var(--work-muted)]"
                    />
                  </label>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
                  {groupedScenes.length === 0 && (
                    <p className={`px-1 py-2 text-xs ${cmsUi.muted}`}>Tidak ada scene yang cocok.</p>
                  )}
                  {groupedScenes.map((group) => (
                    <div key={group.levelId} className="mb-2">
                      <p className="sticky top-0 z-[1] bg-[var(--work-surface)] px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--work-muted)]">
                        {group.levelLabel}
                      </p>
                      <ul className="space-y-0.5">
                        {group.items.map((scene) => {
                          const active = scene.sceneId === minimapSelection?.sceneId;
                          const thumb = scene.thumbnailUrl || scene.panoramaUrl;
                          return (
                            <li key={scene.sceneId}>
                              <button
                                type="button"
                                onClick={() => onSelectScene?.(scene.sceneId)}
                                aria-current={active ? "true" : undefined}
                                className={`flex w-full items-center gap-2 rounded-md border px-1.5 py-1.5 text-left transition-colors ${
                                  active
                                    ? "border-emerald-500/50 bg-emerald-600/15"
                                    : "border-transparent hover:border-[var(--work-line)] hover:bg-[var(--work-subtle)]"
                                }`}
                              >
                                {thumb ? (
                                  <span className="relative h-8 w-10 shrink-0 overflow-hidden rounded bg-[var(--work-subtle)]">
                                    <Image
                                      src={getS3ProxyUrl(thumb)}
                                      alt=""
                                      fill
                                      unoptimized
                                      className="object-cover opacity-85"
                                      sizes="40px"
                                    />
                                  </span>
                                ) : (
                                  <span className="grid h-8 w-10 shrink-0 place-items-center rounded bg-[var(--work-subtle)]">
                                    <ImageIcon className="size-3 text-[var(--work-muted)]" />
                                  </span>
                                )}
                                <span className="min-w-0 flex-1">
                                  <span className={`block truncate text-[11px] font-medium leading-tight ${active ? "text-[var(--work-text)]" : "text-[var(--work-muted)]"}`}>
                                    {scene.title}
                                  </span>
                                  <span className="block truncate font-mono text-[9px] text-[var(--work-muted)]">
                                    {scene.areaLabel ? `${scene.areaLabel} · ` : ""}{scene.sceneId}
                                  </span>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </aside>
            )}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {minimapSelection
                ? <StationMinimapCalibration
                    stationId={stationId}
                    key={minimapSelection.sceneId}
                    selection={minimapSelection}
                    floorplanRevision={floorplanRevision}
                    showPanorama={open && tab === "scene"}
                    onClose={onClose}
                    onSave={() => { onMinimapSaved?.(); }}
                    embedded
                  />
                : <p className={`p-6 text-sm ${cmsUi.muted}`}>
                    {scenes.length > 0
                      ? "Pilih scene dari daftar untuk mengatur posisinya di denah."
                      : "Pilih scene pada editor terlebih dahulu untuk mengatur posisinya di denah."}
                  </p>}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
