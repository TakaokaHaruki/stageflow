import { useState } from "react";
import { FileText, MoreVertical } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import PdfExportMenu from "@/components/PdfExportMenu";

/**
 * イベント詳細ヘッダーのPDF出力ショートカット。
 * デスクトップはラベル付きボタン、モバイルは「…」メニュー内の項目として配置。
 * 既存のPdfExportMenu（認可・出力フロー）をそのまま開く。
 */
export default function EventPdfShortcut({ eventId, event }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* デスクトップ: ラベル付きボタン */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden h-7 shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:flex"
        title="PDF出力"
        aria-label="PDF出力"
      >
        <FileText className="h-3.5 w-3.5 text-primary" />
        PDF出力
      </button>

      {/* モバイル: 「…」メニュー */}
      <div className="sm:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="その他"
              aria-label="その他の操作"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => setOpen(true)} className="gap-2">
              <FileText className="h-4 w-4 text-primary" />
              PDF出力
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {open && (
        <PdfExportMenu eventId={eventId} event={event} onClose={() => setOpen(false)} />
      )}
    </>
  );
}