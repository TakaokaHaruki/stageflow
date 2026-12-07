import { createClientFromRequest } from "npm:@base44/sdk@0.8.54";
import {
  BACKUP_ENTITY_NAMES,
  collectAllRecords,
  collectFileUris,
  arrayBufferToBase64,
  formatJST,
} from "../../shared/backupEntities.ts";
import { putObject } from "../../shared/r2Client.ts";
import { encryptData } from "../../shared/backupCrypto.ts";

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const isAuto = body.auto === true;

    // バックアップレコードを作成（実行中状態）
    const backupRecord = await base44.asServiceRole.entities.BackupArchive.create({
      status: "running",
      is_auto: isAuto,
      created_at_jst: formatJST(),
    });

    try {
      // 1. 全エンティティのレコードを収集
      const entityData = {};
      const entityCounts = {};
      let totalRecords = 0;

      for (const name of BACKUP_ENTITY_NAMES) {
        try {
          const records = await collectAllRecords(base44, name);
          // 組み込みフィールドは保持したまま（復元時にID再利用しないので不要だが参照用）
          entityData[name] = records;
          entityCounts[name] = records.length;
          totalRecords += records.length;
        } catch (e) {
          entityData[name] = [];
          entityCounts[name] = 0;
        }
      }

      // 2. ファイルURIを収集
      const fileUris = new Set();
      for (const [name, records] of Object.entries(entityData)) {
        for (const record of records) {
          collectFileUris(name, record, fileUris);
        }
      }

      // 3. ファイルをダウンロード（6件ずつ並列）
      const files = {};
      let fileCount = 0;
      const uriArray = [...fileUris];
      for (let i = 0; i < uriArray.length; i += 6) {
        const batch = uriArray.slice(i, i + 6);
        const results = await Promise.allSettled(
          batch.map(async (uri) => {
            const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
              file_uri: uri,
              expires_in: 300,
            });
            const res = await fetch(signed_url, { signal: AbortSignal.timeout(60000) });
            if (!res.ok) throw new Error(`download ${res.status}`);
            const buf = await res.arrayBuffer();
            if (buf.byteLength > 10 * 1024 * 1024) throw new Error("file too large (>10MB)");
            return { uri, buf, ct: res.headers.get("content-type") || "application/octet-stream" };
          })
        );
        for (const r of results) {
          if (r.status === "fulfilled") {
            files[r.value.uri] = {
              content_base64: arrayBufferToBase64(r.value.buf),
              content_type: r.value.ct,
            };
            fileCount++;
          }
        }
      }

      // 4. バックアップJSON構築
      const backupJson = JSON.stringify({
        version: 1,
        created_at: new Date().toISOString(),
        entity_counts: entityCounts,
        entities: entityData,
        files,
      });

      // 5. 暗号化
      const encrypted = await encryptData(backupJson);
      const sizeMB = encrypted.byteLength / (1024 * 1024);

      // 6. R2へアップロード
      const r2Key = `backups/${backupRecord.id}.enc`;
      await putObject(r2Key, encrypted, "application/octet-stream");

      // 7. バックアップレコードを成功で更新
      await base44.asServiceRole.entities.BackupArchive.update(backupRecord.id, {
        status: "success",
        r2_key: r2Key,
        record_count: totalRecords,
        file_count: fileCount,
        size_mb: Math.round(sizeMB * 100) / 100,
        entity_counts: entityCounts,
      });

      return Response.json({
        success: true,
        backup_id: backupRecord.id,
        record_count: totalRecords,
        file_count: fileCount,
        size_mb: Math.round(sizeMB * 100) / 100,
      });
    } catch (e) {
      await base44.asServiceRole.entities.BackupArchive.update(backupRecord.id, {
        status: "failed",
        error_message: (e.message || String(e)).slice(0, 500),
      });
      return Response.json({ success: false, error: e.message || String(e) }, { status: 500 });
    }
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}