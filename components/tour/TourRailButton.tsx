import TourControlIcon, { type TourControlKind } from "./TourControlIcon";
import { useTourLanguage } from "./TourLanguageProvider";

export default function TourRailButton({
  active, onClick, title, label, badge, icon, className = "",
}: {
  active?: boolean;
  onClick: () => void;
  title?: string;
  label: string;
  badge?: number;
  icon: TourControlKind;
  className?: string;
}) {
  const { t } = useTourLanguage();
  const hasBadge = badge != null && badge > 0;
  const accessibleLabel = hasBadge ? `${title || label}, ${t("{count} unit tersedia", { count: badge })}` : title || label;

  return (
    <button type="button" onClick={onClick} title={title} aria-pressed={active}
      aria-label={accessibleLabel} className={`station-tour-tool ${className}`}>
      <span className="station-tour-tool__icon" aria-hidden="true">
        <TourControlIcon kind={icon} />
        {hasBadge && <span className="station-tour-tool__count">{badge}</span>}
      </span>
      <span className="station-tour-tool__label">{label}</span>
    </button>
  );
}
