import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { User, Shirt } from "lucide-react";
import { toast } from "sonner";

// 配置表PDFのヘッダーに印字するチーフ名・クローク名をイベントへ保存するインライン編集バー。
// 既存スタッフから選択できるほか、リストにない名前の自由入力も可能。
export default function AssignmentSheetMetaEditor({ eventId, event, canEdit, staffList: staffListProp }) {
  const [chiefName, setChiefName] = useState("");
  const [cloakName, setCloakName] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: fetchedStaff = [] } = useQuery({
    queryKey: ["staff", eventId],
    queryFn: async () => {
      const res = await base44.functions.invoke("getStaffList", { eventId });
      return res?.data?.staff ?? [];
    },
    enabled: !staffListProp,
  });

  const staffNames = useMemo(() => {
    const list = staffListProp || fetchedStaff;
    const names = list.map((s) => s.name).filter(Boolean);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, "ja"));
  }, [staffListProp, fetchedStaff]);

  useEffect(() => {
    setChiefName(event?.chief_name || "");
    setCloakName(event?.cloak_name || "");
  }, [event?.chief_name, event?.cloak_name]);

  if (!canEdit) return null;

  const save = async (field, value) => {
    if ((event?.[field] || "") === value) return;
    setSaving(true);
    try {
      await base44.entities.Event.update(eventId, { [field]: value });
    } catch (e) {
      toast.error("保存に失敗しました");
      setChiefName(event?.chief_name || "");
      setCloakName(event?.cloak_name || "");
    } finally {
      setSaving(false);
    }
  };

  const listId = `chief-cloak-staff-${eventId}`;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
      <datalist id={listId}>
        {staffNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div className="flex items-center gap-1">
        <User className="h-3 w-3 text-primary shrink-0" />
        <span className="font-semibold shrink-0">チーフ</span>
        <input
          type="text"
          list={listId}
          className="h-6 w-28 rounded border border-border bg-card px-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40 disabled:opacity-50"
          value={chiefName}
          onChange={(e) => setChiefName(e.target.value)}
          onBlur={() => save("chief_name", chiefName)}
          placeholder="チーフ名"
          disabled={saving}
        />
      </div>
      <div className="flex items-center gap-1">
        <Shirt className="h-3 w-3 text-primary shrink-0" />
        <span className="font-semibold shrink-0">クローク</span>
        <input
          type="text"
          list={listId}
          className="h-6 w-28 rounded border border-border bg-card px-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40 disabled:opacity-50"
          value={cloakName}
          onChange={(e) => setCloakName(e.target.value)}
          onBlur={() => save("cloak_name", cloakName)}
          placeholder="クローク名"
          disabled={saving}
        />
      </div>
      <span className="text-[9px] text-muted-foreground/70">自動保存</span>
    </div>
  );
}