import { useState, useEffect } from "react";
import { Users, Pencil } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { parseJst, ONLINE_WINDOW_MS, ACTIVE_WINDOW_MS } from "@/lib/presenceTime";

const SHOW_SELF_KEY = "editing_presence_show_self";

/**
 * 同時編集中の表示をヘッダーに集約したコンパクト版。
 * - トリガー: Usersアイコン＋在线人数（操作中はprimary強調）
 * - ポップオーバー: 編集者一覧＋「自分を表示」トグル
 */
export default function EditingPresenceHeader({ presences, currentUserId }) {
  const [, setTick] = useState(0);
  const [showSelf, setShowSelf] = useState(() => {
    try { return localStorage.getItem(SHOW_SELF_KEY) === "1"; } catch { return false; }
  });
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 5000);
    return () => clearInterval(t);
  }, []);

  if (!presences || presences.length === 0) return null;

  const now = Date.now();
  const toItem = (p) => {
    const lastHb = parseJst(p.last_heartbeat_at_jst);
    const lastAct = parseJst(p.last_active_at_jst);
    const online = p.is_active && lastHb && now - lastHb < ONLINE_WINDOW_MS;
    const editing = lastAct && now - lastAct < ACTIVE_WINDOW_MS;
    return { p, online, editing };
  };

  const others = presences
    .filter((p) => p.user_id && p.user_id !== currentUserId && p.role !== "admin")
    .map(toItem)
    .filter((it) => it.online);

  const selfItem = showSelf
    ? presences.filter((p) => p.user_id === currentUserId).map(toItem).find((it) => it.online)
    : null;

  if (others.length === 0 && !selfItem) return null;

  const anyoneEditing = others.some((it) => it.editing) || (selfItem?.editing ?? false);
  const total = others.length + (selfItem ? 1 : 0);

  const renderRow = (item, isSelf) => (
    <div
      key={item.p.user_id}
      className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium ${
        item.editing ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
      }`}
    >
      {item.editing && <Pencil className="w-3 h-3 shrink-0" />}
      <span className="truncate">{item.p.user_name}</span>
      {isSelf && <span className="opacity-70 shrink-0">（自分）</span>}
    </div>
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold transition-colors ${
            anyoneEditing
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted text-muted-foreground hover:bg-muted/70"
          }`}
          title="同時編集中のユーザー"
        >
          <Users className="w-3 h-3" />
          <span>{total}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-2.5">
        <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-primary">
          <Users className="w-3 h-3" />同時編集中
        </div>
        <div className="flex flex-col gap-1">
          {others.map((it) => renderRow(it, false))}
          {selfItem && renderRow(selfItem, true)}
        </div>
        <label className="flex items-center gap-1.5 w-fit cursor-pointer select-none mt-2 pt-1.5 border-t border-border">
          <Switch
            checked={showSelf}
            onCheckedChange={(v) => {
              setShowSelf(v);
              try { localStorage.setItem(SHOW_SELF_KEY, v ? "1" : "0"); } catch {}
            }}
            className="scale-[0.75] -mx-1.5"
          />
          <span className="text-[10px] text-muted-foreground">自分を表示</span>
        </label>
      </PopoverContent>
    </Popover>
  );
}