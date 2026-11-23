"use client";

import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { useCommercialProfile } from "@/components/commercial/CommercialProfileProvider";
import RenoMascotLottie, {
  renoMoodFromState,
} from "@/components/commercial/RenoMascotLottie";
import { RENO_ASK_LABEL } from "@/lib/reno-persona";
import { getWhatsAppUrl } from "@/lib/utils";

type Props = {
  phone?: string;
  stationName?: string;
  /** Override posisi (mis. fixed di homepage) */
  className?: string;
  compact?: boolean;
  /** Jika diisi, kepala Reno membuka asisten AI (bukan WhatsApp). */
  onRenoClick?: () => void;
  renoActive?: boolean;
  renoBusy?: boolean;
};

function PhoneGlyph({ compact }: { compact: boolean }) {
  return (
    <span
      className={`relative z-10 flex shrink-0 items-center justify-center rounded-full bg-[#D81435] transition group-hover:brightness-110 ${
        compact
          ? "size-11"
          : "size-[45px] shadow-[0_8px_24px_rgba(216,20,53,0.45)] group-hover:scale-105"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/tour-contact/phone.svg"
        alt=""
        width={22}
        height={22}
        className="size-[22px]"
      />
    </span>
  );
}

function RenoGlyph({
  compact,
  busy,
  active,
  hoverGroup,
}: {
  compact: boolean;
  busy: boolean;
  active: boolean;
  hoverGroup: string;
}) {
  const mood = renoMoodFromState({ busy, open: active, teaserVisible: active });
  return (
    <span
      className={`relative mb-0.5 inline-flex size-11 shrink-0 items-end justify-center overflow-visible transition duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.96] sm:size-[45px] ${
        compact ? "hidden lg:inline-flex" : ""
      } ${hoverGroup}`}
    >
      <RenoMascotLottie mood={mood} size={44} />
      {busy ? (
        <span className="absolute right-0.5 top-0.5 size-2.5 rounded-full bg-[#D81435] ring-2 ring-[#1c1214]" />
      ) : null}
      {active && !busy ? (
        <span className="absolute right-0.5 top-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-[#1c1214]" />
      ) : null}
    </span>
  );
}

export default function ContactPersonFab({
  phone,
  stationName,
  className = "absolute bottom-6 right-3 sm:bottom-8 sm:right-5",
  compact = false,
  onRenoClick,
  renoActive = false,
  renoBusy = false,
}: Props) {
  const { t, content } = useTourLanguage();
  const profile = useCommercialProfile();
  const resolvedPhone = phone || profile.whatsappNumber;
  const message = stationName
    ? t("Halo, saya tertarik ruang komersial di Stasiun {station}. Mohon info lebih lanjut.", { station: stationName })
    : content(profile.defaultWhatsappMessage);
  const waUrl = getWhatsAppUrl(resolvedPhone, message);
  const teamLabel = t("Hubungi {team}", { team: content(profile.teamName) });

  if (onRenoClick) {
    return (
      <div
        data-reno-chrome=""
        className={`pointer-events-auto flex gap-2.5 ${compact ? "items-center" : "items-end"} ${className}`}
      >
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={teamLabel}
          title={teamLabel}
          className="group rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <PhoneGlyph compact={compact} />
        </a>
        <button
          type="button"
          onClick={onRenoClick}
          aria-label={t(RENO_ASK_LABEL)}
          title={t(RENO_ASK_LABEL)}
          aria-pressed={renoActive}
          className="group/reno inline-flex size-11 shrink-0 items-end justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:size-[45px]"
        >
          <RenoGlyph
            compact={compact}
            busy={renoBusy}
            active={renoActive}
            hoverGroup="group-hover/reno:-translate-y-0.5"
          />
        </button>
      </div>
    );
  }

  return (
    <a
      href={waUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={teamLabel}
      title={teamLabel}
      data-reno-chrome=""
      className={`group pointer-events-auto flex gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${compact ? "items-center" : "items-end"} ${className}`}
    >
      <PhoneGlyph compact={compact} />
      <RenoGlyph
        compact={compact}
        busy={false}
        active={false}
        hoverGroup="group-hover:-translate-y-0.5"
      />
    </a>
  );
}
