import { createClientFromRequest } from "npm:@base44/sdk@0.8.54";
import { deleteObject } from "../../shared/r2Client.ts";

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    // 1年前の日時
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    const { items } = await base44.asServiceRole.entities.BackupArchive.filter(
      { created_date: { $lt: oneYearAgo.toISOString() } },
      { limit: 100 }
    );

    let deleted = 0;
    for (const backup of items) {
      if (backup.r2_key) {
        try {
          await deleteObject(backup.r2_key);
        } catch (e) {
          // R2削除失敗は続行
        }
      }
      try {
        await base44.asServiceRole.entities.BackupArchive.delete(backup.id);
        deleted++;
      } catch (e) {
        // レコード削除失敗は続行
      }
    }

    return Response.json({ success: true, deleted_count: deleted });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}