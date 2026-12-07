/**
 * 全画面共通のページラッパー。
 * 最大幅・水平パディング・上下余白を統一し、デザイン規則の
 * 「タイトル行と操作行の上部余白を合わせる」を満たす基盤を提供する。
 *
 * maxWidth:
 *  narrow   = max-w-2xl   (アカウント等の単桁画面)
 *  medium   = max-w-3xl   (コンサート一覧等)
 *  standard = max-w-4xl   (バックアップ管理等)
 *  default  = max-w-5xl   (ホーム・イベント一覧)
 *  large    = max-w-6xl   (広い一覧系)
 *  wide     = max-w-[1400px] (管理設定・アクセス解析等の3カラム前提)
 */
const MAX_WIDTHS = {
  narrow: "max-w-2xl",
  medium: "max-w-3xl",
  standard: "max-w-4xl",
  default: "max-w-5xl",
  large: "max-w-6xl",
  wide: "max-w-[1400px]",
};

export default function PageContainer({ children, maxWidth = "default", className = "" }) {
  const maxW = MAX_WIDTHS[maxWidth] || MAX_WIDTHS.default;
  return (
    <div className={`mx-auto ${maxW} px-2 py-3 sm:px-3 ${className}`}>
      {children}
    </div>
  );
}