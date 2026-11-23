import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Kebijakan Privasi Mitra — Virtual Tour LRT Jabodebek",
  description:
    "Pemberitahuan pemrosesan data pribadi untuk pendaftaran dan penggunaan akun Mitra Portal Komersial LRT Jabodebek.",
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "1. Pengendali Data",
    body: [
      "PT Kereta Api Indonesia (Persero) (“Perusahaan”) bertindak sebagai Pengendali Data Pribadi atas data yang dikumpulkan melalui Virtual Tour / Portal Mitra LRT Jabodebek.",
    ],
  },
  {
    title: "2. Data yang Dikumpulkan",
    body: [
      "Saat Anda mendaftar atau masuk sebagai Mitra (termasuk melalui Google), kami dapat memproses: nama, alamat email, kata sandi (tersimpan terenkripsi), foto profil (jika dari Google), data pengajuan sewa, dan catatan aktivitas akun yang diperlukan untuk layanan.",
    ],
  },
  {
    title: "3. Tujuan Pemrosesan",
    body: [
      "Data digunakan untuk: pembuatan dan autentikasi akun Mitra; penyimpanan favorit unit; pengajuan dan pemantauan minat sewa; komunikasi terkait kemitraan; keamanan sistem; serta pemenuhan kewajiban hukum Perusahaan.",
    ],
  },
  {
    title: "4. Dasar Pemrosesan",
    body: [
      "Pemrosesan didasarkan pada persetujuan Anda saat mendaftar/masuk, pelaksanaan hubungan kontraktual atau pra-kontraktual kemitraan, serta kewajiban hukum yang berlaku termasuk Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi.",
    ],
  },
  {
    title: "5. Masa Retensi",
    body: [
      "Data pribadi disimpan selama diperlukan untuk tujuan di atas dan sesuai kebijakan retensi internal Perusahaan. Sebagai acuan kategori data pelanggan/mitra usaha, masa retensi dapat mencapai hingga 10 tahun terkait kewajiban kontraktual dan tanggung jawab hukum, kecuali ketentuan lain mengharuskan jangka waktu berbeda atau data harus ditahan karena sengketa, audit, atau investigasi.",
      "Setelah masa retensi berakhir dan tidak ada penangguhan hukum, data dihapus atau dimusnahkan secara aman.",
    ],
  },
  {
    title: "6. Hak Subjek Data",
    body: [
      "Anda berhak meminta akses, koreksi, pembaruan, atau penghapusan data pribadi sesuai ketentuan UU PDP, dengan memperhatikan pengecualian yang sah (misalnya kewajiban hukum atau proses hukum yang sedang berjalan).",
      "Permintaan dapat diajukan melalui saluran kontak komersial / dukungan Portal Mitra yang tersedia pada aplikasi.",
    ],
  },
  {
    title: "7. Keamanan dan Pihak Ketiga",
    body: [
      "Perusahaan menerapkan pengendalian keamanan yang wajar atas data pribadi. Penyedia layanan pendukung (misalnya hosting, autentikasi Google, atau infrastruktur teknis) dapat memproses data atas nama Perusahaan dengan mekanisme pengendalian yang sesuai.",
    ],
  },
  {
    title: "8. Perubahan",
    body: [
      "Kebijakan ini dapat diperbarui. Versi terbaru akan ditampilkan pada halaman ini. Penggunaan layanan setelah pembaruan menandakan Anda memahami ketentuan yang berlaku.",
    ],
  },
];

export default function PrivacyMitraPage() {
  return (
    <div className="min-h-screen bg-[#f3f4f6] px-4 py-10 text-[#101828]">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/login?mode=register"
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-[#c41230]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke daftar Mitra
        </Link>

        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-[11px] font-semibold tracking-wide text-[#E31E2D] uppercase">
            Portal Mitra LRT Jabodebek
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#101828]">
            Kebijakan Privasi Mitra
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Pemberitahuan ini menjelaskan bagaimana data pribadi Anda diproses saat
            mendaftar atau masuk sebagai Mitra. Dokumen ini bersifat pemberitahuan publik
            dan tidak menggantikan kebijakan internal Perusahaan yang bersifat terbatas.
          </p>
          <p className="mt-3 text-xs text-slate-500">Terakhir diperbarui: 22 November 2026</p>

          <div className="mt-8 space-y-6">
            {sections.map((section) => (
              <section key={section.title}>
                <h2 className="text-sm font-semibold text-[#101828]">{section.title}</h2>
                <div className="mt-2 space-y-2">
                  {section.body.map((paragraph) => (
                    <p key={paragraph.slice(0, 48)} className="text-sm leading-relaxed text-slate-600">
                      {paragraph}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
