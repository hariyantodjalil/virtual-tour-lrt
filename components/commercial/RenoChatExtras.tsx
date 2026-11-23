"use client";

import Image from "next/image";
import { MapPin } from "lucide-react";
import { useState } from "react";
import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import {
  RENO_FOLLOW_UPS_LABEL,
  RENO_QUICK_REPLIES_LABEL,
  RENO_UNIT_CARDS_LABEL,
} from "@/lib/reno-persona";
import type { RenoMatchContext } from "@/lib/reno-explain";
import type { RenoQuickReply } from "@/lib/reno-chat-ux";
import { resolvePublicAssetUrl, shouldUnoptimizeImage } from "@/lib/s3-utils";

export function RenoQuickReplyChips({
  replies,
  disabled,
  onSelect,
  label = RENO_QUICK_REPLIES_LABEL,
}: {
  replies: RenoQuickReply[];
  disabled?: boolean;
  onSelect: (reply: RenoQuickReply) => void;
  label?: string;
}) {
  const { t } = useTourLanguage();
  if (!replies.length) return null;
  return (
    <div className="mt-2">
      <p className="mb-1.5 text-[10px] font-semibold tracking-[0.08em] text-white/45 uppercase">
        {t(label)}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {replies.map((reply) => (
          <button
            key={reply.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(reply)}
            className="inline-flex min-h-8 items-center rounded-full border border-white/18 bg-black/20 px-3 py-1.5 text-xs font-medium text-white/90 transition hover:border-[#ff9a9a] hover:bg-white/10 disabled:opacity-40"
          >
            {t(reply.label)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function RenoFollowUpChips({
  replies,
  disabled,
  onSelect,
}: {
  replies: RenoQuickReply[];
  disabled?: boolean;
  onSelect: (reply: RenoQuickReply) => void;
}) {
  return (
    <RenoQuickReplyChips
      replies={replies}
      disabled={disabled}
      onSelect={onSelect}
      label={RENO_FOLLOW_UPS_LABEL}
    />
  );
}

export function RenoUnitCards({
  matches,
  onOpenUnit,
}: {
  matches: RenoMatchContext["matches"];
  onOpenUnit: (rank: number, code: string) => void;
}) {
  const { t, content, locale } = useTourLanguage();
  if (!matches.length) return null;
  const currency = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  return (
    <div className="mr-auto w-full max-w-[100%]">
      <p className="mb-1.5 text-[10px] font-semibold tracking-[0.08em] text-white/45 uppercase">
        {t(RENO_UNIT_CARDS_LABEL)}
      </p>
      <ul className="flex flex-col gap-2">
        {matches.map((unit, index) => (
          <li key={unit.id}>
            <RenoUnitCard
              rank={index + 1}
              unit={unit}
              currency={currency}
              number={number}
              content={content}
              t={t}
              onOpen={() => onOpenUnit(index + 1, unit.code)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function RenoUnitCard({
  rank,
  unit,
  currency,
  number,
  content,
  t,
  onOpen,
}: {
  rank: number;
  unit: RenoMatchContext["matches"][number];
  currency: Intl.NumberFormat;
  number: Intl.NumberFormat;
  content: (value: string) => string;
  t: (key: string, vars?: Record<string, string | number>) => string;
  onOpen: () => void;
}) {
  const source = resolvePublicAssetUrl(unit.panoramaUrl?.trim() ?? "");
  const [failed, setFailed] = useState(false);
  const photo = source && !failed ? source : undefined;
  const rent = unit.monthlyRent != null && unit.monthlyRent > 0
    ? t("{price}/bulan", { price: currency.format(unit.monthlyRent) })
    : t("Tarif menyusul");
  const area = unit.area > 0 ? `${number.format(unit.area)} m²` : t("Luas n/a");

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full overflow-hidden rounded-xl border border-white/15 bg-white/5 text-left transition hover:border-[#ff9a9a] hover:bg-white/10"
    >
      <div className="relative h-[4.5rem] w-[4.5rem] shrink-0 bg-black/30">
        {photo ? (
          <Image
            src={photo}
            alt=""
            fill
            sizes="72px"
            unoptimized={shouldUnoptimizeImage(photo)}
            onError={() => setFailed(true)}
            className="object-cover"
          />
        ) : (
          <span className="grid h-full place-items-center text-xs font-semibold text-white/40">
            #{rank}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1 px-2.5 py-2">
        <p className="flex items-center gap-1 text-[10px] font-semibold text-[#ffb0b0]">
          <MapPin className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{unit.station.name}</span>
        </p>
        <p className="truncate text-xs font-semibold text-white">{unit.code}</p>
        <p className="truncate text-[11px] text-white/70">{content(unit.name)}</p>
        <p className="mt-0.5 truncate text-[11px] text-white/55">
          {area} · {rent}
        </p>
      </div>
    </button>
  );
}
