"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  User,
  Mail,
  DollarSign,
  Check,
  ChevronRight,
  ChevronLeft,
  Building2,
  AlertCircle,
  Landmark,
  CreditCard
} from "@/components/icons";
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

export default function OrderPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const token = params.token as string;
  const { t } = useLanguage();

  // Step management
  const [step, setStep] = useState(1);

  // Form data (data received from CRM)
  const [customerName, setCustomerName] = useState("");
  const [email, setEmail] = useState("");

  // User input (depositAmount = 입력 원문: 조직 설정에 따라 만원 단위 또는 원 단위 숫자 문자열)
  const [depositAmount, setDepositAmount] = useState("");
  // 조직별 금액 입력 설정 (입력 방식 / 1회 상한 / 빠른 추가 버튼) — GET /order/amount-settings
  const [amountSettings, setAmountSettings] = useState<AmountInputSettings>(DEFAULT_AMOUNT_SETTINGS);
  // 원 단위 KRW — 환산 계산·서버 전송·요약 표시는 모두 이 값을 사용한다
  const depositKrw = toKrw(depositAmount, amountSettings.amountInputMode);
  const depositAmountError = validateKrw(depositKrw, amountSettings);
  const [depositorName, setDepositorName] = useState("");
  const [bankName, setBankName] = useState("");

  // Calculated values
  const [calculatedAmount, setCalculatedAmount] = useState(0);

  // Exchange rate data
  const [exchangeData, setExchangeData] = useState<ExchangeData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Order result
  const [orderNo, setOrderNo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Assigned bank account (account-assign ON) / Danal PG redirect (account-assign OFF)
  const [assignedBankAccount, setAssignedBankAccount] = useState<{
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  } | null>(null);
  const [danalRedirectUrl, setDanalRedirectUrl] = useState<string | null>(null);

  // Organization from token validation
  // totalpay-order로 들어오는 모든 Order 주문은 nsdc 조직 고정 (org 파라미터 불필요)
  const organization = "nsdc";

  // 조직별 금액 입력 설정 (입력 방식 / 1회 상한 / 빠른 추가 버튼)
  useEffect(() => {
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

    fetchAmountSettings();
  }, [organization]);

  // Read CRM data from URL parameters
  useEffect(() => {
    const name = searchParams.get("name") || searchParams.get("customerName") || "";
    const emailParam = searchParams.get("email") || "";

    setCustomerName(decodeURIComponent(name));
    setEmail(decodeURIComponent(emailParam));
    // organization은 nsdc로 고정 (org 파라미터 사용 안 함)
  }, [searchParams]);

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

      // Check if exchange rate has changed
      if (exchangeData && exchangeData.rate !== newExchangeData.rate) {
        // Refresh page on rate change (only on step 1)
        if (step === 1) {
          window.location.reload();
        }
      }

      setExchangeData(newExchangeData);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error.occurred'));
    } finally {
      setIsLoading(false);
    }
  }, [organization, exchangeData, step, t]);

  // Initial exchange rate load and periodic refresh
  useEffect(() => {
    fetchExchangeRate();

    // Check for exchange rate updates every 30 seconds
    const interval = setInterval(fetchExchangeRate, 30000);

    return () => clearInterval(interval);
  }, [fetchExchangeRate]);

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
    if (depositKrw <= 0 || depositAmountError || calculatedAmount <= 0) {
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
          token,
          customerName,
          email,
          depositorName,
          bankName,
          depositAmount: depositKrw,
          calculatedAmount,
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
      setAssignedBankAccount(result.assignedBankAccount || null);
      setDanalRedirectUrl(result.danalRedirectUrl || null);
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
    setCalculatedAmount(0);
    setOrderNo("");
    setAssignedBankAccount(null);
    setDanalRedirectUrl(null);
  };

  // Validation
  const isStep1Valid = customerName && email && depositorName && bankName && depositKrw > 0 && !depositAmountError && calculatedAmount > 0;

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
          <p className="text-gray-600">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <p className="text-red-600 mb-4">{error}</p>
          <Button onClick={() => window.location.reload()}>{t('common.tryAgain')}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <div className="order-container">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="flex items-center justify-center gap-2 mb-2">
            <Building2 className="w-8 h-8 text-primary" />
            <h1 className="text-2xl font-bold text-primary">{t('header.title')}</h1>
          </div>
          <p className="text-gray-500">{t('landing.depositDesc')}</p>
        </div>

        {/* Stepper */}
        <div className="flex items-center justify-center mb-10">
          {/* Step 1 */}
          <div className="flex flex-col items-center">
            <div className={`step-circle ${step >= 1 ? (step > 1 ? 'completed' : 'active') : 'inactive'}`}>
              {step > 1 ? <Check className="w-5 h-5" /> : "1"}
            </div>
            <span className="text-xs mt-2 text-gray-600 font-medium">{t('step.enterInfo')}</span>
          </div>

          {/* Line 1-2 */}
          <div className={`step-line ${step > 1 ? 'active' : 'inactive'}`}></div>

          {/* Step 2 */}
          <div className="flex flex-col items-center">
            <div className={`step-circle ${step >= 2 ? (step > 2 ? 'completed' : 'active') : 'inactive'}`}>
              {step > 2 ? <Check className="w-5 h-5" /> : "2"}
            </div>
            <span className="text-xs mt-2 text-gray-600 font-medium">{t('step.confirm')}</span>
          </div>

          {/* Line 2-3 */}
          <div className={`step-line ${step > 2 ? 'active' : 'inactive'}`}></div>

          {/* Step 3 */}
          <div className="flex flex-col items-center">
            <div className={`step-circle ${step >= 3 ? 'active' : 'inactive'}`}>
              {step >= 3 ? <Check className="w-5 h-5" /> : "3"}
            </div>
            <span className="text-xs mt-2 text-gray-600 font-medium">{t('step.complete')}</span>
          </div>
        </div>

        {/* Step 1: Enter Deposit Information */}
        {step === 1 && (
          <div className="form-card">
            <div className="flex items-center gap-2 mb-1">
              <CreditCard className="w-5 h-5 text-accent" />
              <h2 className="text-lg font-semibold">{t('step1.title')}</h2>
            </div>
            <p className="text-sm text-gray-500 mb-6">{t('step1.subtitle')}</p>

            {/* Customer Name */}
            <div className="field-group">
              <label className="field-label">
                <User className="w-4 h-4" />
                {t('step1.customerName')}
              </label>
              <Input
                value={customerName}
                readOnly
                disabled
                className="bg-gray-50"
              />
            </div>

            {/* Email */}
            <div className="field-group">
              <label className="field-label">
                <Mail className="w-4 h-4" />
                {t('step1.email')}
              </label>
              <Input
                type="email"
                value={email}
                readOnly
                disabled
                className="bg-gray-50"
              />
            </div>

            {/* Bank Information Section */}
            <div className="section-divider">
              <h3 className="section-title">
                <Landmark className="w-4 h-4" />
                {t('step1.bankSection')}
              </h3>

              {/* Depositor Name */}
              <div className="field-group">
                <label className="field-label">
                  <User className="w-4 h-4" />
                  {t('step1.depositorName')}
                </label>
                <Input
                  value={depositorName}
                  onChange={(e) => setDepositorName(e.target.value)}
                  placeholder={t('step1.depositorNamePlaceholder')}
                />
                <p className="field-hint">
                  {t('step1.depositorNameHint')}
                </p>
              </div>

              {/* Bank Name */}
              <div className="field-group">
                <label className="field-label">
                  <CreditCard className="w-4 h-4" />
                  {t('step1.bankName')}
                </label>
                <Input
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder={t('step1.bankNamePlaceholder')}
                />
              </div>
            </div>

            {/* Deposit Amount */}
            <div className="section-divider">
              <div className="amount-grid">
                <div className="field-group">
                  <label className="field-label">
                    <DollarSign className="w-4 h-4" />
                    {t('step1.depositAmount')}
                  </label>
                  {amountSettings.amountInputMode === 'legacy' ? (
                    /* 기존 방식 (어드민에서 만원/원 단위 방식으로 전환하기 전까지 그대로 유지) */
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₩</span>
                      <Input
                        type="number"
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        placeholder="0"
                        className="pl-8"
                        min="0"
                      />
                    </div>
                  ) : (
                    <DepositAmountInput
                      value={depositAmount}
                      onChange={setDepositAmount}
                      settings={amountSettings}
                    />
                  )}
                </div>

                <div className="field-group">
                  <label className="field-label">
                    <DollarSign className="w-4 h-4" />
                    {t('step1.calculatedAmount')}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                    <Input
                      type="text"
                      value={calculatedAmount > 0 ? formatUSD(calculatedAmount) : ""}
                      readOnly
                      disabled
                      placeholder="0.00"
                      className="pl-8 bg-gray-50"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Next Step Button */}
            <div className="button-full">
              <Button
                onClick={() => setStep(2)}
                disabled={!isStep1Valid}
                className="w-full h-12 text-base"
                size="lg"
              >
                {t('step1.nextButton')}
                <ChevronRight className="w-5 h-5 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Confirm Deposit Information */}
        {step === 2 && (
          <div className="form-card">
            <div className="flex items-center gap-2 mb-1">
              <Check className="w-5 h-5 text-accent" />
              <h2 className="text-lg font-semibold">{t('step2.title')}</h2>
            </div>
            <p className="text-sm text-gray-500 mb-6">{t('step2.subtitle')}</p>

            {/* Information Summary */}
            <div className="bg-gray-50 rounded-xl p-5 mb-6">
              <div className="summary-row">
                <span className="summary-label">
                  <User className="w-4 h-4" />
                  {t('step1.customerName')}
                </span>
                <span className="summary-value">{customerName}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">
                  <Mail className="w-4 h-4" />
                  {t('step1.email')}
                </span>
                <span className="summary-value">{email}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">
                  <User className="w-4 h-4" />
                  {t('step1.depositorName')}
                </span>
                <span className="summary-value">{depositorName}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">
                  <Landmark className="w-4 h-4" />
                  {t('step1.bankName')}
                </span>
                <span className="summary-value">{bankName}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">
                  <DollarSign className="w-4 h-4" />
                  {t('step1.depositAmount')}
                </span>
                <span className="summary-value">₩ {formatNumber(depositKrw)}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">
                  <DollarSign className="w-4 h-4" />
                  {t('step1.calculatedAmount')}
                </span>
                <span className="summary-value-highlight">$ {formatUSD(calculatedAmount)}</span>
              </div>
            </div>

            {/* Notice */}
            <div className="warning-box mb-6">
              <p>
                <strong>Notice:</strong> {t('step2.notice')}
              </p>
            </div>

            {/* Button Area */}
            <div className="button-group">
              <Button
                variant="outline"
                onClick={() => setStep(1)}
                className="h-12 text-base"
                size="lg"
              >
                <ChevronLeft className="w-5 h-5 mr-1" />
                {t('step2.prevButton')}
              </Button>

              <Button
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="h-12 text-base"
                size="lg"
              >
                {isSubmitting ? t('step2.processing') : t('step2.submitButton')}
                {!isSubmitting && <ChevronRight className="w-5 h-5 ml-1" />}
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Request Complete */}
        {step === 3 && (
          <div className="form-card text-center">
            {/* Complete Icon */}
            <div className="w-16 h-16 bg-accent rounded-full flex items-center justify-center mx-auto mb-5">
              <Check className="w-8 h-8 text-white" />
            </div>

            <h2 className="text-xl font-bold mb-2">{t('step3.title')}</h2>
            <p className="text-gray-500 mb-6">{t('step3.subtitle')}</p>

            {/* Request Details */}
            <div className="bg-gray-50 rounded-xl p-5 mb-6 text-left">
              <h3 className="font-semibold text-center mb-4">{t('step3.detailsTitle')}</h3>

              <div className="summary-row">
                <span className="summary-label">{t('step3.orderNo')}</span>
                <span className="font-bold text-primary">{orderNo}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">{t('step1.customerName')}</span>
                <span className="summary-value">{customerName}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">{t('step1.email')}</span>
                <span className="summary-value">{email}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">{t('step1.depositorName')}</span>
                <span className="summary-value">{depositorName}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">{t('step1.bankName')}</span>
                <span className="summary-value">{bankName}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">{t('step1.calculatedAmount')}</span>
                <span className="summary-value-highlight">$ {formatUSD(calculatedAmount)}</span>
              </div>
            </div>

            {/* Assigned deposit account (account-assign ON) */}
            {assignedBankAccount && (
              <div className="bg-gray-50 rounded-xl p-5 mb-6 text-left">
                <h3 className="font-semibold text-center mb-4">{t('step3.depositInfoTitle')}</h3>
                <div className="summary-row">
                  <span className="summary-label">{t('step3.accountBank')}</span>
                  <span className="summary-value">{assignedBankAccount.bankName}</span>
                </div>
                <div className="summary-row">
                  <span className="summary-label">{t('step3.accountNumber')}</span>
                  <span className="summary-value-highlight">{assignedBankAccount.accountNumber}</span>
                </div>
                <div className="summary-row">
                  <span className="summary-label">{t('step3.accountHolder')}</span>
                  <span className="summary-value">{assignedBankAccount.accountHolder}</span>
                </div>
              </div>
            )}

            {/* Danal PG redirect button (account-assign OFF) */}
            {!assignedBankAccount && danalRedirectUrl && (
              <Button
                onClick={() => { window.location.href = danalRedirectUrl; }}
                className="w-full h-12 text-base mb-6"
                size="lg"
              >
                {t('step3.danalButton')}
              </Button>
            )}

            {/* Notice */}
            <div className="info-box mb-6">
              <p style={{ marginBottom: 8 }}>• {t('step3.paymentWarning')}</p>
              <p style={{ marginBottom: 8 }}>• {t('step3.approvalInfo')}</p>
              <p>• {t('step3.consentNotice')}</p>
            </div>

            {/* New Deposit Request Button */}
            <Button
              variant="outline"
              onClick={handleNewOrder}
              className="w-full h-12 text-base"
              size="lg"
            >
              {t('step3.newRequestButton')}
            </Button>
          </div>
        )}

        {/* Footer */}
        <div className="text-center mt-10">
          {/* Language Selector */}
          <div className="mb-6">
            <LanguageSelector />
          </div>

          <div className="text-sm text-gray-400">
            <p>{t('footer.service')}</p>
            <p className="mt-1">{t('footer.contact')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
