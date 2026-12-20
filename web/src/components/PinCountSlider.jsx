import { useI18n } from "../i18n.js";
import { useAuth } from "../auth.js";
import { usePremiumSheet } from "../premium.jsx";

export const PIN_COUNT_DEFAULT = 80;
export const PIN_COUNT_MIN = 10;
export const PIN_COUNT_FREE = 100;
export const PIN_COUNT_MAX = 200;

/** How many Pinterest pictures to pull for search or a board. */
export default function PinCountSlider({ value, onChange, disabled }) {
  const { t } = useI18n();
  const { premium } = useAuth();
  const { openPremium } = usePremiumSheet();
  const overFree = !premium && value > PIN_COUNT_FREE;
  const span = PIN_COUNT_MAX - PIN_COUNT_MIN;
  const freeStop = ((PIN_COUNT_FREE - PIN_COUNT_MIN) / span) * 100;
  const valueStop = ((value - PIN_COUNT_MIN) / span) * 100;
  const freeFill = "var(--color-olive)";
  const premiumFill = "var(--color-accent-text)";
  const rest = "var(--color-border)";
  const track =
    value <= PIN_COUNT_FREE
      ? `linear-gradient(to right, ${freeFill} 0%, ${freeFill} ${valueStop}%, ${rest} ${valueStop}%, ${rest} 100%)`
      : `linear-gradient(to right, ${freeFill} 0%, ${freeFill} ${freeStop}%, ${premiumFill} ${freeStop}%, ${premiumFill} ${valueStop}%, ${rest} ${valueStop}%, ${rest} 100%)`;
  return (
    <div className="mb-2">
      <label className="block text-xs font-semibold text-soft">
        <span className="flex items-center justify-between gap-2">
          <span>{t("pin.countLabel")}</span>
          <span className="tabular-nums text-primary">{value}</span>
        </span>
        <span className="relative mt-1 block">
          <input
            type="range"
            min={PIN_COUNT_MIN}
            max={PIN_COUNT_MAX}
            step={5}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-valuemin={PIN_COUNT_MIN}
            aria-valuemax={PIN_COUNT_MAX}
            aria-valuenow={value}
            aria-label={t("pin.countLabel")}
            className={`pin-count-slider w-full ${value > PIN_COUNT_FREE ? "pin-count-slider-premium" : ""}`}
            style={{ backgroundImage: track }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--color-accent-text)]"
            style={{ left: `${freeStop}%` }}
          />
        </span>
      </label>
      <p className="mt-1 text-[11px] leading-snug text-muted">
        {premium ? t("pin.premiumCap") : t("pin.freeCap")}
      </p>
      {overFree && (
        <button
          type="button"
          onClick={openPremium}
          className="mx-auto mt-2 flex min-h-11 w-fit max-w-[16rem] items-center justify-center rounded-xl border-2 border-[var(--color-accent-text)] bg-[var(--color-accent)] px-3 py-2 text-center text-sm font-bold leading-snug text-on-accent shadow-sm"
        >
          {t("pin.needPremium")}
        </button>
      )}
    </div>
  );
}
