"use client";

import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { useMemo, useRef, useState, type ComponentProps } from "react";
import { ChevronRight, Phone, Search, Store } from "lucide-react";
import MobileTourSheet, { TourSheetAction } from "./MobileTourSheet";
import type TourUnitsPanel from "./TourUnitsPanel";
import { SPACE_STATUS_LABELS } from "@/lib/commercial-pipeline";

type Unit = ComponentProps<typeof TourUnitsPanel>["spaces"][number];
export type TourUnitListView = { scrollTop: number; expanded: boolean };
type Props = {
  spaces: Unit[];
  typeLabels: Record<string, string>;
  contactUrl: string;
  unitListView: TourUnitListView;
  onUnitListViewChange: (view: TourUnitListView) => void;
  onClose: () => void;
  onSelectUnit: (unit: Unit) => void;
};

const primary = "flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E31E2D] px-3 py-2 text-sm font-semibold text-white hover:bg-[#c41926] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E31E2D]";
const scrollClass = "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]";

function unitMatches(space: Unit, query: string, typeLabels: Record<string, string>, translate: (text: string) => string, locale: string) {
  const q = query.trim().toLocaleLowerCase(locale);
  if (!q) return true;
  const fields = [space.displayName, space.name, space.code, space.assetCode, space.tenantBrand, typeLabels[space.type] ?? space.type, SPACE_STATUS_LABELS[space.status]]
    .filter((value): value is string => Boolean(value));
  return [...fields, ...fields.map(translate)].join(" ")
    .toLocaleLowerCase(locale)
    .includes(q);
}

export default function MobileTourPanels({ spaces, typeLabels, contactUrl, unitListView, onUnitListViewChange, onClose, onSelectUnit }: Props) {
  const { t, content, locale } = useTourLanguage();
  const unitScrollTop = useRef(unitListView.scrollTop);
  const [unitQuery, setUnitQuery] = useState("");
  const filteredUnits = useMemo(
    () => spaces.filter(space => unitMatches(space, unitQuery, typeLabels, content, locale)),
    [spaces, unitQuery, typeLabels, content, locale]
  );
  const available = spaces.filter(space => space.status === "TERSEDIA").length;
  const noneAvailable = spaces.length > 0 && available === 0;
  const showSearch = spaces.length >= 5;
  return <MobileTourSheet title={t("Unit Komersial")} size="list" tone="operate" onClose={() => { onUnitListViewChange({ ...unitListView, scrollTop: unitScrollTop.current }); onClose(); }} initialExpanded={unitListView.expanded}
    onExpandedChange={expanded => onUnitListViewChange({ expanded, scrollTop: unitScrollTop.current })}
    footer={noneAvailable && contactUrl ? <a href={contactUrl} target="_blank" rel="noopener noreferrer" className={primary}><Phone className="size-4" />{t("Tanya Ketersediaan Stasiun Lain")}</a> : undefined}>
    <div ref={node => { if (node) node.scrollTop = unitListView.scrollTop; }} onScroll={event => { unitScrollTop.current = event.currentTarget.scrollTop; }} className={scrollClass}>
      {showSearch ? <div className="pb-3">
        <label htmlFor="tour-unit-search-mobile" className="sr-only">{t("Cari unit")}</label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input id="tour-unit-search-mobile" type="search" value={unitQuery} onChange={event => setUnitQuery(event.target.value)} placeholder={t("Cari nama, kode, atau tipe…")} autoComplete="off"
            className="h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-signal focus:ring-2 focus:ring-signal/20" />
        </div>
        <p className="mt-2 text-sm text-slate-600">{unitQuery.trim() ? `${filteredUnits.length} dari ${spaces.length} unit` : `${spaces.length} unit`}</p>
      </div> : <p className="pb-2 text-sm text-slate-600">{spaces.length} {t("unit")}</p>}
      <ul className="divide-y divide-slate-200">
        {filteredUnits.map(space => <li key={space.id}><TourSheetAction afterClose={() => onSelectUnit(space)}
          className="flex min-h-20 w-full items-start gap-3 rounded-lg py-3 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-signal">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><Store className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm leading-snug font-semibold">{content(space.displayName || space.name)}</span>
            <span className="mt-1 block text-xs break-words text-slate-500">{space.assetCode ?? space.code}</span>
            <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span>{t(typeLabels[space.type] ?? space.type)} · {new Intl.NumberFormat(locale).format(space.area)} m²</span>
              <span className={`rounded-full px-2 py-0.5 font-medium ${space.status === "TERSEDIA" ? "bg-emerald-50 text-emerald-800" : space.status === "TERISI" ? "bg-red-50 text-red-800" : "bg-slate-100 text-slate-800"}`}>{t(SPACE_STATUS_LABELS[space.status])}</span>
            </span>
          </span>
          <ChevronRight className="mt-2 size-4 shrink-0 text-slate-500" />
        </TourSheetAction></li>)}
      </ul>
      {spaces.length > 0 && filteredUnits.length === 0 && unitQuery.trim() && <p className="py-8 text-center text-sm text-slate-600">{t("Tidak ada unit yang cocok dengan “")}{unitQuery.trim()}”.</p>}
      {!spaces.length && <div className="py-8 text-center">
        <p className="text-sm font-semibold text-slate-900">{t("Belum ada unit di inventori stasiun ini")}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{t("Data unit belum dipublikasikan. Tanya tim komersial untuk opsi stasiun lain.")}</p>
        {contactUrl && <a href={contactUrl} target="_blank" rel="noopener noreferrer" className={`${primary} mt-4`}><Phone className="size-4" />{t("Tanya Ketersediaan")}</a>}
      </div>}
    </div>
  </MobileTourSheet>;
}
