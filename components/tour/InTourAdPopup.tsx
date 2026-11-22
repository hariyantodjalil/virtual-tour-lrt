"use client";

import Image from "next/image";
import { CalendarDays, ImageIcon, MapPin, MessageCircle, Store } from "lucide-react";
import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { useCommercialProfile } from "@/components/commercial/CommercialProfileProvider";
import MobileTourSheet from "./MobileTourSheet";
import { SPACE_STATUS_LABELS } from "@/lib/commercial-pipeline";
import { resolvePublicAssetUrl, shouldUnoptimizeImage } from "@/lib/s3-utils";
import type { SpaceAvailabilityStatus } from "@/lib/space-availability";
import { getWhatsAppUrl } from "@/lib/utils";

type Props = {
  title: string;
  creativeTitle?: string;
  creativeUrl?: string;
  photoUrl?: string | null;
  spaceCode?: string;
  assetCode?: string;
  spaceName?: string;
  brandName?: string;
  stationName: string;
  location?: string;
  status?: SpaceAvailabilityStatus;
  contactPhone?: string;
  onClose: () => void;
};

export default function InTourAdPopup({
  title, creativeTitle, creativeUrl, photoUrl, spaceCode, assetCode, spaceName, brandName,
  stationName, location, status, contactPhone, onClose,
}: Props) {
  const { t, content } = useTourLanguage();
  const profile = useCommercialProfile();
  const displayTitle = content(creativeTitle?.trim() || title.trim() || spaceName?.trim() || t("Media Iklan"));
  const displayCode = assetCode || spaceCode;
  const imageSrc = resolvePublicAssetUrl(photoUrl?.trim() || creativeUrl?.trim() || "");
  const phone = contactPhone || profile.whatsappNumber;
  const waUrl = /\d/.test(phone) ? getWhatsAppUrl(phone, t(
    "Halo, saya tertarik dengan slot media iklan{code} di Stasiun {station}. Mohon informasi lebih lanjut.",
    { code: spaceCode ? ` ${spaceCode}` : "", station: stationName },
  )) : null;
  const place = location ? `${content(stationName)} · ${content(location)}` : content(stationName);
  const statusStyle = status === "TERSEDIA"
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : status === "TERISI" ? "border-red-200 bg-red-50 text-red-800" : "border-slate-200 bg-slate-50 text-slate-700";
  const details = [
    { label: t("Lokasi"), icon: MapPin, value: place },
    { label: t("Penyewa:"), icon: Store, value: brandName },
    { label: t("Ketersediaan"), icon: CalendarDays, value: status && t(SPACE_STATUS_LABELS[status]), badge: statusStyle },
  ];

  return (
    <MobileTourSheet title={t("Detail media iklan")} subtitle={displayTitle} size="detail" onClose={onClose}
      footer={waUrl && (
        <div className="flex justify-end">
          <a href={waUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E31E2D] sm:w-auto sm:min-w-[10.5rem]">
            <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
            {t("WhatsApp Tim")}
          </a>
        </div>
      )}>
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto overscroll-contain lg:grid-cols-2 lg:overflow-hidden">
        <section aria-label={displayTitle} className="min-w-0 border-b border-slate-100 px-4 py-4 sm:px-6 lg:overflow-y-auto lg:overscroll-contain lg:border-r lg:border-b-0 lg:px-7 lg:py-6">
          {displayCode && <p className="mb-4 text-2xl leading-tight font-semibold tracking-tight text-slate-900 [overflow-wrap:anywhere] lg:text-[1.75rem]">
            {displayCode}
          </p>}
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100">
            {imageSrc ? (
              <Image src={imageSrc} alt={displayTitle} fill className={photoUrl?.trim() ? "object-cover" : "object-contain"}
                sizes="(max-width: 1023px) 100vw, 520px" unoptimized={shouldUnoptimizeImage(imageSrc)} />
            ) : (
              <div className="flex h-full items-center justify-center text-slate-400">
                <ImageIcon aria-hidden="true" className="size-10 opacity-50" />
              </div>
            )}
          </div>
        </section>
        <section className="min-w-0 px-4 py-4 sm:px-6 lg:overflow-y-auto lg:overscroll-contain lg:px-7 lg:py-6">
          <h2 className="text-base font-semibold text-slate-900">{t("Informasi Media Iklan")}</h2>
          <dl className="mt-1">
            {details.map(({ label, icon: Icon, value, badge }) => value && (
              <div key={label} className="flex items-start gap-3 border-b border-slate-100 py-4 last:border-b-0">
                <div aria-hidden="true" className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-600">
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <dt className="text-sm text-slate-600">{label}</dt>
                  <dd className="mt-1.5 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
                    {badge ? <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs ${badge}`}>{value}</span> : value}
                  </dd>
                </div>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </MobileTourSheet>
  );
}
