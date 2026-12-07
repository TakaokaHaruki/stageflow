import { useState, useEffect, useCallback } from "react";
import { DatabaseBackup, RefreshCw, AlertTriangle, CheckCircle2, Clock, HardDrive, ShieldCheck } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUserRole } from "@/hooks/useUserRole";
import PageTitle from "@/components/PageTitle";
import PageContainer from "@/components/PageContainer";
import BackupStatusCard from "@/components/backup/BackupStatusCard";
import BackupList from "@/components/backup/BackupList";
import RestoreDialog from "@/components/backup/RestoreDialog";

export default function BackupManager() {
  const { isAdmin } = useUserRole();
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState(null);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke("listBackups", {});
      setBackups(res.data?.items || []);
    } catch (e) {
      setBackups([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBackups();
  }, [loadBackups]);

  const handleCreateBackup = async () => {
    setCreating(true);
    try {
      await base44.functions.invoke("createBackup", { auto: false });
    } catch (e) {
      // エラー記録はバックアップ一覧で確認可能
    } finally {
      setCreating(false);
      await loadBackups();
    }
  };

  const handleRestored = () => {
    setRestoreTarget(null);
    loadBackups();
  };

  const latest = backups[0];

  return (
    <PageContainer maxWidth="standard" className="pb-20 pt-2 sm:px-4">
      <PageTitle
        icon={DatabaseBackup}
        title="バックアップ管理"
        subtitle="本番環境の全データベースとアップロード済みファイルをCloudflare R2に暗号化して保存します。1日1回自動実行、保存期間1年。"
      />

      <div className="mt-3 space-y-3">
        <BackupStatusCard
          latest={latest}
          creating={creating}
          loading={loading}
          onCreate={handleCreateBackup}
        />

        <BackupList
          backups={backups}
          loading={loading}
          onRefresh={loadBackups}
          onRestore={(b) => setRestoreTarget(b)}
        />
      </div>

      {restoreTarget && (
        <RestoreDialog
          backup={restoreTarget}
          onClose={() => setRestoreTarget(null)}
          onRestored={handleRestored}
        />
      )}
    </PageContainer>
  );
}