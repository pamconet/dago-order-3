/**
 * OTC Banking 서비스 마크 (거래소 이름·로고와 무관).
 * 두 화살표 + 가운데 점을 평면 도형으로 그린 SVG. 선은 글자색(currentColor), 점은 노랑.
 * 파비콘 app/icon.png 은 같은 도형을 남색 사각형 위에 그린 그림 (모양을 바꾸면 같이 다시 만들 것).
 */
export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3.5 10.5A8.7 8.7 0 0 1 19 7.2" />
      <path d="M20.2 2.6v5.6h-5.6" />
      <path d="M20.5 13.5A8.7 8.7 0 0 1 5 16.8" />
      <path d="M3.8 21.4v-5.6h5.6" />
      <circle cx="12" cy="12" r="2.6" fill="#f2b632" stroke="none" />
    </svg>
  );
}
