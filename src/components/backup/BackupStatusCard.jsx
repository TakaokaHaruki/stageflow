import { RefreshCw, CheckCircle2, AlertTriangle, Clock, HardDrive, Loader2 } from "lucide-react";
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

export default function BackupStatusCard({ latest, creating, loading, onCreate }) {
  const status = latest?.status || "none";
  const isSuccess = status === "success";

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 shrink-0 text-primary" />
            <h3 className="text-sm font-bold text-foreground">バックアップ状況</h3>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            保存先: Cloudflare R2（暗号化）・1日1回自動実行・保存期間1年
          </p>
        </div>
        <Button
          size="sm"
          onClick={onCreate}
          disabled={creating || loading}
          className="min-h-[44px] shrink-0"
        >
          {creating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              バックアップ中
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4" />
              手動バックアップ
            </>
          )}
        </Button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-2">
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            最終実行
          </div>
          <div className="mt-0.5 text-sm font-semibold text-foreground">
            {loading ? "…" : formatJST(latest?.created_date)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-2">
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            {isSuccess ? (
              <CheckCircle2 className="h-3 w-3 text-green-600" />
            ) : (
              <AlertTriangle className="h-3 w-3 text-amber-600" />
            )}
            状態
          </div>
          <div className="mt-0.5 text-sm font-semibold text-foreground">
            {loading ? "…" : isSuccess ? "成功" : latest ? "失敗" : "未実行"}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-2">
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <HardDrive className="h-3 w-3" />
            レコード数
          </div>
          <div className="mt-0.5 text-sm font-semibold text-foreground">
            {loading ? "…" : (latest?.record_count?.toLocaleString() || "—")}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-2">
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <HardDrive className="h-3 w-3" />
            ファイル数
          </div>
          <div className="mt-0.5 text-sm font-semibold text-foreground">
            {loading ? "…" : (latest?.file_count?.toLocaleString() || "—")}
          </div>
        </div>
      </div>

      {latest?.error_message && (
        <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="mr-1 inline h-3 w-3" />
          {latest.error_message}
        </div>
      )}
    </div>
  );
}