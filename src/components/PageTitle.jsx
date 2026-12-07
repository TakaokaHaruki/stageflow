/**
 * 全画面共通のページタイトル行。
 * SectionHeader（セクション見出し・h2）と同じレイアウト規則を踏襲しつつ、
 * ページ最上位の h1 として使用する。
 *
 * - icon: 左側に表示する lucide アイコン（primary 色）
 * - title: ページ名（truncation 対応）
 * - description: タイトル右側の短い補足（任意）
 * - subtitle: タイトル下の説明文（任意）
 * - actions: 右側の操作ボタン群（任意・モバイルでは下に折り返し）
 *
 * タイトル行・操作行ともに min-h-9 + pt-1 を確保し、
 * 全ページで上部余白を統一する（デザイン規則 b2c3bf）。
 */
export default function PageTitle({ icon: Icon, title, subtitle, description, actions }) {
  return (
    <div className="flex min-h-9 flex-col gap-1.5 pt-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
      <div className="min-w-0 flex-1">
        <h1 className="flex min-h-9 items-start gap-2 pt-1 text-[15px] font-bold leading-tight tracking-tight">
          {Icon && <Icon className="h-[18px] w-[18px] shrink-0 text-primary" />}
          <span className="truncate">{title}</span>
          {description && <span className="text-xs font-normal text-muted-foreground whitespace-nowrap">{description}</span>}
        </h1>
        {subtitle && <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{subtitle}</div>}
      </div>
      {actions && <div className="flex min-h-9 w-full flex-wrap items-start justify-start gap-1.5 pt-1 sm:w-auto sm:shrink-0 sm:justify-end sm:gap-2">{actions}</div>}
    </div>
  );
}