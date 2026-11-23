"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { Grid3X3, ImageIcon, Info, Route, X } from "lucide-react";
import { getS3ProxyUrl } from "@/lib/s3-utils";
import type { HotspotItem } from "@/lib/hotspot-types";
import type { PrivacyBlurItem } from "@/lib/privacy-blur-types";
import type { PanoramaScene, SceneInitialView, TourLevelPublic } from "@/lib/tour-types";
import { resolveSceneEntryView } from "@/lib/scene-entry-view";
import { setupHotspotElement, resolveSceneHotspotTitle, type SpaceHotspotMarker } from "@/lib/pannellum-hotspot";
import {
  findSpaceStatus,
  type SpaceAvailabilityStatus,
} from "@/lib/space-availability";
import { PANNELLUM_HFOV, PANNELLUM_INTERACTION, PANNELLUM_PITCH_LIMITS } from "@/lib/pannellum-viewer-defaults";
import { formatNumber, getWhatsAppUrl } from "@/lib/utils";
import { useMobileTour } from "@/lib/use-mobile-tour";
import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { useCommercialProfile } from "@/components/commercial/CommercialProfileProvider";
import FloorPlanMap from "@/components/tour/FloorPlanMap";
import { concourseAssetCode, type ConcourseLayout, type ConcourseSlot } from "@/lib/concourse-plan";
import type { StationFloorplanData } from "@/lib/station-floorplan";
import { TourNavigationBar } from "@/components/tour/TourNavigationBar";
import InTourSpacePopup from "@/components/tour/InTourSpacePopup";
import InTourInfoPopup from "@/components/tour/InTourInfoPopup";
import InTourAdPopup from "@/components/tour/InTourAdPopup";
import type { AdHotspotPayload } from "@/lib/pannellum-tour-config";
import { SpatialOverlay } from "@/components/tour/spatial/SpatialOverlay";
import type { SpatialEntity } from "@/lib/spatial/types";
import { runSpatialAction } from "@/lib/spatial/actions";
import StationMinimap from "@/components/tour/StationMinimap";
import TourRailButton from "@/components/tour/TourRailButton";
import { firstSceneIdInLevel } from "@/lib/public-tour-structure";
import type { MinimapAsset, MinimapPoint, StationMinimapData } from "@/lib/station-minimap";

type CommercialSpace = {
  id: string;
  code: string;
  name: string;
  assetCode?: string;
  displayName?: string;
  nearbyFacilities?: string[];
  tenantLogoUrl?: string | null;
  type: string;
  status: SpaceAvailabilityStatus;
  area: number;
  monthlyRent: number | null;
  deposit: number;
  floor: string;
  location: string;
  nearestExit: string | null;
  exposure: number;
  powerSupply: string | null;
  preferredUses?: string[];
  waterAccess: boolean;
  airConditioning: boolean;
  description: string | null;
  panoramaUrl?: string | null;
  tenantBrand?: string | null;
};

type PreviewScene = {
  sceneId: string;
  title: string;
  initialView?: SceneInitialView;
};

export type StationPreviewFloorplan = {
  layout: ConcourseLayout | null;
  prefix: string;
  slots: ConcourseSlot[];
  tenantLogoUrls: Record<string, string | null>;
  floorplan: StationFloorplanData | null;
};

interface Props {
  stationPreview?: {
    slug?: string;
    contactPhone?: string | null;
    floorplan?: StationPreviewFloorplan | null;
    selectedSpaceId: string | null;
    onSelect: (spaceId: string | null) => void;
    onFocusSpace: (id: string) => void;
  };
  spaceMarker?: SpaceHotspotMarker;
  panoramaUrl: string;
  hotspots: HotspotItem[];
  privacyBlurs?: PrivacyBlurItem[];
  sceneId: string;
  sceneName: string;
  stationId?: string;
  levelId?: string;
  levelLabel?: string;
  minimapOpen?: boolean;
  onMinimapOpenChange?: (open: boolean) => void;
  scenes?: PreviewScene[];
  levels?: TourLevelPublic[];
  spaces?: CommercialSpace[];
  spatialEntities?: SpatialEntity[];
  stationName?: string;
  onSceneNavigate?: (sceneId: string, entryView?: SceneInitialView) => void;
  initialView?: { yaw: number; pitch: number; hfov?: number } | null;
}

export type PannellumPreviewHandle = {
  getView: () => { yaw: number; pitch: number; hfov: number } | null;
  lookAt: (view: SceneInitialView) => boolean;
};

type ViewfinderResponse = {
  sceneId: string | null;
  hidden: boolean;
  assets: MinimapAsset[];
  selectedLayerId: string | null;
  pointBySource: Record<string, MinimapPoint | null>;
  unitPlacements: {
    id: string;
    spaceId: string | null;
    layerId?: string;
    x: number;
    y: number;
    kind: string;
    rotation: number;
    name?: string;
    spaceType?: string;
    status?: string;
  }[];
};

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pannellum: any;
  }
}

function loadPannellum(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.pannellum) {
      resolve();
      return;
    }
    if (!document.getElementById("pannellum-css")) {
      const link = document.createElement("link");
      link.id = "pannellum-css";
      link.rel = "stylesheet";
      link.href = "https://cdn.jsdelivr.net/npm/pannellum@2.5.7/build/pannellum.css";
      document.head.appendChild(link);
    }
    if (!document.getElementById("pannellum-js")) {
      const script = document.createElement("script");
      script.id = "pannellum-js";
      script.src = "https://cdn.jsdelivr.net/npm/pannellum@2.5.7/build/pannellum.js";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Gagal memuat Pannellum"));
      document.body.appendChild(script);
    } else {
      let attempts = 0;
      const check = setInterval(() => {
        if (window.pannellum) {
          clearInterval(check);
          resolve();
        } else if (++attempts > 40) {
          clearInterval(check);
          reject(new Error("Pannellum timeout"));
        }
      }, 100);
    }
  });
}

export const PannellumPreview = forwardRef<PannellumPreviewHandle, Props>(function PannellumPreview({
  panoramaUrl,
  hotspots,
  privacyBlurs = [],
  sceneId,
  sceneName,
  stationId,
  stationPreview,
  levelId,
  levelLabel,
  minimapOpen,
  onMinimapOpenChange,
  scenes = [],
  levels = [],
  spaces = [],
  spatialEntities = [],
  spaceMarker = "info-pin",
  stationName = "",
  onSceneNavigate,
  initialView = null,
}, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLDivElement>(null);
  const [viewfinder, setViewfinder] = useState<ViewfinderResponse | null>(null);
  const [viewfinderError, setViewfinderError] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null);
  const onSceneNavigateRef = useRef(onSceneNavigate);
  const spacesRef = useRef(spaces);
  const scenesRef = useRef(scenes);
  const viewerReadyRef = useRef(false);

  const [trainSelectedSpace, setSelectedSpace] = useState<CommercialSpace | null>(null);
  const [selectedAd, setSelectedAd] = useState<AdHotspotPayload | null>(null);
  const isMobile = useMobileTour();
  const { t } = useTourLanguage();
  const profile = useCommercialProfile();
  const contactPhone = stationPreview?.contactPhone || profile.whatsappNumber;
  const stationWaUrl = contactPhone ? getWhatsAppUrl(contactPhone,
    t("Halo, saya tertarik dengan ruang komersial di Stasiun {station}. Mohon informasi lebih lanjut.", { station: stationName })) : "";
  const mapData = stationPreview?.floorplan;
  const slots = mapData?.slots ?? [];
  const assetCodes = new Map(mapData?.prefix && mapData.layout ? slots.flatMap(slot =>
    slot.spaceId ? [[slot.spaceId, concourseAssetCode(mapData.prefix, slot)] as const] : []) : []);
  const displaySpaces = stationPreview ? spaces.map(space => ({
    ...space,
    assetCode: assetCodes.get(space.id),
    tenantLogoUrl: mapData?.tenantLogoUrls[space.id],
  })) : spaces;
  const selectedSpace = stationPreview
    ? displaySpaces.find(space => space.id === stationPreview.selectedSpaceId)
    : trainSelectedSpace;
  const selectedAdSpace = selectedAd?.spaceCode ? displaySpaces.find(space => space.code === selectedAd.spaceCode) : undefined;
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [viewerForOverlay, setViewerForOverlay] = useState<any>(null);
  const [viewerReady, setViewerReady] = useState(false);
  const [infoPopup, setInfoPopup] = useState<{ title: string; description: string } | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const canToggleMinimap = Boolean(stationId && levelId && onMinimapOpenChange);
  const floorOrder = ["outdoor", "concourse", "platform"];
  const floorLevels = floorOrder.flatMap(slug => levels.filter(level => level.slug === slug));
  const minimapLevels = [...floorLevels, ...levels.filter(level => !floorOrder.includes(level.slug))];

  useEffect(() => {
    viewerReadyRef.current = viewerReady;
  }, [viewerReady]);

  useImperativeHandle(ref, () => ({
    lookAt: ({ yaw, pitch, hfov }) => {
      const viewer = viewerRef.current;
      if (!viewer || !viewerReadyRef.current) return false;
      viewer.lookAt(pitch, yaw, hfov ?? viewer.getHfov(), 320);
      return true;
    },
    getView: () => {
      const viewer = viewerRef.current;
      if (!viewer || !viewerReadyRef.current) return null;
      try {
        return {
          yaw: Number(viewer.getYaw()),
          pitch: Number(viewer.getPitch()),
          hfov: Number(viewer.getHfov?.() ?? 100),
        };
      } catch {
        return null;
      }
    },
  }));

  const activeViewfinder = viewfinder?.sceneId === sceneId ? viewfinder : null;
  const asset = activeViewfinder?.assets.find(item => item.layerId === activeViewfinder.selectedLayerId);
  const point = asset ? viewfinder?.pointBySource[asset.sourceKey] : null;
  const minimap: StationMinimapData | undefined = asset
    ? { asset, positions: point ? { [sceneId]: point } : {} }
    : undefined;
  const unitMarkers = asset ? (viewfinder?.unitPlacements ?? []).flatMap((placement) => {
    if (placement.layerId && placement.layerId !== asset.layerId) return [];
    const space = placement.spaceId
      ? spaces.find((item) => item.id === placement.spaceId)
      : undefined;
    const label = space?.name ?? placement.name;
    const spaceType = space?.type ?? placement.spaceType;
    const status = space?.status ?? placement.status;
    if (!label || !spaceType) return [];
    return [{
      id: placement.id,
      x: placement.x / asset.width,
      y: placement.y / asset.height,
      label,
      assetKind: placement.kind,
      spaceType,
      rotation: placement.rotation,
      available: status === "TERSEDIA",
    }];
  }) : [];

  useEffect(() => {
    if (!minimapOpen || !stationId || !levelId) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ level: levelId, scene: sceneId, viewfinder: "1" });
    const path = `/api/cms/virtual-tour/${encodeURIComponent(stationId)}/minimap?${query}`;
    async function loadViewfinder() {
      try {
        const response = await fetch(path, { signal: controller.signal });
        if (!response.ok) throw new Error("Gagal memuat denah stasiun.");
        const data: ViewfinderResponse = await response.json();
        if (controller.signal.aborted) return;
        setViewfinder(data);
        setViewfinderError(false);
      } catch {
        if (!controller.signal.aborted) setViewfinderError(true);
      }
    }
    void loadViewfinder();
    return () => controller.abort();
  }, [levelId, minimapOpen, sceneId, stationId]);

  useEffect(() => {
    if (!minimapOpen || !viewerReady || !point) return;
    let frame: number;
    let previousYaw: number | undefined;
    function updateYaw() {
      const yaw = viewerRef.current?.getYaw();
      if (Number.isFinite(yaw) && previousYaw !== yaw && minimapRef.current) {
        minimapRef.current.style.setProperty("--minimap-yaw", `${yaw}deg`);
        previousYaw = yaw;
      }
      frame = requestAnimationFrame(updateYaw);
    }
    frame = requestAnimationFrame(updateYaw);
    return () => cancelAnimationFrame(frame);
  }, [minimapOpen, point, viewerReady]);

  const currentScene = scenes.find((scene) => scene.sceneId === sceneId) ?? scenes[0];
  const currentPlacement = findScenePlacement(levels, currentScene?.sceneId ?? "");
  const activeLevelId = currentPlacement?.level.id ?? levels[0]?.id ?? "";
  const activeAreaId = currentPlacement?.area?.id ?? levels[0]?.areas[0]?.id ?? null;
  const visibleSceneIds =
    currentPlacement?.area?.sceneIds ??
    currentPlacement?.level.sceneIds ??
    levels[0]?.areas[0]?.sceneIds ??
    levels[0]?.sceneIds ??
    scenes.map((scene) => scene.sceneId);
  const navScenes: PanoramaScene[] = scenes.map((scene) => ({
    id: scene.sceneId,
    title: scene.title,
    panoramaUrl: "",
    hotspots: [],
  }));
  const availableCount = spaces.filter((space) => space.status === "TERSEDIA").length;
  const occupiedCount = spaces.filter((space) => space.status === "TERISI").length;

  useEffect(() => {
    onSceneNavigateRef.current = onSceneNavigate;
  }, [onSceneNavigate]);

  useEffect(() => {
    spacesRef.current = spaces;
  }, [spaces]);

  useEffect(() => {
    scenesRef.current = scenes;
  }, [scenes]);

  useEffect(() => {
    setContainerEl(containerRef.current);
  }, []);

  const onSelectStationSpace = stationPreview?.onSelect;
  const isStationPreview = Boolean(stationPreview);
  const openSpaceByCode = useCallback((code: string) => {
    const space = spacesRef.current.find((s) => s.code === code);
    if (!space) return;
    if (onSelectStationSpace) onSelectStationSpace(space.id);
    else setSelectedSpace(space);
  }, [onSelectStationSpace]);

  const enabledSpatial = spatialEntities.filter((e) => e.enabled);

  useEffect(() => {
    if (!containerRef.current || !panoramaUrl) return;
    const isMounted = { current: true };

    async function init() {
      try {
        await loadPannellum();
        if (!isMounted.current || !containerRef.current) return;

        if (viewerRef.current) {
          try {
            viewerRef.current.destroy();
          } catch {
            /* ignore */
          }
          viewerRef.current = null;
        }
        setViewerReady(false);
        setViewerForOverlay(null);

        const hotSpots = hotspots.map((h) => {
          let onClick: (() => void) | undefined;

          if (h.type === "scene" && h.sceneId) {
            const sceneId = h.sceneId;
            onClick = () => onSceneNavigateRef.current?.(sceneId, resolveSceneEntryView(h, scenesRef.current.find((s) => s.sceneId === sceneId)?.initialView));
          } else if (h.type === "space" && h.spaceCode) {
            const code = h.spaceCode;
            onClick = () => openSpaceByCode(code);
          } else if (h.type === "ad" && isStationPreview) {
            onClick = () => setSelectedAd({
              text: h.text,
              spaceCode: h.spaceCode,
              creativeTitle: h.creativeTitle,
              creativeUrl: h.creativeUrl,
            });
          } else if (h.type === "ad") {
            const code = h.spaceCode;
            const title = h.creativeTitle || h.text;
            const description = h.creativeUrl
              ? `Kreatif: ${h.creativeUrl}`
              : "Slot media iklan";
            onClick = () => {
              if (code) {
                const space = spacesRef.current.find((s) => s.code === code);
                if (space) {
                  setSelectedSpace(space);
                  return;
                }
              }
              setInfoPopup({ title, description });
            };
          } else if (h.type === "info") {
            const title = h.text;
            const description = h.description ?? "";
            onClick = () => setInfoPopup({ title, description });
          }

          return {
            pitch: h.pitch,
            yaw: h.yaw,
            type: "custom" as const,
            cssClass: `lrt-${h.type}-hotspot`,
            createTooltipFunc: (div: HTMLDivElement) => {
              const spaceStatus =
                h.type === "space" && h.spaceCode
                  ? findSpaceStatus(spacesRef.current, h.spaceCode)
                  : undefined;
              setupHotspotElement(div, {
                spaceMarker,
                type: h.type,
                onClick,
                scale: h.scale,
                spaceStatus,
                spaceCode: h.type === "space" ? h.spaceCode : undefined,
                facilityIcon: h.type === "info" ? h.facilityIcon : undefined,
                sceneTitle:
                  h.type === "scene"
                    ? resolveSceneHotspotTitle(h.sceneId, scenesRef.current, h.text)
                    : undefined,
                direction: h.type === "scene" ? h.direction : undefined,
              });
            },
          };
        });

        viewerRef.current = window.pannellum.viewer(containerRef.current, {
          type: "equirectangular",
          panorama: getS3ProxyUrl(panoramaUrl),
          autoLoad: true,
          autoRotate: 0,
          showControls: true,
          showFullscreenCtrl: false,
          showZoomCtrl: true,
          ...PANNELLUM_HFOV,
          ...(initialView
            ? {
                yaw: initialView.yaw,
                pitch: initialView.pitch,
                hfov: initialView.hfov ?? PANNELLUM_HFOV.hfov,
              }
            : {}),
          ...PANNELLUM_PITCH_LIMITS,
          ...PANNELLUM_INTERACTION,
          hotSpots: hotSpots,
        });
        viewerRef.current.on("load", () => {
          if (!isMounted.current) return;
          setViewerForOverlay(viewerRef.current);
          setViewerReady(true);
          setContainerEl(containerRef.current);
        });
      } catch (e) {
        console.error("Pannellum preview error:", e);
      }
    }

    init();

    return () => {
      isMounted.current = false;
      if (viewerRef.current) {
        try {
          viewerRef.current.destroy();
        } catch {
          /* ignore */
        }
        viewerRef.current = null;
      }
    };
  }, [panoramaUrl, hotspots, scenes, initialView, spaceMarker, openSpaceByCode, isStationPreview]);

  function openStationDetail(id: string) {
    if (!stationPreview) return;
    setUnitsOpen(false);
    stationPreview.onSelect(id);
    stationPreview.onFocusSpace(id);
  }

  function closeStationDetail() {
    setUnitsOpen(false);
    stationPreview?.onSelect(null);
  }

  if (!panoramaUrl) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#1C0A0E] text-[#C4A8AD]">
        <ImageIcon className="size-10 opacity-50" aria-hidden />
        <p className="text-sm">Upload panorama terlebih dahulu untuk melihat preview</p>
      </div>
    );
  }

  return (
    <div className="cms-vt-panorama relative h-full min-h-0 w-full overflow-hidden overscroll-none">
      <div ref={containerRef} className="absolute inset-0" style={{ background: "#1C0A0E" }} />
      {viewerReady && viewerForOverlay && enabledSpatial.length > 0 && (
        <SpatialOverlay
          viewer={viewerForOverlay}
          container={containerEl}
          entities={enabledSpatial}
          interactive
          resolveSpaceStatus={(code) => findSpaceStatus(spacesRef.current, code)}
          onEntityClick={(entity) => {
            runSpatialAction(entity, {
              openUnit: openSpaceByCode,
              openScene: (id) => onSceneNavigateRef.current?.(id),
              openInfo: (title, description) => setInfoPopup({ title, description }),
            });
          }}
        />
      )}
      {/* z-[12] di bawah SpatialOverlay (z-15) supaya klik area unit tetap jalan */}
      <div className="pointer-events-none absolute inset-0 z-[12] bg-[linear-gradient(to_bottom,rgba(0,0,0,.42)_0%,transparent_30%,transparent_66%,rgba(0,0,0,.52)_100%)]" />

      {!stationPreview && levels.length > 0 && currentScene && (
        <TourNavigationBar
          levels={levels}
          scenes={navScenes}
          activeLevelId={activeLevelId}
          activeAreaId={activeAreaId}
          activeSceneId={currentScene.sceneId}
          visibleSceneIds={visibleSceneIds}
          onSelectLevel={(levelId) => {
            const level = levels.find((l) => l.id === levelId);
            const target = level?.areas[0]?.sceneIds[0] ?? level?.sceneIds[0];
            if (target) onSceneNavigateRef.current?.(target);
          }}
          onSelectArea={(areaId) => {
            const area = levels.flatMap((level) => level.areas).find((a) => a.id === areaId);
            const target = area?.sceneIds[0];
            if (target) onSceneNavigateRef.current?.(target);
          }}
          onSelectScene={(sceneId) => onSceneNavigateRef.current?.(sceneId)}
        />
      )}

      {minimapOpen && stationId && levelId && onMinimapOpenChange && !activeViewfinder?.hidden && !selectedSpace && !selectedAd && !infoPopup && (
        <StationMinimap data={viewfinderError ? undefined : minimap} sceneId={sceneId}
          levelLabel={levelLabel} initialYaw={initialView?.yaw ?? 0} mapRef={minimapRef}
          unitMarkers={unitMarkers} positionClassName="right-3 top-12 max-h-[calc(100%-6rem)] w-[min(18rem,calc(100%-4rem))] md:w-[min(22rem,calc(100%-4rem))]"
          levels={minimapLevels.map(level => ({ id: level.id, label: level.label }))}
          activeLevelId={levelId}
          onSelectLevel={(id) => {
            if (id === levelId) return;
            const level = minimapLevels.find(item => item.id === id);
            const target = level && firstSceneIdInLevel(level);
            if (target) onSceneNavigateRef.current?.(target);
          }}
          emptyMessage={viewfinderError ? "Gagal memuat denah stasiun." : !activeViewfinder ? "Memuat denah…" : undefined}
          onClose={() => onMinimapOpenChange(false)} />
      )}

      {stationPreview ? (
        !selectedSpace && !selectedAd && !infoPopup && (!unitsOpen || isMobile) && <div className="pointer-events-none station-tour-tool-rail absolute left-2 top-1/2 z-20 -translate-y-1/2 sm:left-3">
          <TourRailButton icon="units" active={unitsOpen} label={t("Unit")} title={t("Unit Komersial")} badge={availableCount}
            onClick={() => {
              setUnitsOpen(open => !open);
              onMinimapOpenChange?.(false);
            }}/>
          {canToggleMinimap && (
            <TourRailButton icon="floor" active={Boolean(minimapOpen)} label={t("Denah")} title={t("Denah stasiun")}
              onClick={() => {
                setUnitsOpen(false);
                onMinimapOpenChange?.(!minimapOpen);
              }}/>
          )}
        </div>
      ) : (
        <div className="pointer-events-none absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setInfoOpen((v) => !v);
              setRouteOpen(false);
              setUnitsOpen(false);
            }}
            className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition-all ${
              infoOpen ? "border-white/25 bg-white text-[#1B3A6B]" : "border-white/15 bg-black/55 text-white hover:bg-black/70"
            }`}
            title="Info stasiun"
          >
            <Info className="h-5 w-5" />
          </button>
          {scenes.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setRouteOpen((v) => !v);
                setInfoOpen(false);
                setUnitsOpen(false);
              }}
              className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition-all ${
                routeOpen ? "border-white/25 bg-white text-[#1B3A6B]" : "border-white/15 bg-black/55 text-white hover:bg-black/70"
              }`}
              title="Daftar scene"
            >
              <Route className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setUnitsOpen((v) => !v);
              setInfoOpen(false);
              setRouteOpen(false);
            }}
            className={`pointer-events-auto relative flex h-11 w-11 items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition-all ${
              unitsOpen ? "border-white/25 bg-white text-[#1B3A6B]" : "border-white/15 bg-black/55 text-white hover:bg-black/70"
            }`}
            title="Daftar unit"
          >
            <Grid3X3 className="h-5 w-5" />
            {availableCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#E31E2D] text-[9px] font-black text-white">
                {availableCount}
              </span>
            )}
          </button>
        </div>
      )}

      {!stationId && infoOpen && !selectedSpace && (
        <PreviewPanel title={stationName || "Info Stasiun"} onClose={() => setInfoOpen(false)}>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Metric value={availableCount} label="Tersedia" tone="text-emerald-300" />
            <Metric value={occupiedCount} label="Terisi" tone="text-red-300" />
            <Metric value={spaces.length} label="Total" tone="text-white" />
          </div>
          <div className="rounded-xl bg-white/8 p-3 text-xs text-white/65">
            Preview ini memakai navigasi publik untuk validasi alur scene, tab level, area, hotspot, dan blur privasi.
          </div>
        </PreviewPanel>
      )}

      {!stationPreview && routeOpen && !selectedSpace && (
        <PreviewPanel title="Daftar Scene" onClose={() => setRouteOpen(false)}>
          <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {scenes.map((scene, index) => (
              <button
                key={scene.sceneId}
                type="button"
                onClick={() => onSceneNavigateRef.current?.(scene.sceneId)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                  scene.sceneId === currentScene?.sceneId
                    ? "bg-white text-[#1B3A6B]"
                    : "bg-white/8 text-white/75 hover:bg-white/14 hover:text-white"
                }`}
              >
                <span className="font-mono text-[10px] opacity-60">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{scene.title}</span>
              </button>
            ))}
          </div>
        </PreviewPanel>
      )}

      {stationPreview && unitsOpen && !selectedSpace && !selectedAd && (
        <FloorPlanMap stationName={stationName} layout={mapData?.layout ?? null} prefix={mapData?.prefix ?? ""}
          slots={slots} spaces={displaySpaces} floorplan={mapData?.floorplan} mobile={isMobile}
          loadMessage={mapData === undefined ? t("Memuat denah…") : mapData === null ? t("Gagal memuat denah stasiun.") : undefined}
          contactUrl={stationWaUrl}
          onClose={() => setUnitsOpen(false)} onSpaceSelect={openStationDetail} />
      )}

      {!stationPreview && unitsOpen && !selectedSpace && (
        <PreviewPanel title="Unit Komersial" onClose={() => setUnitsOpen(false)}>
          <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {spaces.map((space) => (
              <button
                key={space.id}
                type="button"
                onClick={() => setSelectedSpace(space)}
                className="flex w-full items-center justify-between gap-3 rounded-xl bg-white/8 px-3 py-2 text-left text-xs text-white/75 transition-colors hover:bg-white/14 hover:text-white"
              >
                <span className="min-w-0">
                  <span className="block truncate font-bold text-white">{space.code}</span>
                  <span className="block truncate text-white/50">{space.name}</span>
                </span>
                <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px]">
                  {formatNumber(Math.round(space.exposure))}
                </span>
              </button>
            ))}
          </div>
        </PreviewPanel>
      )}

      <div className="absolute top-3 left-3 bg-[#261015]/90 backdrop-blur text-[#F8ECEE] text-xs px-3 py-1.5 rounded-full border border-[rgba(255,214,218,0.18)] pointer-events-none flex items-center gap-1.5 z-20">
        <span className="w-2 h-2 rounded-full bg-purple-400 inline-block" />
        Preview - {sceneName}
      </div>
      <div className="absolute top-3 right-3 bg-[#261015]/90 backdrop-blur text-[#C4A8AD] text-xs px-3 py-1.5 rounded-full border border-[rgba(255,214,218,0.18)] pointer-events-none z-20">
        {hotspots.length} hotspot
        {privacyBlurs.length > 0 ? ` · ${privacyBlurs.length} blur (bake)` : ""} · klik untuk interaksi
      </div>

      {selectedSpace && (
        <InTourSpacePopup
          key={selectedSpace.id}
          space={selectedSpace}
          stationName={stationName}
          stationSlug={stationPreview?.slug}
          contactPhone={stationPreview ? contactPhone : undefined}
          onClose={stationPreview ? closeStationDetail : () => setSelectedSpace(null)}
        />
      )}

      {selectedAd && (
        <InTourAdPopup
          title={selectedAd.text}
          creativeTitle={selectedAd.creativeTitle}
          creativeUrl={selectedAd.creativeUrl}
          photoUrl={selectedAdSpace?.panoramaUrl}
          spaceCode={selectedAd.spaceCode}
          assetCode={selectedAdSpace?.assetCode}
          spaceName={selectedAdSpace?.name}
          brandName={selectedAdSpace?.tenantBrand ?? undefined}
          stationName={stationName}
          location={selectedAdSpace?.floor || selectedAdSpace?.location}
          status={selectedAdSpace?.status}
          contactPhone={contactPhone}
          onClose={() => setSelectedAd(null)}
        />
      )}

      {infoPopup && (
        <InTourInfoPopup
          title={infoPopup.title}
          description={infoPopup.description}
          onClose={() => setInfoPopup(null)}
        />
      )}
    </div>
  );
});

function findScenePlacement(levels: TourLevelPublic[], sceneId: string) {
  for (const level of levels) {
    for (const area of level.areas) {
      if (area.sceneIds.includes(sceneId)) return { level, area };
    }
    if (level.sceneIds.includes(sceneId)) return { level, area: null };
  }
  return null;
}

function PreviewPanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="pointer-events-auto absolute left-16 top-1/2 z-30 w-72 -translate-y-1/2 rounded-2xl border border-white/15 bg-[#261015]/90 text-white shadow-2xl backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h2 className="min-w-0 truncate text-sm font-black">{title}</h2>
        <button type="button" onClick={onClose} className="rounded-full p-1 transition-colors hover:bg-white/10">
          <X className="h-4 w-4 text-white/60" />
        </button>
      </div>
      <div className="space-y-3 p-4">{children}</div>
    </div>
  );
}

function Metric({ value, label, tone }: { value: number; label: string; tone: string }) {
  return (
    <div className="rounded-xl bg-white/8 py-2.5">
      <p className={`text-base font-black ${tone}`}>{value}</p>
      <p className="text-[10px] text-white/55">{label}</p>
    </div>
  );
}
