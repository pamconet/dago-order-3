"use client";

import { useState, useEffect, useCallback, Suspense, useRef, useMemo, memo, type MouseEvent as ReactMouseEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Copy, ChevronLeft, ChevronRight, ChevronDown, ChevronUp } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { formatNumber, formatUSD, roundToDecimals } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { LanguageSelector } from "@/components/LanguageSelector";
import { DepositAmountInput } from "@/components/DepositAmountInput";
import { AmountInputSettings, DEFAULT_AMOUNT_SETTINGS, parseAmountSettings, toKrw, validateKrw } from "@/lib/amount-input";

interface ExchangeData {
  rate: number;
  multiplier: number;
  lastUpdated: string;
}

interface OrderStatus {
  orderNo: string;
  customerName: string;
  email: string;
  depositorName: string;
  bankName: string;
  depositAmount: number;
  calculatedAmount: number;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  createdAt: string;
}

type PageMode = 'landing' | 'deposit' | 'status' | 'myOrders';

interface MyOrder {
  orderNo: string;
  depositAmount: number;
  calculatedAmount: number;
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'deleted';
  createdAt: string;
  assignedBankAccount?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  } | null;
}

interface TermsImage {
  url: string;
  path: string;
  name?: string;
}

interface OrderTerms {
  id: number;
  title: string;
  content: string;
  isRequired: boolean;
  /** 적용 최소 입금액 (원), 0/없음 = 항상 표시 */
  minDepositAmount?: number;
  sortOrder: number;
  isActive: boolean;
  organization: string;
  images?: TermsImage[];
  imagePosition?: 'top' | 'bottom';
  /** text = 줄바꿈 유지 텍스트(기본), html = 어드민이 작성한 HTML/CSS 디자인 */
  contentFormat?: 'text' | 'html';
}

/** 약관 표시 방식: inline = Step2 인라인 목록, popup = 신청하기 클릭 시 팝업 동의 */
type TermsDisplayMode = 'inline' | 'popup';

/**
 * HTML 형식 약관 본문.
 * React 19는 dangerouslySetInnerHTML에 새 객체가 올 때마다 innerHTML을 다시 쓰므로
 * (DOM 재생성 → CSS 애니메이션 재생·이미지 재로드), __html 객체를 본문 문자열 기준으로 고정하고
 * 부모(체크박스 등) 상태 변화에 다시 렌더되지 않도록 memo 처리한다.
 */
const TermsHtmlContent = memo(function TermsHtmlContent({ html, fontSize }: { html: string; fontSize: number }) {
  const inner = useMemo(() => ({ __html: html }), [html]);
  // 본문 안의 [data-copy="값"] 요소를 탭하면 그 값을 복사하고 잠시 data-copied 로 표시한다 (약관 HTML의 지정 번호 복사용)
  const handleClick = useCallback(async (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]');
    const value = target?.dataset.copy;
    if (!target || !value) return;
    try {
      await navigator.clipboard.writeText(value);
      target.setAttribute('data-copied', '1');
      setTimeout(() => target.removeAttribute('data-copied'), 1500);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  }, []);
  return (
    <div
      className="terms-html"
      style={{ fontSize, color: 'var(--ink-2)', lineHeight: 1.6 }}
      onClick={handleClick}
      dangerouslySetInnerHTML={inner}
    />
  );
});

/**
 * 받는분 표기(받는분 통장표시) 지정 번호 박스 — 약관 동의 팝업/목록, Step 3 입금 계좌, 신청 조회 공용.
 * 조직 설정(recipientMemoCode)이 있고 해당 신청 금액에 적용되는 약관이 있을 때만 표시되며, 버튼으로 번호를 복사한다.
 */
function RecipientMemoBox({ code, largeText, style }: { code: string; largeText: boolean; style?: React.CSSProperties }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };
  return (
    <div className="memo-box" style={style}>
      <div className="memo-box-label" style={{ fontSize: largeText ? 14 : 12 }}>{t('step3.recipientMemo')}</div>
      <div className="memo-box-row">
        <span className="memo-box-code" style={{ fontSize: largeText ? 24 : 20 }}>{code}</span>
        <button type="button" className={`memo-copy-btn${copied ? ' is-copied' : ''}`} onClick={handleCopy} title={t('step3.copyMemo')}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span>{copied ? t('step3.copied') : t('step3.copyMemo')}</span>
        </button>
      </div>
      <div className="memo-box-hint" style={{ fontSize: largeText ? 14 : 12 }}>{t('step3.recipientMemoHint')}</div>
    </div>
  );
}

function OrderPageContent() {
  const searchParams = useSearchParams();
  const { t } = useLanguage();

  // Page mode management
  const [mode, setMode] = useState<PageMode>('landing');

  // Step management (for deposit flow)
  const [step, setStep] = useState(1);

  // Form data (data received from CRM via URL parameters)
  const [customerName, setCustomerName] = useState("");
  const [email, setEmail] = useState("");
  // totalpay-order로 들어오는 모든 Order 주문은 nsdc 조직 고정 (org 파라미터 불필요)
  const organization = "nsdc";

  // User input (depositAmount = 입력 원문: 조직 설정에 따라 만원 단위 또는 원 단위 숫자 문자열)
  const [depositAmount, setDepositAmount] = useState("");
  // 조직별 금액 입력 설정 (입력 방식 / 1회 상한 / 빠른 추가 버튼) — GET /order/amount-settings
  const [amountSettings, setAmountSettings] = useState<AmountInputSettings>(DEFAULT_AMOUNT_SETTINGS);
  // 원 단위 KRW — 환산 계산·서버 전송·요약 표시는 모두 이 값을 사용한다
  const depositKrw = toKrw(depositAmount, amountSettings.amountInputMode);
  const depositAmountError = validateKrw(depositKrw, amountSettings);
  const [depositorName, setDepositorName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");

  // Calculated values
  const [calculatedAmount, setCalculatedAmount] = useState(0); // Frontend estimated
  const [actualCalculatedAmount, setActualCalculatedAmount] = useState(0); // Backend actual
  const [isCalculating, setIsCalculating] = useState(false);

  // Exchange rate data
  const [exchangeData, setExchangeData] = useState<ExchangeData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Order result
  const [orderNo, setOrderNo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [copiedMyOrderAccount, setCopiedMyOrderAccount] = useState<string | null>(null); // Track which order's account was copied

  // NSDC Bank Account
  const [nsdcAccount, setNsdcAccount] = useState<{
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  } | null>(null);

  // Danal PG redirect URL (shown when account auto-assignment is OFF)
  const [danalRedirectUrl, setDanalRedirectUrl] = useState<string | null>(null);

  // Step 3 - Current order status (for real-time check)
  const [currentOrderStatus, setCurrentOrderStatus] = useState<'pending' | 'approved' | 'rejected' | 'expired' | null>(null);

  // Status check states
  const [statusOrderNo, setStatusOrderNo] = useState("");
  const [statusResult, setStatusResult] = useState<OrderStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  // My orders states
  const [myOrders, setMyOrders] = useState<MyOrder[]>([]);
  const [myOrdersTotal, setMyOrdersTotal] = useState(0);
  const [myOrdersPage, setMyOrdersPage] = useState(1);
  const [myOrdersTotalPages, setMyOrdersTotalPages] = useState(0);
  const [isLoadingMyOrders, setIsLoadingMyOrders] = useState(false);
  const [myOrdersError, setMyOrdersError] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Order settings (for remaining time calculation)
  const [orderExpiryMinutes, setOrderExpiryMinutes] = useState(60);

  // Large text mode
  const [largeText, setLargeText] = useState(false);

  // Terms management
  const [allTerms, setTerms] = useState<OrderTerms[]>([]);
  // 약관별 적용 최소 입금액(minDepositAmount): 0이면 항상, 그 외에는 신청 금액이 그 이상일 때만 표시·동의 대상 (고액 입금 전용 약관)
  const terms = useMemo(
    () => allTerms.filter((term) => !term.minDepositAmount || depositKrw >= term.minDepositAmount),
    [allTerms, depositKrw],
  );
  // 받는분 표기 지정 번호: 조직 설정값이 있고, 해당 금액에 적용되는 약관(동의가 필요한 신청)이 하나라도 있을 때만 표시
  const memoCodeFor = (krw: number): string | null =>
    amountSettings.recipientMemoCode &&
    allTerms.some((term) => !term.minDepositAmount || krw >= term.minDepositAmount)
      ? amountSettings.recipientMemoCode
      : null;
  const [expandedTerms, setExpandedTerms] = useState<Set<number>>(new Set());
  const [agreedTerms, setAgreedTerms] = useState<Set<number>>(new Set());
  const [isLoadingTerms, setIsLoadingTerms] = useState(false);
  const [termsDisplayMode, setTermsDisplayMode] = useState<TermsDisplayMode>('inline');
  const [showTermsPopup, setShowTermsPopup] = useState(false);
  const [termsPopupStep, setTermsPopupStep] = useState(0); // 팝업형: 현재 보여주는 약관 인덱스
  const [termsPopupChecked, setTermsPopupChecked] = useState(false); // 팝업형: 현재 약관 하단 "동의합니다" 체크

  // Copy order number to clipboard
  const handleCopyOrderNo = async () => {
    try {
      await navigator.clipboard.writeText(orderNo);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  // Copy account number to clipboard (하이픈 제거)
  const handleCopyAccount = async () => {
    if (!nsdcAccount) return;
    try {
      // 하이픈(-) 제거 후 복사
      const cleanAccountNumber = nsdcAccount.accountNumber.replace(/-/g, '');
      await navigator.clipboard.writeText(cleanAccountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  // 내 입금 신청 내역에서 계좌번호 복사 (하이픈 제거)
  const handleCopyMyOrderAccount = async (orderNo: string, accountNumber: string) => {
    try {
      // 하이픈(-) 제거 후 복사
      const cleanAccountNumber = accountNumber.replace(/-/g, '');
      await navigator.clipboard.writeText(cleanAccountNumber);
      setCopiedMyOrderAccount(orderNo);
      setTimeout(() => setCopiedMyOrderAccount(null), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  // Read CRM data from URL parameters
  useEffect(() => {
    const name = searchParams.get("name") || searchParams.get("customerName") || "";
    const emailParam = searchParams.get("email") || "";

    setCustomerName(decodeURIComponent(name));
    setEmail(decodeURIComponent(emailParam));
    // organization은 nsdc로 고정 (org 파라미터 사용 안 함)
  }, [searchParams]);

  // Fetch order settings (expiry time)
  useEffect(() => {
    const fetchOrderSettings = async () => {
      try {
        const API_URL = process.env.NEXT_PUBLIC_API_URL;
        if (!API_URL) return;

        const res = await fetch(`${API_URL}/order/settings`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.data) {
            setOrderExpiryMinutes(data.data.orderExpiryMinutes || 60);
          }
        }
      } catch (error) {
        console.error('Failed to fetch order settings:', error);
      }
    };

    // 조직별 금액 입력 설정 (입력 방식 / 1회 상한 / 빠른 추가 버튼)
    const fetchAmountSettings = async () => {
      try {
        const API_URL = process.env.NEXT_PUBLIC_API_URL;
        if (!API_URL) return;

        const res = await fetch(`${API_URL}/order/amount-settings?organization=${organization}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.data) {
            setAmountSettings(parseAmountSettings(data.data));
          }
        }
      } catch (error) {
        console.error('Failed to fetch amount settings:', error);
      }
    };

    fetchOrderSettings();
    fetchAmountSettings();
  }, [organization]);

  // Calculate remaining time for a pending order
  const calculateRemainingTime = (createdAt: string): { hours: number; minutes: number; isExpired: boolean } => {
    const createdTime = new Date(createdAt).getTime();
    const expiryTime = createdTime + (orderExpiryMinutes * 60 * 1000);
    const now = Date.now();
    const remainingMs = expiryTime - now;

    if (remainingMs <= 0) {
      return { hours: 0, minutes: 0, isExpired: true };
    }

    const remainingMinutes = Math.floor(remainingMs / (60 * 1000));
    const hours = Math.floor(remainingMinutes / 60);
    const minutes = remainingMinutes % 60;

    return { hours, minutes, isExpired: false };
  };

  // Format remaining time string
  const formatRemainingTime = (createdAt: string): string => {
    const { hours, minutes, isExpired } = calculateRemainingTime(createdAt);
    if (isExpired) {
      return t('status.timeExpired');
    }
    return t('status.remainingTimeFormat', { hours: String(hours), minutes: String(minutes) });
  };

  // Ref to track previous exchange rate for comparison (avoid infinite loop)
  const prevRateRef = useRef<number | null>(null);

  // Fetch exchange rate data
  const fetchExchangeRate = useCallback(async () => {
    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL;
      if (!API_URL) {
        throw new Error(t('common.error.apiNotConfigured'));
      }

      const res = await fetch(
        `${API_URL}/exchange-settings?type=buy&organization=${organization}`
      );

      if (!res.ok) {
        throw new Error(t('common.error.exchangeRate'));
      }

      const data = await res.json();
      const newExchangeData: ExchangeData = {
        rate: Number(data.rate) || 1400,
        multiplier: Number(data.multiplier) || 1.034491,
        lastUpdated: new Date().toISOString(),
      };

      // Check if exchange rate has changed (using ref to avoid dependency)
      if (prevRateRef.current !== null && prevRateRef.current !== newExchangeData.rate) {
        // Refresh page on rate change (only on step 1)
        if (step === 1) {
          window.location.reload();
        }
      }

      // Update ref with current rate
      prevRateRef.current = newExchangeData.rate;

      setExchangeData(newExchangeData);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error.occurred'));
    } finally {
      setIsLoading(false);
    }
  }, [organization, step, t]);

  // Initial exchange rate load and periodic refresh
  useEffect(() => {
    fetchExchangeRate();

    // Check for exchange rate updates every 30 seconds
    const interval = setInterval(fetchExchangeRate, 30000);

    return () => clearInterval(interval);
  }, [fetchExchangeRate]);

  // Step 3 - Real-time order status check (every 30 seconds)
  useEffect(() => {
    if (mode !== 'deposit' || step !== 3 || !orderNo) return;

    // Initial status is pending
    setCurrentOrderStatus('pending');

    const checkOrderStatus = async () => {
      try {
        const API_URL = process.env.NEXT_PUBLIC_API_URL;
        if (!API_URL) return;

        const response = await fetch(`${API_URL}/order/status/${encodeURIComponent(orderNo)}`);
        if (response.ok) {
          const result = await response.json();
          if (result.success && result.data) {
            const newStatus = result.data.status as 'pending' | 'approved' | 'rejected' | 'expired';
            setCurrentOrderStatus(newStatus);
          }
        }
      } catch (error) {
        console.error('Order status check failed:', error);
      }
    };

    // Check immediately
    checkOrderStatus();

    // Check every 30 seconds
    const interval = setInterval(checkOrderStatus, 30000);

    return () => clearInterval(interval);
  }, [mode, step, orderNo]);

  // Update calculated amount when deposit amount changes
  useEffect(() => {
    if (!exchangeData || depositKrw <= 0 || depositAmountError) {
      setCalculatedAmount(0);
      return;
    }

    // Calculation: depositKrw / (rate * multiplier)
    const adjustedRate = exchangeData.rate * exchangeData.multiplier;
    const calculated = roundToDecimals(depositKrw / adjustedRate, 2);
    setCalculatedAmount(calculated);
  }, [depositKrw, depositAmountError, exchangeData]);

  // Submit deposit request
  const handleSubmit = async () => {
    if (depositKrw <= 0 || depositAmountError || actualCalculatedAmount <= 0) {
      alert(t('common.error.enterAmount'));
      return;
    }

    setIsSubmitting(true);

    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL;
      if (!API_URL) {
        throw new Error(t('common.error.apiNotConfigured'));
      }

      const response = await fetch(`${API_URL}/order/submit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          customerName,
          email,
          depositorName,
          bankName,
          accountNumber,
          depositAmount: depositKrw,
          calculatedAmount: actualCalculatedAmount,
          organization,
          rate: exchangeData?.rate,
          multiplier: exchangeData?.multiplier,
          orderSite: process.env.NEXT_PUBLIC_ORDER_SITE,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.error.depositFailed'));
      }

      const result = await response.json();
      setOrderNo(result.orderNo);

      // Update with backend calculated amount if returned
      if (result.calculatedAmount) {
        setActualCalculatedAmount(result.calculatedAmount);
      }

      // Use bank account from response (already stored with order)
      // Always set to clear previous value if null
      if (result.assignedBankAccount) {
        setNsdcAccount({
          bankName: result.assignedBankAccount.bankName,
          accountNumber: result.assignedBankAccount.accountNumber,
          accountHolder: result.assignedBankAccount.accountHolder,
        });
      } else {
        setNsdcAccount(null);
      }

      // Account auto-assignment OFF → show Danal PG redirect button
      setDanalRedirectUrl(result.danalRedirectUrl || null);

      // Reset order status for the new order
      setCurrentOrderStatus('pending');

      setStep(3);
    } catch (err) {
      alert(err instanceof Error ? err.message : t('common.error.processingError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // New deposit request
  const handleNewOrder = () => {
    setStep(1);
    setDepositAmount("");
    setDepositorName("");
    setBankName("");
    setAccountNumber("");
    setCalculatedAmount(0);
    setActualCalculatedAmount(0);
    setOrderNo("");
    setNsdcAccount(null); // Reset bank account for new order
    setDanalRedirectUrl(null); // Reset Danal redirect for new order
    setCurrentOrderStatus(null); // Reset order status
  };

  // Fetch terms from API
  const fetchTerms = async () => {
    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL;
      if (!API_URL) return;

      setIsLoadingTerms(true);
      const response = await fetch(`${API_URL}/order/terms?organization=${organization}`);

      if (response.ok) {
        const result = await response.json();
        if (result.success && result.data) {
          setTerms(result.data);
          setTermsDisplayMode(result.displayMode === 'popup' ? 'popup' : 'inline');
          // Reset agreed terms when fetching new terms
          setAgreedTerms(new Set());
          setExpandedTerms(new Set());
        }
      }
    } catch (error) {
      console.error('Failed to fetch terms:', error);
    } finally {
      setIsLoadingTerms(false);
    }
  };

  // Toggle term expansion
  const toggleTermExpansion = (termId: number) => {
    setExpandedTerms(prev => {
      const newSet = new Set(prev);
      if (newSet.has(termId)) {
        newSet.delete(termId);
      } else {
        newSet.add(termId);
      }
      return newSet;
    });
  };

  // Toggle term agreement
  const toggleTermAgreement = (termId: number) => {
    setAgreedTerms(prev => {
      const newSet = new Set(prev);
      if (newSet.has(termId)) {
        newSet.delete(termId);
      } else {
        newSet.add(termId);
      }
      return newSet;
    });
  };

  // Agree to all terms
  const agreeToAllTerms = () => {
    const allTermIds = terms.map(term => term.id);
    const allAgreed = allTermIds.every(id => agreedTerms.has(id));

    if (allAgreed) {
      setAgreedTerms(new Set());
    } else {
      setAgreedTerms(new Set(allTermIds));
    }
  };

  // Check if all required terms are agreed
  const areAllRequiredTermsAgreed = () => {
    const requiredTerms = terms.filter(term => term.isRequired);
    return requiredTerms.every(term => agreedTerms.has(term.id));
  };

  // "신청하기" 클릭: 팝업형이면 약관 동의 팝업(약관별 단계 진행)을 먼저 띄우고, 아니면 바로 제출
  const handleSubmitClick = () => {
    if (termsDisplayMode === 'popup' && terms.length > 0) {
      setAgreedTerms(new Set());
      setTermsPopupStep(0);
      setTermsPopupChecked(false);
      setShowTermsPopup(true);
      return;
    }
    handleSubmit();
  };

  // 팝업 단계 마무리: 필수 약관이 모두 동의됐으면 팝업을 닫고 제출
  const finishTermsPopup = async (agreed: Set<number>) => {
    const requiredOk = terms.filter(t => t.isRequired).every(t => agreed.has(t.id));
    if (!requiredOk) return;
    setShowTermsPopup(false);
    await handleSubmit();
  };

  // 팝업에서 현재 약관 "동의" (하단 "동의합니다" 체크가 있어야 진행; 마지막 약관이면 "동의하고 신청하기")
  const handleTermsPopupAgree = async () => {
    const current = terms[termsPopupStep];
    if (!current || !termsPopupChecked) return;
    const next = new Set(agreedTerms);
    next.add(current.id);
    setAgreedTerms(next);
    if (termsPopupStep < terms.length - 1) {
      setTermsPopupStep(termsPopupStep + 1);
      setTermsPopupChecked(false);
      return;
    }
    await finishTermsPopup(next);
  };

  // 팝업에서 선택 약관 "동의하지 않고 다음"
  const handleTermsPopupSkip = async () => {
    const current = terms[termsPopupStep];
    if (!current || current.isRequired) return;
    const next = new Set(agreedTerms);
    next.delete(current.id);
    setAgreedTerms(next);
    if (termsPopupStep < terms.length - 1) {
      setTermsPopupStep(termsPopupStep + 1);
      setTermsPopupChecked(false);
      return;
    }
    await finishTermsPopup(next);
  };

  // 팝업에서 "이전" (첫 약관이면 팝업 닫기)
  const handleTermsPopupBack = () => {
    if (isSubmitting) return;
    if (termsPopupStep === 0) {
      setShowTermsPopup(false);
      return;
    }
    setTermsPopupStep(termsPopupStep - 1);
    setTermsPopupChecked(agreedTerms.has(terms[termsPopupStep - 1]?.id));
  };

  // 약관에 첨부된 이미지 렌더링
  const renderTermImages = (term: OrderTerms) => {
    const images = term.images || [];
    if (images.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '8px 0' }}>
        {images.map((img, idx) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${term.id}-${idx}`}
            src={img.url}
            alt={img.name || term.title}
            style={{ maxWidth: '100%', height: 'auto', borderRadius: 6, border: '1px solid var(--line)', display: 'block' }}
          />
        ))}
      </div>
    );
  };

  // 약관 본문 렌더링: html 형식은 어드민이 작성한 HTML/CSS를 그대로, text 형식은 줄바꿈 유지
  const renderTermContent = (term: OrderTerms, fontSize: number) =>
    term.contentFormat === 'html' ? (
      <TermsHtmlContent html={term.content} fontSize={fontSize} />
    ) : (
      <div style={{ fontSize, color: 'var(--ink-2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
        {term.content}
      </div>
    );

  // 약관 목록 박스 (인라인 / 팝업 공용)
  const renderTermsBox = (listMaxHeight: number | string) => (
    <div style={{
      backgroundColor: 'var(--field)',
      border: '1px solid var(--line)',
      borderRadius: 8,
      overflow: 'hidden',
    }}>
      {/* Terms Header */}
      <div style={{
        padding: '12px 16px',
        backgroundColor: 'var(--field)',
        borderBottom: '1px solid var(--line)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <span style={{ fontWeight: 600, color: 'var(--ink-2)', fontSize: 14 }}>
          {t('step2.termsTitle')}
        </span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
          <input
            type="checkbox"
            checked={terms.every(term => agreedTerms.has(term.id))}
            onChange={agreeToAllTerms}
            style={{ width: 16, height: 16, cursor: 'pointer' }}
          />
          <span style={{ color: 'var(--muted)' }}>{t('step2.termsAgreeAll')}</span>
        </label>
      </div>

      {/* 받는분 표기 지정 번호 — 약관 동의가 필요한 신청에만 표시 */}
      {memoCodeFor(depositKrw) && (
        <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--line)', backgroundColor: 'var(--surface)' }}>
          <RecipientMemoBox code={memoCodeFor(depositKrw)!} largeText={largeText} />
        </div>
      )}

      {/* Terms List */}
      <div style={{ maxHeight: listMaxHeight, overflowY: 'auto' }}>
        {isLoadingTerms ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
            {t('common.loading')}
          </div>
        ) : (
          terms.map((term) => (
            <div key={term.id} style={{ borderBottom: '1px solid var(--line)' }}>
              {/* Term Header */}
              <div
                style={{
                  padding: '12px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  backgroundColor: 'var(--surface)',
                }}
              >
                <input
                  type="checkbox"
                  checked={agreedTerms.has(term.id)}
                  onChange={() => toggleTermAgreement(term.id)}
                  style={{ width: 18, height: 18, cursor: 'pointer', flexShrink: 0 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 500, color: 'var(--ink)', fontSize: 14 }}>
                      {term.title}
                    </span>
                    <span style={{
                      fontSize: 11,
                      color: term.isRequired ? 'var(--danger)' : 'var(--muted)',
                      fontWeight: 500,
                    }}>
                      {term.isRequired ? t('step2.termsRequired') : t('step2.termsOptional')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleTermExpansion(term.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--muted)',
                    fontSize: 12,
                    padding: '4px 8px',
                  }}
                >
                  {expandedTerms.has(term.id) ? (
                    <>
                      {t('step2.termsCollapse')}
                      <ChevronUp size={14} />
                    </>
                  ) : (
                    <>
                      {t('step2.termsExpand')}
                      <ChevronDown size={14} />
                    </>
                  )}
                </button>
              </div>

              {/* Term Content (Expandable) */}
              {expandedTerms.has(term.id) && (
                <div style={{
                  padding: '12px 16px 16px 46px',
                  backgroundColor: 'var(--field)',
                  borderTop: '1px solid var(--line)',
                }}>
                  {term.imagePosition === 'top' && renderTermImages(term)}
                  {renderTermContent(term, 13)}
                  {term.imagePosition !== 'top' && renderTermImages(term)}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );

  // Move to step 2 with backend calculation
  const handleGoToStep2 = async () => {
    if (depositKrw <= 0 || depositAmountError || calculatedAmount <= 0) return;

    setIsCalculating(true);

    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL;
      if (!API_URL) {
        throw new Error(t('common.error.apiNotConfigured'));
      }

      // Fetch calculation and terms in parallel
      const [calcResponse, termsResponse] = await Promise.all([
        fetch(`${API_URL}/order/calculate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            depositAmount: depositKrw,
            organization,
          }),
        }),
        fetch(`${API_URL}/order/terms?organization=${organization}`)
      ]);

      if (!calcResponse.ok) {
        throw new Error(t('common.error.occurred'));
      }

      const calcResult = await calcResponse.json();
      if (calcResult.success && calcResult.data) {
        setActualCalculatedAmount(calcResult.data.calculatedAmount);
      } else {
        throw new Error(t('common.error.occurred'));
      }

      // Process terms response
      if (termsResponse.ok) {
        const termsResult = await termsResponse.json();
        if (termsResult.success && termsResult.data) {
          setTerms(termsResult.data);
          setTermsDisplayMode(termsResult.displayMode === 'popup' ? 'popup' : 'inline');
          setAgreedTerms(new Set());
          setExpandedTerms(new Set());
        }
      }

      setStep(2);
    } catch (err) {
      alert(err instanceof Error ? err.message : t('common.error.occurred'));
    } finally {
      setIsCalculating(false);
    }
  };

  // Check order status
  const handleCheckStatus = async () => {
    if (!statusOrderNo.trim()) {
      setStatusError(t('common.error.occurred'));
      return;
    }

    setIsCheckingStatus(true);
    setStatusError(null);
    setStatusResult(null);

    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL;
      if (!API_URL) {
        throw new Error(t('common.error.apiNotConfigured'));
      }

      const response = await fetch(`${API_URL}/order/status/${encodeURIComponent(statusOrderNo.trim())}`);

      if (!response.ok) {
        if (response.status === 404) {
          setStatusError(t('status.notFound'));
          return;
        }
        throw new Error(t('common.error.occurred'));
      }

      const result = await response.json();
      if (result.success && result.data) {
        setStatusResult(result.data);
      } else {
        setStatusError(t('status.notFound'));
      }
    } catch {
      setStatusError(t('common.error.occurred'));
    } finally {
      setIsCheckingStatus(false);
    }
  };

  // Go back to landing
  const handleBackToLanding = () => {
    setMode('landing');
    setStatusOrderNo("");
    setStatusResult(null);
    setStatusError(null);
    setMyOrders([]);
    setMyOrdersError(null);
    setDateFrom("");
    setDateTo("");
    setMyOrdersPage(1);
  };

  // Fetch my orders
  const fetchMyOrders = useCallback(async (page: number = 1, fromDate?: string, toDate?: string) => {
    if (!email) {
      setMyOrdersError(t('myOrders.error.noUserInfo'));
      return;
    }

    setIsLoadingMyOrders(true);
    setMyOrdersError(null);

    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL;
      if (!API_URL) {
        throw new Error(t('common.error.apiNotConfigured'));
      }

      const params = new URLSearchParams();
      if (email) params.append('email', email);
      if (fromDate) params.append('dateFrom', fromDate);
      if (toDate) params.append('dateTo', toDate);
      params.append('page', page.toString());
      params.append('limit', '10');

      const response = await fetch(`${API_URL}/order/my-orders?${params.toString()}`);

      if (!response.ok) {
        throw new Error(t('common.error.occurred'));
      }

      const result = await response.json();
      if (result.success) {
        setMyOrders(result.data || []);
        setMyOrdersTotal(result.pagination?.total || 0);
        setMyOrdersPage(result.pagination?.page || 1);
        setMyOrdersTotalPages(result.pagination?.totalPages || 0);
      } else {
        setMyOrdersError(t('common.error.occurred'));
      }
    } catch {
      setMyOrdersError(t('common.error.occurred'));
    } finally {
      setIsLoadingMyOrders(false);
    }
  }, [email, t]);

  // Auto-refresh orders every 1 minute when in myOrders mode
  // 신청 내역의 입금 계좌 칸에 받는분 표기 번호를 보여줄지 판단하려면 약관 목록(적용 최소 입금액)이 필요하다
  useEffect(() => {
    if (mode !== 'myOrders' || allTerms.length > 0) return;
    fetchTerms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (mode !== 'myOrders') return;

    const intervalId = setInterval(() => {
      // Silent refresh - don't show loading state for auto-refresh
      const silentRefresh = async () => {
        if (!email) return;

        try {
          const API_URL = process.env.NEXT_PUBLIC_API_URL;
          if (!API_URL) return;

          const params = new URLSearchParams();
          if (email) params.append('email', email);
          if (dateFrom) params.append('dateFrom', dateFrom);
          if (dateTo) params.append('dateTo', dateTo);
          params.append('page', myOrdersPage.toString());
          params.append('limit', '10');

          const response = await fetch(`${API_URL}/order/my-orders?${params.toString()}`);

          if (response.ok) {
            const result = await response.json();
            if (result.success) {
              setMyOrders(result.data || []);
              setMyOrdersTotal(result.pagination?.total || 0);
              setMyOrdersTotalPages(result.pagination?.totalPages || 0);
            }
          }
        } catch (error) {
          console.error('Auto-refresh failed:', error);
        }
      };

      silentRefresh();
    }, 60000); // 1 minute = 60000ms

    return () => clearInterval(intervalId);
  }, [mode, email, dateFrom, dateTo, myOrdersPage]);

  // Handle my orders button click
  const handleMyOrdersClick = () => {
    if (!email) {
      setMyOrdersError(t('myOrders.error.noUserInfo'));
      return;
    }
    setMode('myOrders');
    fetchMyOrders(1);
  };

  // Handle date filter apply
  const handleApplyDateFilter = () => {
    setMyOrdersPage(1);
    fetchMyOrders(1, dateFrom, dateTo);
  };

  // Handle date filter reset
  const handleResetDateFilter = () => {
    setDateFrom("");
    setDateTo("");
    setMyOrdersPage(1);
    fetchMyOrders(1);
  };

  // Handle pagination
  const handlePageChange = (newPage: number) => {
    setMyOrdersPage(newPage);
    fetchMyOrders(newPage, dateFrom, dateTo);
  };

  // Get status label
  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'pending': return t('status.pending');
      case 'approved': return t('status.approved');
      case 'rejected': return t('status.rejected');
      case 'expired': return t('status.expired');
      case 'deleted': return t('status.deleted');
      default: return status;
    }
  };

  // Get status color
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending': return '#8a5a00';
      case 'approved': return '#1a7a3c';
      case 'rejected': return '#c4262e';
      case 'expired': return '#6b7280';
      case 'deleted': return '#6b7280';
      default: return '#6b7280';
    }
  };

  // Validation
  const isStep1Valid = customerName && email && depositorName && bankName && accountNumber && depositKrw > 0 && !depositAmountError && calculatedAmount > 0;

  // 단계·화면이 바뀌면 맨 위(제목)부터 보이게 한다
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [mode, step]);

  if (isLoading) {
    return (
      <div className="order-container" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 40, height: 40, border: '3px solid var(--line)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto 16px' }}></div>
          <p style={{ color: 'var(--muted)' }}>{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="order-container" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: 'var(--danger)', marginBottom: 16 }}>{error}</p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>{t('common.tryAgain')}</button>
        </div>
      </div>
    );
  }

  // 화면 제목 (설명 줄은 두지 않는다: 제목이 이미 같은 말을 함)
  const pageTitle =
    mode === 'landing' ? t('header.subtitle')
    : mode === 'status' ? (statusResult ? t('status.resultTitle') : t('status.title'))
    : mode === 'myOrders' ? t('myOrders.title')
    : step === 1 ? t('step1.title')
    : step === 2 ? t('step2.title')
    : t('step3.title');

  // 왼쪽 칸 맨 위: 단계(입금 신청) 또는 돌아가기 + 제목
  const pageHead = (
    <div className="page-head">
      {(mode === 'status' || mode === 'myOrders' || (mode === 'deposit' && step === 1)) && (
        <button type="button" className="back-btn" onClick={handleBackToLanding}>
          <ChevronLeft size={16} />
          {t('status.backButton')}
        </button>
      )}
      <h2 className="page-title">{pageTitle}</h2>
      {mode === 'deposit' && (
        <ol className="stepper">
          {[t('step.enterInfo'), t('step.confirm'), t('step.complete')].map((label, i) => (
            <li key={i} className={step > i ? 'is-reached' : ''} aria-current={step === i + 1 ? 'step' : undefined}>{label}</li>
          ))}
        </ol>
      )}
    </div>
  );

  return (
    <div className={`order-shell${largeText ? ' large-text' : ''}`}>
      {/* Site header: 서비스 이름 + 메뉴 + 큰 글씨 버튼 (거래소 이름·로고는 표시하지 않음) */}
      <header className="site-header">
        <div className="site-header-inner">
          <div className="brand">
            <LogoMark size={24} />
            <h1 className="header-title">{t('header.title')}</h1>
          </div>
          <nav className="site-nav" aria-label={t('header.title')}>
            <button
              type="button"
              className={`nav-tab${mode === 'deposit' ? ' is-active' : ''}`}
              aria-current={mode === 'deposit' ? 'page' : undefined}
              onClick={() => {
                if (mode === 'deposit') return;
                handleBackToLanding();
                setMode('deposit');
              }}
            >
              {t('landing.depositButton')}
            </button>
            <button
              type="button"
              className={`nav-tab${mode === 'myOrders' || mode === 'status' ? ' is-active' : ''}`}
              aria-current={mode === 'myOrders' || mode === 'status' ? 'page' : undefined}
              onClick={() => {
                if (mode === 'myOrders') return;
                handleBackToLanding();
                setMode('myOrders');
                if (email) {
                  fetchMyOrders(1);
                }
              }}
            >
              {t('landing.statusButton')}
            </button>
          </nav>
          <button
            type="button"
            className="text-toggle"
            onClick={() => setLargeText(!largeText)}
            title={largeText ? t('accessibility.normalText') : t('accessibility.largeText')}
            aria-pressed={largeText}
          >
            {largeText ? t('accessibility.normalText') : t('accessibility.largeText')}
          </button>
        </div>
      </header>

      <main>
      {/* Landing Page — 왼쪽 업무 선택, 오른쪽 진행 순서 */}
      {mode === 'landing' && (
        <div className="split">
          <div className="split-main">
            {pageHead}
            <div className="menu">
              {/* Deposit Request Button */}
              <button type="button" className="menu-row is-primary" onClick={() => setMode('deposit')}>
                <span>
                  <strong>{t('landing.depositButton')}</strong>
                  <span>{t('landing.depositDesc')}</span>
                </span>
                <ChevronRight size={20} />
              </button>

              {/* Status Check Button - Goes to My Orders first */}
              <button
                type="button"
                className="menu-row"
                onClick={() => {
                  setMode('myOrders');
                  if (email) {
                    fetchMyOrders(1);
                  }
                }}
              >
                <span>
                  <strong>{t('landing.statusButton')}</strong>
                  <span>{t('landing.statusDesc')}</span>
                </span>
                <ChevronRight size={20} />
              </button>
            </div>
          </div>

          {/* 진행 순서 */}
          <aside className="split-side">
            <h3>{t('landing.guideTitle')}</h3>
            <ol className="process">
              {[
                [t('step.enterInfo'), `${t('step1.bankSection')}, ${t('step1.depositAmount')}`],
                [t('step.confirm'), t('step2.subtitle')],
                [t('step.complete'), t('step2.processingTime')],
              ].map(([label, desc], i) => (
                <li key={i}>
                  <strong>{label}</strong>
                  <span>{desc}</span>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      )}

      {/* Status Check Page */}
      {mode === 'status' && (
        <div className={`split${email ? '' : ' is-single'}`}>
          <div className="split-main">
          {pageHead}
          {!statusResult ? (
            <>
              <div className="form-field">
                <label className="form-label" htmlFor="status-order-no">{t('status.orderNoLabel')}</label>
                <div className="search-row">
                  <input
                    id="status-order-no"
                    type="text"
                    value={statusOrderNo}
                    onChange={(e) => setStatusOrderNo(e.target.value)}
                    placeholder={t('status.orderNoPlaceholder')}
                    onKeyDown={(e) => e.key === 'Enter' && handleCheckStatus()}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleCheckStatus}
                    disabled={isCheckingStatus || !statusOrderNo.trim()}
                  >
                    {isCheckingStatus ? t('status.checking') : t('status.checkButton')}
                  </button>
                </div>
              </div>

              {statusError && (
                <div className="alert alert-warning">{statusError}</div>
              )}
            </>
          ) : (
            <>
              <dl className="rows">
                <div>
                  <dt>{t('step3.orderNo')}</dt>
                  <dd><strong>{statusResult.orderNo}</strong></dd>
                </div>
                <div>
                  <dt>{t('status.status')}</dt>
                  <dd>
                    <span
                      className="status-badge"
                      style={{
                        color: getStatusColor(statusResult.status),
                        backgroundColor: `${getStatusColor(statusResult.status)}15`,
                      }}
                    >
                      {getStatusLabel(statusResult.status)}
                    </span>
                  </dd>
                </div>
                {/* Remaining time for pending orders */}
                {statusResult.status === 'pending' && (
                  <div>
                    <dt>{t('status.remainingTime')}</dt>
                    <dd className={calculateRemainingTime(statusResult.createdAt).isExpired ? 'is-expired' : ''}>
                      {formatRemainingTime(statusResult.createdAt)}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>{t('step1.customerName')}</dt>
                  <dd>{statusResult.customerName}</dd>
                </div>
                <div>
                  <dt>{t('step1.depositAmount')}</dt>
                  <dd className="is-num">₩ {formatNumber(statusResult.depositAmount)}</dd>
                </div>
                <div>
                  <dt>{t('step1.calculatedAmount')}</dt>
                  <dd className="is-num">$ {formatUSD(statusResult.calculatedAmount)}</dd>
                </div>
                <div>
                  <dt>{t('status.requestedAt')}</dt>
                  <dd>{new Date(statusResult.createdAt).toLocaleString()}</dd>
                </div>
              </dl>

              <div className="main-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setStatusResult(null);
                    setStatusOrderNo("");
                  }}
                >
                  {t('status.newCheck')}
                </button>
              </div>
            </>
          )}
          </div>

          {/* My Orders Button */}
          {email && (
            <aside className="split-side">
              <h3>{t('myOrders.title')}</h3>
              <button type="button" className="btn btn-outline btn-full" onClick={handleMyOrdersClick}>
                {t('myOrders.button')}
              </button>
            </aside>
          )}
        </div>
      )}

      {/* My Orders Page — 왼쪽 신청 내역, 오른쪽(휴대폰은 위) 조회 조건 */}
      {mode === 'myOrders' && (
        <div className="split side-first">
          <div className="split-head">{pageHead}</div>
          <aside className="split-side">
            {/* Date Filter */}
            <h3>{t('myOrders.dateFilter')}</h3>
            <div className="date-filter">
              <div>
                <label htmlFor="orders-from">{t('myOrders.dateFrom')}</label>
                <input
                  id="orders-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="orders-to">{t('myOrders.dateTo')}</label>
                <input
                  id="orders-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </div>
              <button type="button" className="btn btn-primary" onClick={handleApplyDateFilter}>
                {t('myOrders.applyFilter')}
              </button>
              <button type="button" className="btn btn-outline" onClick={handleResetDateFilter}>
                {t('myOrders.resetFilter')}
              </button>
            </div>
            <button type="button" className="text-link" onClick={() => setMode('status')}>
              {t('myOrders.searchByOrderNo')}
            </button>
          </aside>

          <div className="split-main">
          {/* Error Message */}
          {myOrdersError && (
            <div className="alert alert-warning">{myOrdersError}</div>
          )}

          {/* Loading */}
          {isLoadingMyOrders && (
            <div className="orders-empty">
              <span className="spinner" />
              <p>{t('common.loading')}</p>
            </div>
          )}

          {/* Orders List */}
          {!isLoadingMyOrders && !myOrdersError && (
            <>
              {myOrders.length === 0 ? (
                <div className="orders-empty">{t('myOrders.noOrders')}</div>
              ) : (
                <>
                  {/* Total Count */}
                  <p className="orders-total">{t('myOrders.totalCount', { count: String(myOrdersTotal) })}</p>

                  <div className="orders">
                    {myOrders.map((order) => {
                      const isDeleted = order.status === 'deleted';
                      const isExpired = order.status === 'expired';
                      const isApproved = order.status === 'approved';
                      const isInactive = isDeleted || isExpired || isApproved;
                      const remaining = calculateRemainingTime(order.createdAt);
                      return (
                      <article key={order.orderNo} className={`my-orders-card${isInactive ? ' is-inactive' : ''}`}>
                        {/* Order No & Status */}
                        <div className="order-top">
                          <strong className="order-no">{order.orderNo}</strong>
                          <span
                            className="status-badge"
                            style={{
                              color: getStatusColor(order.status),
                              backgroundColor: `${getStatusColor(order.status)}15`,
                            }}
                          >
                            {getStatusLabel(order.status)}
                          </span>
                        </div>

                        {/* Amount · Date */}
                        <dl className="order-figures">
                          <div>
                            <dt>{t('myOrders.table.amount')}</dt>
                            <dd className="is-num">₩ {formatNumber(order.depositAmount)}</dd>
                          </div>
                          <div>
                            <dt>{t('step1.calculatedAmount')}</dt>
                            <dd className="is-num">$ {formatUSD(order.calculatedAmount)}</dd>
                          </div>
                          <div>
                            <dt>{t('myOrders.table.date')}</dt>
                            <dd>
                              {new Date(order.createdAt).toLocaleDateString()} {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </dd>
                          </div>
                        </dl>

                        {/* Remaining time for pending orders */}
                        {order.status === 'pending' && (
                          <p className={`remaining-time${remaining.isExpired ? ' is-expired' : ''}`}>
                            {t('status.remainingTime')} <strong>{formatRemainingTime(order.createdAt)}</strong>
                          </p>
                        )}

                        {/* Assigned Bank Account for pending orders */}
                        {order.status === 'pending' && order.assignedBankAccount && (
                          <div className="pay">
                            <h4>{t('myOrders.depositAccount')}</h4>
                            <dl className="rows">
                              <div>
                                <dt>{t('step3.accountBank')}</dt>
                                <dd>{order.assignedBankAccount.bankName}</dd>
                              </div>
                              <div>
                                <dt>{t('step3.accountNumber')}</dt>
                                <dd className="is-copy">
                                  <strong className="bank-account-number">{order.assignedBankAccount.accountNumber}</strong>
                                  <button
                                    type="button"
                                    className="copy-btn is-main"
                                    onClick={() => handleCopyMyOrderAccount(order.orderNo, order.assignedBankAccount!.accountNumber)}
                                    title={t('step3.copyAccount')}
                                  >
                                    {copiedMyOrderAccount === order.orderNo ? t('step3.copied') : t('step3.copyAccount')}
                                  </button>
                                </dd>
                              </div>
                              <div>
                                <dt>{t('step3.accountHolder')}</dt>
                                <dd>{order.assignedBankAccount.accountHolder}</dd>
                              </div>
                            </dl>
                            {/* 받는분 표기 지정 번호 — 약관 동의가 필요한 신청에만 표시 */}
                            {memoCodeFor(order.depositAmount) && (
                              <RecipientMemoBox code={memoCodeFor(order.depositAmount)!} largeText={largeText} />
                            )}
                          </div>
                        )}
                      </article>
                      );
                    })}
                  </div>

                  {/* Pagination */}
                  {myOrdersTotalPages > 1 && (
                    <div className="pager">
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handlePageChange(myOrdersPage - 1)}
                        disabled={myOrdersPage <= 1}
                      >
                        {t('myOrders.pagination.prev')}
                      </button>
                      <span>
                        {t('myOrders.pagination.page', { current: String(myOrdersPage), total: String(myOrdersTotalPages) })}
                      </span>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handlePageChange(myOrdersPage + 1)}
                        disabled={myOrdersPage >= myOrdersTotalPages}
                      >
                        {t('myOrders.pagination.next')}
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          </div>
        </div>
      )}

      {/* Deposit Flow */}
      {mode === 'deposit' && (
        <>
      {/* Step 1: Enter Deposit Information — 왼쪽 입력, 오른쪽 금액 + 다음 단계 */}
      {step === 1 && (
        <div className="split">
        <div className="split-main">
          {pageHead}

          {/* 이름·이메일은 화면에 나오지 않으므로, 링크에 정보가 없어 진행할 수 없을 때 이유를 알려 준다 */}
          {(!customerName || !email) && (
            <div className="alert alert-warning">{t('myOrders.error.noUserInfo')}</div>
          )}

          {/* Bank Information Section */}
          <section className="form-section">
            <h3>{t('step1.bankSection')}</h3>

            {/* Depositor Name */}
            <div className="form-field">
              <label className="form-label" htmlFor="depositor-name">{t('step1.depositorName')}</label>
              <input
                id="depositor-name"
                type="text"
                value={depositorName}
                onChange={(e) => setDepositorName(e.target.value)}
                maxLength={20}
                aria-describedby="depositor-name-hint"
              />
              <p className="form-hint" id="depositor-name-hint">{t('step1.depositorNameHint')}</p>
            </div>

            <div className="field-row">
            {/* Bank Name */}
            <div className="form-field">
              <label className="form-label" htmlFor="bank-name">{t('step1.bankName')}</label>
              <input
                id="bank-name"
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                maxLength={20}
              />
            </div>

            {/* Account Number */}
            <div className="form-field">
              <label className="form-label" htmlFor="account-number">{t('step1.accountNumber')}</label>
              <input
                id="account-number"
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                maxLength={30}
              />
            </div>
            </div>
          </section>

          {/* Deposit Amount */}
          <section className="form-section">
            <div className="form-field">
              <label className="form-label is-title" htmlFor="deposit-amount">{t('step1.depositAmount')} (KRW)</label>
              {amountSettings.amountInputMode === 'legacy' ? (
                /* 기존 방식 (어드민에서 만원/원 단위 방식으로 전환하기 전까지 그대로 유지) */
                <input
                  id="deposit-amount"
                  type="number"
                  value={depositAmount}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value.length <= 10) {
                      setDepositAmount(value);
                    }
                  }}
                  placeholder="0"
                  min="0"
                />
              ) : (
                <DepositAmountInput
                  id="deposit-amount"
                  value={depositAmount}
                  onChange={setDepositAmount}
                  settings={amountSettings}
                />
              )}
            </div>

            {/* Amount Warnings — 어드민 안내 문구(HTML)가 설정되어 있으면 그대로 렌더링, 없으면 기본 문구 */}
            {amountSettings.amountNoticeHtml ? (
              <div className="amount-warnings amount-notice-html">
                <TermsHtmlContent html={amountSettings.amountNoticeHtml} fontSize={largeText ? 16 : 14} />
              </div>
            ) : (
            <div className="amount-warnings">
              {/* 한도 안내 줄: legacy 는 기존 문구 그대로, 신규 모드는 "입금 한도 사용" ON 일 때만 표시 */}
              {(amountSettings.amountInputMode === 'legacy' || amountSettings.depositLimitEnabled) && (
                <p className="is-strong">{amountSettings.amountInputMode === 'legacy' ? t('step1.depositLimitLegacy') : t('step1.depositLimit', { amount: formatNumber(amountSettings.depositMaxAmount) })}</p>
              )}
              <p className="is-strong">{t('step1.amountWarning1')}</p>
              <p>{t('step1.amountWarning2')}</p>
              <p>{t('step2.processingTime')}</p>
            </div>
            )}
          </section>
        </div>

        {/* 금액 + 다음 단계 (넓은 화면: 따라 내려옴) */}
        <aside className="split-side">
          <div className="side-stick">
            <dl className="totals">
              <div>
                <dt>{t('step1.depositAmount')}</dt>
                <dd>₩ {formatNumber(depositKrw)}</dd>
              </div>
              <div className="is-total">
                <dt>{t('step1.estimatedAmount')} (USD)</dt>
                <dd>$ {calculatedAmount > 0 ? formatUSD(calculatedAmount) : '0.00'}</dd>
              </div>
            </dl>
            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={handleGoToStep2}
              disabled={!isStep1Valid || isCalculating}
            >
              {isCalculating ? t('common.loading') : t('step1.nextButton')}
            </button>
          </div>
        </aside>
        </div>
      )}

      {/* Step 2: Confirm Deposit Information — 왼쪽 확인 정보·약관, 오른쪽 금액 + 신청하기 */}
      {step === 2 && (
        <>
        <div className="split">
        <div className="split-main">
          {pageHead}
          <dl className="rows">
            <div>
              <dt>{t('step1.customerName')}</dt>
              <dd>{customerName}</dd>
            </div>
            <div>
              <dt>{t('step1.email')}</dt>
              <dd>{email}</dd>
            </div>
            <div>
              <dt>{t('step1.depositorName')}</dt>
              <dd>{depositorName}</dd>
            </div>
            <div>
              <dt>{t('step1.bankName')}</dt>
              <dd>{bankName}</dd>
            </div>
            <div>
              <dt>{t('step1.accountNumber')}</dt>
              <dd>{accountNumber}</dd>
            </div>
          </dl>

          {/* Terms Agreement Box - inline 모드에서만 표시 (popup 모드는 신청하기 클릭 시 팝업) */}
          {terms.length > 0 && termsDisplayMode !== 'popup' && (
            <div className="terms-wrap">
              {renderTermsBox(300)}
            </div>
          )}
        </div>

        <aside className="split-side">
          <div className="side-stick">
            <dl className="totals">
              <div>
                <dt>{t('step1.depositAmount')}</dt>
                <dd>₩ {formatNumber(depositKrw)}</dd>
              </div>
              <div className="is-total">
                <dt>{t('step1.calculatedAmount')}</dt>
                <dd>$ {formatUSD(actualCalculatedAmount)}</dd>
              </div>
            </dl>
            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={handleSubmitClick}
              disabled={
                isSubmitting ||
                (termsDisplayMode !== 'popup' && terms.length > 0 && !areAllRequiredTermsAgreed())
              }
            >
              {isSubmitting ? t('step2.processing') : t('step2.submitButton')}
            </button>
            <button type="button" className="btn btn-outline btn-full" onClick={() => setStep(1)}>
              {t('step2.prevButton')}
            </button>
          </div>
        </aside>
        </div>

        {/* 팝업형 약관 동의: 약관을 한 개씩 단계별로 보여주고, 필수 약관에 동의해야 신청(계좌 배정/노출)이 진행된다 */}
        {showTermsPopup && terms[termsPopupStep] && (() => {
          const currentTerm = terms[termsPopupStep];
          const isLastTerm = termsPopupStep === terms.length - 1;
          const progress = ((termsPopupStep + 1) / terms.length) * 100;
          return (
            <div
              role="dialog"
              aria-modal="true"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1000,
                backgroundColor: 'rgba(17, 24, 39, 0.55)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 16,
              }}
            >
              <div
                style={{
                  backgroundColor: 'var(--surface)',
                  borderRadius: 12,
                  width: '100%',
                  maxWidth: 560,
                  maxHeight: '90vh',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.25)',
                  animation: 'fadeIn 0.2s ease-out',
                }}
              >
                {/* Header + Progress */}
                <div style={{ padding: '18px 20px 14px', borderBottom: '1px solid var(--line)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <h3 style={{ fontSize: largeText ? 22 : 18, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>
                      {t('step2.termsPopupTitle')}
                    </h3>
                    <span style={{ fontSize: largeText ? 15 : 13, fontWeight: 600, color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                      {termsPopupStep + 1} / {terms.length}
                    </span>
                  </div>
                  <p style={{ fontSize: largeText ? 15 : 13, color: 'var(--muted)', margin: '6px 0 12px' }}>
                    {t('step2.termsPopupDesc')}
                  </p>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {terms.map((term, idx) => (
                      <div
                        key={term.id}
                        style={{
                          flex: 1,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: idx <= termsPopupStep ? 'var(--primary)' : 'var(--line)',
                          transition: 'background-color 0.2s',
                        }}
                      />
                    ))}
                  </div>
                  <div style={{ marginTop: 6, fontSize: 11, color: 'var(--faint)', textAlign: 'right' }}>
                    {Math.round(progress)}%
                  </div>
                </div>

                {/* Current term */}
                <div style={{ padding: 16, overflowY: 'auto', flex: 1, minHeight: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <span style={{ fontWeight: 600, color: 'var(--ink)', fontSize: largeText ? 18 : 15 }}>
                      {currentTerm.title}
                    </span>
                    <span style={{
                      fontSize: 11,
                      color: currentTerm.isRequired ? 'var(--danger)' : 'var(--muted)',
                      fontWeight: 500,
                    }}>
                      {currentTerm.isRequired ? t('step2.termsRequired') : t('step2.termsOptional')}
                    </span>
                  </div>
                  {/* 받는분 표기 지정 번호 — 약관 동의가 필요한 신청에만 표시 */}
                  {memoCodeFor(depositKrw) && (
                    <RecipientMemoBox code={memoCodeFor(depositKrw)!} largeText={largeText} style={{ marginBottom: 10 }} />
                  )}
                  <div style={{
                    backgroundColor: 'var(--field)',
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    padding: '12px 14px',
                  }}>
                    {currentTerm.imagePosition === 'top' && renderTermImages(currentTerm)}
                    {renderTermContent(currentTerm, largeText ? 16 : 13)}
                    {currentTerm.imagePosition !== 'top' && renderTermImages(currentTerm)}
                  </div>

                  {/* 하단 "동의합니다" 체크 — 체크해야 동의/신청 버튼이 활성화된다 */}
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      marginTop: 14,
                      padding: '12px 14px',
                      border: '1px solid',
                      borderColor: termsPopupChecked ? 'var(--primary)' : 'var(--line-strong)',
                      borderRadius: 8,
                      cursor: 'pointer',
                      backgroundColor: termsPopupChecked ? 'var(--field)' : 'var(--surface)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={termsPopupChecked}
                      onChange={(e) => setTermsPopupChecked(e.target.checked)}
                      style={{ width: 18, height: 18, cursor: 'pointer', flexShrink: 0 }}
                    />
                    <span style={{ fontSize: largeText ? 16 : 14, fontWeight: 600, color: 'var(--ink)' }}>
                      {t('step2.termsAgree')}
                    </span>
                  </label>
                </div>

                {/* Footer */}
                <div style={{ padding: '12px 16px 16px', borderTop: '1px solid var(--line)' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={handleTermsPopupBack}
                      disabled={isSubmitting}
                    >
                      {termsPopupStep === 0 ? t('step2.termsPopupCancel') : t('step2.termsStepPrev')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleTermsPopupAgree}
                      disabled={isSubmitting || !termsPopupChecked}
                    >
                      {isSubmitting
                        ? t('step2.processing')
                        : isLastTerm
                          ? t('step2.termsPopupConfirm')
                          : t('step2.termsStepAgree')}
                    </button>
                  </div>
                  {!currentTerm.isRequired && (
                    <button
                      type="button"
                      onClick={handleTermsPopupSkip}
                      disabled={isSubmitting}
                      style={{
                        display: 'block',
                        width: '100%',
                        marginTop: 10,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--muted)',
                        fontSize: largeText ? 15 : 13,
                        textDecoration: 'underline',
                      }}
                    >
                      {t('step2.termsStepSkip')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
        </>
      )}

      {/* Step 3: Request Complete — 왼쪽 주문번호·입금하실 계좌, 오른쪽 신청 내역 */}
      {step === 3 && (
        <div className="split">
          <div className="split-main">
            {pageHead}

            <div className="done-order">
              <span>{t('step3.orderNo')}</span>
              <strong>{orderNo}</strong>
              <button type="button" className="copy-btn" onClick={handleCopyOrderNo} title={t('step3.copyOrderNo')}>
                {copied ? t('step3.copied') : t('step3.copyAccount')}
              </button>
              <p>{t('step3.orderNoHint')}</p>
            </div>

            {/* NSDC Deposit Account Info */}
            {nsdcAccount && (
              <section className="pay is-main">
                <h3>{t('step3.depositInfoTitle')}</h3>
                <dl className="rows">
                  <div>
                    <dt>{t('step3.accountBank')}</dt>
                    <dd>{nsdcAccount.bankName}</dd>
                  </div>
                  <div>
                    <dt>{t('step3.accountNumber')}</dt>
                    <dd className="is-copy">
                      <strong className="pay-number">{nsdcAccount.accountNumber}</strong>
                      <button type="button" className="copy-btn is-main" onClick={handleCopyAccount} title={t('step3.copyAccount')}>
                        {copiedAccount ? t('step3.copied') : t('step3.copyAccount')}
                      </button>
                    </dd>
                  </div>
                  <div>
                    <dt>{t('step3.accountHolder')}</dt>
                    <dd>{nsdcAccount.accountHolder}</dd>
                  </div>
                  {/* 입금해야 할 금액 (신청한 원화 금액) */}
                  <div>
                    <dt>{t('step1.depositAmount')}</dt>
                    <dd><strong className="pay-amount">₩ {formatNumber(depositKrw)}</strong></dd>
                  </div>
                </dl>

                {/* 받는분 표기 지정 번호 — 약관 동의가 필요한 신청에만 표시 (은행 앱 받는분 표기 칸에 입력) */}
                {memoCodeFor(depositKrw) && (
                  <RecipientMemoBox code={memoCodeFor(depositKrw)!} largeText={largeText} />
                )}
              </section>
            )}

            {/* Danal PG redirect button (shown when account auto-assignment is OFF) */}
            {!nsdcAccount && danalRedirectUrl && (
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={() => { window.location.href = danalRedirectUrl; }}
              >
                {t('step3.danalButton')}
              </button>
            )}

            {/* Combined Notice Block — 5분 제한만 노란 경고, 나머지는 일반 안내 */}
            <p className="alert alert-warning is-strong">{t('step3.paymentWarning')}</p>
            <div className="amount-warnings">
              <p>{t('step3.approvalInfo')}</p>
              <p>{t('step3.consentNotice')}</p>
            </div>

            {/* Action Buttons */}
            <div className="main-actions">
              <button type="button" className="btn btn-outline" onClick={handleNewOrder}>
                {t('step3.newRequestButton')}
              </button>
              <button type="button" className="btn btn-outline" onClick={handleBackToLanding}>
                {t('step3.homeButton')}
              </button>
            </div>
          </div>

          {/* Request Details */}
          <aside className="split-side">
            <h3>{t('step3.detailsTitle')}</h3>
            <dl className="rows is-side">
              {/* Real-time Status Display */}
              <div>
                <dt>{t('status.status')}</dt>
                <dd>
                  <span
                    className="status-badge"
                    style={{
                      color: getStatusColor(currentOrderStatus || 'pending'),
                      backgroundColor: `${getStatusColor(currentOrderStatus || 'pending')}15`,
                    }}
                  >
                    {getStatusLabel(currentOrderStatus || 'pending')}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('step1.customerName')}</dt>
                <dd>{customerName}</dd>
              </div>
              <div>
                <dt>{t('step1.email')}</dt>
                <dd>{email}</dd>
              </div>
              <div>
                <dt>{t('step1.depositorName')}</dt>
                <dd>{depositorName}</dd>
              </div>
              <div>
                <dt>{t('step1.bankName')}</dt>
                <dd>{bankName}</dd>
              </div>
              <div>
                <dt>{t('step1.accountNumber')}</dt>
                <dd>{accountNumber}</dd>
              </div>
              <div>
                <dt>{t('step1.calculatedAmount')}</dt>
                <dd className="is-num">$ {formatUSD(actualCalculatedAmount)}</dd>
              </div>
            </dl>
          </aside>
        </div>
      )}
        </>
      )}

      </main>

      {/* Footer */}
      <footer className="site-footer">
        <div className="site-footer-inner">
          <p>{t('footer.service')}<br />{t('footer.contact')}</p>
          <LanguageSelector />
        </div>
      </footer>
    </div>
  );
}

export default function OrderPage() {
  return (
    <Suspense fallback={
      <div className="order-container" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 40, height: 40, border: '3px solid var(--line)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto 16px' }}></div>
          <p style={{ color: 'var(--muted)' }}>Loading...</p>
        </div>
      </div>
    }>
      <OrderPageContent />
    </Suspense>
  );
}
