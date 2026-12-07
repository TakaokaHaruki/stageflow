import { createClientFromRequest } from "npm:@base44/sdk@0.8.54";

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    const body = await req.json().catch(() => ({}));

    // バックアップ一覧（成功・失敗を含む、最新順・最大365件）
    const { items } = await base44.asServiceRole.entities.BackupArchive.filter(
      { status: { $in: ["success", "failed"] } },
      { sort: "-created_date", limit: 365 }
    );

    let events = [];
    if (body.include_events) {
      const { items: eventItems } = await base44.asServiceRole.entities.Event.filter(
        {},
        { sort: "-date", limit: 200 }
      );
      events = eventItems.map((e) => ({ id: e.id, name: e.name, date: e.date }));
    }

    return Response.json({ items, events });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}