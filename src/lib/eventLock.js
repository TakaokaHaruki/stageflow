// チーフ権限向けの開催日経過ロック。
// イベント開催日から1日経過した場合、チーフは閲覧のみ（管理設定は除く）。
// isEventLocked は従来互換のため常に false（管理者専用モードは Event.admin_only で制御）。

export const LOCK_TOOLTIP_TEXT = "このイベントは編集できません";

export function isEventLocked() {
  return false;
}

// JST基準で「本日」を YYYY-MM-DD で取得
function todayJstDate() {
  const now = new Date();
  const jst = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Tokyo" }));
  const y = jst.getFullYear();
  const m = String(jst.getMonth() + 1).padStart(2, "0");
  const d = String(jst.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// 開催日から1日以上経過しているか（JST基準・日付単位）
// event.date は "YYYY-MM-DD"。開催翌日以降に true を返す。
export function isPastEventLocked(event) {
  if (!event?.date) return false;
  const today = todayJstDate();
  // 開催日の翌日以降でロック
  return today > event.date;
}