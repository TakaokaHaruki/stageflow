import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { ListMusic, Plus, Trash2, Pencil, Check, X, Loader2 } from "lucide-react";
import SectionHeader from "@/components/SectionHeader";
import { ResponsiveSelect } from "@/components/ui/responsive-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUserRole } from "@/hooks/useUserRole";
import { toast } from "sonner";
import { LIVE_SYNC_INTERVAL } from "@/lib/liveSync";

export default function Setlist() {
  const queryClient = useQueryClient();
  const { canEdit } = useUserRole();
  const [selectedEventId, setSelectedEventId] = useState("");
  const [form, setForm] = useState({ track_label: "", song_name: "", notes: "" });
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ track_label: "", song_name: "", notes: "" });

  // イベント一覧取得
  const { data: events = [] } = useQuery({
    queryKey: ["events-for-setlist"],
    queryFn: async () => {
      const res = await base44.entities.Event.list({ sort: "-date" });
      return res?.items ?? res ?? [];
    },
  });

  const eventOptions = useMemo(
    () => events.map((e) => ({ value: e.id, label: `${e.name}${e.date ? ` (${e.date})` : ""}` })),
    [events]
  );

  // セトリ項目取得
  const { data: items = [], isLoading: itemsLoading } = useQuery({
    queryKey: ["setlist-items", selectedEventId],
    queryFn: async () => {
      if (!selectedEventId) return [];
      const res = await base44.entities.SetlistItem.filter(
        { event_id: selectedEventId },
        { sort: "order" }
      );
      return res?.items ?? res ?? [];
    },
    enabled: !!selectedEventId,
    refetchInterval: LIVE_SYNC_INTERVAL,
  });

  // 次のM番号を自動提案
  const nextLabel = useMemo(() => {
    const nums = items
      .map((it) => parseInt((it.track_label || "").replace(/^M/, ""), 10))
      .filter((n) => !isNaN(n));
    const max = nums.length > 0 ? Math.max(...nums) : 0;
    return `M${max + 1}`;
  }, [items]);

  const checkedCount = items.filter((it) => it.is_checked).length;

  // 追加
  const addMutation = useMutation({
    mutationFn: async (data) => {
      return await base44.entities.SetlistItem.create(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["setlist-items", selectedEventId] });
      setForm({ track_label: "", song_name: "", notes: "" });
      toast.success("追加しました");
    },
    onError: () => toast.error("追加に失敗しました"),
  });

  const handleAdd = () => {
    if (!selectedEventId) {
      toast.error("イベントを選択してください");
      return;
    }
    if (!form.song_name.trim()) {
      toast.error("曲名を入力してください");
      return;
    }
    addMutation.mutate({
      event_id: selectedEventId,
      track_label: form.track_label.trim() || nextLabel,
      song_name: form.song_name.trim(),
      notes: form.notes.trim(),
      is_checked: false,
      order: items.length,
    });
  };

  // チェック切り替え
  const toggleCheckMutation = useMutation({
    mutationFn: async ({ id, checked }) => {
      return await base44.entities.SetlistItem.update(id, { is_checked: checked });
    },
    onMutate: async ({ id, checked }) => {
      await queryClient.cancelQueries({ queryKey: ["setlist-items", selectedEventId] });
      const prev = queryClient.getQueryData(["setlist-items", selectedEventId]);
      queryClient.setQueryData(["setlist-items", selectedEventId], (old = []) =>
        old.map((it) => (it.id === id ? { ...it, is_checked: checked } : it))
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      queryClient.setQueryData(["setlist-items", selectedEventId], ctx?.prev);
    },
  });

  // 編集保存
  const updateMutation = useMutation({
    mutationFn: async ({ id, data }) => {
      return await base44.entities.SetlistItem.update(id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["setlist-items", selectedEventId] });
      setEditingId(null);
      toast.success("保存が完了しました");
    },
    onError: () => toast.error("保存に失敗しました"),
  });

  // 削除
  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      return await base44.entities.SetlistItem.delete(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["setlist-items", selectedEventId] });
      toast.success("削除しました");
    },
    onError: () => toast.error("削除に失敗しました"),
  });

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditForm({
      track_label: item.track_label || "",
      song_name: item.song_name || "",
      notes: item.notes || "",
    });
  };

  const saveEdit = () => {
    if (!editForm.song_name.trim()) {
      toast.error("曲名を入力してください");
      return;
    }
    updateMutation.mutate({
      id: editingId,
      data: {
        track_label: editForm.track_label.trim(),
        song_name: editForm.song_name.trim(),
        notes: editForm.notes.trim(),
      },
    });
  };

  return (
    <div className="p-3 sm:p-4 max-w-3xl mx-auto">
      <SectionHeader
        icon={ListMusic}
        title="セトリリスト"
        description="曲追い進行管理"
      />

      {/* イベント選択 */}
      <div className="mb-3">
        <label className="mb-1 block text-xs font-semibold text-muted-foreground">対象公演</label>
        <ResponsiveSelect
          value={selectedEventId}
          onValueChange={setSelectedEventId}
          placeholder="イベントを選択"
          options={eventOptions}
          label="対象公演"
        />
      </div>

      {selectedEventId && canEdit && (
        <>
          {/* 追加フォーム */}
          <div className="mb-3 rounded-xl border border-border bg-card p-3 shadow-card">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">新しい曲を追加</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="w-full sm:w-24">
                <label className="mb-0.5 block text-[10px] text-muted-foreground">曲番号</label>
                <Input
                  value={form.track_label}
                  onChange={(e) => setForm((f) => ({ ...f, track_label: e.target.value }))}
                  placeholder={nextLabel}
                  className="h-9 text-sm"
                  maxLength={10}
                />
              </div>
              <div className="flex-1">
                <label className="mb-0.5 block text-[10px] text-muted-foreground">曲名</label>
                <Input
                  value={form.song_name}
                  onChange={(e) => setForm((f) => ({ ...f, song_name: e.target.value }))}
                  placeholder="曲名を入力"
                  className="h-9 text-sm"
                  onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); }}
                />
              </div>
              <div className="flex-1">
                <label className="mb-0.5 block text-[10px] text-muted-foreground">備考</label>
                <Input
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="備考（任意）"
                  className="h-9 text-sm"
                  onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); }}
                />
              </div>
              <Button
                onClick={handleAdd}
                disabled={addMutation.isPending}
                className="h-9 shrink-0 gap-1 text-sm"
              >
                {addMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                追加
              </Button>
            </div>
          </div>
        </>
      )}

      {selectedEventId && (
        <>
          {/* 進行サマリー */}
          {items.length > 0 && (
            <div className="mb-2 flex items-center gap-2 text-xs">
              <span className="font-semibold text-foreground">進行状況</span>
              <span className="text-muted-foreground">{checkedCount} / {items.length} 曲完了</span>
              <div className="flex-1">
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${items.length > 0 ? (checkedCount / items.length) * 100 : 0}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* リスト */}
          {itemsLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-10 text-center">
              <ListMusic className="mx-auto mb-2 w-8 h-8 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">セトリ項目がありません</p>
              {canEdit && <p className="mt-1 text-xs text-muted-foreground">上のフォームから曲を追加してください</p>}
            </div>
          ) : (
            <div className="space-y-1">
              {items.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                    item.is_checked
                      ? "border-primary/30 bg-primary/5"
                      : "border-border bg-card"
                  }`}
                >
                  {/* チェック */}
                  <button
                    type="button"
                    onClick={() => canEdit && toggleCheckMutation.mutate({ id: item.id, checked: !item.is_checked })}
                    disabled={!canEdit}
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${
                      item.is_checked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:border-primary/50"
                    } ${!canEdit ? "cursor-default" : "cursor-pointer"}`}
                    aria-label={item.is_checked ? "未完了にする" : "完了にする"}
                  >
                    {item.is_checked && <Check className="w-4 h-4" />}
                  </button>

                  {editingId === item.id ? (
                    /* 編集モード */
                    <div className="flex-1 space-y-1.5">
                      <div className="flex gap-1.5">
                        <Input
                          value={editForm.track_label}
                          onChange={(e) => setEditForm((f) => ({ ...f, track_label: e.target.value }))}
                          placeholder="M1"
                          className="h-8 w-20 text-sm"
                          maxLength={10}
                        />
                        <Input
                          value={editForm.song_name}
                          onChange={(e) => setEditForm((f) => ({ ...f, song_name: e.target.value }))}
                          placeholder="曲名"
                          className="h-8 flex-1 text-sm"
                        />
                      </div>
                      <Input
                        value={editForm.notes}
                        onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                        placeholder="備考"
                        className="h-8 text-sm"
                      />
                      <div className="flex gap-1">
                        <Button size="sm" onClick={saveEdit} disabled={updateMutation.isPending} className="h-8 gap-1 text-xs">
                          {updateMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                          保存
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setEditingId(null)} className="h-8 gap-1 text-xs">
                          <X className="w-3 h-3" />キャンセル
                        </Button>
                      </div>
                    </div>
                  ) : (
                    /* 表示モード */
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold ${
                            item.is_checked
                              ? "bg-primary/15 text-primary"
                              : "bg-muted text-muted-foreground"
                          }`}>
                            {item.track_label || "－"}
                          </span>
                          <span className={`truncate text-sm font-medium ${
                            item.is_checked ? "text-muted-foreground line-through" : "text-foreground"
                          }`}>
                            {item.song_name}
                          </span>
                        </div>
                        {item.notes && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{item.notes}</p>
                        )}
                      </div>
                      {canEdit && (
                        <div className="flex shrink-0 gap-0.5">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                            aria-label="編集"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMutation.mutate(item.id)}
                            disabled={deleteMutation.isPending}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                            aria-label="削除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {!selectedEventId && (
        <div className="rounded-xl border border-dashed border-border py-10 text-center">
          <ListMusic className="mx-auto mb-2 w-8 h-8 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">対象公演を選択してください</p>
        </div>
      )}
    </div>
  );
}