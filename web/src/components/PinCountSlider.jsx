import { useI18n } from "../i18n.js";

export const PIN_COUNT_DEFAULT = 80;
export const PIN_COUNT_MIN = 10;
export const PIN_COUNT_MAX = 100;

/** How many Pinterest pictures to pull for search or a board. */
export default function PinCountSlider({ value, onChange, disabled }) {
  const { t } = useI18n();
  return (
    <label className="mb-2 block text-xs font-semibold text-soft">
      <span className="flex items-center justify-between gap-2">
        <span>{t("pin.countLabel")}</span>
        <span className="tabular-nums text-primary">{value}</span>
      </span>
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
        className="mt-1 w-full accent-[var(--color-accent)]"
      />
    </label>
  );
}
