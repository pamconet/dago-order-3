"use client";

import { useMemo } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  AmountInputSettings,
  QUICK_ADD_STEPS,
  digitsOnly,
  exceedsLimit,
  formatDigits,
  fromKrw,
  manwonOf,
  toKrw,
  validateKrw,
} from "@/lib/amount-input";

interface DepositAmountInputProps {
  /** 입력 원문 (숫자만, 모드에 따라 만원 단위 또는 원 단위) */
  value: string;
  onChange: (raw: string) => void;
  settings: AmountInputSettings;
  id?: string;
  disabled?: boolean;
}

const QUICK_LABEL_KEY: Record<(typeof QUICK_ADD_STEPS)[number], string> = {
  10000: "step1.quickAdd10000",
  100000: "step1.quickAdd100000",
  1000000: "step1.quickAdd1000000",
};

/**
 * 입금 금액 입력란 (totalpay-order / totalpay-starwave-order 공통, 두 앱은 라인 단위로 미러 유지)
 *
 * - manwon 모드: [ 230 ] 만원 → 아래에 "= ₩2,300,000" 실시간 환산 표시
 * - won 모드   : [ 2,300,000 ] 원 → 아래에 "= 230만원" 읽기 표시
 * - 공통: 숫자 키패드(inputMode=numeric), 자동 콤마, 만원 단위/상한 즉시 검증, 빠른 추가 버튼(설정 시)
 */
export function DepositAmountInput({ value, onChange, settings, id, disabled }: DepositAmountInputProps) {
  const { t } = useLanguage();
  const mode = settings.amountInputMode;
  const krw = toKrw(value, mode);
  const error = validateKrw(krw, settings);

  const preview = useMemo(() => {
    if (krw <= 0 || error) return null;
    if (mode === "manwon") {
      return `= ₩ ${krw.toLocaleString("ko-KR")}`;
    }
    return `= ${t("step1.amountReading", { manwon: manwonOf(krw).toLocaleString("ko-KR") })}`;
  }, [krw, error, mode, t]);

  const addKrw = (step: number) => {
    const next = krw + step;
    if (exceedsLimit(next, settings)) return;
    onChange(fromKrw(next, mode));
  };

  return (
    <div className="amount-input">
      <div className="amount-input-row">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          pattern="[0-9,]*"
          autoComplete="off"
          className="amount-input-field"
          value={formatDigits(value)}
          onChange={(e) => onChange(digitsOnly(e.target.value))}
          placeholder="0"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
        />
        <span className="amount-input-unit">{t(mode === "manwon" ? "step1.unitManwon" : "step1.unitWon")}</span>
      </div>

      {error === "unit" && <div className="amount-error">{t("step1.amountUnitError")}</div>}
      {error === "max" && (
        <div className="amount-error">
          {t("step1.amountMaxError", { amount: settings.depositMaxAmount.toLocaleString("ko-KR") })}
        </div>
      )}
      {!error && (
        <div className={`amount-preview${preview ? "" : " muted"}`}>
          {preview ?? (mode === "manwon" ? "= ₩ 0" : `= ${t("step1.amountReading", { manwon: "0" })}`)}
        </div>
      )}
      <div className="form-hint">{t(mode === "manwon" ? "step1.manwonHint" : "step1.wonHint")}</div>

      {settings.amountQuickButtons && (
        <div className="amount-quick">
          {QUICK_ADD_STEPS.map((step) => (
            <button
              key={step}
              type="button"
              onClick={() => addKrw(step)}
              disabled={disabled || exceedsLimit(krw + step, settings)}
            >
              {t(QUICK_LABEL_KEY[step])}
            </button>
          ))}
          <button type="button" className="clear" onClick={() => onChange("")} disabled={disabled || !value}>
            {t("step1.quickClear")}
          </button>
        </div>
      )}
    </div>
  );
}
