"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { cmsFetch } from "@/lib/cms-fetch";
import { cmsUi } from "@/lib/cms-ui";
import { resolvePublicAssetUrl, shouldUnoptimizeImage } from "@/lib/s3-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import CmsMediaSearch from "@/components/cms/CmsMediaSearch";
import { AlertCircle, ArrowLeft, CheckCircle2, ImageIcon, Loader2, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { FACILITY_ICONS, isFacilityIconId, type FacilityIconId } from "@/lib/facility-icons";
import { compressImageClient } from "@/lib/client-image-compression";
import {
  SPACE_STATUS_LABELS,
  SPACE_STATUS_VALUES,
  spaceStatusBadgeClass,
  type CommercialSpaceStatus,
} from "@/lib/commercial-pipeline";
import { showAppToast } from "@/components/ui/toast";

type SpaceStatus = CommercialSpaceStatus;

type Space = {
  id: string;
  code: string;
  name: string;
  type: string;
  status: SpaceStatus;
  area: number;
  monthlyRent: number | null;
  deposit: number;
  floor: string;
  location: string;
  nearestExit: string | null;
  nearbyFacilities: FacilityIconId[];
  exposure: number;
  powerSupply: string | null;
  preferredUses: string[];
  waterAccess: boolean;
  airConditioning: boolean;
  description: string | null;
  panoramaUrl: string | null;
  tenantId: string | null;
  tenantBrand: string | null;
};

type TenantOption = {
  id: string;
  brandName: string;
  isActive: boolean;
};

const SPACE_TYPES = [
  { value: "KIOS", label: "Kios" },
  { value: "RUKO", label: "Ruko" },
  { value: "ATM", label: "ATM" },
  { value: "VENDING", label: "Vending Machine" },
  { value: "MEDIA_IKLAN", label: "Media Iklan" },
  { value: "AREA_PROMOSI", label: "Area Promosi" },
];

const STATUSES = SPACE_STATUS_VALUES;

function normalizeFacilities(value: unknown): FacilityIconId[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isFacilityIconId);
}

function createDraft(): Space {
  return {
    id: "",
    code: "",
    name: "",
    type: "KIOS",
    status: "TERSEDIA",
    area: 12,
    monthlyRent: null,
    deposit: 0,
    floor: "G",
    location: "Concourse",
    nearestExit: "",
    nearbyFacilities: [],
    exposure: 0,
    powerSupply: "",
    preferredUses: [],
    waterAccess: false,
    airConditioning: false,
    description: "",
    panoramaUrl: "",
    tenantId: null,
    tenantBrand: null,
  };
}

function toPayload(space: Space) {
  return {
    code: space.code.trim(),
    name: space.name.trim(),
    type: space.type,
    status: space.status,
    area: Number(space.area) || 0,
    monthlyRent: space.monthlyRent,
    deposit: Number(space.deposit) || 0,
    floor: space.floor.trim() || "G",
    location: space.location.trim(),
    nearestExit: space.nearestExit?.trim() || null,
    nearbyFacilities: space.nearbyFacilities,
    exposure: Math.round(Number(space.exposure) || 0),
    powerSupply: space.powerSupply?.trim() || null,
    preferredUses: Array.isArray(space.preferredUses)
      ? space.preferredUses.map((item) => item.trim()).filter(Boolean)
      : [],
    waterAccess: Boolean(space.waterAccess),
    airConditioning: Boolean(space.airConditioning),
    description: space.description?.trim() || null,
    panoramaUrl: space.panoramaUrl?.trim() || null,
    tenantId: space.status === "TERISI" ? space.tenantId : null,
  };
}

const FIELD_LABELS: Record<string, string> = {
  code: "Kode unit",
  name: "Nama unit",
  floor: "Lantai",
  location: "Lokasi",
  exposure: "Eksposur penumpang",
  area: "Luas",
  monthlyRent: "Sewa bulanan",
};

function validateSpace(space: Space): string | null {
  if (!space.code.trim()) return "Kode unit wajib diisi.";
  if (!space.name.trim()) return "Nama unit wajib diisi.";
  if (!space.floor.trim()) return "Lantai wajib diisi.";
  if (!space.location.trim()) return "Lokasi wajib diisi.";
  if (!Number.isFinite(Number(space.exposure))) return "Eksposur penumpang harus angka.";
  if (space.status === "TERISI" && !space.tenantId) {
    return "Penyewa wajib dipilih untuk unit berstatus TERISI.";
  }
  return null;
}

type FormNotice = {
  tone: "error" | "success";
  title: string;
  detail?: string;
};

async function readSaveError(res: Response): Promise<FormNotice> {
  const fallback: FormNotice = {
    tone: "error",
    title: "Unit belum tersimpan",
    detail: "Periksa isian, lalu coba lagi.",
  };
  try {
    const data = (await res.json()) as {
      error?: string;
      details?: Array<{ path?: string; message?: string }>;
    };
    if (data.details?.length) {
      const parts = data.details.map((issue) => {
        const label = FIELD_LABELS[issue.path ?? ""] ?? issue.path ?? "Field";
        return `${label}: ${issue.message ?? "tidak valid"}`;
      });
      return {
        tone: "error",
        title: "Beberapa field perlu diperbaiki",
        detail: parts.join(" · "),
      };
    }
    if (res.status === 409 || data.error?.toLowerCase().includes("sudah dipakai")) {
      return {
        tone: "error",
        title: "Kode unit sudah dipakai",
        detail:
          data.error ??
          "Ganti kode unit ke kode yang belum dipakai di stasiun ini, lalu simpan lagi.",
      };
    }
    if (data.error === "Data tidak valid") {
      return {
        tone: "error",
        title: "Data unit tidak valid",
        detail: "Periksa kode unit, nama, lantai, dan lokasi.",
      };
    }
    return {
      tone: "error",
      title: "Unit belum tersimpan",
      detail: data.error ?? fallback.detail,
    };
  } catch {
    return {
      tone: "error",
      title: "Unit belum tersimpan",
      detail: "Coba refresh halaman atau restart server, lalu simpan lagi.",
    };
  }
}

function announceNotice(notice: FormNotice) {
  showAppToast({
    type: notice.tone,
    title: notice.title,
    description: notice.detail,
    durationMs: notice.tone === "error" ? 7000 : 4000,
  });
}

const PREFERRED_USES_MAX = 12;

function PreferredUsesTagInput({
  values,
  onChange,
}: {
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  function commitTokens(raw: string) {
    const tokens = raw
      .split(/[,;\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;
    const merged = [...values];
    for (const token of tokens) {
      if (merged.length >= PREFERRED_USES_MAX) break;
      const exists = merged.some((item) => item.toLowerCase() === token.toLowerCase());
      if (!exists) merged.push(token.slice(0, 64));
    }
    onChange(merged);
    setDraft("");
  }

  function removeAt(index: number) {
    onChange(values.filter((_, i) => i !== index));
  }

  return (
    <div className="rounded-md border border-[var(--work-line)] bg-[var(--work-subtle)] px-2.5 py-2 focus-within:ring-2 focus-within:ring-[var(--work-accent)]/30">
      <div className="flex flex-wrap items-center gap-1.5">
        {values.map((use, index) => (
          <span
            key={`${use}-${index}`}
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--work-line)] bg-[var(--work-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--work-text)]"
          >
            <span className="truncate">{use}</span>
            <button
              type="button"
              onClick={() => removeAt(index)}
              className="rounded-full p-0.5 text-[var(--work-muted)] transition hover:bg-[var(--work-subtle)] hover:text-[var(--work-text)]"
              aria-label={`Hapus ${use}`}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <Input
          value={draft}
          onChange={(e) => {
            const next = e.target.value;
            if (/[,;\n]/.test(next)) {
              commitTokens(next);
              return;
            }
            setDraft(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (!draft.trim()) return;
              e.preventDefault();
              commitTokens(draft);
              return;
            }
            if (e.key === "Backspace" && !draft && values.length > 0) {
              e.preventDefault();
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={() => {
            if (draft.trim()) commitTokens(draft);
          }}
          placeholder={values.length === 0 ? "contoh: F&B, Retail, Services" : "Tambah lagi…"}
          className="h-7 min-w-[10rem] flex-1 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
          disabled={values.length >= PREFERRED_USES_MAX}
        />
      </div>
      <p className="mt-1.5 text-[11px] text-[var(--work-muted)]">
        Enter / koma / titik koma untuk menambah tag. Kosong = tampil as-is di modal publik.
        {values.length > 0 ? ` (${values.length}/${PREFERRED_USES_MAX})` : null}
      </p>
    </div>
  );
}

export default function CmsSpacesStationPage() {
  const { stationId } = useParams<{ stationId: string }>();
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [editing, setEditing] = useState<Space | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const { confirmDialog, confirmElement } = useConfirmDialog();
  const [notice, setNotice] = useState<FormNotice | null>(null);

  function pushNotice(next: FormNotice) {
    setNotice(next);
    announceNotice(next);
  }

  async function load() {
    const [spacesRes, tenantsRes] = await Promise.all([
      cmsFetch(`/api/cms/spaces/station/${stationId}`),
      cmsFetch(`/api/cms/tenants?stationId=${encodeURIComponent(stationId)}`),
    ]);
    if (!spacesRes.ok) return;
    const data = await spacesRes.json().catch(() => null);
    const list = Array.isArray(data) ? data : [];
    setSpaces(
      list.map((item: Space) => ({
        ...item,
        nearbyFacilities: normalizeFacilities(item.nearbyFacilities),
        preferredUses: Array.isArray(item.preferredUses)
          ? item.preferredUses.map((value) => String(value).trim()).filter(Boolean)
          : [],
      }))
    );
    if (tenantsRes.ok) {
      const tenantData = await tenantsRes.json().catch(() => null);
      const tenantList: TenantOption[] = Array.isArray(tenantData) ? tenantData : [];
      setTenants(tenantList.filter((tenant) => tenant.isActive));
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stationId]);

  async function saveSpace() {
    if (!editing) return;

    const validationError = validateSpace(editing);
    if (validationError) {
      pushNotice({
        tone: "error",
        title: "Lengkapi data unit",
        detail: validationError,
      });
      return;
    }

    if (
      editing.id &&
      editing.tenantBrand &&
      editing.status !== "TERISI" &&
      !(await confirmDialog({
        title: `Ubah unit menjadi ${editing.status}?`,
        description: `Occupancy ${editing.tenantBrand} akan dilepas dari unit ini.`,
        confirmLabel: "Ya, Ubah Status",
      }))
    ) {
      return;
    }

    setSaving(true);
    setNotice(null);

    const isEdit = Boolean(editing.id);
    const res = await cmsFetch(
      isEdit ? `/api/cms/spaces/${editing.id}` : `/api/cms/spaces/station/${stationId}`,
      {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toPayload(editing)),
      }
    );

    setSaving(false);
    if (!res.ok) {
      pushNotice(await readSaveError(res));
      return;
    }

    showAppToast({
      type: "success",
      title: isEdit ? "Unit berhasil diperbarui" : "Unit baru tersimpan",
      description: `${editing.code.trim()} · ${editing.name.trim()}`,
    });
    setEditing(null);
    await load();
  }

  async function uploadSpacePhoto(rawFile: File) {
    if (!editing?.id) {
      pushNotice({
        tone: "error",
        title: "Simpan unit dulu",
        detail: "Upload foto tersedia setelah unit tersimpan.",
      });
      return;
    }
    if (uploadingPhoto) return;

    setUploadingPhoto(true);
    setNotice(null);
    try {
      const file = await compressImageClient(rawFile, {
        maxWidth: 1600,
        maxHeight: 1200,
        quality: 0.85,
        mimeType: "image/jpeg",
      });
      const formData = new FormData();
      formData.append("file", file);
      const res = await cmsFetch(`/api/cms/spaces/${editing.id}`, { method: "POST", body: formData });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.space) {
        setEditing((prev) =>
          prev
            ? {
                ...prev,
                ...data.space,
                tenantId: prev.tenantId,
                tenantBrand: prev.tenantBrand,
                nearbyFacilities: normalizeFacilities(data.space?.nearbyFacilities),
                preferredUses: Array.isArray(data.space?.preferredUses)
                  ? data.space.preferredUses.map((value: unknown) => String(value).trim()).filter(Boolean)
                  : prev.preferredUses,
              }
            : prev
        );
        pushNotice({
          tone: "success",
          title: "Foto unit terunggah",
          detail: "Gambar unit siap dipakai di tur dan modal detail.",
        });
        await load();
      } else {
        pushNotice({
          tone: "error",
          title: "Upload foto gagal",
          detail: data?.error ?? "Coba ulang dengan JPEG/PNG/WebP di bawah 10 MB.",
        });
      }
    } catch (error) {
      const detail = error instanceof Error && error.message ? ` (${error.message})` : "";
      pushNotice({
        tone: "error",
        title: "Upload foto gagal",
        detail: `Pakai JPEG/PNG/WebP di bawah 10 MB.${detail}`,
      });
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  }

  async function deleteSpace(id: string) {
    const confirmed = await confirmDialog({
      title: "Hapus unit ini?",
      description: "Data unit akan dihapus dari inventori stasiun ini.",
      confirmLabel: "Ya, Hapus",
      destructive: true,
    });
    if (!confirmed) return;
    await cmsFetch(`/api/cms/spaces/${id}`, { method: "DELETE" });
    await load();
  }

  const getSpaceSearchText = useCallback(
    (space: Space) =>
      [
        space.code,
        space.name,
        space.type,
        SPACE_TYPES.find((t) => t.value === space.type)?.label ?? "",
        SPACE_STATUS_LABELS[space.status] ?? space.status,
        space.floor,
        space.location,
        space.tenantBrand ?? "",
        space.nearestExit ?? "",
      ].join(" "),
    []
  );

  return (
    <div>
      <Button asChild variant="ghost" className={`mb-4 ${cmsUi.muted}`}>
        <Link href="/cms/spaces">
          <ArrowLeft className="mr-1 size-4" /> Kembali
        </Link>
      </Button>

      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--work-text)]">Ruang Komersial</h1>
        <p className={`mt-1 text-sm ${cmsUi.muted}`}>Kelola unit yang tampil di virtual tour publik.</p>
        <Button className="mt-3" variant="outline" asChild><Link href={`/cms/spaces/${stationId}/concourse`}>Denah &amp; kode aset</Link></Button>
      </div>

      <CmsMediaSearch
        items={spaces}
        placeholder="Cari kode, nama, status, atau penyewa…"
        emptyLabel="Belum ada unit di stasiun ini."
        getSearchText={getSpaceSearchText}
        toolbar={
          <Button
            onClick={() => {
              setNotice(null);
              setEditing(createDraft());
            }}
            className={cmsUi.primaryBtn}
          >
            <Plus className="size-4" />
            Tambah Unit
          </Button>
        }
      >
        {(filtered) => (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((space) => {
              const thumb = space.panoramaUrl ? resolvePublicAssetUrl(space.panoramaUrl) : null;
              return (
                <Card key={space.id} className={`overflow-hidden p-0 ${cmsUi.card}`}>
                  <div className={`relative aspect-[16/10] ${cmsUi.void}`}>
                    {thumb ? (
                      <Image
                        src={thumb}
                        alt={space.name}
                        fill
                        className="object-cover"
                        sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                        unoptimized={shouldUnoptimizeImage(thumb)}
                      />
                    ) : (
                      <div className={`flex h-full items-center justify-center ${cmsUi.muted}`}>
                        <ImageIcon className="size-8 opacity-40" />
                      </div>
                    )}
                    <Badge
                      variant="outline"
                      className={`absolute left-3 top-3 bg-[var(--work-surface)]/95 ${spaceStatusBadgeClass(space.status)}`}
                    >
                      {SPACE_STATUS_LABELS[space.status] ?? space.status}
                    </Badge>
                  </div>

                  <CardContent className="space-y-3 p-4">
                    <div>
                      <p className="font-semibold tracking-tight text-[var(--work-text)]">
                        {space.code} · {space.name}
                      </p>
                      <p className={`mt-0.5 text-sm ${cmsUi.muted}`}>
                        {SPACE_TYPES.find((t) => t.value === space.type)?.label ?? space.type}
                        {" · "}
                        {space.floor} · {space.location} · {space.area} m²
                      </p>
                      {space.status === "TERISI" && space.tenantBrand ? (
                        <p className="mt-1 text-xs text-violet-800">Penyewa: {space.tenantBrand}</p>
                      ) : (
                        <p className={`mt-1 text-xs ${cmsUi.muted}`}>
                          Exposure {Number(space.exposure).toLocaleString("id-ID")}/hari
                          {space.nearestExit ? ` · ${space.nearestExit}` : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className={cmsUi.outlineBtn}
                        onClick={() => {
                          setNotice(null);
                          setEditing({
                            ...space,
                            nearbyFacilities: normalizeFacilities(space.nearbyFacilities),
                          });
                        }}
                      >
                        <Pencil className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-red-300 text-red-700 hover:bg-red-50"
                        onClick={() => deleteSpace(space.id)}
                      >
                        <Trash2 className="size-3.5" />
                        Hapus
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </CmsMediaSearch>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[calc(100vh-32px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--work-line)] bg-[var(--work-subtle)] shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--work-line)] px-6 py-4">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[var(--work-success)]">
                  {editing.id ? "Edit Unit" : "Tambah Unit"}
                </p>
                <h2 className="mt-1 text-xl font-black text-[var(--work-text)]">{editing.code || "Unit Baru"}</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-2 text-[var(--work-muted)] hover:bg-[var(--work-subtle)] hover:text-[var(--work-text)]"
                aria-label="Tutup form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-6">
              <div className="grid gap-5 md:grid-cols-2">
                <Field label="Kode Unit" required>
                  <Input value={editing.code} onChange={(e) => setEditing({ ...editing, code: e.target.value })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Nama Unit" required>
                  <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Tipe">
                  <select value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value })} className="h-10 w-full rounded-md border border-[var(--work-line)] bg-[var(--work-subtle)] px-3 text-sm text-[var(--work-text)]">
                    {SPACE_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </Field>
                <Field label="Status">
                  <select
                    value={editing.status}
                    onChange={(e) => {
                      const status = e.target.value as SpaceStatus;
                      setEditing({
                        ...editing,
                        status,
                        tenantId: status === "TERISI" ? editing.tenantId : null,
                      });
                    }}
                    className="h-10 w-full rounded-md border border-[var(--work-line)] bg-[var(--work-subtle)] px-3 text-sm text-[var(--work-text)]"
                  >
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {SPACE_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </Field>
                {editing.status === "TERISI" && (
                  <Field label="Penyewa Aktif" required>
                    <select
                      value={editing.tenantId ?? ""}
                      onChange={(e) => {
                        const tenantId = e.target.value || null;
                        const tenant = tenants.find((item) => item.id === tenantId);
                        setEditing({
                          ...editing,
                          tenantId,
                          tenantBrand: tenant?.brandName ?? null,
                        });
                      }}
                      className="h-10 w-full rounded-md border border-[var(--work-line)] bg-[var(--work-subtle)] px-3 text-sm text-[var(--work-text)]"
                    >
                      <option value="">Pilih penyewa</option>
                      {tenants.map((tenant) => (
                        <option key={tenant.id} value={tenant.id}>
                          {tenant.brandName}
                        </option>
                      ))}
                    </select>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <p className="text-xs text-[var(--work-muted)]">
                        Memilih penyewa akan membuat status occupancy unit menjadi terisi.
                      </p>
                      <Link
                        href="/cms/tenants"
                        className="shrink-0 text-xs font-semibold text-emerald-400 hover:text-[var(--work-success)]"
                      >
                        Tambah penyewa
                      </Link>
                    </div>
                  </Field>
                )}
                <Field label="Luas (m2)">
                  <Input type="number" value={editing.area} onChange={(e) => setEditing({ ...editing, area: Number(e.target.value) })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Sewa Bulanan (Rp)">
                  <Input type="number" value={editing.monthlyRent ?? ""} onChange={(e) => setEditing({ ...editing, monthlyRent: e.target.value === "" ? null : Number(e.target.value) })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Deposit">
                  <Input type="number" value={editing.deposit} onChange={(e) => setEditing({ ...editing, deposit: Number(e.target.value) })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Eksposur Penumpang / Hari">
                  <Input type="number" value={editing.exposure} onChange={(e) => setEditing({ ...editing, exposure: Number(e.target.value) })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Lantai" required>
                  <Input value={editing.floor} onChange={(e) => setEditing({ ...editing, floor: e.target.value })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Lokasi" required>
                  <Input value={editing.location} onChange={(e) => setEditing({ ...editing, location: e.target.value })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Exit Terdekat">
                  <Input value={editing.nearestExit ?? ""} onChange={(e) => setEditing({ ...editing, nearestExit: e.target.value })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Daya Listrik">
                  <Input value={editing.powerSupply ?? ""} onChange={(e) => setEditing({ ...editing, powerSupply: e.target.value })} placeholder="contoh: 2200 VA" className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <Field label="Preferred Use">
                  <PreferredUsesTagInput
                    key={editing.id || "new"}
                    values={editing.preferredUses}
                    onChange={(preferredUses) =>
                      setEditing((prev) => (prev ? { ...prev, preferredUses } : prev))
                    }
                  />
                </Field>
                <div className="md:col-span-2">
                  <Label>Daftar Fasilitas Terdekat</Label>
                  <div className="mt-2 grid gap-2 rounded-xl border border-[var(--work-line)] bg-[var(--work-surface)] text-[var(--work-text)]/60 p-4 sm:grid-cols-2 lg:grid-cols-3">
                    {FACILITY_ICONS.map((facility) => {
                      const checked = editing.nearbyFacilities.includes(facility.id);
                      return (
                        <label
                          key={facility.id}
                          className="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--work-line)] bg-[var(--work-subtle)]/50 px-3 py-2.5 text-sm text-[var(--work-text)] transition hover:border-[var(--work-line)]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...editing.nearbyFacilities, facility.id]
                                : editing.nearbyFacilities.filter((id) => id !== facility.id);
                              setEditing({ ...editing, nearbyFacilities: next });
                            }}
                          />
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={facility.src} alt="" className="size-6 rounded-full object-cover" />
                          <span>{facility.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <Field label="URL Foto/Panorama Unit">
                  <Input value={editing.panoramaUrl ?? ""} onChange={(e) => setEditing({ ...editing, panoramaUrl: e.target.value })} className="border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </Field>
                <div className="space-y-3 rounded-xl border border-[var(--work-line)] bg-[var(--work-surface)] p-4 md:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-[var(--work-text)]">Foto unit</p>
                    <p className="text-[11px] text-[var(--work-muted)]">JPEG / PNG / WebP · maks. 10 MB</p>
                  </div>
                  {!editing.id ? (
                    <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
                      Simpan unit dulu, lalu tombol pilih gambar akan aktif.
                    </p>
                  ) : (
                    <>
                      {/*
                        Chrome memblokir file dialog jika <input type="file"> ter-clip
                        di ancestor overflow (modal scroll). Taruh input fixed 1px di
                        viewport, lalu buka via click() dari gesture tombol.
                      */}
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                        tabIndex={-1}
                        aria-hidden
                        className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"
                        disabled={uploadingPhoto}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void uploadSpacePhoto(file);
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingPhoto}
                        onClick={() => photoInputRef.current?.click()}
                        className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-sm font-medium transition ${
                          uploadingPhoto
                            ? "cursor-not-allowed border-[var(--work-line)] text-[var(--work-muted)] opacity-70"
                            : "cursor-pointer border-[var(--work-line)] text-[var(--work-text)] hover:border-emerald-500 hover:bg-emerald-500/5 hover:text-emerald-300"
                        }`}
                      >
                        {uploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        {uploadingPhoto ? "Mengupload foto…" : editing.panoramaUrl ? "Ganti foto unit" : "Pilih gambar unit"}
                      </button>
                    </>
                  )}
                  {editing.panoramaUrl ? (
                    <div className="relative aspect-[16/10] max-w-sm overflow-hidden rounded-lg border border-[var(--work-line)] bg-[var(--work-subtle)]">
                      <Image
                        src={resolvePublicAssetUrl(editing.panoramaUrl)}
                        alt={editing.name || "Foto unit"}
                        fill
                        className="object-cover"
                        sizes="384px"
                        unoptimized={shouldUnoptimizeImage(resolvePublicAssetUrl(editing.panoramaUrl))}
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--work-muted)]">Belum ada foto. Pilih gambar di atas.</p>
                  )}
                </div>
                <div className="md:col-span-2">
                  <Label>Deskripsi</Label>
                  <Textarea value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="mt-2 min-h-28 border-[var(--work-line)] bg-[var(--work-subtle)]" />
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--work-line)] px-6 py-4">
              {notice ? (
                <div
                  role={notice.tone === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${
                    notice.tone === "error"
                      ? "border-red-200 bg-red-50 text-red-950"
                      : "border-emerald-200 bg-emerald-50 text-emerald-950"
                  }`}
                >
                  {notice.tone === "error" ? (
                    <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-red-600" />
                  ) : (
                    <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{notice.title}</p>
                    {notice.detail ? (
                      <p className="mt-0.5 leading-snug opacity-90">{notice.detail}</p>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <div className="flex items-center justify-end gap-2">
                <Button variant="ghost" onClick={() => setEditing(null)}>Batal</Button>
                <Button onClick={saveSpace} disabled={saving} className="bg-[#E31E2D] hover:bg-[#c41926]">
                  {saving ? "Menyimpan..." : "Simpan Unit"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
      {confirmElement}
    </div>
  );
}

function Field({ label, children, required }: { label: string; children: React.ReactNode; required?: boolean }) {
  return (
    <div>
      <Label>
        {label}
        {required ? <span className="text-[#D81435]"> *</span> : null}
      </Label>
      <div className="mt-2">{children}</div>
    </div>
  );
}
