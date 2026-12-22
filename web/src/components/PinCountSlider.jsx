import { useI18n } from "../i18n.js";
import { useAuth } from "../auth.js";
import { useFeatures } from "../features.js";
import { usePremiumSheet } from "../premium.jsx";

export const PIN_COUNT_DEFAULT = 80;
export const PIN_COUNT_MIN = 10;
export const PIN_COUNT_FREE = 100;
export const PIN_COUNT_MAX = 200;

/** How many Pinterest pictures to pull for search or a board. */
export default function PinCountSlider({ value, onChange, disabled }) {
  const { t } = useI18n();
  const { premium } = useAuth();
  const { premiumEnabled } = useFeatures();
  const { openPremium } = usePremiumSheet();
  const premiumOn = premiumEnabled && premium;
  const cap = premiumEnabled ? PIN_COUNT_MAX : PIN_COUNT_FREE;
  const overFree = premiumEnabled && !premium && value > PIN_COUNT_FREE;
  return (
    <div className="mb-2">
      <label className="block text-xs font-semibold text-soft">
        <span className="flex items-center justify-between gap-2">
          <span>{t("pin.countLabel")}</span>
          <span className="tabular-nums text-primary">{value}</span>
        </span>
        <input
          type="range"
          min={PIN_COUNT_MIN}
          max={cap}
          step={5}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-valuemin={PIN_COUNT_MIN}
          aria-valuemax={PIN_COUNT_MAX}
          aria-valuenow={value}
          aria-label={t("pin.countLabel")}
          className="mt-1 w-full accent-[var(--color-accent)]"
        />
      </label>
      <p className="mt-1 text-[11px] leading-snug text-muted">
        {premiumOn ? t("pin.premiumCap") : t("pin.freeCap")}
      </p>
      {overFree && (
        <button
          type="button"
          onClick={openPremium}
          className="mt-2 min-h-11 w-full rounded-xl bg-surface px-3 text-sm font-bold text-primary ring-1 ring-border"
        >
          {t("pin.needPremium")}
        </button>
      )}
    </div>
  );
}
