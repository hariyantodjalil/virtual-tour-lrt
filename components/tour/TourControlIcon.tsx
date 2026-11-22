export type TourControlKind = "units" | "floor" | "map" | "panorama" | "controls";

export default function TourControlIcon({ kind }: { kind: TourControlKind }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="22" height="22"
      fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" data-tour-glyph={kind}>
      {kind === "units" && <>
        <path d="M5 12v8h14v-8M10 20v-5h4v5" />
        <path className="tour-glyph-awning" d="M5 4h14l2 5v1a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0V9zM3 9h18" />
      </>}

      {kind === "floor" && <>
        <path d="M4 4h16v16H4z" />
        <path className="tour-glyph-rooms" d="M10 4v4m0 4v8m0-7h4m3 0h3" />
      </>}

      {kind === "map" && <>
        <path d="m9 8-5 2v10l5-2 6 2 5-2v-7M9 12v6m6-4v6" />
        <g className="tour-glyph-pin">
          <path d="M19 6.5c0 2.5-3.5 5.5-3.5 5.5S12 9 12 6.5a3.5 3.5 0 1 1 7 0Z" />
          <circle cx="15.5" cy="6.5" r="0.85" fill="currentColor" stroke="none" />
        </g>
      </>}

      {kind === "panorama" && <>
        <path className="tour-glyph-frame" d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4" />
        <path d="m7 15 3.5-4 2.5 2.5 2-2 2 3.5" />
        <circle cx="15.5" cy="8.5" r="0.85" fill="currentColor" stroke="none" />
      </>}

      {kind === "controls" && <>
        <path className="tour-glyph-frame" d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4" />
        <path d="M8.5 9h7m-7 3h7m-7 3h7" />
      </>}
    </svg>
  );
}
