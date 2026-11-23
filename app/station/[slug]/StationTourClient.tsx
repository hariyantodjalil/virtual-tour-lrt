/*
  THESIS: Chrome tour sebagai cockpit maroon LRT — panorama memimpin, UI brand-coherent; tolak HUD hitam generik.
  OWN-WORLD: void #1C0A0E, panel #3A161C, signal #E31E2D, glass hairline hangat, Chakra Petch.
  STORY: Mitra jelajah 360°, cek unit, hubungi tim.
  FIRST VIEWPORT: Panorama full-bleed; chip stasiun; rail tool; nav bawah.
  FORM: Perluasan Void Portal (Experience) — bukan dunia visual baru.
*/
"use client";

import { TourLanguageToggle, useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  Home,
  TrainFront,
} from "lucide-react";
import InTourSpacePopup from "@/components/tour/InTourSpacePopup";
import InTourAdPopup from "@/components/tour/InTourAdPopup";
import InTourInfoPopup from "@/components/tour/InTourInfoPopup";
import StationPickerModal, {
  type StationPickerItem,
} from "@/components/tour/StationPickerModal";
import VirtualTourViewer from "@/components/tour/VirtualTourViewer";
import ContactPersonFab from "@/components/tour/ContactPersonFab";
import FacilityLegend from "@/components/tour/FacilityLegend";
import TourLeftPanel from "@/components/tour/TourLeftPanel";
import ToolButton from "@/components/tour/TourRailButton";
import { useMobileTour } from "@/lib/use-mobile-tour";
import FloorPlanMap from "@/components/tour/FloorPlanMap";
import StationMinimap from "@/components/tour/StationMinimap";
import type { StationMinimapData } from "@/lib/station-minimap";
import TourEditorLink from "@/components/tour/TourEditorLink";
import type { ConcourseLayout, ConcourseSlot } from "@/lib/concourse-plan";
import type { StationFloorplanData } from "@/lib/station-floorplan";
import { getWhatsAppUrl } from "@/lib/utils";
import type { StationInfo } from "@/lib/stations-data";
import type { AdHotspotPayload } from "@/lib/pannellum-tour-config";
import {
  findScenePlacement,
  firstSceneIdInLevel,
} from "@/lib/public-tour-structure";
import { findSpaceHotspotPlacement, type SpaceHotspotTarget } from "@/lib/space-hotspot-locate";
import type { PrimaryUnitHotspot } from "@/lib/primary-unit-hotspot";
import { findFacilityHotspotPlacement } from "@/lib/facility-hotspot-locate";
import { FACILITY_ICONS, type FacilityIconId } from "@/lib/facility-icons";
import type { SpaceAvailabilityStatus } from "@/lib/space-availability";
import { useCommercialProfile } from "@/components/commercial/CommercialProfileProvider";
import { useRenoAssistantOptional } from "@/components/commercial/RenoAssistantProvider";
import { getTourLocationBreadcrumb } from "@/lib/tour-location-breadcrumb";
import { isSmartMatchUnitLink, RENO_FROM_QUERY } from "@/lib/reno-session";

type Space = {
  id: string;
  code: string;
  assetCode?: string;
  primaryHotspot?: PrimaryUnitHotspot | null;
  name: string;
  displayName?: string;
  type: string;
  status: SpaceAvailabilityStatus;
  area: number;
  monthlyRent?: number | null;
  deposit: number;
  floor: string;
  location: string;
  nearestExit: string | null;
  nearbyFacilities?: string[];
  exposure: number;
  powerSupply: string | null;
  preferredUses?: string[];
  waterAccess: boolean;
  airConditioning: boolean;
  description: string | null;
  panoramaUrl?: string | null;
  tenantBrand?: string | null;
  tenantLogoUrl?: string | null;
};

type Props = {
  stationInfo: StationInfo;
  spaces: Space[];
  pickerStations: StationPickerItem[];
  editorHref?: string;
  showSceneBreadcrumb: boolean;
  minimaps: Record<string, StationMinimapData>;
  concourse: { layout: ConcourseLayout | null; prefix: string; slots: ConcourseSlot[] };
  floorplan?: StationFloorplanData | null;
};

export default function StationTourClient({
  stationInfo,
  spaces,
  pickerStations,
  editorHref,
  showSceneBreadcrumb,
  minimaps,
  concourse,
  floorplan = null,
}: Props) {
  const { t } = useTourLanguage();
  const isMobile = useMobileTour();
  /** Denah default tampil; hanya mati jika user off lewat tombol / tutup denah. */
  const [minimapOpen, setMinimapOpen] = useState(true);
  const minimapRef = useRef<HTMLDivElement>(null);
  const [clickedHotspot, setClickedHotspot] = useState<SpaceHotspotTarget>();
  const commercialProfile = useCommercialProfile();
  const reno = useRenoAssistantOptional();
  const router = useRouter();
  const searchParams = useSearchParams();
  const renoUnitExplainedRef = useRef<string | null>(null);
  const initialPlacement = findScenePlacement(stationInfo.levels, stationInfo.defaultSceneId ?? stationInfo.scenes[0]?.id ?? "");
  const firstLevel = initialPlacement?.level ?? stationInfo.levels[0];
  const firstScene =
    stationInfo.defaultSceneId ??
    stationInfo.scenes[0]?.id ??
    (firstLevel ? firstSceneIdInLevel(firstLevel) : undefined) ??
    "concourse";
  const lastScene = stationInfo.scenes.at(-1)?.id ?? firstScene;

  const [pickerOpen, setPickerOpen] = useState(
    () => searchParams.get("pilih") === "1" || searchParams.get("pilih") === "true"
  );
  const unitFromUrl = (() => {
    const unitId = searchParams.get("unit");
    if (!unitId) return null;
    return spaces.find((item) => item.id === unitId) ?? null;
  })();
  const unitHotspot = unitFromUrl
    ? findSpaceHotspotPlacement(stationInfo.scenes, unitFromUrl.code, unitFromUrl.primaryHotspot)
    : null;
  const unitScenePlacement = unitHotspot
    ? findScenePlacement(stationInfo.levels, unitHotspot.sceneId)
    : null;
  const [selectedSpace, setSelectedSpace] = useState<Space | null>(unitFromUrl);
  const [selectedAd, setSelectedAd] = useState<AdHotspotPayload | null>(null);
  const selectedAdSpace = selectedAd?.spaceCode ? spaces.find(space => space.code === selectedAd.spaceCode) : undefined;
  const [infoPopup, setInfoPopup] = useState<{ title: string; description: string } | null>(null);
  const [activeSceneId, setActiveSceneId] = useState(unitHotspot?.sceneId ?? firstScene);
  const [activeAreaId, setActiveAreaId] = useState<string | null>(
    unitScenePlacement?.area?.id
      ?? unitScenePlacement?.level.areas[0]?.id
      ?? initialPlacement?.area?.id
      ?? firstLevel?.areas[0]?.id
      ?? null
  );

  const [unitsOpen, setUnitsOpen] = useState(false);
  const [facilityOpen, setFacilityOpen] = useState(false);
  const [leftPanelOpen] = useState(true);
  const [uiCleared, setUiCleared] = useState(false);
  const [cameraFocus, setCameraFocus] = useState<{
    yaw: number;
    pitch: number;
    hfov?: number;
  } | null>(unitHotspot ? { yaw: unitHotspot.yaw, pitch: unitHotspot.pitch } : null);
  const [focusToken, setFocusToken] = useState(unitHotspot ? 1 : 0);
  const [activeFacilityId, setActiveFacilityId] = useState<FacilityIconId | null>(null);
  const focusedUnitParamRef = useRef(unitFromUrl?.id ?? null);

  const availableCount = spaces.filter((s) => s.status === "TERSEDIA").length;
  const commercialContactPhone =
    stationInfo.commercialContactPhone || commercialProfile.whatsappNumber;
  const stationWaUrl = getWhatsAppUrl(
    commercialContactPhone,
    t("Halo, saya tertarik dengan ruang komersial di Stasiun {station}. Mohon informasi lebih lanjut.", { station: stationInfo.name })
  );
  // Nav tetap terlihat saat unit drawer kanan terbuka; sembunyi hanya saat detail unit / clear UI
  const showTourNav = !selectedSpace && !uiCleared;
  const activeScene = stationInfo.scenes.find(scene => scene.id === activeSceneId);
  const locationBreadcrumb = getTourLocationBreadcrumb(stationInfo, activeSceneId);
  const minimapLevel = findScenePlacement(stationInfo.levels, activeSceneId)?.level;
  const minimapLevelId = minimapLevel?.id ?? activeScene?.levelId;
  const activeMinimap = minimapLevelId ? minimaps[minimapLevelId] : undefined;
  const navigableLevels = stationInfo.levels.filter(level => firstSceneIdInLevel(level));
  const primaryFloorOrder = ["outdoor", "concourse", "platform"];
  const primaryLevels = primaryFloorOrder.flatMap(slug => navigableLevels.filter(level => level.slug === slug));
  const floorLevels = [...primaryLevels, ...navigableLevels.filter(level =>
    !primaryFloorOrder.includes(level.slug) && Boolean(minimaps[level.id]))];
  const levelOptions = floorLevels.length ? floorLevels : navigableLevels;
  const hasFacilityPins = stationInfo.scenes.some(scene => scene.hotspots.some(hotspot => hotspot.facilityIcon));
  const minimapHiddenForScene = activeMinimap?.hiddenSceneIds?.includes(activeSceneId) ?? false;
  // Jangan ikat ke selectedSpace: buka/tutup unit tidak boleh mematikan denah tanpa trigger user.
  const showMinimap = minimapOpen && !minimapHiddenForScene && !uiCleared && !pickerOpen
    && !selectedAd && !infoPopup && !facilityOpen;

  const minimapUnitMarkers = showMinimap && activeMinimap
    ? (floorplan?.placedAssets ?? []).flatMap(asset => {
        if (asset.floorPlanId !== activeMinimap.asset.layerId) return [];
        const spaceId = asset.kind === "space" || asset.kind === "tenant"
          ? asset.spaceId
          : asset.kind === "slot_marker"
            ? concourse.slots.find(slot => slot.id === asset.slotId)?.spaceId
            : undefined;
        const space = spaces.find(unit => unit.id === spaceId);
        if (!space) return [];
        return [{
          id: asset.id,
          x: asset.x / activeMinimap.asset.width,
          y: asset.y / activeMinimap.asset.height,
          label: space.displayName || space.name,
          assetKind: asset.kind,
          spaceType: space.type,
          rotation: asset.rotation,
          available: space.status === "TERSEDIA",
        }];
      })
    : [];

  const updateMinimapYaw = useCallback((yaw: number, sceneId: string) => {
    const map = minimapRef.current;
    if (map?.dataset.sceneId === sceneId) map.style.setProperty("--minimap-yaw", `${yaw}deg`);
  }, []);

  const activateScene = useCallback((sceneId: string) => {
    const placement = findScenePlacement(stationInfo.levels, sceneId);
    setActiveSceneId(sceneId);
    if (placement) {
      setActiveAreaId(placement.area?.id ?? placement.level.areas[0]?.id ?? null);
    }
  }, [stationInfo.levels]);

  function clearCameraFocus() {
    setCameraFocus(null);
    setFocusToken(0);
  }


  function handleSceneChange(sceneId: string) {
    clearCameraFocus();
    activateScene(sceneId);
  }

  const focusOnSpaceHotspot = useCallback((space: Space) => {
    const placement = findSpaceHotspotPlacement(stationInfo.scenes, space.code, space.primaryHotspot);
    if (!placement) return;
    activateScene(placement.sceneId);
    setCameraFocus({
      yaw: placement.yaw,
      pitch: placement.pitch,
    });
    setFocusToken((token) => token + 1);
  }, [activateScene, stationInfo.scenes]);

  function focusOnFacility(facilityIcon: FacilityIconId) {
    const placement = findFacilityHotspotPlacement(
      stationInfo.scenes,
      facilityIcon,
      activeSceneId
    );
    if (!placement) {
      setActiveFacilityId(null);
      return;
    }

    setActiveFacilityId(facilityIcon);
    setInfoPopup(null);
    setSelectedSpace(null);
    setSelectedAd(null);
    setUnitsOpen(false);
    setFacilityOpen(false);

    activateScene(placement.sceneId);
    setCameraFocus({
      yaw: placement.yaw,
      pitch: placement.pitch,
      hfov: 78,
    });
    setFocusToken((token) => token + 1);
  }

  const openSpaceFromPanel = useCallback((space: Space) => {
    focusOnSpaceHotspot(space);
    setClickedHotspot(undefined);
    setSelectedSpace(space);
    setUnitsOpen(false);
  }, [focusOnSpaceHotspot]);

  // Reno "arahkan kesana" — buka unit di tur ini tanpa reload jika stasiun cocok.
  useEffect(() => {
    if (!reno?.registerTourShowUnit) return;
    return reno.registerTourShowUnit((unit) => {
      if (unit.station.slug !== stationInfo.slug) return false;
      const space = spaces.find((item) => item.id === unit.id || item.code === unit.code);
      if (!space) return false;
      openSpaceFromPanel(space);
      return true;
    });
  }, [reno, stationInfo.slug, spaces, openSpaceFromPanel]);

  // Deep-link ?unit= (Smart Match / daftar unit): fokus kamera ke hotspot tenant, bukan cuma buka modal.
  // Reno hanya ikut bicara jika from=smart-match (bukan dari daftar unit).
  useEffect(() => {
    const unitId = searchParams.get("unit");
    if (!unitId) {
      focusedUnitParamRef.current = null;
      return;
    }
    const space = spaces.find((item) => item.id === unitId);
    if (!space) return;

    if (focusedUnitParamRef.current !== unitId) {
      focusedUnitParamRef.current = unitId;
      openSpaceFromPanel(space);
    }

    const fromSmartMatch = isSmartMatchUnitLink(searchParams.get(RENO_FROM_QUERY));
    if (!fromSmartMatch || !reno?.explainFocusedUnit) return;
    if (renoUnitExplainedRef.current === unitId) return;
    renoUnitExplainedRef.current = unitId;
    reno.explainFocusedUnit({
      unit: {
        id: space.id,
        code: space.code,
        name: space.displayName || space.name,
        type: space.type,
        area: space.area,
        monthlyRent: space.monthlyRent ?? null,
        location: space.location,
        floor: space.floor,
        nearestExit: space.nearestExit,
        nearbyFacilities: space.nearbyFacilities?.slice(0, 8),
        station: { slug: stationInfo.slug, name: stationInfo.name },
      },
    });
  }, [searchParams, spaces, openSpaceFromPanel, reno, stationInfo.slug, stationInfo.name]);

  const openSpaceFromHotspot = useCallback(
    (spaceCode: string, target?: SpaceHotspotTarget) => {
      const space = spaces.find((s) => s.code === spaceCode);
      if (space) {
        setClickedHotspot(target);
        setSelectedAd(null);
        setSelectedSpace(space);
      }
    },
    [spaces]
  );

  function hotspotEditorHref(space: Space) {
    if (!editorHref) return;
    const target = clickedHotspot ?? findSpaceHotspotPlacement(stationInfo.scenes, space.code, space.primaryHotspot);
    if (!target) return;
    const query = new URLSearchParams({ scene: target.sceneId, unit: space.code });
    if ("spatialId" in target && target.spatialId) {
      query.set("spatial", target.spatialId);
    } else if ("yaw" in target) {
      query.set("yaw", String(target.yaw));
      query.set("pitch", String(target.pitch));
    }
    return `${editorHref}?${query}`;
  }

  const openAdFromHotspot = useCallback((payload: AdHotspotPayload) => {
    setSelectedSpace(null);
    setSelectedAd(payload);
  }, []);

  const handleInfoClick = useCallback((title: string, description: string) => {
    setInfoPopup({ title, description });
  }, []);

  const closeSpaceDetail = () => {
    setSelectedSpace(null);
    setClickedHotspot(undefined);
    setUnitsOpen(false);
    clearCameraFocus();
  };

  const closeSidePanels = useCallback(() => {
    setUnitsOpen(false);
    setFacilityOpen(false);
  }, [setUnitsOpen, setFacilityOpen]);

  function closeStationPicker() {
    setPickerOpen(false);
    // Hapus query ?pilih agar refresh tidak buka ulang
    if (searchParams.get("pilih")) {
      router.replace(`/station/${stationInfo.slug}`, { scroll: false });
    }
  }

  function selectStation(slug: string) {
    if (slug === stationInfo.slug) {
      closeStationPicker();
      return;
    }
    router.push(`/station/${slug}`);
  }

  const showTourTools = !uiCleared && !selectedSpace && !selectedAd && (!unitsOpen || isMobile);
  // Reno + WA tetap tampil di atas modal/backdrop (tidak ikut blur / tidak disembunyikan).
  const showContact = !uiCleared;
  const tourTools = (
    <>
      <ToolButton icon="units"
        active={unitsOpen}
        label={t("Unit")}
        title={t("Unit Komersial")}
        badge={availableCount}
        onClick={() => {
          if (!unitsOpen) reno?.closePanel();
          setUnitsOpen((v) => !v);
          setFacilityOpen(false);
          if (unitsOpen) {
            setSelectedSpace(null);
          }
        }}
      />

      {levelOptions.length > 0 && !minimapHiddenForScene && (
        <ToolButton icon="floor" active={showMinimap} label={t("Denah")} title={t("Denah stasiun")}
          onClick={() => {
            closeSidePanels();
            setMinimapOpen(!showMinimap);
          }}/>
      )}
      <ToolButton icon="panorama" label="Panorama" title={t("Panorama saja")} onClick={() => {
        setUnitsOpen(false);
        setFacilityOpen(false);
        setUiCleared(true);
      }}/>
    </>
  );

  return (
    <div className="tour-shell station-tour-viewer relative flex h-full min-h-0 flex-1 overflow-hidden">
      {pickerOpen && pickerStations.length > 0 && (
        <StationPickerModal
          stations={pickerStations}
          currentSlug={stationInfo.slug}
          onSelect={selectStation}
          onClose={closeStationPicker}
        />
      )}

      <VirtualTourViewer
        scenes={stationInfo.scenes}
        spaces={spaces.map((s) => ({ code: s.code, status: s.status }))}
        onSpaceClick={openSpaceFromHotspot}
        onAdClick={openAdFromHotspot}
        onInfoClick={handleInfoClick}
        onSceneChange={handleSceneChange}
        onViewYawChange={showMinimap && activeMinimap?.positions[activeSceneId] ? updateMinimapYaw : undefined}
        selectedSceneId={activeSceneId}
        focusCamera={cameraFocus}
        focusToken={focusToken}
        stationName={stationInfo.name}
        hideSceneBar
        chromeTone="maroon"
      />

      {showMinimap && (
        <StationMinimap data={activeMinimap} sceneId={activeSceneId} unitMarkers={minimapUnitMarkers}
          levelLabel={minimapLevel?.label} initialYaw={activeScene?.initialView?.yaw ?? 0}
          positionClassName={reno?.open
            ? "right-2 top-[5.5rem] max-h-[max(7rem,calc(40dvh-6rem))] w-[min(16rem,calc(100vw-4rem))] max-[360px]:w-[min(13.5rem,calc(100vw-1rem))] sm:left-3 sm:right-auto sm:top-[4.5rem] sm:max-h-[calc(100dvh-7rem)] sm:w-[min(22rem,calc(100vw-27.5rem))] lg:w-[min(22rem,calc(100vw-29.5rem))]"
            : undefined}
          mapRef={minimapRef} onClose={() => setMinimapOpen(false)}
          levels={levelOptions.map(level => ({ id: level.id, label: level.label }))}
          activeLevelId={minimapLevelId ?? undefined}
          onSelectLevel={(levelId) => {
            if (levelId === minimapLevelId) return;
            const level = levelOptions.find(item => item.id === levelId);
            const scene = level && firstSceneIdInLevel(level);
            if (scene) handleSceneChange(scene);
          }}
          actions={hasFacilityPins ? (
            <button type="button" className="min-h-9 rounded-md px-2 text-xs font-medium text-ink hover:bg-white/10 focus-visible:outline-2"
              onClick={() => { setMinimapOpen(false); setFacilityOpen(true); }}>
              {t("Fasilitas stasiun")}
            </button>
          ) : undefined} />
      )}


      {/* Vignette legibility — tinted maroon, not pure black */}
      {!uiCleared && (
        <div className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(to_bottom,rgba(28,10,14,.55)_0%,transparent_28%,transparent_62%,rgba(28,10,14,.62)_100%)]" />
      )}

      {/* Compact station navigation when the side panel is closed. */}
      {!uiCleared && (
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[60] px-3 pt-4 sm:px-5 sm:pt-5">
        <div className="flex items-center justify-end gap-3">
          {!leftPanelOpen && (
            <div className="pointer-events-auto mr-auto flex max-w-full items-center gap-1.5">
              <Link
                href="/"
                className="tour-chrome-pill flex size-8 shrink-0 items-center justify-center rounded-full"
                aria-label={t("Beranda")}
              >
                <Home className="size-3.5" strokeWidth={2.25} />
              </Link>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="tour-chrome-pill flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-full px-2.5 text-left text-[11px] font-semibold"
                aria-label={t("Pilih stasiun")}
              >
                <TrainFront className="size-3.5 shrink-0 opacity-90" />
                <span className="min-w-0 flex-1 truncate font-display">{t("Pilih Stasiun")}</span>
                <ChevronDown className="size-3.5 shrink-0 opacity-70" strokeWidth={2.5} />
              </button>
              <TourLanguageToggle />
            </div>
          )}

        </div>
      </div>
      )}

      {showTourTools && (
        <TourLeftPanel
          stationName={stationInfo.name}
          locationKind="Stasiun"
          railClassName="station-tour-tool-rail station-tour-side-rail"
          locationBreadcrumb={showSceneBreadcrumb ? locationBreadcrumb : { ...locationBreadcrumb, sceneLabel: null }}
          onPickStation={() => setPickerOpen(true)}
          locationAction={editorHref && activeSceneId && <TourEditorLink compact label="Edit scene di CMS"
            href={`${editorHref}?scene=${encodeURIComponent(activeSceneId)}`} />}
          tools={tourTools}
        />
      )}

      {/* Panel fasilitas — muncul di samping rail saat tombol diklik */}
      {!uiCleared && facilityOpen && !selectedSpace && !selectedAd && !unitsOpen && (
        <div className={`pointer-events-auto absolute left-2 z-[65] ${isMobile ? "bottom-36" : "top-1/2 -translate-y-1/2 sm:left-32"}`}>
          <FacilityLegend
            activeFacilityId={activeFacilityId}
            onSelectFacility={focusOnFacility}
            mobile={isMobile}
            onClose={isMobile ? closeSidePanels : undefined}
            availableIds={isMobile ? FACILITY_ICONS.filter(item => findFacilityHotspotPlacement(stationInfo.scenes, item.id)).map(item => item.id) : undefined}
          />
        </div>
      )}

      {/* Backdrop soft close for side panels */}
      {facilityOpen && !uiCleared && !selectedSpace && (
        <button
          type="button"
          aria-label={t("Tutup panel")}
          className="pointer-events-auto absolute inset-0 z-[55] bg-[#1C0A0E]/10 md:bg-[#1C0A0E]/25 md:backdrop-blur-[1px]"
          onClick={closeSidePanels}
        />
      )}

      {/* UNITS LEFT DRAWER — muncul dari "Lihat semua Tenant" */}
      {unitsOpen && !uiCleared && !selectedSpace && !selectedAd && <FloorPlanMap
        key={stationInfo.slug}
        stationName={stationInfo.name} layout={concourse.layout} prefix={concourse.prefix} slots={concourse.slots}
        spaces={spaces} floorplan={floorplan} mobile={isMobile}
        contactUrl={stationWaUrl}
        onClose={() => setUnitsOpen(false)}
        onSpaceSelect={spaceId => {
          const space = spaces.find(unit => unit.id === spaceId);
          if (!space) return;
          openSpaceFromPanel(space);
        }}
      />}

      {selectedSpace && (
        <InTourSpacePopup
          key={selectedSpace.id}
          space={selectedSpace}
          stationName={stationInfo.name}
          stationSlug={stationInfo.slug}
          contactPhone={commercialContactPhone}
          editHotspotHref={hotspotEditorHref(selectedSpace)}
          onClose={closeSpaceDetail}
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
          location={selectedAdSpace?.floor || selectedAdSpace?.location}
          status={selectedAdSpace?.status}
          spaceName={selectedAdSpace?.name}
          brandName={selectedAdSpace?.tenantBrand ?? undefined}
          stationName={stationInfo.name}
          contactPhone={commercialContactPhone}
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

      {showTourTools && (
        <footer className="station-tour-footer pointer-events-none absolute inset-x-0 bottom-0 z-[60] flex items-center gap-2 px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-[max(2rem,env(safe-area-inset-bottom))]">
          <div className="station-tour-tool-rail station-tour-footer-tools">{tourTools}</div>
        </footer>
      )}

      {showContact && (
        <ContactPersonFab
          phone={commercialContactPhone}
          stationName={stationInfo.name}
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-3 z-[125] sm:bottom-8 sm:right-5"
          onRenoClick={reno ? () => {
            if (!reno.open) setUnitsOpen(false);
            reno.togglePanel();
          } : undefined}
          renoActive={reno?.open || reno?.teaserVisible}
          renoBusy={reno?.busy}
        />
      )}

      {/* Clear / restore UI — di bawah mini map saat panel terbuka; floating saat UI disembunyikan / panel tertutup */}
      {(uiCleared || !leftPanelOpen || selectedAd) && !selectedSpace && !(isMobile && unitsOpen) && (
        <ToolButton icon={uiCleared ? "controls" : "panorama"}
          label={t(uiCleared ? "Tampilkan kontrol" : "Panorama saja")}
          onClick={() => {
            setUiCleared((v) => {
              if (!v) {
                setUnitsOpen(false);
                setFacilityOpen(false);
              }
              return !v;
            });
          }}
          className="station-tour-tool--standalone absolute bottom-[4.75rem] left-3 z-[70] sm:bottom-24 sm:left-5"
          title={uiCleared ? t("Tampilkan kontrol") : t("Panorama saja")}
        />
      )}
    </div>
  );
}
