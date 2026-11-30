"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { CustomerTrackPoint } from "@/lib/gps/visibility";

/**
 * 客户轨迹地图（13.4）：Leaflet + OpenStreetMap，节点用“点”，行程用“线”，黑白灰。
 * 只接收已经过 toCustomerTrack() 过滤的点（不含电量、贴片编号）。
 * 用 next/dynamic({ ssr:false }) 引入，避免地图库进入首屏包。
 */
export default function TrackMap({ points }: { points: CustomerTrackPoint[] }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let map: import("leaflet").Map | undefined;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !el.current || points.length === 0) return;
      map = L.map(el.current, { attributionControl: true, zoomControl: true });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 12,
        attribution: "© OpenStreetMap",
        className: "grayscale",
      }).addTo(map);
      const latlngs = points.map((p) => [p.lat, p.lng] as [number, number]);
      L.polyline(latlngs, { color: "#0A0A0A", weight: 2 }).addTo(map);
      points.forEach((p, i) =>
        L.circleMarker([p.lat, p.lng], {
          radius: i === points.length - 1 ? 6 : 3,
          color: "#0A0A0A",
          fillColor: i === points.length - 1 ? "#0A0A0A" : "#FFFFFF",
          fillOpacity: 1,
          weight: 1,
        }).addTo(map!),
      );
      map.fitBounds(L.latLngBounds(latlngs), { padding: [24, 24], maxZoom: 12 });
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [points]);
  return <div ref={el} className="h-72 w-full border border-gray-100 tablet:h-96" />;
}
