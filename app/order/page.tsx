"use client";

import { useState, useEffect, useCallback, Suspense, useRef, useMemo, memo, type MouseEvent as ReactMouseEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Copy, Search, ArrowLeft, User, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, ZoomIn, ZoomOut, GraphicIcon } from "@/components/icons";
import { LogoMark, LogoWord } from "@/components/logo";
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
          orderSite: process.env.NEXT_PUBLIC_ORDER_SITE,
          rate: exchangeData?.rate,
          multiplier: exchangeData?.multiplier,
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
      case 'pending': return '#b97f00';
      case 'approved': return '#008a23';
      case 'rejected': return '#e0262d';
      case 'expired': return '#6b7280';
      case 'deleted': return '#8e94a0';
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

  return (
    <div className={`order-shell${largeText ? ' large-text' : ''}`}>
      {/* Site header: 서비스 이름 + 메뉴 + 큰 글씨 버튼 (거래소 이름·로고는 표시하지 않음) */}
      <header className="site-header">
        <div className="site-header-inner">
          <div className="brand">
            <LogoMark size={32} className="brand-mark" />
            <h1 className="header-title"><LogoWord text={t('header.title')} /></h1>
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
            className={`icon-btn${largeText ? ' is-on' : ''}`}
            onClick={() => setLargeText(!largeText)}
            aria-label={largeText ? t('accessibility.normalText') : t('accessibility.largeText')}
            title={largeText ? t('accessibility.normalText') : t('accessibility.largeText')}
            aria-pressed={largeText}
          >
            {largeText ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
          </button>
        </div>
      </header>

      <main className={`order-container${largeText ? ' large-text' : ''}`}>
      {/* Page heading: 뒤로 가기 + 화면 제목 + 설명, 오른쪽에 단계 표시(입금 신청) / 주문번호 조회(신청 조회) */}
      {mode !== 'landing' && (
        <div className="page-head">
          <div className="page-head-main">
            {(mode === 'status' || mode === 'myOrders' || step === 1) && (
              <button
                type="button"
                className="back-btn"
                onClick={handleBackToLanding}
                aria-label={t('status.backButton')}
                title={t('status.backButton')}
              >
                <ArrowLeft size={20} />
              </button>
            )}
            <div className="page-head-text">
              <h2 className="page-title">
                {mode === 'deposit'
                  ? t('landing.depositButton')
                  : mode === 'status'
                    ? t('status.title')
                    : t('myOrders.title')}
              </h2>
              <p className="page-desc">
                {mode === 'deposit'
                  ? t('landing.depositDesc')
                  : mode === 'status'
                    ? t('status.subtitle')
                    : t('myOrders.subtitle')}
              </p>
            </div>
          </div>

          {mode === 'deposit' && (
            <ol className="stepper" aria-label="progress">
              {[
                { n: 1, label: t('step.enterInfo') },
                { n: 2, label: t('step.confirm') },
                { n: 3, label: t('step.complete') },
              ].map(({ n, label }) => {
                const done = step > n || (n === 3 && step === 3);
                return (
                  <li
                    key={n}
                    className={`step ${done ? 'is-done' : step === n ? 'is-current' : ''}`}
                    aria-current={step === n ? 'step' : undefined}
                  >
                    <span className="step-number">{done ? <Check size={13} strokeWidth={3} /> : n}</span>
                    <span className="step-label">{label}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {mode === 'myOrders' && (
            <button type="button" className="head-action" onClick={() => setMode('status')}>
              <Search size={16} />
              {t('myOrders.searchByOrderNo')}
            </button>
          )}
        </div>
      )}

      {/* Landing Page */}
      {mode === 'landing' && (
        <div className="landing">
          <section className="hero">
          <div className="hero-text">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="hero-art" src="/images/hero.png" alt="" width={720} height={494} />
            <h2 className="hero-title">{t('landing.title')}</h2>
            <p className="hero-desc">{t('header.subtitle')}</p>
          </div>
          <div className="landing-tiles">
            {/* Deposit Request Button */}
            <button type="button" className="landing-tile landing-tile--primary" onClick={() => setMode('deposit')}>
              <span className="landing-tile-icon on-brand"><GraphicIcon name="deposit" size={32} /></span>
              <span className="landing-tile-body">
                <span className="landing-tile-title" style={{ display: 'block' }}>{t('landing.depositButton')}</span>
                <span className="landing-tile-desc" style={{ display: 'block' }}>{t('landing.depositDesc')}</span>
              </span>
              <ChevronRight size={20} className="landing-tile-arrow" />
            </button>

            {/* Status Check Button - Goes to My Orders first */}
            <button
              type="button"
              className="landing-tile"
              onClick={() => {
                setMode('myOrders');
                if (email) {
                  fetchMyOrders(1);
                }
              }}
            >
              <span className="landing-tile-icon"><GraphicIcon name="lookup" size={32} /></span>
              <span className="landing-tile-body">
                <span className="landing-tile-title" style={{ display: 'block' }}>{t('landing.statusButton')}</span>
                <span className="landing-tile-desc" style={{ display: 'block' }}>{t('landing.statusDesc')}</span>
              </span>
              <ChevronRight size={20} className="landing-tile-arrow" />
            </button>
          </div>
          </section>

          {/* 진행 순서 */}
          <ol className="process">
            {[
              { n: 1, icon: 'form' as const, label: t('step.enterInfo'), desc: t('step1.title') },
              { n: 2, icon: 'confirm' as const, label: t('step.confirm'), desc: t('step2.title') },
              { n: 3, icon: 'account' as const, label: t('step.complete'), desc: t('step3.depositInfoTitle') },
            ].map(({ n, icon, label, desc }) => (
              <li key={n} className="process-item">
                <GraphicIcon name={icon} size={40} className="process-icon" />
                <span className="process-text">
                  <span className="process-title">{n}. {label}</span>
                  <span className="process-desc">{desc}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Status Check Page */}
      {mode === 'status' && (
        <div className="narrow">
          {!statusResult ? (
            <div className="card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="status-art" src="/images/lookup.png" alt="" width={450} height={480} />

              <div className="form-field">
                <label className="form-label">{t('status.orderNoLabel')}</label>
                <input
                  type="text"
                  value={statusOrderNo}
                  onChange={(e) => setStatusOrderNo(e.target.value)}
                  placeholder={t('status.orderNoPlaceholder')}
                  onKeyDown={(e) => e.key === 'Enter' && handleCheckStatus()}
                />
              </div>

              {statusError && (
                <div className="alert alert-warning" style={{ marginTop: 16 }}>
                  {statusError}
                </div>
              )}

              <button
                className="btn btn-primary btn-full"
                onClick={handleCheckStatus}
                disabled={isCheckingStatus || !statusOrderNo.trim()}
                style={{ marginTop: 24 }}
              >
                {isCheckingStatus ? t('status.checking') : t('status.checkButton')}
              </button>

              {/* My Orders Button */}
              {email && (
                <button
                  className="btn btn-outline btn-full"
                  onClick={handleMyOrdersClick}
                  style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                >
                  <User size={18} />
                  {t('myOrders.button')}
                </button>
              )}
            </div>
          ) : (
            <div className="card">
              <h2 className="card-title" style={{ textAlign: 'center' }}>{t('status.resultTitle')}</h2>

              <div className="summary-list">
                <div className="summary-item">
                  <span className="summary-label">{t('step3.orderNo')}</span>
                  <span className="summary-value" style={{ fontWeight: 700 }}>{statusResult.orderNo}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('status.status')}</span>
                  <span
                    className="summary-value"
                    style={{
                      fontWeight: 700,
                      color: getStatusColor(statusResult.status),
                      padding: '4px 12px',
                      borderRadius: 4,
                      backgroundColor: `${getStatusColor(statusResult.status)}15`
                    }}
                  >
                    {getStatusLabel(statusResult.status)}
                  </span>
                </div>

                {/* Remaining time for pending orders */}
                {statusResult.status === 'pending' && (
                  <div className="summary-item">
                    <span className="summary-label">{t('status.remainingTime')}</span>
                    <span
                      className="summary-value"
                      style={{
                        fontWeight: 600,
                        color: calculateRemainingTime(statusResult.createdAt).isExpired ? 'var(--danger)' : 'var(--muted)',
                      }}
                    >
                      {formatRemainingTime(statusResult.createdAt)}
                    </span>
                  </div>
                )}

                <div className="summary-item">
                  <span className="summary-label">{t('step1.customerName')}</span>
                  <span className="summary-value">{statusResult.customerName}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('step1.depositAmount')}</span>
                  <span className="summary-value">₩ {formatNumber(statusResult.depositAmount)}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('step1.calculatedAmount')}</span>
                  <span className="summary-value highlight">$ {formatUSD(statusResult.calculatedAmount)}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('status.requestedAt')}</span>
                  <span className="summary-value">{new Date(statusResult.createdAt).toLocaleString()}</span>
                </div>
              </div>

              <button
                className="btn btn-outline btn-full"
                onClick={() => {
                  setStatusResult(null);
                  setStatusOrderNo("");
                }}
                style={{ marginTop: 24 }}
              >
                {t('status.newCheck')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* My Orders Page */}
      {mode === 'myOrders' && (
        <div className="orders-page">

          {/* Date Filter */}
          <div className="date-filter">
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: 'var(--ink-2)' }}>{t('myOrders.dateFilter')}</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div style={{ flex: 1, minWidth: 120 }}>
                <label style={{ fontSize: 12, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{t('myOrders.dateFrom')}</label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
              </div>
              <div style={{ flex: 1, minWidth: 120 }}>
                <label style={{ fontSize: 12, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{t('myOrders.dateTo')}</label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="chip-btn" onClick={handleApplyDateFilter}>
                  {t('myOrders.applyFilter')}
                </button>
                <button type="button" className="chip-btn secondary" onClick={handleResetDateFilter}>
                  {t('myOrders.resetFilter')}
                </button>
              </div>
            </div>
          </div>

          {/* Error Message */}
          {myOrdersError && (
            <div className="alert alert-warning" style={{ marginBottom: 16 }}>
              {myOrdersError}
            </div>
          )}

          {/* Loading */}
          {isLoadingMyOrders && (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <div style={{ width: 32, height: 32, border: '3px solid var(--line)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto 12px' }}></div>
              <p style={{ color: 'var(--muted)', fontSize: 14 }}>{t('common.loading')}</p>
            </div>
          )}

          {/* Orders List */}
          {!isLoadingMyOrders && !myOrdersError && (
            <>
              {myOrders.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
                  <GraphicIcon name="empty" size={56} style={{ display: 'block', margin: '0 auto 12px' }} />
                  {t('myOrders.noOrders')}
                </div>
              ) : (
                <>
                  {/* Orders Cards */}
                  <div className="orders-grid">
                    {myOrders.map((order) => {
                      const isDeleted = order.status === 'deleted';
                      const isExpired = order.status === 'expired';
                      const isApproved = order.status === 'approved';
                      const isInactive = isDeleted || isExpired || isApproved;
                      return (
                      <div
                        key={order.orderNo}
                        className="my-orders-card"
                        style={{
                          backgroundColor: isInactive ? 'var(--field)' : 'var(--surface)',
                          border: isApproved ? '2px solid var(--primary)' : '1px solid var(--line)',
                          borderRadius: 12,
                          padding: largeText ? 20 : 16,
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                          opacity: isInactive ? 0.6 : 1,
                        }}
                      >
                        {/* Card Header - Order No & Status */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                          <span className="order-no" style={{ fontWeight: 600, color: isInactive ? 'var(--faint)' : 'var(--primary)', fontSize: largeText ? 16 : 14 }}>{order.orderNo}</span>
                          <span
                            className="status-badge"
                            style={{
                              display: 'inline-block',
                              padding: largeText ? '6px 14px' : '4px 12px',
                              borderRadius: 4,
                              fontSize: largeText ? 14 : 12,
                              fontWeight: 600,
                              color: getStatusColor(order.status),
                              backgroundColor: `${getStatusColor(order.status)}15`,
                            }}
                          >
                            {getStatusLabel(order.status)}
                          </span>
                        </div>

                        {/* Card Body - Amount Info */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 12 }}>
                          <div>
                            <div className="amount-label" style={{ fontSize: largeText ? 14 : 12, color: 'var(--muted)', marginBottom: 2 }}>{t('myOrders.table.amount')}</div>
                            <div className="amount-value" style={{ fontSize: largeText ? 22 : 18, fontWeight: 700, color: isInactive ? 'var(--faint)' : 'var(--ink)' }}>₩ {formatNumber(order.depositAmount)}</div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className="amount-label" style={{ fontSize: largeText ? 14 : 12, color: 'var(--muted)', marginBottom: 2 }}>{t('step1.calculatedAmount')}</div>
                            <div className="amount-value" style={{ fontSize: largeText ? 22 : 18, fontWeight: 700, color: isInactive ? 'var(--faint)' : 'var(--accent)' }}>$ {formatUSD(order.calculatedAmount)}</div>
                          </div>
                        </div>

                        {/* Remaining time for pending orders */}
                        {order.status === 'pending' && (
                          <div style={{
                            marginBottom: 12,
                            padding: largeText ? '10px 14px' : '8px 12px',
                            backgroundColor: calculateRemainingTime(order.createdAt).isExpired ? 'var(--danger-bg)' : 'var(--field)',
                            borderRadius: 8,
                            border: `1px solid ${calculateRemainingTime(order.createdAt).isExpired ? 'var(--danger-line)' : 'var(--line)'}`
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: largeText ? 14 : 12, color: 'var(--muted)' }}>{t('status.remainingTime')}</span>
                              <span className="remaining-time" style={{
                                fontSize: largeText ? 16 : 14,
                                fontWeight: 600,
                                color: calculateRemainingTime(order.createdAt).isExpired ? 'var(--danger)' : 'var(--muted)'
                              }}>
                                {formatRemainingTime(order.createdAt)}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Assigned Bank Account for pending orders */}
                        {order.status === 'pending' && order.assignedBankAccount && (
                          <div style={{
                            marginBottom: 12,
                            padding: largeText ? '14px' : '12px',
                            backgroundColor: 'var(--primary-soft)',
                            borderRadius: 8,
                            border: '1px solid var(--primary-line)'
                          }}>
                            <div style={{ fontSize: largeText ? 14 : 12, color: 'var(--primary)', fontWeight: 600, marginBottom: 8 }}>
                              {t('myOrders.depositAccount')}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: largeText ? 6 : 4 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span className="bank-info-label" style={{ fontSize: largeText ? 14 : 12, color: 'var(--muted)' }}>{t('step3.accountBank')}</span>
                                <span className="bank-info-value" style={{ fontSize: largeText ? 15 : 13, color: 'var(--ink)', fontWeight: 500 }}>{order.assignedBankAccount.bankName}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span className="bank-info-label" style={{ fontSize: largeText ? 14 : 12, color: 'var(--muted)' }}>{t('step3.accountNumber')}</span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <span className="bank-account-number" style={{ fontSize: largeText ? 20 : 16, color: 'var(--ink)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{order.assignedBankAccount.accountNumber}</span>
                                  <button
                                    onClick={() => handleCopyMyOrderAccount(order.orderNo, order.assignedBankAccount!.accountNumber)}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      padding: '4px 8px',
                                      border: 'none',
                                      borderRadius: 4,
                                      backgroundColor: copiedMyOrderAccount === order.orderNo ? 'var(--success-bg)' : 'var(--surface)',
                                      color: copiedMyOrderAccount === order.orderNo ? 'var(--success)' : 'var(--ink-2)',
                                      cursor: 'pointer',
                                      fontSize: largeText ? 13 : 11,
                                      fontWeight: 500,
                                      transition: 'all 0.2s'
                                    }}
                                    title={t('step3.copyAccount')}
                                  >
                                    {copiedMyOrderAccount === order.orderNo ? (
                                      <>
                                        <Check size={largeText ? 14 : 12} />
                                        <span>{t('step3.copied')}</span>
                                      </>
                                    ) : (
                                      <Copy size={largeText ? 14 : 12} />
                                    )}
                                  </button>
                                </div>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span className="bank-info-label" style={{ fontSize: largeText ? 14 : 12, color: 'var(--muted)' }}>{t('step3.accountHolder')}</span>
                                <span className="bank-info-value" style={{ fontSize: largeText ? 15 : 13, color: 'var(--ink)', fontWeight: 500 }}>{order.assignedBankAccount.accountHolder}</span>
                              </div>
                              {/* 받는분 표기 지정 번호 — 약관 동의가 필요한 신청에만 표시 */}
                              {memoCodeFor(order.depositAmount) && (
                                <RecipientMemoBox code={memoCodeFor(order.depositAmount)!} largeText={largeText} style={{ marginTop: 6 }} />
                              )}
                            </div>
                          </div>
                        )}

                        {/* Card Footer - Date */}
                        <div style={{ borderTop: '1px solid var(--field)', paddingTop: largeText ? 12 : 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span className="date-label" style={{ fontSize: largeText ? 14 : 12, color: 'var(--faint)' }}>{t('myOrders.table.date')}</span>
                            <span className="date-value" style={{ fontSize: largeText ? 15 : 13, color: 'var(--muted)' }}>
                              {new Date(order.createdAt).toLocaleDateString()} {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>

                  {/* Pagination */}
                  {myOrdersTotalPages > 1 && (
                    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, marginTop: 24 }}>
                      <button
                        onClick={() => handlePageChange(myOrdersPage - 1)}
                        disabled={myOrdersPage <= 1}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 4,
                          padding: '8px 12px', border: '1px solid var(--line-strong)', borderRadius: 6,
                          backgroundColor: myOrdersPage <= 1 ? 'var(--field)' : 'white',
                          color: myOrdersPage <= 1 ? 'var(--faint)' : 'var(--ink-2)',
                          cursor: myOrdersPage <= 1 ? 'not-allowed' : 'pointer'
                        }}
                      >
                        <ChevronLeft size={16} />
                        {t('myOrders.pagination.prev')}
                      </button>
                      <span style={{ fontSize: 14, color: 'var(--muted)' }}>
                        {t('myOrders.pagination.page', { current: String(myOrdersPage), total: String(myOrdersTotalPages) })}
                      </span>
                      <button
                        onClick={() => handlePageChange(myOrdersPage + 1)}
                        disabled={myOrdersPage >= myOrdersTotalPages}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 4,
                          padding: '8px 12px', border: '1px solid var(--line-strong)', borderRadius: 6,
                          backgroundColor: myOrdersPage >= myOrdersTotalPages ? 'var(--field)' : 'white',
                          color: myOrdersPage >= myOrdersTotalPages ? 'var(--faint)' : 'var(--ink-2)',
                          cursor: myOrdersPage >= myOrdersTotalPages ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {t('myOrders.pagination.next')}
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  )}

                  {/* Total Count */}
                  <div style={{ textAlign: 'center', marginTop: 16, fontSize: 13, color: 'var(--muted)' }}>
                    {t('myOrders.totalCount', { count: String(myOrdersTotal) })}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Deposit Flow - Stepper */}
      {mode === 'deposit' && (
        <>
      {/* Step 1: Enter Deposit Information — 왼쪽 입력 카드들, 오른쪽 금액 요약 + 다음 단계 */}
      {step === 1 && (
        <div className="flow-grid">
        <div className="flow-main">
          {/* Bank Information Section */}
          <div className="card form-section">
            <h3 className="section-title">{t('step1.bankSection')}</h3>

            <div className="field-row">
            {/* Depositor Name */}
            <div className="form-field">
              <label className="form-label">{t('step1.depositorName')}</label>
              <input
                type="text"
                value={depositorName}
                onChange={(e) => setDepositorName(e.target.value)}
                placeholder={t('step1.depositorNamePlaceholder')}
                maxLength={20}
              />
              <p className="form-hint">{t('step1.depositorNameHint')}</p>
            </div>

            {/* Bank Name */}
            <div className="form-field">
              <label className="form-label">{t('step1.bankName')}</label>
              <input
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder={t('step1.bankNamePlaceholder')}
                maxLength={20}
              />
            </div>
            </div>

            {/* Account Number */}
            <div className="form-field">
              <label className="form-label">{t('step1.accountNumber')}</label>
              <input
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder={t('step1.accountNumberPlaceholder')}
                maxLength={30}
              />
            </div>
          </div>

          {/* Deposit Amount — 신규 입력 방식(만원/원 단위)에서는 입금 금액과 환산 금액을 세로로 배치 */}
          <div className="card form-section">
              <div className="form-field">
                <label className="form-label" htmlFor="deposit-amount">{t('step1.depositAmount')} (KRW)</label>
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
              <div className="amount-warnings amount-notice-html" style={{ marginTop: 12 }}>
                <TermsHtmlContent html={amountSettings.amountNoticeHtml} fontSize={largeText ? 16 : 14} />
              </div>
            ) : (
            <div className="amount-warnings" style={{ marginTop: 12, fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
              {/* 한도 안내 줄: legacy 는 기존 문구 그대로, 신규 모드는 "입금 한도 사용" ON 일 때만 표시 */}
              {(amountSettings.amountInputMode === 'legacy' || amountSettings.depositLimitEnabled) && (
                <p style={{ marginBottom: 8, fontSize: 16, fontWeight: 700, color: 'var(--danger)' }}>• {amountSettings.amountInputMode === 'legacy' ? t('step1.depositLimitLegacy') : t('step1.depositLimit', { amount: formatNumber(amountSettings.depositMaxAmount) })}</p>
              )}
              <p style={{ marginBottom: 8, fontSize: 16, fontWeight: 700, color: 'var(--danger)' }}>• {t('step1.amountWarning1')}</p>
              <p style={{ marginBottom: 4 }}>• {t('step1.amountWarning2')}</p>
              <p>• {t('step2.processingTime')}</p>
            </div>
            )}
          </div>

        </div>

        {/* 금액 요약 + 다음 단계 (넓은 화면: 오른쪽에 따라 내려옴) */}
        <aside className="flow-aside">
          <div className="summary-card">
            <div className="summary-card-row">
              <span>{t('step1.depositAmount')}</span>
              <strong>₩ {formatNumber(depositKrw)}</strong>
            </div>
            <div className="summary-card-row is-total">
              <span>{t('step1.estimatedAmount')}</span>
              <strong className="usd">$ {calculatedAmount > 0 ? formatUSD(calculatedAmount) : '0.00'}</strong>
            </div>
            <button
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

      {/* Step 2: Confirm Deposit Information — 왼쪽 확인 정보·약관, 오른쪽 금액 요약 + 신청하기 */}
      {step === 2 && (
        <>
        <div className="flow-grid">
        <div className="flow-main">
          <div className="card">
            <h3 className="section-title">{t('step2.title')}</h3>
            <dl className="info-grid">
              <div className="info-item">
                <dt>{t('step1.customerName')}</dt>
                <dd>{customerName}</dd>
              </div>
              <div className="info-item">
                <dt>{t('step1.email')}</dt>
                <dd>{email}</dd>
              </div>
              <div className="info-item">
                <dt>{t('step1.depositorName')}</dt>
                <dd>{depositorName}</dd>
              </div>
              <div className="info-item">
                <dt>{t('step1.bankName')}</dt>
                <dd>{bankName}</dd>
              </div>
              <div className="info-item info-item--wide">
                <dt>{t('step1.accountNumber')}</dt>
                <dd>{accountNumber}</dd>
              </div>
            </dl>
          </div>

          {/* Terms Agreement Box - inline 모드에서만 표시 (popup 모드는 신청하기 클릭 시 팝업) */}
          {terms.length > 0 && termsDisplayMode !== 'popup' && (
            <div className="terms-wrap">
              {renderTermsBox(300)}
            </div>
          )}
        </div>

        <aside className="flow-aside">
          <div className="summary-card">
            <div className="summary-card-row">
              <span>{t('step1.depositAmount')}</span>
              <strong>₩ {formatNumber(depositKrw)}</strong>
            </div>
            <div className="summary-card-row is-total">
              <span>{t('step1.calculatedAmount')}</span>
              <strong className="usd">$ {formatUSD(actualCalculatedAmount)}</strong>
            </div>
            <button
              className="btn btn-primary btn-full"
              onClick={handleSubmitClick}
              disabled={
                isSubmitting ||
                (termsDisplayMode !== 'popup' && terms.length > 0 && !areAllRequiredTermsAgreed())
              }
            >
              {isSubmitting ? t('step2.processing') : t('step2.submitButton')}
            </button>
            <button className="btn btn-outline btn-full" onClick={() => setStep(1)}>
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

      {/* Step 3: Request Complete — 위 완료 띠(주문번호), 왼쪽 입금하실 계좌, 오른쪽 신청 내역 */}
      {step === 3 && (
        <>
          <section className="done-banner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="done-art" src="/images/done.png" alt="" width={480} height={468} />
            <div className="done-text">
              <h2 className="complete-title">{t('step3.title')}</h2>
              <p className="complete-subtitle">{t('step3.subtitle')}</p>
            </div>
            <div className="done-order">
              <span className="done-order-label">{t('step3.orderNo')}</span>
              <div className="done-order-row">
                <span className="done-order-no">{orderNo}</span>
                <button className="copy-btn" onClick={handleCopyOrderNo} title={t('step3.copyOrderNo')}>
                  {copied ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Copy size={14} />}
                  {copied && <span style={{ color: 'var(--success)' }}>{t('step3.copied')}</span>}
                </button>
              </div>
              <p className="done-order-hint">{t('step3.orderNoHint')}</p>
            </div>
          </section>

          <div className="done-grid">
            <div className="done-main">
              {/* NSDC Deposit Account Info - Separate Block */}
              {nsdcAccount && (
                <div className="deposit-panel">
                  <div className="deposit-panel-title">
                    <GraphicIcon name="bank" size={24} />
                    <span>{t('step3.depositInfoTitle')}</span>
                  </div>

                  <div className="deposit-panel-row">
                    <span className="deposit-panel-label">{t('step3.accountBank')}</span>
                    <span className="deposit-panel-value">{nsdcAccount.bankName}</span>
                  </div>

                  <div className="deposit-panel-number">
                    <div>
                      <span className="deposit-panel-label" style={{ display: 'block', marginBottom: 4 }}>{t('step3.accountNumber')}</span>
                      <strong style={{ fontSize: largeText ? 30 : undefined }}>{nsdcAccount.accountNumber}</strong>
                    </div>
                    <button type="button" className="copy-btn" onClick={handleCopyAccount} title={t('step3.copyAccount')}>
                      {copiedAccount ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedAccount ? t('step3.copied') : t('step3.copyAccount')}</span>
                    </button>
                  </div>

                  <div className="deposit-panel-row">
                    <span className="deposit-panel-label">{t('step3.accountHolder')}</span>
                    <span className="deposit-panel-value">{nsdcAccount.accountHolder}</span>
                  </div>

                  {/* 입금해야 할 금액 (신청한 원화 금액) */}
                  <div className="deposit-panel-row">
                    <span className="deposit-panel-label">{t('step1.depositAmount')}</span>
                    <strong className="deposit-panel-amount">₩ {formatNumber(depositKrw)}</strong>
                  </div>

                  {/* 받는분 표기 지정 번호 — 약관 동의가 필요한 신청에만 표시 (은행 앱 받는분 표기 칸에 입력) */}
                  {memoCodeFor(depositKrw) && (
                    <RecipientMemoBox code={memoCodeFor(depositKrw)!} largeText={largeText} />
                  )}
                </div>
              )}

              {/* Danal PG redirect button (shown when account auto-assignment is OFF) */}
              {!nsdcAccount && danalRedirectUrl && (
                <button
                  className="btn btn-primary btn-full"
                  onClick={() => { window.location.href = danalRedirectUrl; }}
                  style={{ height: 52, fontSize: largeText ? 18 : 16, fontWeight: 700 }}
                >
                  {t('step3.danalButton')}
                </button>
              )}

              {/* Combined Notice Block */}
              <div className="notice-box">
                <p>• {t('step3.paymentWarning')}</p>
                <p>• {t('step3.approvalInfo')}</p>
                <p>• {t('step3.consentNotice')}</p>
              </div>

              {/* Action Buttons */}
              <div className="done-actions">
                <button className="btn btn-primary" onClick={handleNewOrder}>
                  {t('step3.newRequestButton')}
                </button>
                <button className="btn btn-outline" onClick={handleBackToLanding}>
                  {t('step3.homeButton')}
                </button>
              </div>
            </div>

            {/* Request Details */}
            <aside className="card done-aside">
              <div className="summary-list">
                {/* Real-time Status Display */}
                <div className="summary-item">
                  <span className="summary-label">{t('status.status')}</span>
                  <span
                    className="status-badge"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      fontSize: largeText ? 14 : 12,
                      fontWeight: 600,
                      color: getStatusColor(currentOrderStatus || 'pending'),
                      backgroundColor: `${getStatusColor(currentOrderStatus || 'pending')}15`,
                    }}
                  >
                    {currentOrderStatus === 'pending' && (
                      <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#e8a300', animation: 'pulse 2s infinite' }} />
                    )}
                    {getStatusLabel(currentOrderStatus || 'pending')}
                  </span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('step1.customerName')}</span>
                  <span className="summary-value">{customerName}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('step1.email')}</span>
                  <span className="summary-value">{email}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('step1.depositorName')}</span>
                  <span className="summary-value">{depositorName}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('step1.bankName')}</span>
                  <span className="summary-value">{bankName}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('step1.accountNumber')}</span>
                  <span className="summary-value">{accountNumber}</span>
                </div>

                <div className="summary-item">
                  <span className="summary-label">{t('step1.calculatedAmount')}</span>
                  <span className="summary-value highlight">$ {formatUSD(actualCalculatedAmount)}</span>
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
        </>
      )}

      </main>

      {/* Footer */}
      <footer className="site-footer">
        <div className="site-footer-inner">
          <div className="footer-text">
            <p className="footer-service">
              <LogoMark size={20} className="footer-mark" />
              <span>{t('footer.service')}</span>
            </p>
            <p>{t('footer.contact')}</p>
          </div>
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
