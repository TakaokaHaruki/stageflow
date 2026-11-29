import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { TIME_SLOTS } from "@/lib/constants";

const SLOT_ORDER = ["開場中", "開演中", "終演後"];

function normalizeSlot(slot) {
  return slot === "開場前" ? "開場中" : slot || "開場中";
}

// list/filter の戻り値が配列またはページ形式のどちらでも扱えるよう正規化する
function toArray(res) {
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (Array.isArray(res.items)) return res.items;
  return [];
}

/**
 * 直近10イベントから、スタッフ名ごと・時間帯ごとのポジション出現回数を集計する。
 * 戻り値: {
 *   tally: { [staffName]: { "開場中": { posName: count }, "開演中": {...}, "終演後": {...} } },
 *   recentEvents: Event[]
 * }
 */
export function useStaffTrends(eventId) {
  const { data = { tally: {}, recentEvents: [], positionsPerEvent: [] }, isLoading, isFetching } = useQuery({
    queryKey: ["staffTrends", eventId || null],
    queryFn: async () => {
      const eventsRes = await base44.entities.Event.list({ sort: "-date", limit: 200 });
      const events = toArray(eventsRes);
      // 現在のイベントを除外して過去履歴のみを対象にする
      const recentEvents = (eventId
        ? events.filter((e) => e.id !== eventId)
        : events
      ).slice(0, 10);

      if (recentEvents.length === 0) return { tally: {}, recentEvents: [], positionsPerEvent: [] };

      const positionsPerEvent = await Promise.all(
        recentEvents.map(async (e) => toArray(await base44.entities.Position.filter({ event_id: e.id })))
      );

      const tally = {};
      // 同一イベント内で同名ポジションが複数あっても1件として計上するため、
      // (スタッフ, 時間帯) ごとにイベント内のポジション名を重複排除してから集計する
      positionsPerEvent.forEach((eventPositions) => {
        const byStaffSlot = {}; // { staffName: { slot: Set<posName> } }
        eventPositions.forEach((pos) => {
          const slot = normalizeSlot(pos.time_slot);
          const names = pos.split_by_side
            ? [...new Set([...(pos.staff_names_kamite || []), ...(pos.staff_names_shimote || [])])]
            : (pos.staff_names || []);
          const posName = pos.name || pos.role || "";
          if (!posName) return;
          names.forEach((n) => {
            if (!n) return;
            if (!byStaffSlot[n]) byStaffSlot[n] = {};
            if (!byStaffSlot[n][slot]) byStaffSlot[n][slot] = new Set();
            byStaffSlot[n][slot].add(posName);
          });
        });
        Object.entries(byStaffSlot).forEach(([n, slots]) => {
          if (!tally[n]) tally[n] = {};
          Object.entries(slots).forEach(([slot, nameSet]) => {
            if (!tally[n][slot]) tally[n][slot] = {};
            nameSet.forEach((posName) => {
              tally[n][slot][posName] = (tally[n][slot][posName] || 0) + 1;
            });
          });
        });
      });

      return { tally, recentEvents, positionsPerEvent };
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  return useMemo(() => ({ ...data, isLoading, isFetching }), [data, isLoading, isFetching]);
}

export { SLOT_ORDER };