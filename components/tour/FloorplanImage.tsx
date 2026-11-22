"use client";

import { useEffect, useEffectEvent, useState } from "react";
import Image from "next/image";
import { Map, RefreshCw } from "lucide-react";
import { useTourLanguage } from "./TourLanguageProvider";

type Status = "loading" | "loaded" | "failed";

export default function FloorplanImage({
  src,
  name,
  onLoad,
  onError,
}: {
  src: string;
  name: string;
  onLoad?: () => void;
  onError?: () => void;
}) {
  const { t, content } = useTourLanguage();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ src: string; attempt: number; status: Status }>();
  const status = result?.src === src && result.attempt === attempt ? result.status : "loading";
  const reportLoad = useEffectEvent(() => onLoad?.());
  const reportError = useEffectEvent(() => onError?.());

  useEffect(() => {
    let cancelled = false;

    const probe = new window.Image();
    const fail = () => {
      if (cancelled) return;
      setResult({ src, attempt, status: "failed" });
      reportError();
    };
    const ok = () => {
      if (cancelled) return;
      setResult({ src, attempt, status: "loaded" });
      reportLoad();
    };

    probe.onload = ok;
    probe.onerror = fail;
    probe.src = src;

    // Slow network: keep waiting; only fail after the probe itself errors or stalls hard.
    const timer = window.setTimeout(() => {
      if (!cancelled && !probe.complete) fail();
    }, 20_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      probe.onload = null;
      probe.onerror = null;
      probe.src = "";
    };
  }, [src, attempt]);

  return (
    <>
      <Image
        key={`${src}:${attempt}`}
        src={src}
        alt={t("Denah {name}", { name: content(name) })}
        fill
        unoptimized
        draggable={false}
        className={`select-none object-contain ${status === "loaded" ? "" : "opacity-0"}`}
        onLoad={() => {
          setResult({ src, attempt, status: "loaded" });
          onLoad?.();
        }}
      />
      {status !== "loaded" && (
        <span
          role="status"
          className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-2 p-3 text-center text-xs font-medium text-slate-600"
        >
          <Map aria-hidden="true" className="size-5" />
          {t(status === "loading" ? "Memuat denah…" : "Gambar denah belum dapat dimuat.")}
          {status === "failed" && (
            <button
              type="button"
              className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-[#1B3A6B] hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#1B3A6B]"
              onClick={() => setAttempt((n) => n + 1)}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              {t("Coba lagi")}
            </button>
          )}
        </span>
      )}
    </>
  );
}
