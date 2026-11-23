"use client";

import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Toggle } from "@ui-sdk/react/toggle";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, Search, X } from "lucide-react";
import IsometricFloorplanMarker, { floorplanMarkerKind } from "./IsometricFloorplanMarker";
import FloorLevelSwitch from "./FloorLevelSwitch";
import MobileTourSheet, { TourSheetAction } from "./MobileTourSheet";
import FloorplanImage from "./FloorplanImage";
import { CONCOURSE_LABELS, CONCOURSE_SECTIONS, concourseAssetCode, type ConcourseLayout, type ConcourseSlot } from "@/lib/concourse-plan";
import { SPACE_TYPE_LABELS } from "@/lib/commercial-pipeline";
import type { SpaceAvailabilityStatus } from "@/lib/space-availability";
import { preventDismissForRenoChrome, TOUR_DIALOG_BACKDROP_CLASS } from "@/lib/reno-chrome";
import { resolvePublicAssetUrl } from "@/lib/s3-utils";
import type { FloorPlanLayer, PlacedAsset, StationFloorplanData } from "@/lib/station-floorplan";

type Space = {
  id: string;
  code: string;
  name: string;
  displayName?: string;
  status: SpaceAvailabilityStatus;
  type: string;
  assetCode?: string;
  tenantBrand?: string | null;
  area?: number;
  floor: string;
  tenantLogoUrl?: string | null;
};

const STATUS = {
  TERSEDIA: "Tersedia",
  TERISI: "Terisi",
  RESERVED: "Dipesan",
  FIT_OUT: "Fit-out",
  MAINTENANCE: "Pemeliharaan",
};

function statusStyle(status?: SpaceAvailabilityStatus) {
  if (!status) return "border-dashed border-slate-400 bg-white text-slate-600";
  if (status === "TERSEDIA") return "border-emerald-300 bg-emerald-100 text-emerald-900";
  return "border-red-300 bg-red-100 text-red-900";
}

const planWidth = 760;
const planHeight = 300;
const sectionEdges = [0, 198, 470, 668];

function project(x: number, y: number) {
  return { x: 32 + x * 0.94 + y * 0.38, y: 119 - x * 0.13 + y * 0.98 };
}

function zonePath(left: number, right: number, depth = 0) {
  return [[left, 0], [right, 0], [right, 160], [left, 160]].map(([x, y]) => {
    const point = project(x, y);
    return `${point.x},${point.y + depth}`;
  }).join(" ");
}

type Props = {
  stationName: string;
  layout: ConcourseLayout | null;
  prefix: string;
  slots: ConcourseSlot[];
  spaces: Space[];
  floorplan?: StationFloorplanData | null;
  mobile: boolean;
  loadMessage?: string;
  contactUrl?: string;
  onClose: () => void;
  onSpaceSelect: (spaceId: string) => void;
};

export default function FloorPlanMap({
  stationName, layout, prefix, slots, spaces, floorplan, mobile, loadMessage, contactUrl, onClose, onSpaceSelect,
}: Props) {
  const { t, content: translateContent, locale } = useTourLanguage();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredSpaceId, setHoveredSpaceId] = useState<string | null>(null);
  const [focusedSpaceId, setFocusedSpaceId] = useState<string | null>(null);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const unitListRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [revealRequest, setRevealRequest] = useState<{ id: string } | null>(null);
  const highlightedSpaceId = mobile ? selectedSpaceId : hoveredSpaceId ?? focusedSpaceId ?? selectedSpaceId;
  const [layerId, setLayerId] = useState(floorplan?.floorPlans.find((layer) => layer.isActive)?.id ?? "");
  const byId = new Map(spaces.map(space => [space.id, space]));
  const [loadedLayer, setLoadedLayer] = useState("");
  const [failedLayer, setFailedLayer] = useState("");
  const selected = slots.find(slot => slot.id === selectedId);
  const selectedUnit = selected?.spaceId ? byId.get(selected.spaceId) : undefined;
  const hasDraftSlots = slots.some(slot => !slot.spaceId || !byId.has(slot.spaceId));
  const title = t("Unit Komersial · {station}", { station: stationName });
  const groups = CONCOURSE_SECTIONS.map(section => [0, 1, 2].map(row => slots
    .filter(slot => slot.section === section && slot.row === row)
    .sort((a, b) => a.position - b.position || a.sequence - b.sequence)));
  const isometric = !mobile && groups.every(rows => rows.every(row => row.length <= 3));
  const layers = floorplan?.floorPlans.filter((layer) => layer.isActive !== false) ?? [];
  const activeLayer: FloorPlanLayer | undefined = layers.find((layer) => layer.id === layerId) ?? layers[0];
  const mapAssets = (floorplan?.placedAssets ?? []).filter(asset => asset.kind !== "scene");
  // Denah 2D (S3 layer) lebih diutamakan daripada skema tipikal A/B/C.
  // Skema tipikal hanya fallback jika stasiun belum punya layer denah.
  const hasCanvas = layers.length > 0;
  const useCanvas = Boolean(activeLayer && hasCanvas);
  const layerReady = useCanvas && loadedLayer === activeLayer?.id && failedLayer !== activeLayer?.id;
  const showLayerTabs = hasCanvas && layers.length > 1;
  const showSchematic = Boolean(layout && !hasCanvas);
  const unitLayerById = new Map<string, string>();
  for (const asset of mapAssets) {
    if (!layers.some(layer => layer.id === asset.floorPlanId)) continue;
    const spaceId = asset.kind === "space" || asset.kind === "tenant"
      ? asset.spaceId
      : asset.kind === "slot_marker" ? slots.find(slot => slot.id === asset.slotId)?.spaceId : undefined;
    if (spaceId && (!unitLayerById.has(spaceId) || asset.floorPlanId === activeLayer?.id)) {
      unitLayerById.set(spaceId, asset.floorPlanId);
    }
  }
  const layerMarkers = layerReady && activeLayer
    ? mapAssets.filter(asset => asset.floorPlanId === activeLayer.id).map(asset => {
      const space = asset.kind === "space" || asset.kind === "tenant" ? byId.get(asset.spaceId) : undefined;
      const slot = "slotId" in asset ? slots.find(item => item.id === asset.slotId) : undefined;
      const linkedSpace = space ?? (slot?.spaceId ? byId.get(slot.spaceId) : undefined);
      return { asset, space, slot, linkedSpace };
    })
    : [];
  const mappedSpaceIds = new Set(showSchematic
    ? groups.flat(2).map(slot => slot.spaceId)
    : layerMarkers.map(marker => marker.linkedSpace?.id));
  const hasMappedSpaces = spaces.some(space => mappedSpaceIds.has(space.id));
  const hasMap = hasCanvas || showSchematic;
  const mapRatio = activeLayer ? activeLayer.width / activeLayer.height : 1.6;
  const mapMaxWidth = mobile
    ? `min(100%, calc(clamp(3rem, 34cqh, 11rem) * ${mapRatio}))`
    : `min(100%, ${Math.round(58 * mapRatio)}dvh)`;
  const filteredSpaces = spaces.filter(space => {
    const search = query.trim().toLocaleLowerCase(locale);
    if (!search) return true;
    const type = SPACE_TYPE_LABELS[space.type] ?? space.type;
    return [space.displayName, space.name, space.tenantBrand, space.assetCode, space.code, type, t(type), t(STATUS[space.status])]
      .some(value => value?.toLocaleLowerCase(locale).includes(search));
  });
  const selectedSpace = spaces.find(space => space.id === selectedSpaceId);
  const selectedUnmapped = selectedSpace && hasMap && !(hasCanvas ? unitLayerById.has(selectedSpace.id) : mappedSpaceIds.has(selectedSpace.id));
  const showContact = Boolean(contactUrl && !spaces.some(space => space.status === "TERSEDIA"));

  useEffect(() => {
    if (!revealRequest) return;
    const list = unitListRef.current;
    const row = list?.querySelector(`[data-map-unit="${CSS.escape(revealRequest.id)}"]`);
    if (!list || !row) return;
    const bounds = list.getBoundingClientRect();
    const target = row.getBoundingClientRect();
    if (target.top < bounds.top) list.scrollTop += target.top - bounds.top;
    else if (target.bottom > bounds.bottom) list.scrollTop += target.bottom - bounds.bottom;
  }, [revealRequest]);

  function changeLayer(id: string) {
    setLayerId(id);
    setSelectedId(null);
    setHoveredSpaceId(null);
    setFocusedSpaceId(null);
    setFailedLayer("");
    setLoadedLayer("");
  }

  function selectUnitOnMap(spaceId: string) {
    setSelectedSpaceId(spaceId);
    setSelectedId(null);
    if (!filteredSpaces.some(space => space.id === spaceId)) setQuery("");
    setRevealRequest({ id: spaceId });
  }
  function spaceInteraction(spaceId?: string | null) {
    if (mobile || !spaceId) return {};
    return {
      onPointerEnter: () => setHoveredSpaceId(spaceId),
      onPointerLeave: () => setHoveredSpaceId(current => current === spaceId ? null : current),
      onFocus: () => setFocusedSpaceId(spaceId),
      onBlur: () => setFocusedSpaceId(current => current === spaceId ? null : current),
    };
  }

  function selectSlot(slot: ConcourseSlot) {
    setSelectedId(slot.id);
    setSelectedSpaceId(null);
  }

  function openMapMarker(marker: (typeof layerMarkers)[number], event: MouseEvent<HTMLButtonElement>) {
    let target = marker;
    const bounds = event.currentTarget.parentElement?.getBoundingClientRect();
    if (mobile && event.detail > 0 && activeLayer && bounds) {
      const scaleX = bounds.width / activeLayer.width;
      const scaleY = bounds.height / activeLayer.height;
      let distance = Infinity;
      for (const candidate of layerMarkers) {
        if (!candidate.space && !candidate.slot) continue;
        const dx = event.clientX - bounds.left - candidate.asset.x * scaleX;
        const dy = event.clientY - bounds.top - candidate.asset.y * scaleY;
        const squaredDistance = dx * dx + dy * dy;
        if (squaredDistance < distance) {
          distance = squaredDistance;
          target = candidate;
        }
      }
    }
    if (target.linkedSpace) selectUnitOnMap(target.linkedSpace.id);
    else if (target.slot) selectSlot(target.slot);
  }

  function slotButton(slot: ConcourseSlot) {
    const space = slot.spaceId ? byId.get(slot.spaceId) : undefined;
    const shortCode = `${slot.access === "PAD" ? "P" : "U"}${String(slot.sequence).padStart(2, "0")}`;
    const code = concourseAssetCode(prefix, slot);
    const highlighted = Boolean(space && highlightedSpaceId === space.id);
    return <button key={slot.id} type="button" onClick={() => { if (space) selectUnitOnMap(space.id); else selectSlot(slot); }}
      {...spaceInteraction(space?.id)} data-highlighted={highlighted}
      aria-label={`${code} · ${space ? t(STATUS[space.status]) : t("Belum diverifikasi")}`}
      aria-pressed={space ? selectedSpaceId === space.id : selectedId === slot.id}
      className={`min-h-11 min-w-11 rounded-md border px-1 text-xs font-semibold hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3A6B] aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-[#1B3A6B] data-[highlighted=true]:ring-2 data-[highlighted=true]:ring-[#1B3A6B] motion-safe:transition-transform motion-safe:data-[highlighted=true]:scale-105 ${statusStyle(space?.status)}`}>
      {shortCode}
    </button>;
  }

  function canvasMarkerLabel(asset: PlacedAsset): string {
    if (asset.kind === "vending") return asset.label || "Vending";
    if ("slotId" in asset) {
      const slot = slots.find(row => row.id === asset.slotId);
      if (slot) return concourseAssetCode(prefix, slot);
    }
    if (asset.kind === "space" || asset.kind === "tenant") {
      const space = byId.get(asset.spaceId);
      return space?.code ?? "Unit";
    }
    return asset.kind;
  }

  const content = <div className={mobile ? "flex min-h-0 flex-1 flex-col px-3 pt-2 [container-type:size]" : "min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5"}>
    {showLayerTabs && <div className={mobile ? "mb-2 shrink-0" : "mb-4"}>
      <FloorLevelSwitch options={layers.map(layer => ({ id: layer.id, label: layer.name }))}
        activeId={activeLayer?.id} onSelect={id => {
          if (id === activeLayer?.id) return;
          setSelectedSpaceId(null);
          changeLayer(id);
        }} />
    </div>}
    <div className={mobile ? "flex min-h-0 flex-1 flex-col gap-2 overflow-hidden" : `grid min-w-0 items-start gap-4 ${useCanvas || showSchematic ? "min-[960px]:grid-cols-[minmax(0,1fr)_19rem] xl:gap-5" : ""}`}>
      <div className={mobile ? "min-w-0 max-h-[55cqh] shrink-0 overflow-y-auto overscroll-contain px-0.5" : "min-w-0"}>
    {useCanvas && activeLayer && <section aria-label={t("Skema concourse")} className="space-y-3">
      {!showLayerTabs && <h3 className="text-base font-semibold text-slate-900">{translateContent(activeLayer.name)}</h3>}
      <div className="relative mx-auto w-full overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200"
        style={{ aspectRatio: `${activeLayer.width} / ${activeLayer.height}`, maxWidth: mapMaxWidth }}>
        <FloorplanImage key={activeLayer.id} src={resolvePublicAssetUrl(activeLayer.url)} name={activeLayer.name}
          onLoad={() => { setLoadedLayer(activeLayer.id); setFailedLayer(""); }}
          onError={() => setFailedLayer(activeLayer.id)} />
        {layerMarkers.map(marker => {
          const { asset, space, slot, linkedSpace } = marker;
          const label = canvasMarkerLabel(asset);
          const highlighted = Boolean(linkedSpace && highlightedSpaceId === linkedSpace.id);
          const slotCode = slot ? `${slot.access === "PAD" ? "P" : "U"}${String(slot.sequence).padStart(2, "0")}` : null;
          const icon = <IsometricFloorplanMarker kind={floorplanMarkerKind(asset.kind, linkedSpace?.type)}
            rotation={asset.rotation} scale={asset.scale} available={linkedSpace?.status === "TERSEDIA"}
            emphasized={highlighted} pulse={highlighted} slotCode={slotCode}
            className={mobile ? "size-8" : undefined}
            logoUrl={asset.kind === "tenant" ? space?.tenantLogoUrl : undefined} />;
          const position = { left: `${asset.x / activeLayer.width * 100}%`, top: `${asset.y / activeLayer.height * 100}%` };
          const className = "absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-lg";
          return space || slot ? <button key={asset.id} type="button" title={label}
            {...spaceInteraction(linkedSpace?.id)} data-highlighted={highlighted}
            aria-pressed={linkedSpace ? selectedSpaceId === linkedSpace.id : undefined}
            aria-label={`${label} · ${linkedSpace ? t(STATUS[linkedSpace.status]) : t("Belum diverifikasi")}`}
            className={`${className} focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[#1B3A6B] data-[highlighted=true]:z-10`} style={position}
            onClick={event => openMapMarker(marker, event)}>
            {icon}
          </button> : <span key={asset.id} aria-label={label} className={className} style={position}>{icon}</span>;
        })}
      </div>
      {hasMappedSpaces && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-2.5 rounded-full bg-emerald-700" />{t("Tersedia")}</span>
          <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-2.5 rounded-full bg-[#9B1B1F]" />{t("Tidak tersedia")}</span>
        </div>
      )}
      {selected && <div className="rounded-lg border border-slate-200 px-4 py-3" aria-live="polite">
        <p className="break-all text-sm font-semibold text-slate-900">{concourseAssetCode(prefix, selected)}</p>
        <p className="mt-1 text-xs text-slate-600">{selected.kind === "F" ? "Fixed" : "Zoning"} · {selectedUnit ? t(STATUS[selectedUnit.status]) : t("Belum diverifikasi")}</p>
        {selectedUnit && <button type="button" onClick={() => onSpaceSelect(selectedUnit.id)} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg text-left text-sm font-semibold text-[#1B3A6B] hover:underline focus-visible:outline-2">
          {translateContent(selectedUnit.displayName || selectedUnit.name)}<ArrowUpRight className="size-4 shrink-0" />
        </button>}
      </div>}
    </section>}

    {layout && showSchematic && <section aria-label={t("Skema concourse")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900">Concourse</h3>
        <p className="text-xs text-slate-600">{t("Skema zona · Tipe")} {layout}</p>
      </div>
      {isometric ? <div className="relative mt-3">
        <svg viewBox={`0 0 ${planWidth} ${planHeight}`} className="block w-full" aria-hidden="true">
          <polygon points={zonePath(0, 668, 12)} fill="#cbd5e1" stroke="#94a3b8" strokeLinejoin="round" />
          {CONCOURSE_SECTIONS.map((section, index) => <polygon key={section}
            points={zonePath(sectionEdges[index], sectionEdges[index + 1])}
            fill={index === 1 ? "#f8fafc" : "#e9eff5"} stroke="#94a3b8" strokeLinejoin="round" />)}
          {CONCOURSE_SECTIONS.map((section, index) => {
            const label = project((sectionEdges[index] + sectionEdges[index + 1]) / 2, 0);
            return <text key={section} x={label.x} y={label.y - 12} textAnchor="middle" fill="#334155" fontSize="14" fontWeight="600">{t(CONCOURSE_LABELS[layout][section])}</text>;
          })}
        </svg>
        {groups.map((rows, sectionIndex) => rows.map((row, rowIndex) => row.map((slot, index) => {
          const start = sectionEdges[sectionIndex];
          const width = sectionEdges[sectionIndex + 1] - start;
          const point = project(start + width * (index + 1) / (row.length + 1), 30 + rowIndex * 50);
          return <div key={slot.id} className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${point.x / planWidth * 100}%`, top: `${point.y / planHeight * 100}%` }}>
            {slotButton(slot)}
          </div>;
        })))}
      </div> : <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] divide-x divide-slate-300 overflow-hidden rounded-xl border border-slate-300 bg-slate-50">
        {CONCOURSE_SECTIONS.map((section, index) => <div key={section} className="min-w-0">
          <h4 className="border-b border-slate-200 bg-slate-100 px-1 py-2 text-center text-xs font-semibold text-slate-700">{t(CONCOURSE_LABELS[layout][section])}</h4>
          {[0, 1, 2].map(row => <div key={row} className={`flex min-h-14 flex-wrap content-center justify-center gap-1 p-1 sm:gap-2 sm:p-2 ${row === 1 ? "bg-white" : ""}`}>
            {groups[index][row].map(slotButton)}
          </div>)}
        </div>)}
      </div>}
      {slots.length === 0 && <p className="mt-2 text-sm text-slate-600">{t("Posisi unit pada denah belum tersedia.")}</p>}
      {slots.length > 0 && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600">
        {[
          { label: t("Tersedia"), status: "TERSEDIA" as const },
          { label: t("Tidak tersedia"), status: "TERISI" as const },
          ...(hasDraftSlots ? [{ label: t("Belum diverifikasi"), status: undefined }] : []),
        ].map(item => <span key={item.label} className="inline-flex items-center gap-2"><span className={`size-3.5 rounded-sm border ${statusStyle(item.status)}`} />{item.label}</span>)}
      </div>}
      {selected && <div className="mt-4 rounded-lg border border-slate-200 px-4 py-3" aria-live="polite">
        <p className="break-all text-sm font-semibold text-slate-900">{concourseAssetCode(prefix, selected)}</p>
        <p className="mt-1 text-xs text-slate-600">{selected.kind === "F" ? "Fixed" : "Zoning"} · {selectedUnit ? t(STATUS[selectedUnit.status]) : t("Belum diverifikasi")}</p>
        {selectedUnit && <button type="button" onClick={() => onSpaceSelect(selectedUnit.id)} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg text-left text-sm font-semibold text-[#1B3A6B] hover:underline focus-visible:outline-2">
          {translateContent(selectedUnit.displayName || selectedUnit.name)}<ArrowUpRight className="size-4 shrink-0" />
        </button>}
      </div>}
    </section>}

    {!hasMap && (loadMessage || spaces.length > 0) && <p className="px-2 py-2 text-sm text-slate-600">{loadMessage ?? t("Denah lantai ini belum tersedia.")}</p>}
      </div>
    <section aria-label={t("Daftar unit")} className={mobile ? "flex min-h-0 min-w-0 flex-1 flex-col border-t border-slate-200" : "min-w-0"}>
      {spaces.length >= 5 && (
        <label className="relative my-1.5 block shrink-0">
          <span className="sr-only">{t("Cari unit")}</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
          <input type="search" value={query} onChange={event => {
            setQuery(event.target.value);
            setSelectedSpaceId(null);
            if (unitListRef.current) unitListRef.current.scrollTop = 0;
          }} placeholder={t("Cari nama, kode, atau tipe…")}
            className="min-h-10 w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2 text-base text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-signal md:text-sm" />
        </label>
      )}
      {filteredSpaces.length === 0 && <p role="status" className="px-2 py-3 text-sm text-slate-600">
        {spaces.length ? t("Tidak ada unit untuk filter ini") : t("Data ruang komersial belum tersedia.")}
      </p>}
      <ul ref={unitListRef} className={mobile ? "min-h-0 flex-1 touch-pan-y divide-y divide-slate-200 overflow-y-auto overscroll-contain" : "divide-y divide-slate-200 min-[960px]:max-h-[min(58dvh,34rem)] min-[960px]:overflow-y-auto min-[960px]:overscroll-contain"}>
        {filteredSpaces.map(space => (
          <li key={space.id} data-map-unit={space.id}>
            <Toggle pressed={selectedSpaceId === space.id} {...spaceInteraction(space.id)}
              data-highlighted={highlightedSpaceId === space.id}
              onPressedChange={pressed => {
                setSelectedId(null);
                setSelectedSpaceId(pressed ? space.id : null);
                const layer = pressed && hasCanvas ? unitLayerById.get(space.id) : undefined;
                if (layer && layer !== activeLayer?.id) changeLayer(layer);
              }}
              className="flex min-h-14 w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal data-[highlighted=true]:bg-signal/10 data-pressed:bg-signal/10">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-900">{translateContent(space.displayName || space.name)}</span>
                <span className="block break-words text-xs text-slate-600">{space.assetCode ?? space.code}{typeof space.area === "number" ? ` · ${new Intl.NumberFormat(locale).format(space.area)} m²` : ""}</span>
              </span>
              <span className={`shrink-0 rounded-full border px-2 py-1 text-xs font-medium ${statusStyle(space.status)}`}>{t(STATUS[space.status])}</span>
            </Toggle>
          </li>
        ))}
      </ul>
    </section>
    </div>
  </div>;

  const detailText = <>{t("Lihat detail")}<ArrowUpRight className="size-4" aria-hidden="true" /></>;
  const actionClass = "flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-signal px-3 text-sm font-semibold text-white transition-colors enabled:hover:bg-signal-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:bg-slate-100 disabled:text-slate-500";
  const openDetails = () => { if (selectedSpace) onSpaceSelect(selectedSpace.id); };
  const footer = (spaces.length > 0 || showContact) && <div className="flex flex-col gap-1.5">
    {selectedUnmapped && <p role="status" className="text-xs text-slate-600">{t("Unit ini belum dipetakan.")}</p>}
    <div className="flex items-center gap-2">
      {showContact && <a href={contactUrl} target="_blank" rel="noopener noreferrer"
        className="flex min-h-11 items-center rounded-lg border border-slate-300 px-2.5 text-center text-xs font-semibold text-slate-700 focus-visible:outline-2">
        {t("WhatsApp Tim")}
      </a>}
      {spaces.length > 0 && (mobile
        ? <TourSheetAction disabled={!selectedSpace} afterClose={openDetails} className={actionClass}>{detailText}</TourSheetAction>
        : <button type="button" disabled={!selectedSpace} onClick={openDetails} className={actionClass}>{detailText}</button>)}
    </div>
  </div>;

  if (mobile) return <MobileTourSheet title={title} size="map" initialExpanded onClose={onClose} footer={footer}>
    {content}
  </MobileTourSheet>;
  const fullscreen = typeof document !== "undefined" && document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : undefined;
  return <Dialog.Root open modal={false} onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal container={fullscreen}>
      <div aria-hidden className={`${TOUR_DIALOG_BACKDROP_CLASS} bg-black/40 lg:bg-black/40`} />
      <Dialog.Content
        aria-describedby={undefined}
        onPointerDownOutside={preventDismissForRenoChrome}
        onInteractOutside={preventDismissForRenoChrome}
        onFocusOutside={preventDismissForRenoChrome}
        className="fixed inset-0 z-[91] m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[min(1040px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-5 py-2">
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <Dialog.Close aria-label={t("Tutup daftar unit")} className="flex size-11 items-center justify-center rounded-full hover:bg-slate-100 focus-visible:outline-2"><X className="size-5" /></Dialog.Close>
        </header>
        {content}
        {footer && <footer className="shrink-0 border-t border-slate-200 px-5 py-2.5 [&>div]:ml-auto [&>div]:max-w-[19rem]">{footer}</footer>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
