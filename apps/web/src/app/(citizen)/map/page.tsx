"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Eye, MapPin, Shield } from "lucide-react";
import { useCitizen } from "@/lib/citizenContext";

export default function CivicMapScreen() {
  const { bundle, wards, complaints, alerts, user } = useCitizen();
  const [wardFilter, setWardFilter] = useState<string>("ALL");
  const [onlyMine, setOnlyMine] = useState(false);

  const filteredComplaints = useMemo(() => {
    return complaints.filter((c) => {
      if (wardFilter !== "ALL" && c.ward_id !== wardFilter) return false;
      if (onlyMine && !c.is_own_complaint) return false;
      return true;
    });
  }, [complaints, wardFilter, onlyMine]);

  // Compute bounding box across Jaipur wards + complaints for clean Phase 1 preview canvas
  const bounds = useMemo(() => {
    const lats = [
      ...wards.map((w) => w.center_lat),
      ...filteredComplaints.map((c) => c.lat),
    ];
    const lngs = [
      ...wards.map((w) => w.center_lng),
      ...filteredComplaints.map((c) => c.lng),
    ];
    const minLat = Math.min(...(lats.length ? lats : [26.84])) - 0.015;
    const maxLat = Math.max(...(lats.length ? lats : [26.94])) + 0.015;
    const minLng = Math.min(...(lngs.length ? lngs : [75.74])) - 0.015;
    const maxLng = Math.max(...(lngs.length ? lngs : [75.84])) + 0.015;
    return { minLat, maxLat, minLng, maxLng };
  }, [wards, filteredComplaints]);

  function toPlotPercent(lat: number, lng: number) {
    const x =
      ((lng - bounds.minLng) / Math.max(0.001, bounds.maxLng - bounds.minLng)) *
      100;
    const y =
      ((bounds.maxLat - lat) / Math.max(0.001, bounds.maxLat - bounds.minLat)) *
      100;
    return {
      left: `${Math.min(94, Math.max(6, x))}%`,
      top: `${Math.min(92, Math.max(8, y))}%`,
    };
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
        <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
          Screen 3 • Role-Aware Privacy Map Shell
        </span>
        <h2 className="mt-0.5 text-lg font-bold text-slate-900">
          {bundle?.strings.home.civic_map || "Interactive Civic Map"}
        </h2>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-700">
          <Shield className="h-3.5 w-3.5 shrink-0 text-sky-700" />
          {user?.role === "authority"
            ? "Authority View: Exact coordinates + English translations enabled."
            : "Citizen Privacy Mode: Your reports show exact GPS; neighbors' show ~100m approximate zones."}
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <select
          aria-label="Filter by ward"
          value={wardFilter}
          onChange={(e) => setWardFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
        >
          <option value="ALL">All Jaipur Wards ({wards.length})</option>
          {wards.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setOnlyMine((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
            onlyMine
              ? "bg-teal-600 text-white"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          {onlyMine ? "My Reports Only" : "Showing All Ward Reports"}
        </button>
      </div>

      {/* Jaipur Ward Plot Canvas (Phase 1 Shell; full MapLibre/Leaflet in Phase 4) */}
      <div className="relative h-72 w-full overflow-hidden rounded-2xl border border-slate-300 bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 p-3 text-white shadow-sm">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(#5eead4 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        />

        {/* Ward Markers */}
        {wards.map((w) => {
          const pos = toPlotPercent(w.center_lat, w.center_lng);
          const wardAlert = alerts.find((a) => a.ward_id === w.id);
          const ringColor =
            wardAlert?.risk_level === "red"
              ? "border-rose-400 bg-rose-500/20"
              : wardAlert?.risk_level === "orange"
              ? "border-amber-400 bg-amber-500/20"
              : "border-emerald-400 bg-emerald-500/15";

          return (
            <div
              key={w.id}
              style={pos}
              className="absolute -translate-x-1/2 -translate-y-1/2 text-center"
            >
              <div
                className={`mx-auto h-10 w-10 rounded-full border border-dashed ${ringColor}`}
              />
              <span className="mt-0.5 inline-block whitespace-nowrap rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">
                {w.id.replace("WARD-JPR-", "Ward ")}
              </span>
            </div>
          );
        })}

        {/* Complaint Pins */}
        {filteredComplaints.map((c) => {
          const pos = toPlotPercent(c.lat, c.lng);
          const pinColor =
            c.severity === "critical" || c.severity === "high"
              ? "text-rose-400"
              : "text-teal-300";
          return (
            <div
              key={c.id}
              style={pos}
              title={`${c.id} (${c.category})`}
              className="absolute -translate-x-1/2 -translate-y-1/2"
            >
              <MapPin className={`h-5 w-5 drop-shadow ${pinColor}`} />
            </div>
          );
        })}

        <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[10px] text-slate-300">
          <span>Jaipur Pilot Geo-Grid • {filteredComplaints.length} pins</span>
          <span>Red/Orange/Green rings = Predictive risk</span>
        </div>
      </div>

      {/* Ward Risk + Visible Pins List */}
      <div className="grid gap-3 sm:grid-cols-2">
        {filteredComplaints.map((c) => (
          <div
            key={c.id}
            className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-teal-700">{c.id}</span>
              <span
                className={`rounded-full px-2 py-0.5 font-semibold ${
                  c.location_precision === "approximate"
                    ? "bg-amber-100 text-amber-900"
                    : "bg-emerald-100 text-emerald-900"
                }`}
              >
                {c.location_precision || "exact"} GPS
              </span>
            </div>
            <p className="mt-1.5 font-medium text-slate-900">
              {c.regional_complaint_text}
            </p>
            <div className="mt-2 flex items-center justify-between text-slate-500">
              <span>
                {c.lat.toFixed(4)}, {c.lng.toFixed(4)}
              </span>
              <span>{bundle?.strings.statuses[c.status] || c.status}</span>
            </div>
          </div>
        ))}
      </div>

      {alerts.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <AlertTriangle className="h-4 w-4 text-rose-600" />
            Ward Risk Overlay
          </h3>
          <div className="mt-2.5 space-y-2">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-800">
                  {a.ward_id}: {a.predicted_issue}
                </span>
                <span className="font-bold uppercase text-slate-700">
                  {a.risk_level}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
