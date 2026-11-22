"use client";

import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { useState } from "react";
import FloorplanImage from "./FloorplanImage";
import { X } from "lucide-react";
import IsometricFloorplanMarker, { floorplanMarkerKind } from "./IsometricFloorplanMarker";
import FloorLevelSwitch from "./FloorLevelSwitch";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { MinimapAsset, MinimapPoint, StationMinimapData } from "@/lib/station-minimap";
import { resolvePublicAssetUrl } from "@/lib/s3-utils";

type UnitMarker = {
  id: string;
  x: number;
  y: number;
  label: string;
  available: boolean;
  assetKind: string;
  spaceType: string;
  rotation: number;
};

export function MinimapDrawing({ asset, point, yaw, onImageLoad, unitMarkers }: {
  asset: MinimapAsset;
  point?: Pick<MinimapPoint, "x" | "y"> & { yawOffset?: number };
  yaw: number;
  onImageLoad?: () => void;
  unitMarkers?: UnitMarker[];
}) {
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const beamScale = Math.min(asset.width, asset.height) / 190;
  const src = resolvePublicAssetUrl(asset.url);
  return (
    <>
      <FloorplanImage key={src} src={src} name={asset.name} onLoad={() => {
        setLoadedSrc(src);
        onImageLoad?.();
      }} />
      {point && loadedSrc === src && (
        <svg aria-hidden="true" viewBox={`0 0 ${asset.width} ${asset.height}`}
          className="pointer-events-none absolute inset-0 size-full overflow-hidden">
          <g transform={`translate(${asset.width * point.x} ${asset.height * point.y}) scale(${beamScale})`}>
            {point.yawOffset !== undefined && (
              <g style={{
                transform: `rotate(calc(var(--minimap-yaw, ${yaw}deg) + ${point.yawOffset}deg))`,
                transformOrigin: "0 0",
              }}>
                <path d="M0 0 L-24 -33 Q0 -48 24 -33 Z" fill="#facc15" fillOpacity=".34"
                  stroke="#a16207" strokeWidth="1.5" strokeLinejoin="round" />
              </g>
            )}
            <circle r="3.2" fill="#facc15" stroke="#422006" strokeWidth="1.25" />
          </g>
        </svg>
      )}
      {loadedSrc === src && unitMarkers?.map(marker => (
        <span key={marker.id} role="img" aria-label={marker.label} title={marker.label}
          style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }}
          className="station-minimap-marker pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2">
          <IsometricFloorplanMarker kind={floorplanMarkerKind(marker.assetKind, marker.spaceType)}
            rotation={marker.rotation} available={marker.available} className="size-full" />
        </span>
      ))}
    </>
  );
}

export default function StationMinimap({ data, sceneId, levelLabel, initialYaw, mapRef, onClose, unitMarkers, emptyMessage, levels, activeLevelId, onSelectLevel, actions, positionClassName = "right-2 top-[5.5rem] min-[700px]:top-[4.5rem] max-h-[calc(100dvh-7rem)] w-[min(18rem,calc(100vw-4rem))] md:right-3 md:w-[22rem] max-[360px]:w-[min(13.5rem,calc(100vw-1rem))]" }: {
  data?: StationMinimapData;
  sceneId: string;
  levelLabel?: string;
  initialYaw: number;
  mapRef: Ref<HTMLDivElement>;
  onClose: () => void;
  unitMarkers: UnitMarker[];
  positionClassName?: string;
  emptyMessage?: string;
  levels?: { id: string; label: string }[];
  activeLevelId?: string;
  onSelectLevel?: (id: string) => void;
  actions?: ReactNode;
}) {
  const { t, content } = useTourLanguage();
  const point = data?.positions[sceneId];
  return (
    <section id="station-minimap" aria-label={t("Minimap stasiun")}
      className={`tour-chrome-pill pointer-events-auto absolute z-[61] overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl p-2 shadow-xl max-[360px]:p-1.5 max-[360px]:[&_.station-minimap-marker]:size-[18px] ${positionClassName}`}>
      <header className="flex items-center justify-between gap-2 pb-1 pl-1.5">
        <h2 className="min-w-0 truncate text-sm font-semibold max-[360px]:text-[13px]">{!levels?.length && levelLabel ? content(levelLabel) : t("Denah stasiun")}</h2>
        <button type="button" aria-label={t("Tutup minimap")} onClick={onClose}
          className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white">
          <X className="size-4" />
        </button>
      </header>
      {levels?.length && onSelectLevel ? <div className="mb-1.5">
        <FloorLevelSwitch options={levels} activeId={activeLevelId} onSelect={onSelectLevel} dark />
      </div> : null}
      {data ? (
        <>
          <div key={sceneId} ref={mapRef} data-scene-id={sceneId}
            style={{ "--minimap-yaw": `${initialYaw}deg`, aspectRatio: data.asset.width / data.asset.height } as CSSProperties}
            className="relative overflow-hidden rounded-lg bg-white">
            <MinimapDrawing asset={data.asset} point={point} yaw={initialYaw}
              unitMarkers={unitMarkers.map(marker => ({ ...marker, label: content(marker.label) }))} />
          </div>
          {!point && <p className="px-2 pt-2 text-xs text-fog">{t("Posisi scene belum dipetakan.")}</p>}
        </>
      ) : <p className="px-2 py-3 text-sm text-fog">{emptyMessage ?? t("Denah lantai ini belum tersedia.")}</p>}
      {actions && <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-white/10 pt-0.5">{actions}</div>}
    </section>
  );
}
