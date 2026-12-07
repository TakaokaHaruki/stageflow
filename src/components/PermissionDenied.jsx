/**
 * 権限不足画面の共通コンポーネント。
 * ManagementSettings / AccessInsights / AdminSettingsPage で
 * 同一パターンが重複していたため共通化。
 */
import { ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";

export default function PermissionDenied({ message = "閲覧する権限がありません" }) {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 text-center">
      <div>
        <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
        <h1 className="text-base font-bold">{message}</h1>
        <button className="mt-4 text-sm text-primary underline" onClick={() => navigate("/home")}>ホームへ戻る</button>
      </div>
    </div>
  );
}