import { useTourLanguage } from "./TourLanguageProvider";

export default function FloorLevelSwitch({ options, activeId, onSelect, dark = false }: {
  options: { id: string; label: string }[];
  activeId?: string;
  onSelect: (id: string) => void;
  dark?: boolean;
}) {
  const { t, content } = useTourLanguage();
  return (
    <div role="group" aria-label={t("Lantai denah")}
      className={`flex max-w-full flex-wrap ${dark ? "w-full gap-0.5 rounded-lg bg-white/10 p-0.5" : "w-fit gap-1 rounded-xl bg-slate-100 p-1"}`}>
      {options.map(option => (
        <button key={option.id} type="button" aria-pressed={option.id === activeId}
          onClick={() => onSelect(option.id)}
          className={`min-w-0 font-semibold focus-visible:outline-2 ${dark
            ? "min-h-9 flex-1 rounded-md px-1.5 py-1 text-xs leading-tight max-[360px]:px-0.5 max-[360px]:text-[11px] -outline-offset-2 text-ink/80 hover:bg-white/10 focus-visible:outline-white aria-pressed:bg-white aria-pressed:text-[#1b3a6b]"
            : "min-h-11 rounded-lg px-3 py-1 text-sm outline-offset-2 text-slate-700 hover:bg-white focus-visible:outline-signal aria-pressed:bg-signal/10 aria-pressed:text-signal-deep"}`}>
          {content(option.label)}
        </button>
      ))}
    </div>
  );
}
