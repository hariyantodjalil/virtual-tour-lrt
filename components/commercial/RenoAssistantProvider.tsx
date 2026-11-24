"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import type { RenoMatchContext, RenoUnitFocus } from "@/lib/reno-explain";
import {
  renoUnitFocusSchema,
  toRenoMatchContext,
  type RenoExplainInput,
  type RenoUnitExplainInput,
} from "@/lib/reno-explain";
import {
  fetchRenoCatalogContext,
  mergeRenoMatchContext,
} from "@/lib/reno-context-client";
import {
  resolveMatchUnit,
  type RenoMatchUnit,
  type ShowRecommendedUnitInput,
  type ShowRecommendedUnitResult,
} from "@/lib/reno-tools";
import RenoAssistant from "./RenoAssistant";

export type RenoExplainMode = "match" | "unit";

/** Handler tur stasiun: return true jika unit berhasil dibuka di halaman ini. */
export type RenoTourShowUnitHandler = (unit: RenoMatchUnit) => boolean;

type RenoAssistantApi = {
  open: boolean;
  busy: boolean;
  matchContext: RenoMatchContext | null;
  unitFocus: RenoUnitFocus | null;
  explainMode: RenoExplainMode;
  explainTick: number;
  teaserVisible: boolean;
  /** True setelah Smart Match sukses — dipakai tour untuk memutuskan trigger Reno. */
  smartMatchActive: boolean;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  /** Mulai penjelasan rekomendasi tanpa membuka panel — bubble di atas Reno. */
  openWithExplanation: (input: RenoExplainInput) => void;
  /** Penjelasan posisi unit di tur — hanya panggil dari deep-link Smart Match. */
  explainFocusedUnit: (input: RenoUnitExplainInput) => void;
  /** Station tour mendaftarkan pembuka unit lokal (tanpa reload bila sudah di stasiun yang sama). */
  registerTourShowUnit: (handler: RenoTourShowUnitHandler) => () => void;
  /** Ubah tampilan ke unit rekomendasi (tur lokal atau pindah ke stasiun). */
  showRecommendedUnit: (
    input: ShowRecommendedUnitInput,
    options?: { explain?: boolean },
  ) => ShowRecommendedUnitResult;
  dismissTeaser: () => void;
  setBusy: (busy: boolean) => void;
  consumeExplainRequest: () => number | null;
};

const RenoAssistantContext = createContext<RenoAssistantApi | null>(null);

export function useRenoAssistant() {
  const value = useContext(RenoAssistantContext);
  if (!value) {
    throw new Error("useRenoAssistant harus dipakai di dalam RenoAssistantProvider");
  }
  return value;
}

/** Opsional — permukaan tanpa provider tidak crash. */
export function useRenoAssistantOptional() {
  return useContext(RenoAssistantContext);
}

export default function RenoAssistantProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [teaserVisible, setTeaserVisible] = useState(false);
  const [smartMatchActive, setSmartMatchActive] = useState(false);
  const [matchContext, setMatchContext] = useState<RenoMatchContext | null>(null);
  const [unitFocus, setUnitFocus] = useState<RenoUnitFocus | null>(null);
  const [explainMode, setExplainMode] = useState<RenoExplainMode>("match");
  const [explainTick, setExplainTick] = useState(0);
  const pendingExplain = useRef<number | null>(null);
  const explainSeq = useRef(0);
  const tourShowUnitRef = useRef<RenoTourShowUnitHandler | null>(null);
  const matchContextRef = useRef(matchContext);
  const contextRefreshSeq = useRef(0);
  useEffect(() => {
    matchContextRef.current = matchContext;
  }, [matchContext]);

  const openPanel = useCallback(() => {
    setOpen(true);
    setTeaserVisible(false);
  }, []);
  const closePanel = useCallback(() => setOpen(false), []);
  const togglePanel = useCallback(() => {
    setOpen((value) => {
      const next = !value;
      if (next) setTeaserVisible(false);
      return next;
    });
  }, []);
  const dismissTeaser = useCallback(() => setTeaserVisible(false), []);

  const bumpExplain = useCallback((mode: RenoExplainMode) => {
    setExplainMode(mode);
    setOpen(false);
    setTeaserVisible(true);
    explainSeq.current += 1;
    pendingExplain.current = explainSeq.current;
    setExplainTick(explainSeq.current);
  }, []);

  const openWithExplanation = useCallback((input: RenoExplainInput) => {
    const local = toRenoMatchContext(input);
    setMatchContext(local);
    setUnitFocus(null);
    setSmartMatchActive(true);
    bumpExplain("match");

    // Refresh fakta unit (preferredUses/description/utilitas) dari API khusus Reno.
    const refreshId = ++contextRefreshSeq.current;
    const matchIds = local.matches.map((unit) => unit.id);
    void fetchRenoCatalogContext({ matchIds })
      .then((fresh) => {
        if (refreshId !== contextRefreshSeq.current || !fresh?.matchContext) return;
        setMatchContext(mergeRenoMatchContext(local, fresh.matchContext));
      })
      .catch(() => {
        // Tetap pakai konteks Smart Match lokal bila refresh gagal.
      });
  }, [bumpExplain]);

  const explainFocusedUnit = useCallback((input: RenoUnitExplainInput) => {
    const unit = renoUnitFocusSchema.parse(input.unit);
    setUnitFocus(unit);
    setSmartMatchActive(true);
    bumpExplain("unit");
  }, [bumpExplain]);

  const consumeExplainRequest = useCallback(() => {
    const id = pendingExplain.current;
    pendingExplain.current = null;
    return id;
  }, []);

  const registerTourShowUnit = useCallback((handler: RenoTourShowUnitHandler) => {
    tourShowUnitRef.current = handler;
    return () => {
      if (tourShowUnitRef.current === handler) tourShowUnitRef.current = null;
    };
  }, []);

  const showRecommendedUnit = useCallback((
    input: ShowRecommendedUnitInput,
    options?: { explain?: boolean },
  ): ShowRecommendedUnitResult => {
    const unit = resolveMatchUnit(matchContextRef.current, input);
    if (!matchContextRef.current?.matches.length) {
      return { ok: false, error: "NO_MATCH_CONTEXT" };
    }
    if (!unit) return { ok: false, error: "UNIT_NOT_FOUND" };

    setUnitFocus({
      id: unit.id,
      code: unit.code,
      name: unit.name,
      type: unit.type,
      area: unit.area,
      monthlyRent: unit.monthlyRent,
      location: unit.location,
      floor: unit.floor,
      nearestExit: unit.nearestExit,
      nearbyFacilities: unit.nearbyFacilities,
      preferredUses: unit.preferredUses,
      description: unit.description,
      powerSupply: unit.powerSupply,
      waterAccess: unit.waterAccess,
      airConditioning: unit.airConditioning,
      station: unit.station,
    });

    // Klik UI chat: penjelasan unit seperti deep-link Smart Match.
    // Tool LLM: jangan explain di sini — biar auto-continue singkat saja.
    if (options?.explain) bumpExplain("unit");

    if (tourShowUnitRef.current?.(unit)) {
      return {
        ok: true,
        code: unit.code,
        stationSlug: unit.station.slug,
        stationName: unit.station.name,
        mode: "tour",
      };
    }

    // Tanpa from=smart-match: penjelasan sudah di-trigger lewat options.explain bila dari UI.
    const query = new URLSearchParams({ unit: unit.id });
    router.push(`/station/${encodeURIComponent(unit.station.slug)}?${query.toString()}`);
    return {
      ok: true,
      code: unit.code,
      stationSlug: unit.station.slug,
      stationName: unit.station.name,
      mode: "route",
    };
  }, [bumpExplain, router]);

  const api = useMemo<RenoAssistantApi>(() => ({
    open,
    busy,
    matchContext,
    unitFocus,
    explainMode,
    explainTick,
    teaserVisible,
    smartMatchActive,
    openPanel,
    closePanel,
    togglePanel,
    openWithExplanation,
    explainFocusedUnit,
    registerTourShowUnit,
    showRecommendedUnit,
    dismissTeaser,
    setBusy,
    consumeExplainRequest,
  }), [
    open,
    busy,
    matchContext,
    unitFocus,
    explainMode,
    explainTick,
    teaserVisible,
    smartMatchActive,
    openPanel,
    closePanel,
    togglePanel,
    openWithExplanation,
    explainFocusedUnit,
    registerTourShowUnit,
    showRecommendedUnit,
    dismissTeaser,
    consumeExplainRequest,
  ]);

  return (
    <RenoAssistantContext.Provider value={api}>
      {children}
      <RenoAssistant />
    </RenoAssistantContext.Provider>
  );
}
