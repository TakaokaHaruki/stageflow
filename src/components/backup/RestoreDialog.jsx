import { useState, useEffect } from "react";
import { RotateCcw, AlertTriangle, Loader2, Database, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";
import ModalShell from "@/components/ModalShell";

export default function RestoreDialog({ backup, onClose, onRestored }) {
  const [scope, setScope] = useState("full"); // full | event
  const [eventId, setEventId] = useState("");
  const [events, setEvents] = useState([]);
  const [mode, setMode] = useState("replace"); // replace | merge
  const [step, setStep] = useState("config"); // config | confirm | executing | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    // 復元対象イベント一覧を取得
    base44.functions.invoke("listBackups", { include_events: true })
      .then((res) => setEvents(res.data?.events || []))
      .catch(() => setEvents([]));
  }, []);

  const canExecute = scope === "full" || eventId;

  const handleExecute = async () => {
    setStep("executing");
    setError("");
    try {
      const res = await base44.functions.invoke("restoreBackup", {
        backup_id: backup.id,
        scope,
        event_id: eventId || null,
        mode,
      });
      setResult(res.data);
      setStep("done");
    } catch (e) {
      setError(e.response?.data?.error || e.message || "復元に失敗しました");
      setStep("error");
    }
  };

  const scopeLabel = scope === "full" ? "全データベース" : "イベント単位";
  const modeLabel = mode === "replace" ? "置き換え" : "統合";

  return (
    <ModalShell onClose={onClose} maxWidth="max-w-lg">
      <div className="mb-4 flex items-center gap-2">
        <RotateCcw className="h-4 w-4 text-primary" />
        <h2 className="text-base font-bold">バックアップから復元</h2>
      </div>
      <div className="space-y-4">
        {/* バックアップ情報 */}
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-2.5">
          <div className="text-xs text-muted-foreground">復元元バックアップ</div>
          <div className="mt-0.5 text-sm font-semibold text-foreground">
            {backup.created_at_jst || backup.created_date}
          </div>
          <div className="text-xs text-muted-foreground">
            {backup.record_count?.toLocaleString() || "—"}件のレコード
            {backup.file_count ? `・${backup.file_count.toLocaleString()}ファイル` : ""}
          </div>
        </div>

        {step === "config" && (
          <>
            {/* 復元範囲 */}
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-foreground">復元範囲</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setScope("full")}
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                    scope === "full"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-foreground hover:bg-muted/50"
                  }`}
                >
                  <Database className="h-4 w-4" />
                  全データベース
                </button>
                <button
                  onClick={() => setScope("event")}
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                    scope === "event"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-foreground hover:bg-muted/50"
                  }`}
                >
                  <CalendarDays className="h-4 w-4" />
                  イベント単位
                </button>
              </div>
            </div>

            {/* イベント選択 */}
            {scope === "event" && (
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-foreground">対象イベント</label>
                <select
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground"
                >
                  <option value="">イベントを選択</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}{ev.date ? ` (${ev.date})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 既存データの扱い */}
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-foreground">既存データの扱い</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setMode("replace")}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                    mode === "replace"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-foreground hover:bg-muted/50"
                  }`}
                >
                  置き換え
                  <div className="mt-0.5 text-xs font-normal text-muted-foreground">
                    選択範囲の既存データを削除して復元
                  </div>
                </button>
                <button
                  onClick={() => setMode("merge")}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                    mode === "merge"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-foreground hover:bg-muted/50"
                  }`}
                >
                  統合
                  <div className="mt-0.5 text-xs font-normal text-muted-foreground">
                    既存データに追加（重複IDは更新）
                  </div>
                </button>
              </div>
            </div>

            {mode === "replace" && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  「置き換え」を選択すると、{scopeLabel}の既存データがすべて削除されてバックアップ時点のデータで上書きされます。この操作は取り消せません。
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose} className="min-h-[44px]">
                キャンセル
              </Button>
              <Button
                onClick={() => setStep("confirm")}
                disabled={!canExecute}
                className="min-h-[44px]"
              >
                次へ
              </Button>
            </div>
          </>
        )}

        {step === "confirm" && (
          <>
            <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
              <div className="text-sm font-semibold text-foreground">復元内容の確認</div>
              <div className="space-y-1 text-sm text-muted-foreground">
                <div>復元範囲: <span className="font-medium text-foreground">{scopeLabel}</span></div>
                {scope === "event" && eventId && (
                  <div>対象イベント: <span className="font-medium text-foreground">
                    {events.find((e) => e.id === eventId)?.name || eventId}
                  </span></div>
                )}
                <div>既存データ: <span className="font-medium text-foreground">{modeLabel}</span></div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>この操作は取り消せません。内容を確認して実行してください。</span>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setStep("config")} className="min-h-[44px]">
                戻る
              </Button>
              <Button onClick={handleExecute} className="min-h-[44px]">
                <RotateCcw className="h-4 w-4" />
                復元を実行
              </Button>
            </div>
          </>
        )}

        {step === "executing" && (
          <div className="flex flex-col items-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <div className="mt-3 text-sm font-medium text-foreground">復元中...</div>
            <div className="mt-1 text-xs text-muted-foreground">データとファイルを復元しています</div>
          </div>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center py-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100 dark:bg-green-950/40">
              <svg className="h-6 w-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div className="mt-3 text-sm font-semibold text-foreground">復元が完了しました</div>
            {result?.restored_counts && (
              <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                {Object.entries(result.restored_counts).map(([k, v]) => (
                  <div key={k}>{k}: {v}件</div>
                ))}
              </div>
            )}
            <Button onClick={onRestored} className="mt-4 min-h-[44px]">
              閉じる
            </Button>
          </div>
        )}

        {step === "error" && (
          <div className="flex flex-col items-center py-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 dark:bg-red-950/40">
              <AlertTriangle className="h-6 w-6 text-red-600" />
            </div>
            <div className="mt-3 text-sm font-semibold text-foreground">復元エラー</div>
            <div className="mt-1 max-w-sm text-center text-xs text-muted-foreground">{error}</div>
            <Button variant="outline" onClick={() => setStep("config")} className="mt-4 min-h-[44px]">
              設定に戻る
            </Button>
          </div>
        )}
      </div>
    </ModalShell>
  );
}