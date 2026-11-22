"use client";

import { useState } from "react";
import { LayoutGrid, Map } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cmsUi } from "@/lib/cms-ui";
import StationFloorplanEditor from "@/components/cms/StationFloorplanEditor";
import StationMinimapCalibration, { type MinimapCalibration } from "@/components/cms/StationMinimapCalibration";

type Tab = "layer" | "scene";

const TABS: { id: Tab; label: string; icon: typeof Map }[] = [
  { id: "layer", label: "Layer & Unit", icon: LayoutGrid },
  { id: "scene", label: "Posisi Scene", icon: Map },
];

/**
 * Satu pintu untuk denah stasiun: layer/pin unit (StationFloorplanEditor)
 * dan penempatan scene di minimap (StationMinimapCalibration).
 * Datanya tetap dua endpoint terpisah; hanya permukaan dialognya disatukan.
 */
export default function StationMapDialog({ stationId, open, onClose, stationName, minimapSelection, onMinimapSaved }: {
  stationId: string;
  open: boolean;
  onClose: () => void;
  stationName?: string;
  /** Konteks scene aktif untuk tab Posisi Scene; null bila belum ada scene terpilih. */
  minimapSelection: MinimapCalibration | null;
  onMinimapSaved?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("layer");

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className={`flex w-[calc(100vw-1rem)] max-w-6xl flex-col gap-0 overflow-hidden border p-0 ${cmsUi.modal}`}>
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
            const disabled = item.id === "scene" && !minimapSelection;
            const Icon = item.icon;
            return <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`map-panel-${item.id}`}
              id={`map-tab-${item.id}`}
              disabled={disabled}
              title={disabled ? "Pilih scene pada editor terlebih dahulu." : undefined}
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
          className="flex min-h-0 flex-1 flex-col">
          {/* Kedua panel tetap ter-mount agar pin/posisi yang belum disimpan tidak hilang saat pindah tab. */}
          <div className={tab === "layer" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <StationFloorplanEditor stationId={stationId} open={open} onClose={onClose} embedded />
          </div>
          <div className={tab === "scene" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            {minimapSelection
              ? <StationMinimapCalibration
                  stationId={stationId}
                  key={minimapSelection.sceneId}
                  selection={minimapSelection}
                  showPanorama={open && tab === "scene"}
                  onClose={onClose}
                  onSave={() => { onMinimapSaved?.(); onClose(); }}
                  embedded
                />
              : <p className={`p-6 text-sm ${cmsUi.muted}`}>Pilih scene pada editor terlebih dahulu untuk mengatur posisinya di denah.</p>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
