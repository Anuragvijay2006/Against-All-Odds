"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type LType from "leaflet";
import type {
  MapClusterMarker,
  MapHeatmapPoint,
  MapInfraAsset,
  MapPinItem,
  RogWardDensity,
} from "@/lib/api";

interface InteractiveCivicMapProps {
  mode: "citizen" | "authority";
  wards: RogWardDensity[];
  pins: MapPinItem[];
  clusters?: MapClusterMarker[];
  heatmapPoints?: MapHeatmapPoint[];
  assets?: MapInfraAsset[];
  showHeatmap?: boolean;
  showClusters?: boolean;
  showAssets?: boolean;
  showExactPins?: boolean;
  droppedPin?: { lat: number; lng: number; label: string } | null;
  onPinSelect?: (pin: MapPinItem) => void;
  onMapClick?: (lat: number, lng: number) => void;
  heightClassName?: string;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colorForRisk(level: "red" | "orange" | "green"): string {
  if (level === "red") return "#e11d48";
  if (level === "orange") return "#d97706";
  return "#059669";
}

function colorForSeverity(severity: string): string {
  if (severity === "critical") return "#e11d48";
  if (severity === "high") return "#ea580c";
  if (severity === "moderate") return "#f59e0b";
  return "#0d9488";
}

export function InteractiveCivicMap({
  mode,
  wards,
  pins,
  clusters = [],
  heatmapPoints = [],
  assets = [],
  showHeatmap = true,
  showClusters = true,
  showAssets = true,
  showExactPins = true,
  droppedPin = null,
  onPinSelect,
  onMapClick,
  heightClassName = "h-[400px]",
}: InteractiveCivicMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LType.Map | null>(null);
  const layerGroupRef = useRef<LType.LayerGroup | null>(null);
  const onPinSelectRef = useRef(onPinSelect);
  const onMapClickRef = useRef(onMapClick);

  onPinSelectRef.current = onPinSelect;
  onMapClickRef.current = onMapClick;

  // Initialize Leaflet map once on client
  useEffect(() => {
    let mounted = true;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import("leaflet")).default;
      if (!mounted || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        center: [26.902, 75.805],
        zoom: 12,
        zoomControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;

      map.on("click", (ev: LType.LeafletMouseEvent) => {
        onMapClickRef.current?.(ev.latlng.lat, ev.latlng.lng);
      });
    }

    initMap();

    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
  }, []);

  // Sync layers whenever data or toggles update
  useEffect(() => {
    let cancelled = false;

    async function syncLayers() {
      if (!mapRef.current || !layerGroupRef.current) return;
      const L = (await import("leaflet")).default;
      if (cancelled || !mapRef.current || !layerGroupRef.current) return;

      const group = layerGroupRef.current;
      group.clearLayers();
      const boundsPoints: [number, number][] = [];

      // 1. Ward R/O/G Density Zones
      for (const w of wards) {
        const riskColor = colorForRisk(w.density_level);
        boundsPoints.push([w.center_lat, w.center_lng]);
        L.circle([w.center_lat, w.center_lng], {
          radius: 950,
          color: riskColor,
          weight: 1.5,
          dashArray: "5 4",
          fillColor: riskColor,
          fillOpacity: 0.08,
        })
          .bindPopup(
            `<div style="font-size:12px">
              <strong>${escapeHtml(w.ward_name)}</strong><br/>
              Density: <strong style="text-transform:uppercase;color:${riskColor}">${escapeHtml(
                w.density_level
              )} (${w.density_score}/100)</strong><br/>
              Active reports: ${w.active_complaints} • Crit/High: ${w.critical_high_count}
            </div>`
          )
          .addTo(group);
      }

      // 2. Authority Heatmap Layer
      if (mode === "authority" && showHeatmap) {
        for (const hp of heatmapPoints) {
          const heatColor = colorForRisk(hp.risk_level);
          // Layered concentric thermal halos
          L.circle([hp.lat, hp.lng], {
            radius: 260 * Math.max(0.45, hp.weight),
            stroke: false,
            fillColor: heatColor,
            fillOpacity: 0.24,
          }).addTo(group);
          L.circle([hp.lat, hp.lng], {
            radius: 120 * Math.max(0.45, hp.weight),
            stroke: false,
            fillColor: heatColor,
            fillOpacity: 0.38,
          }).addTo(group);
        }
      }

      // 3. Pins (Citizen ~120m privacy circles vs Authority exact markers)
      if (mode === "citizen" || showExactPins) {
        for (const pin of pins) {
          boundsPoints.push([pin.lat, pin.lng]);
          const sevColor = colorForSeverity(pin.severity);

          if (mode === "citizen" && pin.location_precision === "approximate") {
            const approxCircle = L.circle([pin.lat, pin.lng], {
              radius: pin.privacy_radius_meters || 120,
              color: "#0284c7",
              weight: 1.5,
              dashArray: "4 3",
              fillColor: sevColor,
              fillOpacity: 0.28,
            }).bindPopup(
              `<div style="font-size:12px;max-width:220px">
                <strong>${escapeHtml(pin.id)}</strong> • <em>~120m Privacy Zone</em><br/>
                <span style="color:#475569">${escapeHtml(pin.category)} (${escapeHtml(
                  pin.status
                )})</span><br/>
                <p style="margin:4px 0">${escapeHtml(pin.regional_complaint_text)}</p>
              </div>`
            );
            approxCircle.on("click", () => onPinSelectRef.current?.(pin));
            approxCircle.addTo(group);
          } else {
            const markerColor = mode === "citizen" && pin.is_own_complaint ? "#0d9488" : sevColor;
            const marker = L.circleMarker([pin.lat, pin.lng], {
              radius: pin.is_own_complaint ? 8 : 7,
              color: "#ffffff",
              weight: 2,
              fillColor: markerColor,
              fillOpacity: 0.95,
            }).bindPopup(
              `<div style="font-size:12px;max-width:240px">
                <strong>${escapeHtml(pin.id)}</strong> (${escapeHtml(pin.location_precision)} GPS)<br/>
                <span style="color:#475569">${escapeHtml(pin.category)} • ${escapeHtml(
                  pin.severity
                )} • ${escapeHtml(pin.status)}</span><br/>
                <p style="margin:4px 0">${escapeHtml(
                  mode === "authority" && pin.english_translation
                    ? pin.english_translation
                    : pin.regional_complaint_text
                )}</p>
                <span style="font-family:monospace;font-size:11px;color:#334155">${pin.lat.toFixed(
                  4
                )}, ${pin.lng.toFixed(4)}</span>
              </div>`
            );
            marker.on("click", () => onPinSelectRef.current?.(pin));
            marker.addTo(group);
          }
        }
      }

      // 4. Authority Duplicate Cluster Bubbles
      if (mode === "authority" && showClusters) {
        for (const cl of clusters) {
          boundsPoints.push([cl.lat, cl.lng]);
          const icon = L.divIcon({
            className: "cvi-cluster-icon",
            html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#4f46e5;color:#fff;font-weight:700;font-size:11px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)">${cl.cluster_size}x</div>`,
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          });
          L.marker([cl.lat, cl.lng], { icon })
            .bindPopup(
              `<div style="font-size:12px;max-width:240px">
                <strong>Cluster Lead: ${escapeHtml(cl.primary_complaint_id)}</strong><br/>
                <span>Size: ${cl.cluster_size} reports • Priority ${cl.priority_score}</span><br/>
                <div style="margin-top:4px;font-family:monospace;font-size:11px">Retained IDs: ${escapeHtml(
                  cl.retained_ids.join(", ")
                )}</div>
              </div>`
            )
            .addTo(group);
        }
      }

      // 5. Authority Infrastructure Assets
      if (mode === "authority" && showAssets) {
        for (const asset of assets) {
          boundsPoints.push([asset.lat, asset.lng]);
          L.circleMarker([asset.lat, asset.lng], {
            radius: 6,
            color: "#0f172a",
            weight: 2,
            fillColor: asset.condition_score < 50 ? "#f43f5e" : "#38bdf8",
            fillOpacity: 0.9,
          })
            .bindPopup(
              `<div style="font-size:12px">
                <strong>${escapeHtml(asset.name)}</strong><br/>
                Type: ${escapeHtml(asset.asset_type)} • Condition: <strong>${asset.condition_score}/100</strong>
              </div>`
            )
            .addTo(group);
        }
      }

      // 6. Interactive Dropped Pin (Reverse Geocode)
      if (droppedPin) {
        boundsPoints.push([droppedPin.lat, droppedPin.lng]);
        L.circleMarker([droppedPin.lat, droppedPin.lng], {
          radius: 9,
          color: "#0f172a",
          weight: 2,
          fillColor: "#14b8a6",
          fillOpacity: 0.95,
        })
          .bindPopup(
            `<div style="font-size:12px"><strong>Selected Pin</strong><br/>${escapeHtml(
              droppedPin.label
            )}</div>`
          )
          .addTo(group);
      }

      if (boundsPoints.length > 0) {
        const bounds = L.latLngBounds(boundsPoints);
        mapRef.current.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
      }
    }

    syncLayers();

    return () => {
      cancelled = true;
    };
  }, [
    mode,
    wards,
    pins,
    clusters,
    heatmapPoints,
    assets,
    showHeatmap,
    showClusters,
    showAssets,
    showExactPins,
    droppedPin,
  ]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-300 bg-slate-900 shadow-sm ${heightClassName}`}
    >
      <div ref={containerRef} className="h-full w-full z-10" />
    </div>
  );
}
