"use client";

import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { createPortal } from "react-dom";
import { useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Lock, Mail, User, X } from "lucide-react";

type AuthUser = { id: string; email: string; name: string; role: string };

type Props = {
  open: boolean;
  onClose: () => void;
  onSwitchToLogin: () => void;
  onSuccess?: (user: AuthUser) => void;
};

import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import { announceAuthLogin } from "@/lib/auth-client";

export default function RegisterModal({
  open,
  onClose,
  onSwitchToLogin,
  onSuccess,
}: Props) {
  const { t } = useTourLanguage();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!open || typeof document === "undefined") return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      if (!acceptPrivacy) {
        setLoading(false);
        setError(t("Centang persetujuan Kebijakan Privasi Mitra untuk mendaftar."));
        return;
      }

      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name, password, remember, acceptPrivacy: true }),
      });
      const data = await res.json();
      setLoading(false);

      if (!res.ok) {
        const detailMessage =
          Array.isArray(data.details) && typeof data.details[0]?.message === "string"
            ? data.details[0].message
            : null;
        setError(data.message ?? detailMessage ?? data.error ?? "Pendaftaran gagal");
        return;
      }

      if (data.user) announceAuthLogin(data.user, "register");
      onSuccess?.(data.user);
      onClose();
      // Mitra tetap di halaman saat ini — panel bisa dibuka dari navbar
    } catch {
      setLoading(false);
      setError("Tidak dapat terhubung ke server");
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label={t("Tutup daftar")}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="register-modal-title"
        className="relative z-10 w-full max-w-[300px] overflow-hidden rounded-xl border border-white/10 bg-black/50 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.6),0_0_45px_rgba(211,47,47,0.06)] backdrop-blur-md"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 rounded-full p-1 text-white/70 transition hover:bg-white/10 hover:text-white"
          aria-label={t("Tutup")}
        >
          <X className="size-4" />
        </button>

        <div className="pt-3 text-center">
          <h2
            id="register-modal-title"
            className="font-display text-[20px] font-bold tracking-tight text-white"
          >
            {t("Buat Akun")}
          </h2>
          <p className="mx-auto mt-1.5 max-w-[220px] text-[10px] leading-relaxed font-light text-white">
            {t("Buat Akun untuk melanjutkan dan mengakses fitur ruang komersial LRT Jabodebek.")}
          </p>
        </div>

        <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
          <div>
            <label
              htmlFor="register-email"
              className="text-[8px] font-semibold tracking-[0.1em] text-white uppercase"
            >
              {t("Email Address")}
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute top-1/2 left-3 size-3 -translate-y-1/2 text-white/50" />
              <input
                id="register-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("nama@email.com")}
                className="h-9 w-full rounded-[9px] border border-white/80 bg-white/[0.07] pr-3 pl-9 text-[11px] text-white placeholder:text-white/25 outline-none focus:border-white"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="register-name"
              className="text-[8px] font-semibold tracking-[0.1em] text-white uppercase"
            >
              {t("Nama")}
            </label>
            <div className="relative mt-1.5">
              <User className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-white/50" />
              <input
                id="register-name"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("Masukkan Nama Anda")}
                className="h-9 w-full rounded-[9px] border border-white/80 bg-white/[0.07] pr-3 pl-9 text-[11px] text-white placeholder:text-white/25 outline-none focus:border-white"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="text-[8px] font-semibold tracking-[0.1em] text-white uppercase"
            >
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute top-1/2 left-3 size-3 -translate-y-1/2 text-white/50" />
              <input
                id="register-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("Masukkan password Anda")}
                className="h-9 w-full rounded-[9px] border border-white/80 bg-white/[0.07] px-9 text-[11px] text-white placeholder:text-white/25 outline-none focus:border-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-white/50 transition hover:text-white"
                aria-label={showPassword ? t("Sembunyikan password") : t("Tampilkan password")}
              >
                {showPassword ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="size-3.5 rounded-[4px] border border-white bg-white/[0.06] accent-[#d32f2f]"
              />
              <span className="text-[9px] font-medium text-white">{t("Ingat saya")}</span>
            </label>
            <button
              type="button"
              className="text-[9px] font-semibold text-[#ff6b6b] transition hover:underline"
              onClick={() => setError("Hubungi admin untuk reset password.")}
            >
              {t("Lupa Password?")}
            </button>
          </div>

          <label className="flex cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              checked={acceptPrivacy}
              onChange={(e) => {
                setAcceptPrivacy(e.target.checked);
                if (e.target.checked) setError("");
              }}
              required
              className="mt-0.5 size-3.5 shrink-0 rounded-[4px] border border-white bg-white/[0.06] accent-[#d32f2f]"
            />
            <span className="text-[9px] leading-relaxed text-white/90">
              {t("Saya menyetujui")}{" "}
              <Link
                href="/privacy-mitra"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#ff6b6b] underline-offset-2 hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {t("Kebijakan Privasi Mitra")}
              </Link>
              .
            </span>
          </label>

          {error && <p className="text-center text-[10px] text-red-300">{t(error)}</p>}

          <button
            type="submit"
            disabled={loading || !acceptPrivacy}
            className="h-9 w-full rounded-[9px] text-[11px] font-semibold tracking-wide text-white shadow-[0_6px_24px_rgba(211,47,47,0.4)] transition hover:brightness-110 disabled:opacity-60"
            style={{
              backgroundImage: "linear-gradient(171deg, #d32f2f 0%, #b71c1c 100%)",
            }}
          >
            {loading ? t("Memproses...") : t("Daftar Sekarang")}
          </button>
        </form>

        <div className="mt-4 flex items-center gap-2">
          <div className="h-px flex-1 bg-white/80" />
          <span className="text-[8px] font-medium whitespace-nowrap text-white">
            {t("atau masuk dengan")}
          </span>
          <div className="h-px flex-1 bg-white/80" />
        </div>

        <GoogleSignInButton
          remember={remember}
          acceptPrivacy={acceptPrivacy}
          requirePrivacyConsent
          onSuccess={(u) => {
            announceAuthLogin(u, "login");
            onSuccess?.(u);
            onClose();
          }}
          onError={(err) => setError(err)}
          disabled={loading}
          label={t("Daftar dengan Google")}
        />

        <p className="mt-4 text-center text-[10px] text-white">
          {t("Sudah punya akun?")}{" "}
          <button
            type="button"
            className="font-semibold text-[#ff6b6b] transition hover:underline"
            onClick={onSwitchToLogin}
          >
            {t("Login")}
          </button>
        </p>
      </div>
    </div>,
    document.body
  );
}
