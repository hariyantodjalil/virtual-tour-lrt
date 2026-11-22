"use client";

import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { Pencil } from "lucide-react";

export default function TourEditorLink({ href, label, compact = false }: { href: string; label: string; compact?: boolean }) {
  const { t } = useTourLanguage();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title={t("{label} (tab baru)", { label: t(label) })}
      className={compact
        ? "pointer-events-auto ml-2 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-ink/85 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
        : "inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#E31E2D]"}>
      {compact ? <Pencil aria-hidden="true" className="size-4" /> : <Pencil aria-hidden="true" className="size-4 shrink-0" />}
      <span className={compact ? "sr-only" : undefined}>{t(label)}</span>
    </a>
  );
}
