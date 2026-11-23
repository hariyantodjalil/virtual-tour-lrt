"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem,
  ComboboxItemIndicator, ComboboxLabel, ComboboxList, ComboboxTrigger,
} from "@ui-sdk/react/combobox";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { ArrowRight, Check, ChevronDown, FlaskConical, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cmsFetch } from "@/lib/cms-fetch";
import {
  SMART_MATCH_TIERS,
  defaultModelForTier,
  modelsForTier,
  type OpenRouterMode,
  type SmartMatchModelOption,
  type SmartMatchTier,
} from "@/lib/smart-match-models";

const OPENROUTER_MODE_OPTIONS = ["decisions", "chat"] as const satisfies readonly OpenRouterMode[];

const tierCopy = {
  low: { label: "Ringan", hint: "Cepat, hemat" },
  medium: { label: "Seimbang", hint: "Default lab" },
  high: { label: "Berat", hint: "Akurasi tinggi" },
} as const;

const modeCopy = {
  decisions: {
    title: "Ranking terstruktur",
    badge: "Disarankan",
    body: "Jev Decisions dicoba duluan. Kalau gagal, baru Ollama. Lebih konsisten untuk rekomendasi.",
  },
  chat: {
    title: "Chat JSON",
    badge: "Eksperimen",
    body: "Ollama dicoba duluan, lalu chat OpenRouter. Fleksibel, tapi rawan salah format JSON.",
  },
} as const;

const fieldClass =
  "mt-2 flex min-h-10 w-full items-center rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#D81435]";

type SettingsPayload = {
  settings: {
    tier: SmartMatchTier;
    openRouterMode: OpenRouterMode;
    ollamaModel: string;
    openRouterModel: string;
    updatedBy: string | null;
    updatedAt: string | null;
  };
  localOnly: boolean;
};

export default function SmartMatchModelLab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [localOnly, setLocalOnly] = useState(true);
  const [tier, setTier] = useState<SmartMatchTier>("low");
  const [openRouterMode, setOpenRouterMode] = useState<OpenRouterMode>("decisions");
  const [ollamaModel, setOllamaModel] = useState(() => defaultModelForTier("ollama", "low"));
  const [openRouterModel, setOpenRouterModel] = useState(() =>
    defaultModelForTier("openrouter", "low", "decisions")
  );
  const [meta, setMeta] = useState<{ updatedBy: string | null; updatedAt: string | null }>({
    updatedBy: null,
    updatedAt: null,
  });
  const [notice, setNotice] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const ollamaOptions = useMemo(() => modelsForTier("ollama", tier), [tier]);
  const openRouterOptions = useMemo(
    () => modelsForTier(openRouterMode === "decisions" ? "openrouter-decisions" : "openrouter-chat", tier),
    [openRouterMode, tier],
  );

  async function load(options?: { showSpinner?: boolean }) {
    if (options?.showSpinner) setLoading(true);
    try {
      const res = await cmsFetch("/api/cms/settings/smart-match");
      if (!res.ok) throw new Error("load failed");
      const data: SettingsPayload = await res.json();
      setLocalOnly(data.localOnly);
      setTier(data.settings.tier);
      setOpenRouterMode(data.settings.openRouterMode ?? "decisions");
      setOllamaModel(data.settings.ollamaModel);
      setOpenRouterModel(data.settings.openRouterModel);
      setMeta({ updatedBy: data.settings.updatedBy, updatedAt: data.settings.updatedAt });
    } catch {
      setNotice({ type: "err", msg: "Pengaturan model belum bisa dimuat. Muat ulang halaman." });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await cmsFetch("/api/cms/settings/smart-match");
        if (!res.ok) throw new Error("load failed");
        const data: SettingsPayload = await res.json();
        if (cancelled) return;
        setLocalOnly(data.localOnly);
        setTier(data.settings.tier);
        setOpenRouterMode(data.settings.openRouterMode ?? "decisions");
        setOllamaModel(data.settings.ollamaModel);
        setOpenRouterModel(data.settings.openRouterModel);
        setMeta({ updatedBy: data.settings.updatedBy, updatedAt: data.settings.updatedAt });
      } catch {
        if (!cancelled) {
          setNotice({ type: "err", msg: "Pengaturan model belum bisa dimuat. Muat ulang halaman." });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function onTierChange(next: string | null) {
    if (!next || !SMART_MATCH_TIERS.includes(next as SmartMatchTier)) return;
    const value = next as SmartMatchTier;
    setTier(value);
    setOllamaModel(defaultModelForTier("ollama", value));
    setOpenRouterModel(defaultModelForTier("openrouter", value, openRouterMode));
  }

  function onModeChange(mode: OpenRouterMode) {
    if (!(OPENROUTER_MODE_OPTIONS as readonly string[]).includes(mode)) return;
    setOpenRouterMode(mode);
    setOpenRouterModel(defaultModelForTier("openrouter", tier, mode));
  }

  async function save() {
    if (!localOnly) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await cmsFetch("/api/cms/settings/smart-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier, openRouterMode, ollamaModel, openRouterModel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", msg: data.error || "Model belum tersimpan. Coba lagi." });
        return;
      }
      setMeta({
        updatedBy: data.settings.updatedBy,
        updatedAt: data.settings.updatedAt,
      });
      setNotice({ type: "ok", msg: "Model ranking Smart Match tersimpan untuk sesi local." });
    } catch {
      setNotice({ type: "err", msg: "Tidak terhubung ke server. Periksa koneksi lalu coba lagi." });
    } finally {
      setSaving(false);
    }
  }

  const locked = !localOnly || loading;

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 shrink-0 text-[#D81435]" aria-hidden="true" />
              Smart Match · Model lab
            </CardTitle>
            <CardDescription>
              Pilih model yang mengurutkan rekomendasi unit di halaman komersial. Hanya berlaku di local/dev.
            </CardDescription>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              localOnly
                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                : "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
            }`}
          >
            <FlaskConical className="size-3.5" aria-hidden="true" />
            {localOnly ? "Local aktif" : "Hanya baca"}
          </span>
        </div>

        <ol className="grid gap-2 sm:grid-cols-3" aria-label="Urutan pencarian model">
          {/* Label peran saja (bukan nama model) — hindari mismatch hidrasi SSR vs state lab. */}
          {(openRouterMode === "decisions"
            ? [
                { step: "1", title: "Utama", detail: "Decisions / Jev" },
                { step: "2", title: "Cadangan", detail: "Ollama chat" },
                { step: "3", title: "Cadangan akhir", detail: "Urutan inventori" },
              ]
            : [
                { step: "1", title: "Utama", detail: "Ollama chat" },
                { step: "2", title: "Cadangan", detail: "OpenRouter chat" },
                { step: "3", title: "Cadangan akhir", detail: "Urutan inventori" },
              ]
          ).map((item, index) => (
            <li key={item.step} className="relative flex min-h-16 items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white text-xs font-bold text-[#D81435] ring-1 ring-slate-200">
                {item.step}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">{item.title}</span>
                <span className="mt-0.5 block truncate text-sm font-medium text-slate-900">{item.detail}</span>
              </span>
              {index < 2 && (
                <ArrowRight
                  className="absolute top-1/2 -right-3 z-10 hidden size-4 -translate-y-1/2 text-slate-300 sm:block"
                  aria-hidden="true"
                />
              )}
            </li>
          ))}
        </ol>
      </CardHeader>

      <CardContent className={`space-y-5 ${locked && localOnly ? "pointer-events-none opacity-60" : ""}`}>
        {notice && (
          <p
            role="status"
            className={`rounded-lg border px-3 py-2 text-sm ${
              notice.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {notice.msg}
          </p>
        )}

        {!localOnly && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            Lingkungan ini bukan development. Model lab hanya bisa diubah di local.
          </p>
        )}

        <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-labelledby="smart-match-mode">
          <div>
            <h3 id="smart-match-mode" className="text-sm font-semibold text-slate-900">
              Cara ranking
            </h3>
            <p className="mt-0.5 text-sm text-slate-600">
              Mode menentukan model mana yang dicoba duluan.
            </p>
          </div>

          <fieldset className="space-y-2" disabled={locked}>
            <legend className="sr-only">Cara ranking OpenRouter</legend>
            <div className="grid gap-2">
              {OPENROUTER_MODE_OPTIONS.map((mode) => {
                const selected = openRouterMode === mode;
                const copy = modeCopy[mode];
                return (
                  <label
                    key={mode}
                    className={`flex cursor-pointer gap-3 rounded-xl border px-3 py-3 transition-colors ${
                      selected
                        ? "border-[#D81435]/60 bg-[#D81435]/5 ring-1 ring-[#D81435]/25"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="openrouter-mode"
                      value={mode}
                      checked={selected}
                      onChange={() => onModeChange(mode)}
                      className="mt-1 size-4 accent-[#D81435]"
                    />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{copy.title}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            mode === "decisions"
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {copy.badge}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm leading-relaxed text-slate-600">{copy.body}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-labelledby="smart-match-openrouter">
          <div>
            <h3 id="smart-match-openrouter" className="text-sm font-semibold text-slate-900">
              {openRouterMode === "decisions" ? "1 · Model utama (Decisions / Jev)" : "2 · Cadangan OpenRouter chat"}
            </h3>
            <p className="mt-0.5 text-sm text-slate-600">
              {openRouterMode === "decisions"
                ? "Dicoba duluan tiap kali mitra meminta rekomendasi."
                : "Dipakai jika Ollama gagal atau sedang dibatasi."}
            </p>
          </div>

          <CmsModelPicker
            label={openRouterMode === "decisions" ? "Model Decisions" : "Model chat OpenRouter"}
            hint={
              openRouterMode === "decisions"
                ? "Jev hanya lewat Decisions API, bukan chat/completions."
                : "Model chat allowlist sesuai kapasitas Ollama di bawah."
            }
            value={openRouterModel}
            options={openRouterOptions}
            disabled={locked}
            onChange={setOpenRouterModel}
          />
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-labelledby="smart-match-ollama">
          <div>
            <h3 id="smart-match-ollama" className="text-sm font-semibold text-slate-900">
              {openRouterMode === "decisions" ? "2 · Cadangan Ollama" : "1 · Model utama (Ollama)"}
            </h3>
            <p className="mt-0.5 text-sm text-slate-600">
              {openRouterMode === "decisions"
                ? "Dipakai jika Jev Decisions gagal atau rate-limit."
                : "Dicoba duluan tiap kali mitra meminta rekomendasi."}
            </p>
          </div>

          <div>
            <p className="text-sm font-medium text-slate-900" id="smart-match-tier-label">Kapasitas model chat</p>
            <SegmentedControl
              aria-labelledby="smart-match-tier-label"
              value={tier}
              onValueChange={onTierChange}
              disabled={locked}
              className="mt-2 flex w-full rounded-lg border border-slate-200 bg-slate-50 p-1 sm:inline-flex sm:w-auto"
            >
              <SegmentedControlIndicator className="rounded-md bg-white shadow-sm motion-safe:transition-[left,width] motion-safe:duration-200" />
              {SMART_MATCH_TIERS.map((value) => (
                <SegmentedControlItem
                  key={value}
                  value={value}
                  className="relative z-10 min-h-11 flex-1 px-3 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#D81435] sm:min-w-24 sm:flex-none"
                >
                  <span className="block text-sm font-semibold text-slate-900">{tierCopy[value].label}</span>
                  <span className="block text-xs font-medium text-slate-500">{tierCopy[value].hint}</span>
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          </div>

          <CmsModelPicker
            label="Model Ollama"
            hint="Pilih varian yang terpasang di Ollama Cloud / lokal."
            value={ollamaModel}
            options={ollamaOptions}
            disabled={locked}
            onChange={setOllamaModel}
          />
        </section>

        <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-slate-500">
            {meta.updatedAt
              ? `Terakhir disimpan ${new Date(meta.updatedAt).toLocaleString("id-ID")}${meta.updatedBy ? ` · ${meta.updatedBy}` : ""}`
              : "Belum ada penyimpanan dari lab ini."}
            {" "}
            · Cadangan akhir selalu urutan inventori.
          </p>
          <Button type="button" size="sm" disabled={locked || saving} onClick={() => void save()} className="shrink-0 self-end sm:self-auto">
            <Save className="size-3.5" aria-hidden="true" />
            {saving ? "Menyimpan…" : "Simpan model"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function CmsModelPicker({
  label,
  hint,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  options: SmartMatchModelOption[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const selected = options.find((option) => option.id === value) ?? options[0];
  return (
    <Combobox
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (typeof next === "string" && next) onChange(next);
      }}
    >
      <ComboboxLabel className="block text-sm font-medium text-slate-900">{label}</ComboboxLabel>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      <div className="relative mt-2">
        <ComboboxInput placeholder={selected?.label ?? "Pilih model"} className={`${fieldClass} mt-0 pr-10`} />
        <ComboboxTrigger aria-label={label} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500">
          <ChevronDown className="size-4" aria-hidden="true" />
        </ComboboxTrigger>
      </div>
      <ComboboxContent sideOffset={6} className="z-50 max-h-(--available-height) w-(--anchor-width) overflow-auto rounded-md border border-slate-200 bg-white p-1 shadow-lg">
        <ComboboxEmpty className="p-3 text-sm text-slate-500">Model tidak ditemukan.</ComboboxEmpty>
        <ComboboxList>
          {options.map((option) => (
            <ComboboxItem
              key={option.id}
              value={option.id}
              label={`${option.label} ${option.id}`}
              className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-sm data-highlighted:bg-slate-100 data-selected:font-semibold"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-900">{option.label}</span>
                <span className="block truncate text-xs text-slate-500">
                  {option.id}{option.note ? ` · ${option.note}` : ""}
                </span>
              </span>
              <ComboboxItemIndicator><Check className="size-4 text-[#D81435]" aria-hidden="true" /></ComboboxItemIndicator>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
