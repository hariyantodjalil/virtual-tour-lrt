"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { HomeReveal } from "@/components/home/HomeMotion";
import StationPickerCard from "@/components/tour/StationPickerCard";
import type { StationPickerItem } from "@/components/tour/StationPickerModal";
import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { stationLineLabel } from "@/lib/station-picker-utils";

export default function StationSearchGrid({ stations }: { stations: StationPickerItem[] }) {
  const { t } = useTourLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase("id-ID");
  const filteredStations = stations.filter((station) =>
    [station.name, t(stationLineLabel(station.line))].some((label) =>
      label.toLocaleLowerCase("id-ID").includes(search),
    ),
  );

  return (
    <>
      <div role="search" className="mx-auto mt-7 w-full max-w-md">
        <label htmlFor="station-directory-search" className="sr-only">{t("Cari stasiun")}</label>
        <div className="flex h-12 items-center gap-3 rounded-lg border border-white/30 bg-[#21171a] pl-4 text-white transition-colors focus-within:border-white/80">
          <Search aria-hidden="true" className="size-4 shrink-0 text-white/75" />
          <input
            ref={inputRef}
            id="station-directory-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Cari stasiun…")}
            autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent pr-3 text-base outline-none placeholder:text-white/70 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query && (
            <button
              type="button"
              aria-label={t("Hapus pencarian")}
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="mr-0.5 flex size-11 shrink-0 items-center justify-center rounded-md text-white/85 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-white"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )}
        </div>
      </div>

      <p role="status" className={filteredStations.length ? "sr-only" : "mt-8 text-center text-sm text-white/90"}>
        {search && (filteredStations.length
          ? `${filteredStations.length} ${t("stasiun ditemukan")}`
          : t("Stasiun tidak ditemukan."))}
      </p>

      {filteredStations.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredStations.map((station, index) => (
            <HomeReveal key={station.slug} delayMs={search ? 0 : 80 + (index % 3) * 60}>
              <Link href={`/station/${station.slug}`} className="group block h-full">
                <StationPickerCard station={station} variant="dark" />
              </Link>
            </HomeReveal>
          ))}
        </div>
      )}
    </>
  );
}
