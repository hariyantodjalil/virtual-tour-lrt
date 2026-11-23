"use client";

import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import { createContext, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { resolveSheetSwipe } from "@/lib/sheet-gesture";
import { preventDismissForRenoChrome, TOUR_DIALOG_BACKDROP_CLASS } from "@/lib/reno-chrome";

export type CloseTourSheet = (afterClose?: () => void) => void;
const CloseSheetContext = createContext<CloseTourSheet | null>(null);

export function TourSheetAction({ afterClose, children, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & { afterClose: () => void }) {
  const close = useContext(CloseSheetContext);
  return <button {...props} type="button" onClick={() => { if (close) close(afterClose); else afterClose(); }}>{children}</button>;
}

type SheetTone = "void" | "operate";

type Props = {
  title: string;
  subtitle?: string;
  size: "content" | "list" | "detail" | "map";
  onClose: () => void;
  initialExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  children: ReactNode;
  footer?: ReactNode;
  /** void = Experience maroon; operate = white sewa path (default) */
  tone?: SheetTone;
};

export default function MobileTourSheet({ title, subtitle, size, onClose, children, footer, initialExpanded = false, onExpandedChange, tone = "operate" }: Props) {
  const { t } = useTourLanguage();
  const voidChrome = tone === "void";
  const detail = size === "detail";
  const compactChrome = size === "map";
  const [expanded, setExpanded] = useState(initialExpanded);
  const [closing, setClosing] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef(typeof document !== "undefined" ? document.activeElement : null);
  const closeAction = useRef<(() => void) | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClickUntil = useRef(0);
  const gesture = useRef<{ id: number; x: number; y: number; time: number; height: number; expanded: boolean; dragging: boolean; horizontal: boolean } | null>(null);

  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  function finishClose() {
    const action = closeAction.current;
    if (!action) return;
    closeAction.current = null;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    action();
  }

  function close(afterClose?: () => void) {
    if (closeAction.current) return;
    closeAction.current = () => { onClose(); afterClose?.(); };
    gesture.current = null;
    if (sheet.current) {
      const style = getComputedStyle(sheet.current);
      sheet.current.style.setProperty("--tour-unit-exit-transform", style.transform === "none" ? "translate3d(0,0,0)" : style.transform);
      sheet.current.style.setProperty("--tour-unit-exit-opacity", style.opacity);
    }
    if (backdrop.current) backdrop.current.style.setProperty("--tour-unit-backdrop-opacity", getComputedStyle(backdrop.current).opacity);
    setClosing(true);
    closeTimer.current = setTimeout(finishClose, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 400);
  }

  function resize(next: boolean) {
    setExpanded(next);
    onExpandedChange?.(next);
  }

  function resetDrag() {
    sheet.current?.removeAttribute("data-dragging");
    sheet.current?.style.removeProperty("--sheet-drag-y");
    sheet.current?.style.removeProperty("height");
  }

  function start(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || closing || (detail && window.matchMedia("(min-width: 1024px)").matches)) return;
    if (event.target instanceof Element && event.target.closest("button,a,input,select,textarea") && !event.target.closest("[data-sheet-handle]")) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, height: sheet.current?.getBoundingClientRect().height ?? 0, expanded, dragging: false, horizontal: false };
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId || current.horizontal || !sheet.current) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.dragging) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy)) { current.horizontal = true; return; }
      current.dragging = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      sheet.current.setAttribute("data-dragging", "true");
    }
    event.preventDefault();
    if (dy >= 0) {
      sheet.current.style.removeProperty("height");
      sheet.current.style.setProperty("--sheet-drag-y", `${dy}px`);
    } else {
      sheet.current.style.setProperty("--sheet-drag-y", "0px");
      const viewport = window.visualViewport?.height ?? window.innerHeight;
      sheet.current.style.height = `${Math.max(current.height, Math.min(viewport * 0.9, current.height - dy))}px`;
    }
  }

  function end(event: PointerEvent<HTMLElement>, cancelled = false) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    gesture.current = null;
    if (current.dragging || current.horizontal) suppressClickUntil.current = performance.now() + 400;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const action = cancelled || !current.dragging ? "none" : resolveSheetSwipe({ deltaX: event.clientX - current.x, deltaY: event.clientY - current.y, elapsedMs: event.timeStamp - current.time, sheetHeight: current.height, expanded: current.expanded });
    if (action === "dismiss") {
      sheet.current?.removeAttribute("data-dragging");
      sheet.current?.style.removeProperty("height");
      close();
      return;
    }
    resetDrag();
    if (action === "expand") resize(true);
    if (action === "collapse") resize(false);
  }

  const fullscreen = typeof document !== "undefined" && document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : undefined;
  // Non-modal: Reno di luar sheet tetap bisa difokus/diketik.
  return <Dialog.Root open modal={false} onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal container={fullscreen}>
      <div
        ref={backdrop}
        aria-hidden
        data-motion={closing ? "exit" : "enter"}
        className={detail ? TOUR_DIALOG_BACKDROP_CLASS : "tour-unit-backdrop fixed inset-0 z-[90] bg-black/20"}
      />
      <Dialog.Content ref={sheet} aria-describedby={undefined} data-motion={closing ? "exit" : "enter"} data-tour-sheet={title}
        onKeyDown={event => event.stopPropagation()}
        onOpenAutoFocus={event => { event.preventDefault(); closeButton.current?.focus(); }}
        onCloseAutoFocus={event => { event.preventDefault(); if (previousFocus.current instanceof HTMLElement && previousFocus.current.isConnected) previousFocus.current.focus(); }}
        onPointerDownOutside={preventDismissForRenoChrome}
        onInteractOutside={preventDismissForRenoChrome}
        onFocusOutside={preventDismissForRenoChrome}
        onAnimationEnd={event => { if (event.target === event.currentTarget && event.animationName === "tour-unit-exit") finishClose(); }}
        className={`${detail ? "tour-unit-modal lg:inset-x-auto lg:top-1/2 lg:bottom-auto lg:left-1/2 lg:h-[min(760px,calc(100dvh-4rem))] lg:max-h-[calc(100dvh-1.5rem)] lg:w-[calc(100%-1.5rem)] lg:max-w-[1100px] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-2xl" : "tour-mobile-sheet"} fixed inset-x-0 bottom-0 z-[91] flex max-h-[90dvh] w-full translate-y-[var(--sheet-drag-y,0px)] flex-col overflow-clip rounded-t-3xl outline-none transition-[translate,height] duration-200 ease-out data-[dragging=true]:transition-none motion-reduce:transition-none ${voidChrome ? "tour-sheet-void" : "bg-white text-slate-900 shadow-[0_24px_64px_rgba(15,23,42,0.25)]"} ${expanded ? "h-[90dvh]" : size === "map" ? "h-[74dvh]" : size === "list" ? "h-[60dvh] min-h-[min(24rem,80dvh)]" : detail ? "h-[70dvh] min-h-[min(32rem,calc(100dvh-3.5rem))] lg:min-h-0" : ""}`}>
        <header onPointerDown={start} onPointerMove={move} onPointerUp={event => end(event)} onPointerCancel={event => end(event, true)} onLostPointerCapture={event => { if (event.target === event.currentTarget) end(event, true); }}
          onClickCapture={event => { if (event.detail > 0 && event.target instanceof Element && event.target.closest("[data-sheet-handle]") && performance.now() < suppressClickUntil.current) { event.preventDefault(); event.stopPropagation(); } }}
          className={`shrink-0 touch-none border-b px-4 select-none ${voidChrome ? "tour-sheet-void__header" : detail ? "border-slate-200 bg-white sm:px-6 lg:touch-auto lg:py-4 lg:select-auto" : "border-slate-200 bg-[#F3F8F5]"}`}>
          <button type="button" data-sheet-handle aria-label={expanded ? t("Ringkas panel") : t("Perbesar panel")} aria-expanded={expanded} onClick={() => resize(!expanded)} className={`mx-auto flex ${compactChrome ? "h-6" : "h-7"} w-16 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-signal ${detail ? "lg:hidden" : ""}`}><span aria-hidden="true" className={`h-1 w-10 rounded-full ${voidChrome ? "tour-sheet-void__handle" : "bg-[#BFCFC5]"}`} /></button>
          <div className={`flex gap-3 ${detail ? "items-start pb-3 lg:pb-0" : compactChrome ? "min-h-11 items-center pb-1" : "min-h-14 items-center pb-2"}`}>
            <div className="min-w-0 flex-1">
              <Dialog.Title className={detail ? "text-lg font-semibold tracking-tight text-slate-900 lg:text-xl" : "text-base font-semibold"}>{title}</Dialog.Title>
              {subtitle && <p className="mt-0.5 text-sm text-slate-600 [overflow-wrap:anywhere]">{subtitle}</p>}
            </div>
            <Dialog.Close ref={closeButton} aria-label={t("Tutup {title}", { title })} className={`flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-signal ${voidChrome ? "tour-sheet-void__close" : "text-slate-600 hover:bg-slate-200/60"}`}><X className="size-5" /></Dialog.Close>
          </div>
        </header>
        <CloseSheetContext.Provider value={close}>
          {children}
          {footer && <footer className={`shrink-0 border-t px-4 ${compactChrome ? "pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]" : "pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"} ${voidChrome ? "tour-sheet-void__footer" : detail ? "border-slate-200 bg-white sm:px-6 lg:px-7 lg:pb-4" : "border-slate-200 bg-white"}`}>{footer}</footer>}
        </CloseSheetContext.Provider>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
