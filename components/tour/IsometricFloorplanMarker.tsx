import Image from "next/image";
import { useState } from "react";
import { resolvePublicAssetUrl } from "@/lib/s3-utils";

type MarkerKind = "unit" | "vending" | "atm" | "advertising" | "slot" | "scene";
type Point3D = [number, number, number];

const geometry = {
  unit: { width: 17, depth: 13, height: 12 },
  vending: { width: 12, depth: 9, height: 20 },
  atm: { width: 10, depth: 9, height: 17 },
  advertising: { width: 15, depth: 4, height: 23 },
  slot: { width: 17, depth: 13, height: 8 },
  scene: { width: 12, depth: 12, height: 6 },
};

export function floorplanMarkerKind(assetKind: string, spaceType?: string): MarkerKind {
  if (assetKind === "slot_marker") return "slot";
  if (assetKind === "scene") return "scene";
  if (assetKind === "vending" || spaceType === "VENDING") return "vending";
  if (spaceType === "ATM") return "atm";
  if (spaceType === "MEDIA_IKLAN") return "advertising";
  return "unit";
}

export function IsometricPinIcon({ kind = "unit", rotation = 0, available, emphasized, pulse, className }: {
  kind?: MarkerKind;
  rotation?: number;
  available?: boolean;
  emphasized?: boolean;
  pulse?: boolean;
  className?: string;
}) {
  const { width, depth, height } = geometry[kind];
  // A slight base turn keeps both walls visible at the common floorplan angles.
  const angle = (rotation + 18) * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const stroke = emphasized ? "#d81435" : "#f8fafc";
  const roof = available ? "#47a88a" : "#e57373";
  const sunlit = available ? "#13775c" : "#d32f2f";
  const shaded = available ? "#085843" : "#9b1b1f";

  function rotate(x: number, y: number) {
    return [x * cos - y * sin, x * sin + y * cos] as const;
  }

  function project([x, y, z]: Point3D) {
    const [u, v] = rotate(x, y);
    return [21 + (u - v) * .866, 30 + (u + v) * .5 - z];
  }

  const polygon = (points: Point3D[]) => points.map(point => project(point).join(",")).join(" ");
  const corners = (z: number, overhang = 0): Point3D[] => {
    const x = width / 2 + overhang;
    const y = depth / 2 + overhang;
    return [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
  };
  const ground = corners(0);
  const faces = ground.map(([x, y], index) => {
    const [nextX, nextY] = ground[(index + 1) % 4];
    const [normalX, normalY] = rotate(nextY - y, x - nextX);
    return { x, y, nextX, nextY, normalX, normalY, index };
  }).filter(face => face.normalX + face.normalY > .01);
  const cap = kind === "unit" ? 1.5 : .45;
  const featured = kind === "unit" || kind === "vending" || kind === "atm";

  return (
    <svg viewBox="0 0 42 40" fill="none" className={`overflow-visible ${className ?? ""}`} aria-hidden="true" data-floorplan-icon={kind}>
      <ellipse cx="21" cy="30" rx="14" ry="6" fill="#172a40" opacity=".17" />
      {emphasized && <ellipse cx="21" cy="30" rx="17" ry="8" stroke={stroke} strokeWidth="1.5" />}
      {pulse && <ellipse cx="21" cy="30" rx="17" ry="8" stroke={available ? "#13775c" : "#d32f2f"} strokeWidth="1.25"
        className="origin-[50%_75%] motion-safe:animate-[ping_750ms_ease-out_1_forwards] motion-reduce:hidden" />}
      {faces.map(({ x, y, nextX, nextY, normalX, normalY, index }) => {
        const across = (t: number, z: number): Point3D => [x + (nextX - x) * t, y + (nextY - y) * t, z];
        const inset = (left: number, right: number, low: number, high: number) =>
          polygon([across(left, low), across(right, low), across(right, high), across(left, high)]);
        return (
          <g key={index}>
            <polygon points={inset(0, 1, 0, height)} fill={normalX > normalY ? sunlit : shaded}
              stroke={stroke} strokeWidth=".65" strokeLinejoin="round" />
            {kind === "advertising" && index % 2 === 0 && (
              <>
                <polygon points={inset(.13, .87, height * .17, height * .87)} fill="#e2eefa" />
                <polygon points={inset(.25, .75, height * .58, height * .74)} fill={sunlit} />
                <polygon points={inset(.25, .65, height * .43, height * .5)} fill={shaded} opacity=".65" />
              </>
            )}
            {featured && (
              <>
                <polygon points={inset(.18, .82, height * .38, height * .81)} fill="#e2eefa" opacity=".88" />
                {kind === "unit"
                  ? <polygon points={inset(.46, .54, height * .38, height * .81)} fill={shaded} />
                  : <polygon points={inset(.27, .74, height * .18, height * .27)} fill="#eff6ff" opacity=".75" />}
              </>
            )}
            <polygon points={inset(0, 1, height - 1.4, height)} fill={normalX > normalY ? roof : sunlit} />
          </g>
        );
      })}
      <polygon points={polygon(corners(height, cap))} fill={roof} stroke={stroke} strokeWidth=".75" strokeLinejoin="round" />
    </svg>
  );
}

export default function IsometricFloorplanMarker({ kind, rotation, scale = 1, available, emphasized, pulse, logoUrl, slotCode, className = "size-11" }: {
  kind: MarkerKind;
  rotation?: number;
  scale?: number;
  available?: boolean;
  emphasized?: boolean;
  pulse?: boolean;
  logoUrl?: string | null;
  slotCode?: string | null;
  className?: string;
}) {
  const [failedLogo, setFailedLogo] = useState<string>();
  const color = available ? "bg-emerald-800" : "bg-[#9B1B1F]";
  return (
    <span aria-hidden="true"
      className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-3/4 origin-[50%_75%] motion-safe:transition-transform motion-safe:duration-200 ${className}`}
      style={{ transform: `scale(${scale * (emphasized ? 1.12 : 1)})` }}>
      <IsometricPinIcon kind={kind} rotation={rotation} available={available} emphasized={emphasized} pulse={pulse} className="size-full" />
      {slotCode && <span className={`absolute left-1/2 top-0 -translate-x-1/2 rounded px-0.5 text-xs font-semibold leading-tight text-white ${color}`}>{slotCode}</span>}
      {logoUrl && logoUrl !== failedLogo && (
        <span className="absolute -right-0.5 -top-0.5 size-3.5 overflow-hidden rounded-sm bg-white shadow-sm">
          <Image src={resolvePublicAssetUrl(logoUrl)} fill unoptimized alt="" draggable={false}
            className="object-contain" onError={() => setFailedLogo(logoUrl)} />
        </span>
      )}
    </span>
  );
}
