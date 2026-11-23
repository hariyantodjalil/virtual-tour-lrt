"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  generateId,
  isStaticToolUIPart,
  type UIMessage,
} from "ai";
import { ArrowRight, LoaderCircle, SendHorizontal, Sparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useTourLanguage } from "@/components/tour/TourLanguageProvider";
import {
  buildFallbackExplanation,
  buildFallbackUnitExplanation,
  type RenoMatchContext,
  type RenoUnitFocus,
} from "@/lib/reno-explain";
import {
  renoContextStrip,
  renoFollowUpReplies,
  renoGreetingReplies,
  type RenoQuickReply,
} from "@/lib/reno-chat-ux";
import { resolveRenoHybridReply } from "@/lib/reno-hybrid";
import { RENO_HISTORY_LIMIT } from "@/lib/reno-request";
import {
  RENO_CLOSE_LABEL,
  RENO_COMPOSING,
  RENO_DISPLAY_NAME,
  RENO_EXPLAIN_USER_PROMPT,
  RENO_GOTO_SMART_MATCH,
  RENO_IDLE_GREETING,
  RENO_INPUT_LABEL,
  RENO_LOGIN_GREETING,
  RENO_LOGIN_MITRA,
  RENO_PLACEHOLDER,
  RENO_SEND_LABEL,
  RENO_SUBTITLE,
  RENO_TYPING,
  RENO_UNIT_EXPLAIN_USER_PROMPT,
} from "@/lib/reno-persona";
import { translateTourMessage } from "@/lib/tour-language";
import {
  offerPortalActionsInputSchema,
  RENO_OFFER_ACTIONS_TOOL,
  RENO_SHOW_UNIT_TOOL,
  showRecommendedUnitInputSchema,
  type RenoPortalAction,
  resolveMatchUnit,
} from "@/lib/reno-tools";
import RenoMascotLottie, { renoMoodFromState } from "./RenoMascotLottie";
import { useRenoAssistant } from "./RenoAssistantProvider";
import {
  RenoFollowUpChips,
  RenoQuickReplyChips,
  RenoUnitCards,
} from "./RenoChatExtras";

function messageText(message: UIMessage) {
  return message.parts
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("");
}

const SILENT_PROMPTS = [RENO_EXPLAIN_USER_PROMPT, RENO_UNIT_EXPLAIN_USER_PROMPT] as const;

function isSilentExplainPrompt(message: UIMessage) {
  if (message.role !== "user") return false;
  const text = messageText(message).trim();
  if (!text) return false;
  return SILENT_PROMPTS.some((prompt) => {
    const id = prompt.trim();
    const en = translateTourMessage("en", prompt).trim();
    return text === id || text === en;
  });
}

/** Inline markdown ringan untuk bubble chat (bold / italic / code). */
function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+?\*\*|\*[^*]+?\*|`[^`]+?`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`md-${key++}`} className="font-semibold">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={`md-${key++}`} className="rounded bg-current/15 px-1 text-[0.92em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(<em key={`md-${key++}`}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function RenoMessageText({ text }: { text: string }) {
  return <>{renderInlineMarkdown(text)}</>;
}

function defaultActionLabel(
  action: RenoPortalAction,
  t: (key: string, vars?: Record<string, string | number>) => string,
) {
  if (action.type === "smart_match") return t(RENO_GOTO_SMART_MATCH);
  if (action.type === "login") return t(RENO_LOGIN_MITRA);
  if (action.code) return `${t("Lihat")} ${action.code}`;
  return `${t("Lihat unit")} #${action.rank ?? 1}`;
}

function RenoActionButtons({
  actions,
  onAction,
}: {
  actions: RenoPortalAction[];
  onAction: (action: RenoPortalAction) => void;
}) {
  const { t } = useTourLanguage();
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {actions.map((action, index) => {
        const label = defaultActionLabel(action, t);
        const key = `${action.type}-${"rank" in action ? action.rank : ""}-${"code" in action ? action.code : ""}-${index}`;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onAction(action)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-[#ff9a9a] hover:bg-[#D81435]"
          >
            {action.type === "smart_match" ? (
              <Sparkles className="size-3.5 shrink-0" aria-hidden />
            ) : (
              <ArrowRight className="size-3.5 shrink-0" aria-hidden />
            )}
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Typewriter ala dialog game — setelah teks final; tempo agak cepat tapi masih terbaca. */
function TypewriterLine({ text, onTick }: { text: string; onTick?: () => void }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let index = 0;
    const id = window.setInterval(() => {
      index = Math.min(text.length, index + 2);
      setCount(index);
      onTick?.();
      if (index >= text.length) window.clearInterval(id);
    }, 16);
    return () => window.clearInterval(id);
  }, [text, onTick]);
  return <RenoMessageText text={text.slice(0, count)} />;
}

/** Ikuti pertumbuhan konten — selalu nempel ke bawah selama streaming/typewriter. */
function useStickScrollToBottom(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const node = ref.current;
    if (!node || !active) return;

    const stick = () => {
      node.scrollTop = node.scrollHeight;
    };

    stick();
    const frame = window.requestAnimationFrame(stick);
    const observer = new MutationObserver(stick);
    observer.observe(node, { childList: true, subtree: true, characterData: true });
    const resize = new ResizeObserver(stick);
    resize.observe(node);
    for (const child of node.children) resize.observe(child);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
    };
  }, [ref, active]);
}

export default function RenoAssistant() {
  const { t, language } = useTourLanguage();
  const {
    open,
    openPanel,
    closePanel,
    matchContext,
    unitFocus,
    explainMode,
    explainTick,
    teaserVisible,
    dismissTeaser,
    setBusy,
    consumeExplainRequest,
    showRecommendedUnit,
  } = useRenoAssistant();
  const [input, setInput] = useState("");
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [fallback, setFallback] = useState<string | null>(null);
  /** Teks teaser yang sudah final — cegah stream parsial lalu typewriter ulang dari awal. */
  const [teaserCommit, setTeaserCommit] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const teaserScrollRef = useRef<HTMLDivElement>(null);
  const explainStartedFor = useRef(0);
  const teaserStreamedRef = useRef(false);
  const router = useRouter();
  const contextStrip = renoContextStrip(matchContext, unitFocus);

  function runPortalAction(action: RenoPortalAction) {
    if (action.type === "smart_match") {
      closePanel();
      router.push("/komersial#smart-match");
      return;
    }
    if (action.type === "login") {
      closePanel();
      router.push("/login");
      return;
    }
    showRecommendedUnit(
      { rank: action.rank, code: action.code },
      { explain: true },
    );
  }

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/reno/chat",
        credentials: "include",
        body: {
          matchContext: matchContext ? { matches: matchContext.matches.map(({ id }) => ({ id })) } : undefined,
          unitFocus: unitFocus ? { id: unitFocus.id } : undefined,
          language,
        },
        prepareSendMessagesRequest: ({ body, messages }) => ({
          body: { ...body, messages: messages.slice(-RENO_HISTORY_LIMIT) },
        }),
      }),
    [matchContext, unitFocus, language],
  );

  const { messages, sendMessage, setMessages, status, error, clearError } = useChat({ transport });

  const streaming = status === "submitted" || status === "streaming";
  const canChat = authed === true;
  const visibleMessages = messages.filter((message) => !isSilentExplainPrompt(message));
  const latestAssistant = [...visibleMessages].reverse().find((message) => message.role === "assistant");
  const assistantText = latestAssistant ? messageText(latestAssistant) : "";
  const teaserSource = (fallback || assistantText).trim();
  const showTeaser = !open && teaserVisible;
  const teaserReady = Boolean(teaserCommit) && !streaming;
  const hasMatches = Boolean(matchContext?.matches.length);
  const greetingReplies = renoGreetingReplies(hasMatches, canChat);
  const followUpReplies = renoFollowUpReplies({ hasMatches, unitFocus });
  const showFollowUps = Boolean(
    open
    && !streaming
    && canChat
    && latestAssistant
    && messageText(latestAssistant).trim(),
  );
  const mascotMood = renoMoodFromState({
    busy: streaming,
    open,
    teaserVisible: showTeaser,
    streaming,
  });

  async function sendQuickReply(reply: RenoQuickReply) {
    if (streaming) return;
    if (!canChat && reply.id !== "ask-login") {
      router.push("/login");
      return;
    }
    setInput("");
    setFallback(null);

    // Hybrid-safe: aksi/fakta/FAQ lokal — tanpa streamText.
    const hybrid = resolveRenoHybridReply({
      chipId: reply.id,
      matchContext,
      language,
    });
    if (hybrid) {
      if (hybrid.openRank) {
        showRecommendedUnit({ rank: hybrid.openRank });
      }
      const userText = t(reply.prompt);
      setMessages((prev) => [
        ...prev,
        {
          id: generateId(),
          role: "user",
          parts: [{ type: "text", text: userText }],
        },
        {
          id: generateId(),
          role: "assistant",
          parts: [{ type: "text", text: hybrid.text }],
        },
      ]);
      return;
    }

    try {
      await sendMessage({ text: t(reply.prompt) });
    } catch {
      /* error path handled by useChat */
    }
  }

  useEffect(() => {
    if (!open || !canChat || !window.matchMedia("(min-width: 640px) and (pointer: fine)").matches) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById("reno-chat-input")?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, canChat]);

  const syncBusy = useEffectEvent((next: boolean) => {
    setBusy(next);
  });

  useEffect(() => {
    syncBusy(streaming);
  }, [streaming]);

  // Penjelasan baru: tunggu selesai dulu, jangan tampil teks setengah jalan / ngetik ulang.
  useEffect(() => {
    if (!explainTick) return;
    teaserStreamedRef.current = false;
    const timer = window.setTimeout(() => setTeaserCommit(null), 0);
    return () => window.clearTimeout(timer);
  }, [explainTick]);

  useEffect(() => {
    if (streaming) {
      teaserStreamedRef.current = true;
      return;
    }
    if (!teaserStreamedRef.current && !fallback) return;
    teaserStreamedRef.current = false;
    if (!teaserSource) return;
    const timer = window.setTimeout(() => setTeaserCommit(teaserSource), 0);
    return () => window.clearTimeout(timer);
  }, [streaming, teaserSource, fallback]);

  useEffect(() => {
    if (!open && !teaserVisible && !explainTick) return;
    const controller = new AbortController();
    fetch("/api/smart-match", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403 || !response.ok) {
          setAuthed(false);
          return;
        }
        const data = await response.json() as { quota: unknown };
        setAuthed(data.quota != null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAuthed(false);
      });
    return () => controller.abort();
  }, [open, teaserVisible, explainTick]);

  const runExplain = useEffectEvent(async (
    mode: "match" | "unit",
    context: RenoMatchContext | null,
    focus: RenoUnitFocus | null,
  ) => {
    clearError();
    setFallback(null);
    if (mode === "match") setMessages([]);
    try {
      // Prompt internal — tidak ditampilkan di UI (difilter isSilentExplainPrompt).
      await sendMessage({
        text: t(mode === "unit" ? RENO_UNIT_EXPLAIN_USER_PROMPT : RENO_EXPLAIN_USER_PROMPT),
      });
    } catch {
      if (mode === "unit" && focus) setFallback(buildFallbackUnitExplanation(focus, language));
      else if (context) setFallback(buildFallbackExplanation(context, language));
    }
  });

  useEffect(() => {
    if (!explainTick) return;
    if (explainMode === "match" && !matchContext?.matches.length) return;
    if (explainMode === "unit" && !unitFocus) return;
    if (explainStartedFor.current === explainTick) return;
    const requestId = consumeExplainRequest();
    if (!requestId) return;
    explainStartedFor.current = explainTick;
    const timer = window.setTimeout(() => {
      void runExplain(explainMode, matchContext, unitFocus).catch(() => {
        if (explainMode === "unit" && unitFocus) {
          setFallback(buildFallbackUnitExplanation(unitFocus, language));
        } else if (matchContext) {
          setFallback(buildFallbackExplanation(matchContext, language));
        }
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [explainTick, explainMode, matchContext, unitFocus, consumeExplainRequest, language]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => {
      if (explainMode === "unit" && unitFocus) {
        setFallback(buildFallbackUnitExplanation(unitFocus, language));
      } else if (matchContext?.matches.length) {
        setFallback(buildFallbackExplanation(matchContext, language));
      }
      setChatNotice(error.message.includes("DAILY_LIMIT")
        ? "Kuota harian Reno habis. Coba lagi besok."
        : "Reno sedang tidak bisa menjawab. Coba lagi nanti.");
      clearError();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [error, explainMode, unitFocus, matchContext, clearError, language]);

  const stickTeaser = useCallback(() => {
    const node = teaserScrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, []);

  useStickScrollToBottom(listRef, open);
  useStickScrollToBottom(teaserScrollRef, showTeaser);

  // Escape tutup Reno dulu — jangan ikut menutup modal tour di bawahnya.
  useEffect(() => {
    if (!open && !showTeaser) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (open) closePanel();
      else dismissTeaser();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, showTeaser, closePanel, dismissTeaser]);

  const greeting = open && visibleMessages.length === 0 && !fallback && !streaming
    ? (authed === false
      ? t(RENO_LOGIN_GREETING)
      : authed === true && !matchContext?.matches.length
        ? t(RENO_IDLE_GREETING)
        : null)
    : null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || streaming || !canChat) return;
    setInput("");
    setFallback(null);
    try {
      await sendMessage({ text });
    } catch {
      if (matchContext) setFallback(buildFallbackExplanation(matchContext, language));
    }
  }

  return (
    <>
      {showTeaser ? (
        <div
          data-reno-chrome=""
          className="pointer-events-none fixed bottom-[5.75rem] right-3 z-[126] w-[min(22.5rem,calc(100vw-1.25rem))] sm:bottom-28 sm:right-6 sm:w-[min(24rem,calc(100vw-3rem))]"
          lang={language}
        >
          <div className="pointer-events-auto relative animate-[reno-bubble-in_280ms_cubic-bezier(0.16,1,0.3,1)_both] rounded-[18px] border border-[#ead7db] bg-[#fffaf8] shadow-[0_14px_36px_rgba(28,10,14,0.28)]">
            <div className="flex items-center gap-2 border-b border-[#ead7db]/80 px-3.5 pb-1.5 pt-2.5">
              <RenoMascotLottie mood={mascotMood} size={28} className="-mb-0.5" />
              <p className="min-w-0 flex-1 font-display text-xs font-semibold tracking-[0.06em] text-[#D81435]">
                {RENO_DISPLAY_NAME}
              </p>
              <button
                type="button"
                onClick={dismissTeaser}
                className="grid size-6 shrink-0 place-items-center rounded-full text-[#8a6570] transition hover:bg-[#f3e4e7] hover:text-[#2a1418]"
                aria-label={t(RENO_CLOSE_LABEL)}
              >
                <X className="size-3.5" />
              </button>
            </div>

            <div className="px-3.5 pb-3 pt-2">
              <div
                ref={teaserScrollRef}
                className="max-h-[min(48vh,20rem)] overflow-y-auto overscroll-contain pr-0.5 text-sm leading-relaxed text-[#2a1418] [scrollbar-width:thin] touch-pan-y"
                onWheel={(event) => event.stopPropagation()}
                onTouchMove={(event) => event.stopPropagation()}
              >
                {!teaserReady || !teaserCommit ? (
                  <span className="inline-flex items-center gap-1.5 text-[#8a6570]">
                    <span className="inline-flex gap-1">
                      <span className="size-1.5 animate-bounce rounded-full bg-[#D81435]/80 [animation-delay:0ms]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-[#D81435]/80 [animation-delay:120ms]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-[#D81435]/80 [animation-delay:240ms]" />
                    </span>
                    {t(RENO_COMPOSING)}
                  </span>
                ) : (
                  <span className="whitespace-pre-wrap break-words">
                    <TypewriterLine key={teaserCommit} text={teaserCommit} onTick={stickTeaser} />
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={openPanel}
                className="mt-2 w-full rounded-md text-left text-xs font-semibold text-[#D81435] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D81435]"
                aria-label={`${RENO_DISPLAY_NAME}: ${teaserCommit || t(RENO_COMPOSING)}`}
              >
                {t("Buka chat Reno")}
              </button>
            </div>

            <span
              aria-hidden
              className="absolute -bottom-2 right-7 size-3.5 rotate-45 border-r border-b border-[#ead7db] bg-[#fffaf8]"
            />
          </div>
        </div>
      ) : null}

      {open ? (
        <div
          data-reno-chrome=""
          className="pointer-events-none fixed inset-x-0 bottom-0 z-[126] flex justify-end p-0 sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[min(100%,26rem)] lg:w-[28rem]"
          role="dialog"
          aria-label={`${RENO_DISPLAY_NAME} — ${t(RENO_SUBTITLE)}`}
          lang={language}
        >
          <div className={`pointer-events-auto ml-auto flex max-h-[min(60dvh,31rem)] w-full flex-col overflow-hidden rounded-t-[22px] border border-white/15 border-b-0 bg-[#1c1214]/96 text-white shadow-[0_-12px_48px_rgba(0,0,0,0.45)] backdrop-blur-md sm:h-full sm:max-h-none sm:rounded-none sm:rounded-l-2xl sm:border-b sm:border-r-0 sm:shadow-[-18px_0_48px_rgba(0,0,0,0.45)] ${canChat ? "h-[min(60dvh,31rem)]" : ""}`}>
            <header className="flex shrink-0 items-start gap-2 border-b border-white/10 px-3.5 py-3 sm:pt-[max(0.75rem,env(safe-area-inset-top))]">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold tracking-tight">{RENO_DISPLAY_NAME}</p>
                <p className="truncate text-[11px] text-white/65">{t(RENO_SUBTITLE)}</p>
                {contextStrip ? (
                  <p className="mt-1 truncate rounded-md bg-white/5 px-2 py-1 text-[10px] leading-snug text-[#ffc9c9]">
                    {contextStrip}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={closePanel}
                className="grid size-9 shrink-0 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
                aria-label={t(RENO_CLOSE_LABEL)}
              >
                <X className="size-4" />
              </button>
            </header>

            <div
              ref={listRef}
              className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain px-3.5 py-3 text-sm leading-relaxed touch-pan-y [scrollbar-width:thin]"
              onWheel={(event) => event.stopPropagation()}
              onTouchMove={(event) => event.stopPropagation()}
            >
              {greeting ? (
                <div className="mr-auto max-w-[92%]">
                  <div className="whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-white/10 px-3 py-2 text-white/95">
                    <RenoMessageText text={greeting} />
                  </div>
                  {!hasMatches ? (
                    <RenoActionButtons
                      actions={[
                        canChat
                          ? { type: "smart_match" as const }
                          : { type: "login" as const },
                      ]}
                      onAction={runPortalAction}
                    />
                  ) : null}
                  <RenoQuickReplyChips
                    replies={greetingReplies}
                    disabled={streaming}
                    onSelect={(reply) => void sendQuickReply(reply)}
                  />
                </div>
              ) : null}

              {hasMatches ? (
                <RenoUnitCards
                  matches={matchContext!.matches}
                  onOpenUnit={(rank, code) => {
                    showRecommendedUnit({ rank, code }, { explain: true });
                  }}
                />
              ) : null}

              {fallback && visibleMessages.length === 0 ? (
                <div className="mr-auto max-w-[92%]">
                  <div className="whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-white/10 px-3 py-2 text-white/95">
                    <RenoMessageText text={fallback} />
                  </div>
                  {hasMatches ? (
                    <RenoFollowUpChips
                      replies={followUpReplies}
                      disabled={streaming}
                      onSelect={(reply) => void sendQuickReply(reply)}
                    />
                  ) : null}
                </div>
              ) : null}
              {visibleMessages.length === 0 && streaming ? (
                <p className="flex items-center gap-2 text-white/70">
                  <LoaderCircle className="size-4 animate-spin" />
                  {t(RENO_COMPOSING)}
                </p>
              ) : null}
              {visibleMessages.map((message) => {
                const text = messageText(message);
                const mine = message.role === "user";
                const isLastAssistant = Boolean(
                  !mine && latestAssistant && message.id === latestAssistant.id,
                );
                const actionParts = !mine
                  ? message.parts.flatMap((part) => {
                      if (!isStaticToolUIPart(part) || part.type !== `tool-${RENO_OFFER_ACTIONS_TOOL}` || part.state !== "input-available") return [];
                      const typed = part as {
                        type: string;
                        toolCallId: string;
                        state?: string;
                        input?: unknown;
                      };
                      const parsed = offerPortalActionsInputSchema.safeParse(typed.input);
                      if (!parsed.success) return [];
                      return [{ id: typed.toolCallId, actions: parsed.data.actions }];
                    })
                  : [];
                const suggestedUnits = !mine
                  ? message.parts.flatMap(part => {
                      if (!isStaticToolUIPart(part) || part.type !== `tool-${RENO_SHOW_UNIT_TOOL}` || part.state !== "input-available") return [];
                      const parsed = showRecommendedUnitInputSchema.safeParse(part.input);
                      if (!parsed.success) return [];
                      const unit = resolveMatchUnit(matchContext, parsed.data);
                      return [{ id: part.toolCallId, unit }];
                    })
                  : [];
                if (!text && actionParts.length === 0 && suggestedUnits.length === 0) return null;
                return (
                  <div
                    key={message.id}
                    className={`max-w-[92%] ${
                      mine ? "ml-auto" : "mr-auto"
                    }`}
                  >
                    {text ? (
                      <div
                        className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 ${
                          mine
                            ? "rounded-br-md bg-[#D81435] text-white"
                            : "rounded-bl-md bg-white/10 text-white/95"
                        }`}
                      >
                        <RenoMessageText text={text} />
                      </div>
                    ) : null}
                    {actionParts.map((part) => (
                      <RenoActionButtons
                        key={part.id}
                        actions={part.actions}
                        onAction={runPortalAction}
                      />
                    ))}
                    {suggestedUnits.map(({ id, unit }) => unit ? (
                      <RenoActionButtons
                        key={id}
                        actions={[{ type: "open_unit", code: unit.code }]}
                        onAction={runPortalAction}
                      />
                    ) : (
                      <p key={id} className="mt-1.5 text-[11px] text-white/55">
                        {t("Unit belum bisa dibuka dari rekomendasi ini.")}
                      </p>
                    ))}
                    {isLastAssistant && showFollowUps ? (
                      <RenoFollowUpChips
                        replies={followUpReplies}
                        disabled={streaming}
                        onSelect={(reply) => void sendQuickReply(reply)}
                      />
                    ) : null}
                  </div>
                );
              })}
              {streaming && visibleMessages.at(-1)?.role === "user" ? (
                <p className="flex items-center gap-2 text-white/70">
                  <LoaderCircle className="size-4 animate-spin" />
                  {t(RENO_TYPING)}
                </p>
              ) : null}
            </div>

            <form onSubmit={onSubmit} className="shrink-0 border-t border-white/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {canChat ? (
                <>
                {chatNotice && <p role="status" className="mb-2 text-xs text-white">{t(chatNotice)}</p>}
                <p id="reno-chat-privacy" className="mb-2 text-xs text-white/75">
                  {t("Pesan diproses oleh penyedia AI. Hindari data pribadi dan informasi rahasia.")}
                </p>
                <div className="flex items-end gap-2">
                  <label className="sr-only" htmlFor="reno-chat-input">{t(RENO_INPUT_LABEL)}</label>
                  <textarea
                    id="reno-chat-input"
                    aria-describedby="reno-chat-privacy"
                    rows={1}
                    value={input}
                    onChange={(event) => {
                      setInput(event.target.value.slice(0, 500));
                      setChatNotice(null);
                    }}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                      event.preventDefault();
                      if (streaming || !input.trim()) return;
                      event.currentTarget.form?.requestSubmit();
                    }}
                    disabled={streaming}
                    placeholder={t(RENO_PLACEHOLDER)}
                    className="min-h-11 max-h-28 flex-1 resize-none rounded-xl border border-white/15 bg-black/25 px-3.5 py-2.5 text-sm text-white placeholder:text-white/45 outline-none focus-visible:border-[#ff9a9a]"
                  />
                  <button
                    type="submit"
                    disabled={streaming || !input.trim()}
                    className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#D81435] text-white transition enabled:hover:brightness-110 disabled:opacity-40"
                    aria-label={t(RENO_SEND_LABEL)}
                  >
                    <SendHorizontal className="size-4" />
                  </button>
                </div>
                </>
              ) : (
                <div className="flex flex-wrap gap-2 text-xs">
                  <a
                    href="/komersial#smart-match"
                    onClick={closePanel}
                    className="rounded-full bg-[#D81435] px-3 py-1.5 font-medium text-white"
                  >
                    {t(RENO_GOTO_SMART_MATCH)}
                  </a>
                  <a
                    href="/login"
                    className="rounded-full border border-white/20 px-3 py-1.5 text-white/85"
                  >
                    {t(RENO_LOGIN_MITRA)}
                  </a>
                </div>
              )}
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
