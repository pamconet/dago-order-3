import type { CSSProperties, ReactNode } from "react";

/**
 * OTC Banking v2 전용 아이콘 (직접 그림).
 *
 * 1) 선 아이콘 (Check, Copy, Search …): 버튼 안 작은 기능 아이콘. viewBox 24, 둥근 선, 글자색(currentColor).
 *    예전에 쓰던 lucide-react 와 같은 사용법(size, strokeWidth, className, style)이라 import 경로만 바꾸면 된다.
 * 2) 그림 아이콘 (GraphicIcon): 로고, 첫 화면, 진행 순서, 완료, 입금 계좌, 빈 목록에 쓰는 면 채움 듀오톤 그림.
 *    viewBox 32. 파랑 단계는 globals.css 의 --gi-1 ~ --gi-5, 파란 바탕 위에서는 부모에 .on-brand 를 붙이면 흰 계열로 바뀐다.
 */

type LineIconProps = {
  size?: number | string;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
};

function lineIcon(name: string, children: ReactNode) {
  function Icon({ size = 24, strokeWidth = 1.9, className, style }: LineIconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        className={className}
        style={style}
      >
        {children}
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}

/* ── 선 아이콘 ───────────────────────────── */

export const Check = lineIcon("Check", <path d="M5 12.6 9.6 17 19 7.4" />);

// 겹친 두 장
export const Copy = lineIcon(
  "Copy",
  <>
    <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.6" />
    <path d="M15.5 8.5V6.6A2.6 2.6 0 0 0 12.9 4H6.6A2.6 2.6 0 0 0 4 6.6v6.3a2.6 2.6 0 0 0 2.6 2.6h1.9" />
  </>,
);

export const Search = lineIcon(
  "Search",
  <>
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="m15.6 15.6 4.4 4.4" />
  </>,
);

export const ArrowLeft = lineIcon("ArrowLeft", <path d="M19.5 12H5M10.8 6 5 12l5.8 6" />);
export const ArrowRight = lineIcon("ArrowRight", <path d="M4.5 12H19M13.2 6l5.8 6-5.8 6" />);
export const ChevronLeft = lineIcon("ChevronLeft", <path d="M14.5 6 8.5 12l6 6" />);
export const ChevronRight = lineIcon("ChevronRight", <path d="m9.5 6 6 6-6 6" />);
export const ChevronDown = lineIcon("ChevronDown", <path d="m6 9.5 6 6 6-6" />);
export const ChevronUp = lineIcon("ChevronUp", <path d="m6 14.5 6-6 6 6" />);

// 큰 글씨 켜기/끄기: 돋보기 + 더하기 / 빼기
export const ZoomIn = lineIcon(
  "ZoomIn",
  <>
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="m15.6 15.6 4.4 4.4M10.8 8.1v5.4M8.1 10.8h5.4" />
  </>,
);
export const ZoomOut = lineIcon(
  "ZoomOut",
  <>
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="m15.6 15.6 4.4 4.4M8.1 10.8h5.4" />
  </>,
);

export const User = lineIcon(
  "User",
  <>
    <circle cx="12" cy="8.4" r="3.9" />
    <path d="M4.6 20a7.4 7.4 0 0 1 14.8 0" />
  </>,
);

export const Mail = lineIcon(
  "Mail",
  <>
    <rect x="3" y="5.5" width="18" height="13" rx="2.6" />
    <path d="m4.2 7.6 7.8 5.6 7.8-5.6" />
  </>,
);

export const CreditCard = lineIcon(
  "CreditCard",
  <>
    <rect x="3" y="5.5" width="18" height="13" rx="2.6" />
    <path d="M3 9.8h18M6.8 14.8h3.4" />
  </>,
);

// 은행: 지붕 + 기둥 넷 + 받침
export const Landmark = lineIcon(
  "Landmark",
  <>
    <path d="M3.5 9.2 12 4.5l8.5 4.7M4.2 9.6h15.6" />
    <path d="M6.6 12.4v5.2M10.2 12.4v5.2M13.8 12.4v5.2M17.4 12.4v5.2M3.5 20.3h17" />
  </>,
);

export const Building2 = lineIcon(
  "Building2",
  <>
    <path d="M4.5 20.5V5.2c0-.9.7-1.7 1.7-1.7h6.6c.9 0 1.7.8 1.7 1.7v15.3" />
    <path d="M14.5 9.5h3.8c.9 0 1.7.8 1.7 1.7v9.3M3 20.5h18M7.8 7.6h3.4M7.8 11.2h3.4M7.8 14.8h3.4" />
  </>,
);

export const DollarSign = lineIcon(
  "DollarSign",
  <path d="M12 3.5v17M16.2 7.6c-.8-1.3-2.4-2.1-4.2-2.1-2.3 0-4.1 1.3-4.1 3.1 0 1.9 1.9 2.6 4.1 3.2 2.3.6 4.2 1.4 4.2 3.4 0 1.8-1.9 3.1-4.2 3.1-1.9 0-3.5-.9-4.3-2.3" />,
);

export const AlertCircle = lineIcon(
  "AlertCircle",
  <>
    <circle cx="12" cy="12" r="8.6" />
    <path d="M12 7.6v5.2M12 16.3v.1" />
  </>,
);

/* ── 그림 아이콘 (면 채움 듀오톤) ───────────────────── */

const G1 = "var(--gi-1)"; // 진한 파랑
const G2 = "var(--gi-2)";
const G3 = "var(--gi-3)";
const G4 = "var(--gi-4)";
const G5 = "var(--gi-5)"; // 가장 연한 파랑
const Y = "var(--gi-accent)"; // 노랑 포인트
const N = "#111a2e";
const W = "#ffffff";

const stroke = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;

const GRAPHICS = {
  // 은행 건물 (로고, 첫 화면, 입금하실 계좌)
  bank: (
    <>
      <path d="M16 2.8 3.2 9.4v2.8h25.6V9.4L16 2.8Z" fill={G2} />
      <circle cx="16" cy="8.4" r="1.7" fill={G5} />
      <rect x="5.6" y="13.6" width="3.2" height="9.4" rx="1.2" fill={G3} />
      <rect x="11.2" y="13.6" width="3.2" height="9.4" rx="1.2" fill={G3} />
      <rect x="17.6" y="13.6" width="3.2" height="9.4" rx="1.2" fill={G3} />
      <rect x="23.2" y="13.6" width="3.2" height="9.4" rx="1.2" fill={G3} />
      <rect x="3.2" y="23.6" width="25.6" height="3" rx="1.5" fill={G1} />
      <rect x="1.8" y="27.4" width="28.4" height="2.2" rx="1.1" fill={G4} />
    </>
  ),
  // 입금 신청: 지폐 + 노란 내려받기 표시
  deposit: (
    <>
      <rect x="2.6" y="6.4" width="22.4" height="14.6" rx="2.6" fill={G2} />
      <rect x="2.6" y="6.4" width="22.4" height="14.6" rx="2.6" fill="none" stroke={G4} strokeWidth="1.2" />
      <circle cx="13.8" cy="13.7" r="3.6" fill={G4} />
      <rect x="5.8" y="9.4" width="3.4" height="2" rx="1" fill={G4} />
      <rect x="18.4" y="16" width="3.4" height="2" rx="1" fill={G4} />
      <circle cx="24.2" cy="23.2" r="6.6" fill={Y} />
      <path d="M24.2 19.8v6.4M21.4 23.6l2.8 2.8 2.8-2.8" stroke={N} strokeWidth="1.8" {...stroke} />
    </>
  ),
  // 신청 조회: 영수증 + 돋보기
  lookup: (
    <>
      <path d="M5 4.6A2.6 2.6 0 0 1 7.6 2h12.8A2.6 2.6 0 0 1 23 4.6v22.2l-2.7-1.7-2.7 1.7-2.6-1.7-2.7 1.7-2.6-1.7-2.7 1.7L5 25.1V4.6Z" fill={G5} />
      <rect x="8.6" y="7" width="10.4" height="2.2" rx="1.1" fill={G2} />
      <rect x="8.6" y="11.6" width="7" height="2" rx="1" fill={G3} />
      <rect x="8.6" y="15.6" width="5" height="2" rx="1" fill={G3} />
      <circle cx="21.2" cy="20.2" r="6.2" fill={G1} />
      <circle cx="21.2" cy="20.2" r="3.4" fill={W} />
      <path d="m25.6 24.6 3.4 3.4" stroke={G1} strokeWidth="2.8" {...stroke} />
    </>
  ),
  // 진행 1: 정보 입력 (서류판 + 연필)
  form: (
    <>
      <rect x="4.4" y="4.8" width="18.4" height="23.6" rx="3" fill={G4} />
      <rect x="9.4" y="2.6" width="8.4" height="4.6" rx="1.6" fill={G2} />
      <rect x="8.2" y="11.4" width="11" height="2.1" rx="1.05" fill={W} />
      <rect x="8.2" y="16" width="7.4" height="2.1" rx="1.05" fill={W} />
      <rect x="8.2" y="20.6" width="5" height="2.1" rx="1.05" fill={W} />
      <path d="M27.8 13.2a2.1 2.1 0 0 1 0 3L19.2 24.8l-4.1 1.1 1.1-4.1 8.6-8.6a2.1 2.1 0 0 1 3 0Z" fill={Y} />
      <path d="m16.2 21.8-1.1 4.1 4.1-1.1-3-3Z" fill={N} />
    </>
  ),
  // 진행 2: 확인 (서류 + 체크 배지)
  confirm: (
    <>
      <rect x="3.6" y="2.8" width="19.2" height="24.4" rx="3" fill={G5} />
      <rect x="7.6" y="7.6" width="11.2" height="2.2" rx="1.1" fill={G2} />
      <rect x="7.6" y="12.2" width="8" height="2" rx="1" fill={G3} />
      <rect x="7.6" y="16.4" width="5.6" height="2" rx="1" fill={G3} />
      <circle cx="23" cy="22.4" r="7" fill={G1} />
      <path d="m19.8 22.4 2.3 2.3 4.2-4.5" stroke={W} strokeWidth="2.2" {...stroke} />
    </>
  ),
  // 진행 3: 입금하실 계좌 (통장 + 원화 동전)
  account: (
    <>
      <rect x="3" y="4.6" width="20.4" height="23.4" rx="2.6" fill={G2} />
      <rect x="3" y="4.6" width="4.6" height="23.4" rx="2.3" fill={G1} />
      <rect x="10.6" y="9.6" width="9" height="2.1" rx="1.05" fill={G4} />
      <rect x="10.6" y="14" width="6" height="2.1" rx="1.05" fill={G4} />
      <circle cx="23.8" cy="22.6" r="6.8" fill={Y} />
      <path d="m20.6 20 1.5 5.2 1.7-4 1.7 4 1.5-5.2M20.3 22.3h7" stroke={N} strokeWidth="1.4" {...stroke} />
    </>
  ),
  // 완료
  success: (
    <>
      <circle cx="16" cy="16" r="13.4" fill={G5} />
      <circle cx="16" cy="16" r="9.6" fill={G1} />
      <path d="m11.7 16.2 3 3 5.7-6" stroke={W} strokeWidth="2.5" {...stroke} />
    </>
  ),
  // 빈 목록: 받침 위 서류
  empty: (
    <>
      <rect x="8" y="3" width="16" height="15.6" rx="2.2" fill={G5} />
      <rect x="11" y="7" width="10" height="2" rx="1" fill={G3} />
      <rect x="11" y="11" width="7" height="2" rx="1" fill={G3} />
      <path d="M3 16.4h7.6a5.4 5.4 0 0 0 10.8 0H29V25a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-8.6Z" fill={G2} />
    </>
  ),
  // 안내
  info: (
    <>
      <circle cx="16" cy="16" r="12.6" fill={G5} />
      <circle cx="16" cy="11.2" r="1.7" fill={G1} />
      <rect x="14.6" y="14.2" width="2.8" height="8.4" rx="1.4" fill={G1} />
    </>
  ),
} as const;

export type GraphicIconName = keyof typeof GRAPHICS;

export function GraphicIcon({
  name,
  size = 32,
  className,
  style,
}: {
  name: GraphicIconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className ? `gi ${className}` : "gi"}
      style={style}
    >
      {GRAPHICS[name]}
    </svg>
  );
}
