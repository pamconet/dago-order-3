import type { CSSProperties, ReactNode } from "react";

/**
 * OTC Banking v2 전용 선 아이콘 (직접 그림). viewBox 24, 둥근 선, 글자색(currentColor).
 * 예전에 쓰던 lucide-react 와 같은 사용법(size, strokeWidth, className, style)이라 import 경로만 바꾸면 된다.
 * 뜻이 있는 곳(펼치기, 돌아가기, 줄 전체가 버튼인 메뉴)에만 쓰고 장식으로 넣지 않는다.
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
