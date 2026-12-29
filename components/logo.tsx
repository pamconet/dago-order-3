/**
 * OTC Banking 로고 (거래소 이름·로고와 무관한 서비스 표시용).
 * 마크: public/images/logo.png — Codex CLI 이미지 생성으로 만든 입체 앱 아이콘
 * (남색 둥근 사각형 + 흰 두 화살표 + 노란 동전, 배경 투명). 파비콘 app/icon.png 도 같은 그림.
 * 그림이라 사이트 색 토큰을 따르지 않음: 색감을 바꾸면 이 두 파일도 다시 만들 것.
 */
import type { CSSProperties } from "react";

export function LogoMark({
  size = 32,
  className,
  style,
}: {
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/logo.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className={className ? `logo-mark ${className}` : "logo-mark"}
      style={style}
      draggable={false}
    />
  );
}

/** 서비스 이름을 첫 단어(굵게) + 나머지(포인트 색)로 나눠 보여 줌. 읽히는 글자는 그대로. */
export function LogoWord({ text }: { text: string }) {
  const i = text.indexOf(" ");
  if (i < 0) return <span className="logo-strong">{text}</span>;
  return (
    <>
      <span className="logo-strong">{text.slice(0, i)}</span>{" "}
      <span className="logo-light">{text.slice(i + 1)}</span>
    </>
  );
}
