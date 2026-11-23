"use client";

import Image from "next/image";
import Link from "next/link";
import SmartMatchIcon from "./SmartMatchIcon";
import styles from "./SmartMatch.module.css";
import {
  Combobox, ComboboxChip, ComboboxChipRemove, ComboboxChips, ComboboxContent,
  ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator, ComboboxLabel,
  ComboboxList, ComboboxTrigger, ComboboxValue,
} from "@ui-sdk/react/combobox";
import {
  ArrowRight, BriefcaseBusiness, Check, ChevronDown, CreditCard, CupSoda, LayoutGrid,
  LoaderCircle, MapPin, Store, Utensils, X,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import LoginModal from "@/components/LoginModal";
import RegisterModal from "@/components/RegisterModal";
import { subscribeAuthSessionChanged } from "@/lib/auth-client";
import type { SmartMatchQuota } from "@/lib/smart-match-quota";
import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { resolvePublicAssetUrl, shouldUnoptimizeImage } from "@/lib/s3-utils";
import type { MatchCriteria } from "@/lib/smart-match-criteria";
import {
  MATCH_CATEGORIES,
  normalizeMatchCategories,
  type MatchCategory,
  type MatchResult,
} from "@/lib/smart-match";
import { useRenoAssistantOptional } from "@/components/commercial/RenoAssistantProvider";
import { smartMatchUnitHref } from "@/lib/reno-session";

const NOTES_PLACEHOLDER =
  "Contoh: Mau buka coffee corner dekat gate, butuh listrik untuk mesin kopi dan kulkas, budget sewa sekitar 5–8 juta per bulan.";

const labels = {
  food: "Makanan dan minuman",
  retail: "Ritel",
  services: "Jasa",
  atm: "ATM",
  vending: "Vending machine",
  flexible: "Semua kategori",
} as const;

const categoryIcons = {
  food: Utensils,
  retail: Store,
  services: BriefcaseBusiness,
  atm: CreditCard,
  vending: CupSoda,
  flexible: LayoutGrid,
} as const;

const fieldStyle = "mt-2 min-h-11 w-full rounded-lg border border-white/25 bg-[#332326] px-3 text-base text-white placeholder:text-white/65 outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#ff9a9a]";
const notesStyle = `${fieldStyle} min-h-24 resize-y py-2.5 leading-relaxed`;

export default function SmartMatch({ stations }: { stations: { slug: string; name: string }[] }) {
  const { t } = useTourLanguage();
  const reno = useRenoAssistantOptional();
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [criteria, setCriteria] = useState<MatchCriteria>();
  const [error, setError] = useState("");
  const [quota, setQuota] = useState<SmartMatchQuota | null>();
  const [quotaFailed, setQuotaFailed] = useState(false);
  const [quotaRefresh, setQuotaRefresh] = useState(0);
  const [authView, setAuthView] = useState<"login" | "register" | null>(null);
  const [categories, setCategories] = useState<MatchCategory[]>(["flexible"]);
  const [selectedStations, setSelectedStations] = useState<string[]>([]);
  const sessionVersion = useRef(0);
  const resultsRef = useRef<HTMLDivElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const stationLabel = (slug: string) =>
    stations.find((station) => station.slug === slug)?.name ?? slug;

  function toggleCategory(category: MatchCategory) {
    setCategories((current) => {
      if (category === "flexible") return ["flexible"];
      const withoutFlexible = current.filter((value) => value !== "flexible");
      const next = withoutFlexible.includes(category)
        ? withoutFlexible.filter((value) => value !== category)
        : [...withoutFlexible, category];
      return normalizeMatchCategories(next);
    });
  }

  const resetForSessionChange = useEffectEvent(() => {
    sessionVersion.current += 1;
    setQuota(undefined);
    setStatus("idle");
    setMatches([]);
    setCriteria(undefined);
    setError("");
    setQuotaRefresh(value => value + 1);
  });

  useEffect(() => subscribeAuthSessionChanged(() => resetForSessionChange()), []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/smart-match", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Smart Match quota unavailable");
        return await response.json() as { quota: SmartMatchQuota | null };
      })
      .then(result => {
        if (controller.signal.aborted) return;
        setQuota(result.quota);
        setQuotaFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setQuotaFailed(true);
      });
    return () => controller.abort();
  }, [quotaRefresh]);

  const resetsAt = quota?.resetsAt;
  useEffect(() => {
    if (!resetsAt) return;
    const reset = window.setTimeout(() => setQuotaRefresh(value => value + 1), Math.max(0, Date.parse(resetsAt) - Date.now()) + 1000);
    return () => window.clearTimeout(reset);
  }, [resetsAt]);

  useEffect(() => {
    const target = resultsRef.current;
    if (status !== "done" || !target) return;
    if (document.activeElement !== submitRef.current && document.activeElement !== document.body) return;
    if (target.getBoundingClientRect().top < window.innerHeight * 0.75) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block: "start" });
  }, [status]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "loading" || !quota || (!quota.unlimited && quota.remaining === 0)) return;
    const requestSession = sessionVersion.current;
    const data = new FormData(event.currentTarget);
    const minArea = String(data.get("minArea") ?? "").trim();
    const notes = String(data.get("notes") ?? "").trim().slice(0, 500);
    setStatus("loading");
    setError("");
    setMatches([]);
    setCriteria(undefined);
    try {
      const response = await fetch("/api/smart-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          categories: normalizeMatchCategories(categories),
          stations: selectedStations,
          ...(minArea ? { minArea: Number(minArea) } : {}),
          ...(notes ? { notes } : {}),
        }),
      });
      if (requestSession !== sessionVersion.current) return;
      if (response.status === 401 || response.status === 403) {
        setQuota(null);
        setStatus("idle");
        return;
      }
      if (response.status === 429) {
        const rejected: { error: string; quota?: SmartMatchQuota } = await response.json();
        if (requestSession !== sessionVersion.current) return;
        if (rejected.error === "DAILY_LIMIT" && rejected.quota) {
          setQuota(rejected.quota);
          setStatus("idle");
          return;
        }
        setError("Terlalu banyak pencarian. Coba lagi sebentar.");
        setStatus("error");
        return;
      }
      if (!response.ok) throw new Error("Smart Match search failed");
      const result: {
        matches: MatchResult[];
        criteria: MatchCriteria;
        quota: SmartMatchQuota;
      } = await response.json();
      if (requestSession !== sessionVersion.current) return;
      setQuota(result.quota);
      setMatches(result.matches);
      setCriteria(result.criteria);
      setStatus("done");
      reno?.openWithExplanation({
        matches: result.matches,
        criteria: result.criteria,
      });
    } catch {
      if (requestSession !== sessionVersion.current) return;
      setQuotaRefresh(value => value + 1);
      setError("Pencarian belum berhasil. Coba lagi.");
      setStatus("error");
    }
  }

  return (
    <section aria-labelledby="smart-match-title" className={`${styles.shell} text-ink [color-scheme:dark]`}>
      <div aria-hidden="true" className={styles.bloom} />
      <header className={`${styles.header} pb-5 sm:pb-7`}>
        <div className="flex items-center gap-2.5 text-sm font-semibold text-[#ffd3d3]">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-panel ring-1 ring-white/20 shadow-[0_8px_24px_rgba(227,30,45,0.28)]">
            <SmartMatchIcon className="size-5" />
          </span>
          Smart Match AI
        </div>
        <h1 id="smart-match-title" className="mt-3 max-w-3xl text-balance font-display text-3xl font-bold leading-[1.08] tracking-tight text-ink sm:text-5xl">
          {t("Temukan ruang untuk usahamu")}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fog sm:text-base">
          {t("Dapatkan rekomendasi unit tersedia sesuai jenis usaha dan lokasi pilihanmu.")}
        </p>
      </header>
      {quota === null && (
        <div className={styles.form + " rounded-2xl p-5 sm:p-7"}>
          <h2 className="font-display text-xl font-semibold">{t("Masuk untuk menggunakan Smart Match")}</h2>
          <p className="mt-1 text-sm text-ink/85">{t("Gunakan akun Mitra untuk mencari rekomendasi ruang usaha.")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAuthView("login")}
              className="inline-flex min-h-11 items-center rounded-lg bg-signal-deep px-4 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff9a9a]"
            >
              {t("Masuk")}
            </button>
            <button
              type="button"
              onClick={() => setAuthView("register")}
              className="inline-flex min-h-11 items-center rounded-lg border border-white/25 px-4 text-sm font-semibold text-ink hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff9a9a]"
            >
              {t("Daftar Akun Mitra")}
            </button>
          </div>
        </div>
      )}
      {quota === undefined && (
        <div className={styles.form + " rounded-2xl p-5 sm:p-7"}>
          {quotaFailed
            ? <button type="button" className="min-h-11 text-sm font-semibold text-ink underline" onClick={() => { setQuotaFailed(false); setQuotaRefresh(value => value + 1); }}>{t("Coba lagi")}</button>
            : <p role="status" className="text-sm text-ink/85">{t("Memeriksa akun…")}</p>}
        </div>
      )}
      {quota && (
      <form
        onSubmit={onSubmit}
        className={`${styles.form} ${status === "loading" ? styles.loadingForm : ""} min-w-0 rounded-2xl p-4 sm:p-6 lg:p-7`}
      >
        <fieldset>
          <legend className="text-base font-semibold text-ink">{t("Kategori usaha")}</legend>
          <p className="mt-1 text-xs text-fog">{t("Bisa pilih lebih dari satu. “Semua kategori” menghapus pilihan lain.")}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {MATCH_CATEGORIES.map((category) => {
              const Icon = categoryIcons[category];
              const checked = categories.includes(category);
              return (
                <label key={category} className="group relative min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    name="categories"
                    value={category}
                    checked={checked}
                    onChange={() => toggleCategory(category)}
                    className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <span className={`${styles.categoryChip} flex h-full min-h-12 items-center gap-2 rounded-lg border border-white/20 bg-white/5 px-2.5 py-2 text-sm leading-snug font-medium text-ink group-hover:border-white/45 group-hover:bg-white/10 peer-checked:border-[#ff9a9a] peer-checked:bg-[#693039] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#ff9a9a] lg:min-h-23 lg:flex-col lg:items-start lg:justify-start lg:px-3 lg:py-3`}>
                    <Icon className="size-4 shrink-0 text-[#ffb0b0] lg:size-5" aria-hidden="true" />
                    {t(labels[category])}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="mt-5 grid items-start gap-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="min-w-0">
            <Combobox
              multiple
              value={selectedStations}
              onValueChange={(value) => setSelectedStations(value as string[])}
              itemToLabel={stationLabel}
            >
              <ComboboxLabel className="block text-sm font-semibold leading-5">{t("Stasiun pilihan")}</ComboboxLabel>
              <div className="relative mt-2">
                <ComboboxChips
                  aria-describedby="smart-match-station-hint"
                  className="flex min-h-11 w-full flex-wrap items-center gap-1.5 rounded-lg border border-white/25 bg-[#332326] py-1.5 pr-11 pl-3 text-base text-white outline-offset-2 focus-within:outline-2 focus-within:outline-[#ff9a9a]"
                >
                  <ComboboxValue>
                    {(state) =>
                      (state.value as string[]).map((value, index) => (
                        <ComboboxChip
                          key={value}
                          value={value}
                          className="inline-flex max-w-full items-center gap-1 rounded-md bg-[#693039] px-2 py-0.5 text-xs font-medium text-ink"
                        >
                          <span className="truncate">{state.labels[index]}</span>
                          <ComboboxChipRemove
                            aria-label={`${t("Hapus")} ${state.labels[index]}`}
                            className="grid size-4 shrink-0 place-items-center rounded-sm text-white/75 hover:bg-white/15 hover:text-white"
                          >
                            <X className="size-3" aria-hidden="true" />
                          </ComboboxChipRemove>
                        </ComboboxChip>
                      ))
                    }
                  </ComboboxValue>
                  <ComboboxInput
                    placeholder={selectedStations.length ? t("Tambah stasiun…") : t("Semua stasiun")}
                    className="min-w-[7rem] flex-1 border-0 bg-transparent px-0 py-1 text-base text-white outline-none placeholder:text-white/65"
                  />
                </ComboboxChips>
                <ComboboxTrigger aria-label={t("Cari stasiun")} className="absolute top-0 right-0 bottom-0 flex w-11 items-center justify-center text-white/75">
                  <ChevronDown className="size-4" aria-hidden="true" />
                </ComboboxTrigger>
              </div>
              <p id="smart-match-station-hint" className="mt-1.5 text-xs font-normal text-fog">
                {t("Kosongkan untuk semua stasiun, atau pilih beberapa.")}
              </p>
              <ComboboxContent sideOffset={6} className="z-40 max-h-(--available-height) w-(--anchor-width) overflow-auto rounded-lg border border-white/25 bg-[#332326] p-1 shadow-lg">
                <ComboboxEmpty className="p-3 text-sm text-white/75">{t("Stasiun tidak ditemukan.")}</ComboboxEmpty>
                <ComboboxList>
                  {stations.map((station) => (
                    <ComboboxItem key={station.slug} value={station.slug} label={station.name} className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-sm data-highlighted:bg-[#693039] data-selected:font-semibold">
                      {station.name}
                      <ComboboxItemIndicator><Check className="size-4 text-[#ffb0b0]" aria-hidden="true" /></ComboboxItemIndicator>
                    </ComboboxItem>
                  ))}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
          <label className="min-w-0 text-sm font-semibold leading-5 text-ink">
            {t("Luas minimum (m²)")}
            <input
              name="minArea"
              type="number"
              inputMode="decimal"
              min="0.01"
              max="10000"
              step="any"
              placeholder={t("Opsional")}
              className="mt-2 min-h-11 w-full rounded-lg border border-white/25 bg-[#332326] px-3 text-base text-white placeholder:text-white/65 outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#ff9a9a]"
            />
          </label>
        </div>
        <label className="mt-5 block min-w-0 text-sm font-semibold text-ink">
          {t("Ceritakan kebutuhanmu")}
          <span className="ml-1.5 font-normal text-fog">({t("opsional")})</span>
          <textarea
            name="notes"
            rows={3}
            maxLength={500}
            placeholder={t(NOTES_PLACEHOLDER)}
            aria-describedby="smart-match-note-privacy"
            className={notesStyle}
          />
          <span id="smart-match-note-privacy" className="mt-1.5 block text-xs font-normal text-fog">
            {t("Catatan dipakai untuk membaca kebutuhan usaha. Penyedia AI menerima kriteria pencarian. Hindari data pribadi.")}
          </span>
        </label>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3">
          <p aria-live="polite" className="text-sm text-ink/85">
            {quota.unlimited
              ? t("Kuota tidak terbatas untuk akun staff.")
              : quota.remaining > 0
                ? t("Sisa {remaining} dari {limit} pencarian hari ini", { remaining: quota.remaining, limit: quota.limit })
                : t("Kuota habis. Tersedia kembali pukul 00.00 WIB.")}
          </p>
          <button
            ref={submitRef}
            type="submit"
            aria-busy={status === "loading"}
            disabled={status === "loading" || (!quota.unlimited && quota.remaining === 0)}
            className={`${styles.submitBtn} inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-signal-deep px-5 text-sm font-semibold text-white outline-offset-2 hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-[#ff9a9a] disabled:opacity-75 motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-[0.98] sm:w-auto`}
          >
            {status === "loading"
              ? <LoaderCircle className="size-5 motion-safe:animate-spin" aria-hidden="true" />
              : <SmartMatchIcon className="size-5" />}
            {t(status === "loading" ? "Mencari unit…" : "Lihat rekomendasi")}
          </button>
        </div>
      </form>
      )}
      <div
        ref={resultsRef}
        aria-live="polite"
        aria-busy={status === "loading"}
        className={status === "done" || error ? `${styles.results} mt-5 scroll-mt-24 rounded-2xl p-4 sm:p-6` : undefined}
      >
        {error && <p role="alert" className="text-sm text-[#ffb0b0]">{t(error)}</p>}
        {status === "done" && (
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">{t("Rekomendasi unit")}</h2>
            {criteria && <CriteriaSummary criteria={criteria} />}
            {matches.length === 0 ? (
              <p className="mt-3 text-sm text-ink/85">{t("Belum ada unit dengan data yang memenuhi syarat ini. Coba sesuaikan kebutuhanmu.")}</p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {matches.map(unit => (
                  <li key={unit.id} className={styles.resultCard}>
                    <MatchCard unit={unit} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <LoginModal
        open={authView === "login"}
        onClose={() => setAuthView(null)}
        onSwitchToRegister={() => setAuthView("register")}
      />
      <RegisterModal
        open={authView === "register"}
        onClose={() => setAuthView(null)}
        onSwitchToLogin={() => setAuthView("login")}
      />
    </section>
  );
}

function CriteriaSummary({ criteria }: { criteria: MatchCriteria }) {
  const { t, locale } = useTourLanguage();
  const formatPrice = new Intl.NumberFormat(locale, { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
  const formatNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const { stations, categories, category, minRent, maxRent, minArea, maxArea, minimumPower, zone, needsPower, needsWater, needsAc } = criteria;
  const categoryLabels = (categories?.length
    ? categories
    : category
      ? [category]
      : []
  ).map((value) => t(labels[value as keyof typeof labels] ?? value));
  const items = [
    stations.map((station) => station.name).join(", "),
    categoryLabels.length ? categoryLabels.join(", ") : null,
    maxRent !== undefined && t(minRent !== undefined ? "{min}–{max} per bulan" : "Maks. {max} per bulan", {
      min: minRent === undefined ? "" : formatPrice.format(minRent),
      max: formatPrice.format(maxRent),
    }),
    minArea !== undefined && t(maxArea !== undefined ? "{min}–{max} m²" : "Min. {min} m²", {
      min: formatNumber.format(minArea),
      max: maxArea === undefined ? "" : formatNumber.format(maxArea),
    }),
    minArea === undefined && maxArea !== undefined && t("Maks. {max} m²", { max: formatNumber.format(maxArea) }),
    zone && t(zone === "PAD" ? "Area berbayar" : "Area tanpa tiket"),
    needsPower && (minimumPower
      ? t("Listrik min. {amount} {unit}", { amount: formatNumber.format(minimumPower.amount), unit: minimumPower.unit })
      : t("Listrik")),
    needsWater && t("Akses air"),
    needsAc && "AC",
  ].filter(Boolean);
  if (items.length === 0) return null;
  return (
    <p className="mt-2 break-words text-sm leading-relaxed text-ink/85">
      <span className="font-semibold">{t("Syarat yang diterapkan")}</span>
      {" · "}{items.join(" · ")}
    </p>
  );
}

function MatchCard({ unit }: { unit: MatchResult }) {
  const { t, content, locale } = useTourLanguage();
  const source = resolvePublicAssetUrl(unit.panoramaUrl?.trim() ?? "");
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const photo = source && source !== failedPhoto ? source : undefined;
  const currency = new Intl.NumberFormat(locale, { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });

  return (
    <Link
      href={smartMatchUnitHref(unit.station.slug, unit.id)}
      className="group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-white/20 bg-white/5 outline-offset-2 transition-colors hover:border-[#ff9a9a] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#ff9a9a]"
    >
      {photo && (
        <div className="relative aspect-[16/8] overflow-hidden">
          <Image src={photo} alt="" fill sizes="(max-width: 639px) 85vw, (max-width: 1023px) 42vw, 350px"
            unoptimized={shouldUnoptimizeImage(photo)} onError={() => setFailedPhoto(photo)}
            className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col px-4 pt-4">
        <p className="flex items-start gap-1.5 text-sm font-semibold text-[#ffb0b0]">
          <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{unit.station.name}{unit.location && <span className="font-normal text-white/75"> · {content(unit.location)}</span>}</span>
        </p>
        <p className="mt-2 break-words text-base font-semibold">{content(unit.name)}</p>
        <p className="break-words text-sm text-white/75">{unit.code}</p>
        <p className="mt-2 text-sm text-white/85">
          {unit.area > 0 ? number.format(unit.area) + " m²" : t("Luas belum tercatat")} · {unit.monthlyRent === null ? t("Tarif belum dicantumkan") : t("{price} per bulan", { price: currency.format(unit.monthlyRent) })}
        </p>
        {unit.match === "review" && <p className="mt-2 text-sm text-white/75">{t("Peruntukan usaha perlu dikonfirmasi.")}</p>}
        <div className="mt-auto pt-3">
          <span className="flex min-h-11 items-center justify-between gap-2 border-t border-white/15 text-sm font-semibold">
            {t("Lihat unit di tur")}
            <ArrowRight className="size-4 shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
      </div>
    </Link>
  );
}
