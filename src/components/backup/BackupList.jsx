import { RefreshCw, RotateCcw, CheckCircle2, AlertTriangle, Loader2, Archive } from "lucide-react";
import { Button } from "@/components/ui/button";

function formatJST(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  } catch {
    return iso;
  }
}

export default function BackupList({ backups, loading, onRefresh, onRestore }) {
  return (
    <div className="rounded-2xl border border-border bg-card shadow-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Archive className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-bold text-foreground">バックアップ一覧</h3>
          {backups.length > 0 && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {backups.length}件
            </span>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={onRefresh}
          disabled={loading}
          className="min-h-[44px] min-w-[44px]"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </div>

      {loading && backups.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : backups.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          バックアップがまだありません
        </div>
      ) : (
        <div className="divide-y divide-border">
          {backups.map((b) => {
            const ok = b.status === "success";
            return (
              <div
                key={b.id}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/30"
              >
                <div className="shrink-0">
                  {ok ? (
                    <CheckCircle2 className="h-5 w-5 text-green-600" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-amber-600" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {formatJST(b.created_date)}
                    </span>
                    {b.is_auto ? (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        自動
                      </span>
                    ) : (
                      <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] text-accent-foreground">
                        手動
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {b.record_count?.toLocaleString() || "—"}件のレコード
                    {b.file_count ? `・${b.file_count.toLocaleString()}ファイル` : ""}
                    {b.size_mb ? `・${b.size_mb.toFixed(1)}MB` : ""}
                  </div>
                  {b.error_message && (
                    <div className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                      {b.error_message}
                    </div>
                  )}
                </div>
                <div className="shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onRestore(b)}
                    disabled={!ok}
                    className="min-h-[44px]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    復元
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}