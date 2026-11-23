/** Marker layer Reno/WA di luar Dialog tour — kliknya tidak boleh menutup modal. */
export const RENO_CHROME_ATTR = "data-reno-chrome";

export function isRenoChromeTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest(`[${RENO_CHROME_ATTR}]`));
}

/** Dipakai di onPointerDownOutside / onInteractOutside / onFocusOutside Radix Dialog. */
export function preventDismissForRenoChrome(event: {
  target: EventTarget | null;
  detail?: { originalEvent?: Event };
  preventDefault: () => void;
}) {
  const fromDetail = event.detail?.originalEvent?.target ?? null;
  if (isRenoChromeTarget(event.target) || isRenoChromeTarget(fromDetail)) {
    event.preventDefault();
  }
}

/**
 * Backdrop visual tanpa Dialog.Overlay Radix.
 * Overlay Radix membungkus RemoveScroll dan mengunci wheel/touch di luar modal
 * (termasuk bubble Reno) — div biasa menghindari itu.
 */
export const TOUR_DIALOG_BACKDROP_CLASS =
  "tour-unit-backdrop fixed inset-0 z-[90] bg-black/20 lg:bg-black/30 lg:backdrop-blur-[2px]";
