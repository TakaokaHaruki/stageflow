import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { loadEventById } from "@/lib/eventLoader";
import { usePositionMapPins } from "@/hooks/usePositionMapPins";

function svgDataUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg || "")}`;
}

/**
 * PDF出力メニューで必要な各種データ（ミーティング用紙リスト・配置マップ素材・ポジション）を一括取得するフック。
 * event は親から渡されることを想定。マップ画像はSVGの場合data URI化して返す。
 */
export function usePdfExportData(eventId, event) {
  // ミーティング用紙一覧
  const { data: sheets = [], isLoading: sheetsLoading } = useQuery({
    queryKey: ["meeting_sheets_pdf", eventId],
    queryFn: async () => {
      const res = await base44.entities.MeetingSheet.filter(
        { event_id: eventId },
        { sort: "-updated_date", limit: 100 }
      );
      return res.items || [];
    },
    enabled: !!eventId,
  });

  // 会場・客席配置図
  const venueName = (event?.venue || "").trim();
  const { data: venue = null, isLoading: venuesLoading } = useQuery({
    queryKey: ["venue-by-name", venueName],
    queryFn: async () => {
      if (!venueName) return null;
      const page = await base44.entities.Venue.filter({ name: venueName }, { limit: 1 });
      return page.items[0] || null;
    },
    enabled: !!venueName,
  });
  const venueId = venue?.id || "";
  const { data: seatingMap = null } = useQuery({
    queryKey: ["seating-map-by-venue", venueId],
    queryFn: async () => {
      if (!venueId) return null;
      const page = await base44.entities.SeatingMap.filter({ venue_id: venueId }, { limit: 100 });
      return page.items.find((m) => m.svg_url) || null;
    },
    enabled: !!venueId,
  });

  // ポジション一覧（配置マップPDFのスタッフ重ね描画用）
  const { data: rawPositions = [], isLoading: positionsLoading } = useQuery({
    queryKey: ["positions", eventId],
    queryFn: async () => {
      const res = await base44.functions.invoke("getPositionList", { eventId });
      return res?.data?.positions ?? [];
    },
    enabled: !!eventId,
  });

  // スタッフ一覧（貸出管理表PDF用）
  const { data: staff = [] } = useQuery({
    queryKey: ["staff", eventId],
    queryFn: async () => {
      const res = await base44.functions.invoke("getStaffList", { eventId });
      return res?.data?.staff ?? [];
    },
    enabled: !!eventId,
  });

  const { pins = [], isLoading: pinsLoading } = usePositionMapPins(venueId);

  const mapImageSource = useMemo(() => {
    if (seatingMap?.svg_url) return { type: "svg", url: seatingMap.svg_url };
    if (event?.map_image_url) return { type: "image", url: event.map_image_url };
    return null;
  }, [seatingMap, event]);

  // 客席配置図PDF用：会場に登録された客席配置図のみ（イベント地図画像は含めない）
  const seatingMapSource = useMemo(() => {
    if (seatingMap?.svg_url) return { type: "svg", url: seatingMap.svg_url };
    return null;
  }, [seatingMap]);

  const [mapSrc, setMapSrc] = useState("");
  useEffect(() => {
    let cancelled = false;
    setMapSrc("");
    if (!mapImageSource) return;
    if (mapImageSource.type === "image") {
      setMapSrc(mapImageSource.url);
      return;
    }
    fetch(mapImageSource.url)
      .then((r) => r.text())
      .then((text) => {
        if (!cancelled) setMapSrc(svgDataUri(text));
      })
      .catch(() => {
        if (!cancelled) setMapSrc(mapImageSource.url);
      });
    return () => { cancelled = true; };
  }, [mapImageSource]);

  const [seatingMapSrc, setSeatingMapSrc] = useState("");
  useEffect(() => {
    let cancelled = false;
    setSeatingMapSrc("");
    if (!seatingMapSource) return;
    if (seatingMapSource.type === "image") {
      setSeatingMapSrc(seatingMapSource.url);
      return;
    }
    fetch(seatingMapSource.url)
      .then((r) => r.text())
      .then((text) => {
        if (!cancelled) setSeatingMapSrc(svgDataUri(text));
      })
      .catch(() => {
        if (!cancelled) setSeatingMapSrc(seatingMapSource.url);
      });
    return () => { cancelled = true; };
  }, [seatingMapSource]);

  // 配置マップPDFのピン描画に必要なデータが揃ったかどうか。
  // positions と pins がともに未取得だとピンが「出たり消えたり」するため、
  // 両方の読み込みが完了するまで生成を保留する。
  const mapDataReady =
    Boolean(mapSrc) &&
    !venuesLoading &&
    !positionsLoading &&
    (!venueId || !pinsLoading);

  return {
    sheets,
    sheetsLoading,
    positions: rawPositions,
    staff,
    pins,
    mapSrc,
    hasMap: Boolean(mapSrc),
    seatingMapSrc,
    hasSeatingMap: Boolean(seatingMapSrc),
    venueName: venue?.name || event?.venue || "",
    mapDataReady,
  };
}