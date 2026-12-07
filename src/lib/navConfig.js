import { Home, CalendarDays, Settings, ShieldCheck, UserCircle, BarChart3, Users, NotebookPen, DatabaseBackup } from "lucide-react";

/**
 * 新タブ構成の共通ナビ定義。
 * ホーム / イベント一覧 / 管理設定(admin,chief) / 管理者設定(admin) / アカウント / インフォメーション
 */
export function getNavItems({ isAdmin = false, canEdit = false } = {}) {
  return [
    { id: "home", label: "ホーム", short: "ホーム", icon: Home, path: "/home", description: "運営状況のサマリーと各機能への導線" },
    { id: "events", label: "イベント一覧", short: "イベント", icon: CalendarDays, path: "/events", description: "イベントの作成・管理と詳細設定" },
    { id: "event-records", label: "イベント記録", short: "記録", icon: NotebookPen, path: "/event-records", description: "イベントごとの写真とメモを振り返る" },
    ...(canEdit
      ? [
          { id: "management", label: "管理設定", short: "管理設定", icon: Settings, path: "/management", description: "ポジション・プリセット・会場・バックアップなどのアプリ共通設定" },
          { id: "staff-search", label: "スタッフ分析", short: "スタッフ", icon: Users, path: "/staff-search", description: "スタッフ名で全イベントを横断検索し配置傾向を分析" },
        ]
      : []),
    ...(isAdmin
      ? [
          { id: "admin-settings", label: "管理者設定", short: "管理者", icon: ShieldCheck, path: "/admin-settings", description: "ユーザー管理とポータル制限" },
          { id: "access-insights", label: "アクセス解析", short: "アクセス", icon: BarChart3, path: "/access-insights", description: "アクセス履歴と閲覧状況の分析" },
          { id: "backup", label: "バックアップ", short: "バックアップ", icon: DatabaseBackup, path: "/backup", description: "全データベースのバックアップと復元" },
        ]
      : []),
    { id: "account", label: "アカウント", short: "アカウント", icon: UserCircle, path: "/account", description: "表示名・テーマ・ポータルQRの確認" },
  ];
}