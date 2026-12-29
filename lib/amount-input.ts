/**
 * 입금 금액 입력 규칙 (서버 totalpay-server/src/order/order-amount.ts 와 동일한 규칙)
 *
 * 화면 입력 방식은 조직별 설정(GET /order/amount-settings)으로 결정된다.
 *   - legacy: 기존 방식 (기본). 원 단위 number 입력, 단위/상한 검증 없음 → 어드민에서 전환하기 전까지 기존 화면 그대로.
 *   - manwon: "만원" 단위 숫자를 입력 (230 → ₩2,300,000)
 *   - won   : 원 단위 금액을 입력 (자동 콤마 + 만원 읽기 표시)
 * manwon/won 에서는 입금 금액이 항상 만원(10,000원) 단위여야 하고, 끝자리가 있는 금액은 즉시 에러로 표시된다.
 * 상한(depositMaxAmount)은 depositLimitEnabled 가 true 일 때만 검사한다 (어드민 "입금 한도 사용" 토글).
 * amountNoticeHtml 이 있으면 Step 1 하단 기본 안내 문구 대신 그대로 렌더링한다.
 * 서버로는 어떤 모드든 원 단위 KRW(number)를 전송한다.
 */

export const DEPOSIT_UNIT = 10000;

export type AmountInputMode = 'legacy' | 'manwon' | 'won';

export interface AmountInputSettings {
  amountInputMode: AmountInputMode;
  /** 1회 입금 신청 상한 (원) — manwon/won 모드 + 한도 사용 ON 일 때만 검증 */
  depositMaxAmount: number;
  /** 입금 한도 사용 여부 (OFF면 상한 검증·한도 안내 줄 없음) */
  depositLimitEnabled: boolean;
  /** +1만/+10만/+100만 빠른 추가 버튼 표시 — manwon/won 모드에서만 */
  amountQuickButtons: boolean;
  /** Step 1 하단 안내 문구 HTML (null = 기본 i18n 문구) */
  amountNoticeHtml: string | null;
  /**
   * 받는분 표기(받는분 통장표시) 지정 번호 (null = 표시 안 함).
   * 해당 신청 금액에 적용되는 약관이 있을 때만(= 약관 동의가 필요한 고액 신청) 복사 버튼과 함께 표시한다.
   */
  recipientMemoCode: string | null;
}

/** 설정 조회 전/실패 시 기본값 = 기존 방식 (운영 동작 불변) */
export const DEFAULT_AMOUNT_SETTINGS: AmountInputSettings = {
  amountInputMode: 'legacy',
  depositMaxAmount: 10_000_000,
  depositLimitEnabled: true,
  amountQuickButtons: true,
  amountNoticeHtml: null,
  recipientMemoCode: null,
};

/** 빠른 추가 버튼 단위 (원) */
export const QUICK_ADD_STEPS = [10_000, 100_000, 1_000_000] as const;

/** 입력란 최대 자릿수 (상한 초과는 검증 메시지로 안내하므로 넉넉하게 둔다) */
const MAX_DIGITS = 12;

/** API 응답을 안전하게 설정 객체로 변환 (알 수 없는 모드는 legacy) */
export function parseAmountSettings(data: unknown): AmountInputSettings {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const max = Number(d.depositMaxAmount);
  const mode: AmountInputMode =
    d.amountInputMode === 'manwon' ? 'manwon' : d.amountInputMode === 'won' ? 'won' : 'legacy';
  const notice = typeof d.amountNoticeHtml === 'string' && d.amountNoticeHtml.trim() ? d.amountNoticeHtml : null;
  const memo = typeof d.recipientMemoCode === 'string' && d.recipientMemoCode.trim() ? d.recipientMemoCode.trim() : null;
  return {
    amountInputMode: mode,
    depositMaxAmount:
      Number.isFinite(max) && max >= DEPOSIT_UNIT ? Math.floor(max) : DEFAULT_AMOUNT_SETTINGS.depositMaxAmount,
    depositLimitEnabled: d.depositLimitEnabled !== false,
    amountQuickButtons: d.amountQuickButtons !== false,
    amountNoticeHtml: notice,
    recipientMemoCode: memo,
  };
}

/** 숫자만 남기고 선행 0 제거 */
export function digitsOnly(value: string): string {
  const digits = value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
  return digits === '0' ? '' : digits.slice(0, MAX_DIGITS);
}

/** 입력 원문(숫자 문자열) → 원 단위 KRW (legacy 는 기존과 동일하게 parseFloat) */
export function toKrw(raw: string, mode: AmountInputMode): number {
  if (!raw) return 0;
  if (mode === 'legacy') {
    const f = parseFloat(raw);
    return Number.isFinite(f) ? f : 0;
  }
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return 0;
  return mode === 'manwon' ? n * DEPOSIT_UNIT : n;
}

/** 원 단위 KRW → 입력 원문(숫자 문자열) */
export function fromKrw(krw: number, mode: AmountInputMode): string {
  if (!Number.isFinite(krw) || krw <= 0) return '';
  const n = mode === 'manwon' ? Math.floor(krw / DEPOSIT_UNIT) : Math.floor(krw);
  return n > 0 ? String(n) : '';
}

/** "2300000" → "2,300,000" */
export function formatDigits(raw: string): string {
  if (!raw) return '';
  return raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 원 → 만원 (정수 부분) */
export function manwonOf(krw: number): number {
  return Math.floor(krw / DEPOSIT_UNIT);
}

/** 한도 사용 중이고 금액이 상한을 넘는지 */
export function exceedsLimit(krw: number, settings: AmountInputSettings): boolean {
  return settings.depositLimitEnabled && krw > settings.depositMaxAmount;
}

export type AmountError = 'unit' | 'max' | null;

/** 만원 단위 + 상한 검증 (legacy 모드는 기존과 동일하게 검증 없음, 0은 '미입력'으로 보고 에러 없음) */
export function validateKrw(krw: number, settings: AmountInputSettings): AmountError {
  if (settings.amountInputMode === 'legacy') return null;
  if (!krw || krw <= 0) return null;
  if (!Number.isInteger(krw) || krw % DEPOSIT_UNIT !== 0) return 'unit';
  if (exceedsLimit(krw, settings)) return 'max';
  return null;
}
