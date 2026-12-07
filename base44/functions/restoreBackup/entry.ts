import { createClientFromRequest } from "npm:@base44/sdk@0.8.54";
import {
  RESTORE_SKIP_ENTITIES,
  EVENT_SCOPED_ENTITIES,
  replaceFileUris,
  base64ToUint8Array,
  formatJST,
} from "../../shared/backupEntities.ts";
import { getObject } from "../../shared/r2Client.ts";
import { decryptData } from "../../shared/backupCrypto.ts";

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const { backup_id, scope, event_id, mode } = body;
    if (!backup_id) return Response.json({ error: "backup_id is required" }, { status: 400 });
    if (scope !== "full" && scope !== "event")
      return Response.json({ error: "scope must be 'full' or 'event'" }, { status: 400 });
    if (scope === "event" && !event_id)
      return Response.json({ error: "event_id is required for event scope" }, { status: 400 });
    if (mode !== "replace" && mode !== "merge")
      return Response.json({ error: "mode must be 'replace' or 'merge'" }, { status: 400 });

    // バックアップレコードを取得
    const backup = await base44.asServiceRole.entities.BackupArchive.get(backup_id).catch((e) =>
      e.status === 404 ? null : Promise.reject(e)
    );
    if (!backup) return Response.json({ error: "Backup not found" }, { status: 404 });
    if (backup.status !== "success")
      return Response.json({ error: "Backup is not in success state" }, { status: 400 });

    // R2からダウンロード → 復号
    const encrypted = await getObject(backup.r2_key);
    const json = await decryptData(encrypted);
    const data = JSON.parse(json);

    // ファイル復元: 古いfile_uri → 新しいfile_uriのマッピング
    const fileMapping = {};
    const allFileUris = Object.keys(data.files || {});

    // イベントスコープの場合は、そのイベントのレコードから参照されているファイルのみ復元
    let urisToRestore = allFileUris;
    if (scope === "event") {
      const eventFileUris = new Set();
      for (const [name, records] of Object.entries(data.entities || {})) {
        if (!EVENT_SCOPED_ENTITIES.has(name)) continue;
        for (const record of records) {
          if (record.event_id !== event_id) continue;
          const collected = new Set();
          collectFileUrisFromObj(record, collected);
          for (const uri of collected) {
            if (data.files[uri]) eventFileUris.add(uri);
          }
        }
      }
      urisToRestore = [...eventFileUris];
    }

    // ファイルを再アップロード（6件ずつ並列）
    for (let i = 0; i < urisToRestore.length; i += 6) {
      const batch = urisToRestore.slice(i, i + 6);
      const results = await Promise.allSettled(
        batch.map(async (oldUri) => {
          const fileInfo = data.files[oldUri];
          if (!fileInfo) return null;
          const bytes = base64ToUint8Array(fileInfo.content_base64);
          const file = new File([bytes], "restored", { type: fileInfo.content_type || "application/octet-stream" });
          const { file_uri: newUri } = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });
          return { oldUri, newUri };
        })
      );
      for (const r of results) {
        if (r.status === "fulfilled" && r.value) {
          fileMapping[r.value.oldUri] = r.value.newUri;
        }
      }
    }

    // レコード復元
    const restoredCounts = {};
    for (const [entityName, records] of Object.entries(data.entities || {})) {
      if (RESTORE_SKIP_ENTITIES.includes(entityName)) continue;
      if (!base44.asServiceRole.entities[entityName]) continue;

      let recordsToRestore = records;
      if (scope === "event") {
        if (!EVENT_SCOPED_ENTITIES.has(entityName)) continue;
        recordsToRestore = records.filter((r) => r.event_id === event_id);
      }
      if (!recordsToRestore || recordsToRestore.length === 0) continue;

      // ファイルURIを置換
      recordsToRestore = recordsToRestore.map((r) => replaceFileUris(r, fileMapping));

      // 組み込みフィールドを除外（IDは新規発番させる）
      recordsToRestore = recordsToRestore.map((r) => {
        const { id, created_date, updated_date, created_by_id, ...rest } = r;
        return rest;
      });

      // replace モード: 既存データを削除
      if (mode === "replace") {
        try {
          if (scope === "full") {
            await base44.asServiceRole.entities[entityName].deleteMany({});
          } else {
            await base44.asServiceRole.entities[entityName].deleteMany({ event_id });
          }
        } catch (e) {
          // 削除失敗は続行
        }
      }

      // レコード作成（500件ずつバッチ）
      let created = 0;
      for (let i = 0; i < recordsToRestore.length; i += 500) {
        const batch = recordsToRestore.slice(i, i + 500);
        try {
          await base44.asServiceRole.entities[entityName].bulkCreate(batch);
          created += batch.length;
        } catch (e) {
          // バッチ作成失敗は記録して続行
        }
      }
      restoredCounts[entityName] = created;
    }

    // 復元記録を更新
    await base44.asServiceRole.entities.BackupArchive.update(backup_id, {
      restored_at_jst: formatJST(),
      restored_by: user.full_name || user.email || "admin",
    });

    return Response.json({ success: true, restored_counts: restoredCounts });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}

function collectFileUrisFromObj(obj, set) {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    for (const item of obj) collectFileUrisFromObj(item, set);
    return;
  }
  for (const val of Object.values(obj)) {
    if (typeof val === "string" && val.includes("/") && !val.startsWith("http")) {
      set.add(val);
    } else if (typeof val === "object" && val !== null) {
      collectFileUrisFromObj(val, set);
    }
  }
}