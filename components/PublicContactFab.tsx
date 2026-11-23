"use client";

import { usePathname } from "next/navigation";
import ContactPersonFab from "@/components/tour/ContactPersonFab";
import { useRenoAssistantOptional } from "@/components/commercial/RenoAssistantProvider";

/** FAB contact di halaman publik (bukan CMS / partner / login). */
export default function PublicContactFab({ localized = false }: { localized?: boolean } = {}) {
  const pathname = usePathname();
  const reno = useRenoAssistantOptional();

  if (
    (!localized && (pathname === "/" || pathname.startsWith("/virtual-tour") || pathname.startsWith("/komersial"))) ||
    pathname.startsWith("/cms") ||
    pathname.startsWith("/partner") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/station") ||
    pathname.startsWith("/train")
  ) {
    // /station & /train punya FAB sendiri di dalam tour
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-[125]">
      <ContactPersonFab
        className="fixed bottom-6 right-4 sm:bottom-8 sm:right-6"
        onRenoClick={reno ? reno.togglePanel : undefined}
        renoActive={reno?.open || reno?.teaserVisible}
        renoBusy={reno?.busy}
      />
    </div>
  );
}
