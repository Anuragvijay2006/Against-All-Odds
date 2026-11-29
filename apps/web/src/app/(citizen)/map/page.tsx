"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  Eye,
  MapPin,
  Shield,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  MapLayersResponse,
  MapPinItem,
  MapVoiceSummaryResponse,
  fetchMapLayers,
  fetchMapVoiceSummary,
  reverseGeocodePin,
} from "@/lib/api";
import { useCitizen } from "@/lib/citizenContext";

const InteractiveCivicMap = dynamic(
  () =>
    import("@/components/InteractiveCivicMap").then((m) => m.InteractiveCivicMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[360px] items-center justify-center rounded-2xl border border-slate-300 bg-slate-900 text-xs font-semibold text-slate-300">
        Loading Interactive Civic Map...
      </div>
    ),
  }
);

export default function CivicMapScreen() {
  const { token, bundle, wards, complaints, alerts, user, langCode, isOffline } =
    useCitizen();

  const [wardFilter, setWardFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [onlyMine, setOnlyMine] = useState(false);

  const [layers, setLayers] = useState<MapLayersResponse | null>(null);
  const [selectedPin, setSelectedPin] = useState<MapPinItem | null>(null);
  const [voiceSummary, setVoiceSummary] =
    useState<MapVoiceSummaryResponse | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [droppedPin, setDroppedPin] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);

  useEffect(() => {
    if (!token || isOffline) return;
    fetchMapLayers(token, {
      wardId: wardFilter,
      category: categoryFilter,
    })
      .then(setLayers)
      .catch(() => {
        /* fallback to cached complaints & wards */
      });
  }, [token, wardFilter, categoryFilter, isOffline]);

  useEffect(() => {
    if (!token || isOffline) return;
    fetchMapVoiceSummary(token, wardFilter, langCode)
      .then(setVoiceSummary)
      .catch(() => {
        /* ignore offline */
      });
  }, [token, wardFilter, langCode, isOffline]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const fallbackPins: MapPinItem[] = useMemo(() => {
    return complaints.map((c) => ({
      id: c.id,
      ward_id: c.ward_id,
      category: c.category,
      severity: c.severity,
      status: c.status,
      lat: c.lat,
      lng: c.lng,
      location_precision:
        c.location_precision === "approximate" ? "approximate" : "exact",
      privacy_radius_meters: c.location_precision === "approximate" ? 120 : 0,
      landmarks_text: c.landmarks_text,
      language_code: c.language_code,
      regional_complaint_text: c.regional_complaint_text,
      safety_precautions: c.safety_precautions || [],
      is_own_complaint: c.is_own_complaint,
      created_at: c.created_at,
    }));
  }, [complaints]);

  const visiblePins = useMemo(() => {
    const source = layers?.pins || fallbackPins;
    return source.filter((p) => {
      if (wardFilter !== "ALL" && p.ward_id !== wardFilter) return false;
      if (categoryFilter !== "ALL" && p.category !== categoryFilter) return false;
      if (onlyMine && !p.is_own_complaint) return false;
      return true;
    });
  }, [layers, fallbackPins, wardFilter, categoryFilter, onlyMine]);

  const rogWards = useMemo(() => {
    if (layers?.density?.wards) return layers.density.wards;
    return wards.map((w) => {
      const alert = alerts.find((a) => a.ward_id === w.id);
      const level = alert?.risk_level || "green";
      return {
        ward_id: w.id,
        ward_name: w.name,
        city: w.city,
        center_lat: w.center_lat,
        center_lng: w.center_lng,
        density_level: level,
        density_score: level === "red" ? 75 : level === "orange" ? 45 : 20,
        active_complaints: visiblePins.filter(
          (p) => p.ward_id === w.id && p.status !== "Resolved"
        ).length,
        total_complaints: visiblePins.filter((p) => p.ward_id === w.id).length,
        critical_high_count: 0,
        duplicate_cluster_count: 0,
        predictive_risk_level: level,
        category_breakdown: {},
        hotspots: [],
      };
    });
  }, [layers, wards, alerts, visiblePins]);

  function speakText(text: string, locale: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeech() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  async function handleMapClick(lat: number, lng: number) {
    if (!token || isOffline) {
      setDroppedPin({
        lat,
        lng,
        label: `Dropped pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      });
      return;
    }
    try {
      const geo = await reverseGeocodePin(token, lat, lng);
      setDroppedPin({
        lat,
        lng,
        label: `${geo.suggested_landmark} (${geo.ward_id})`,
      });
    } catch {
      setDroppedPin({
        lat,
        lng,
        label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      });
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
              Screen 3 • Phase 4 Citizen Privacy &amp; Voice Map
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900">
              {bundle?.strings.home.civic_map || "Interactive Civic Map"}
            </h2>
          </div>

          {user?.role === "authority" && (
            <Link
              href="/authority/map"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-teal-300 hover:bg-slate-800"
            >
              Open Authority Exact Heatmap
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-700">
          <Shield className="h-3.5 w-3.5 shrink-0 text-sky-700" />
          {layers?.privacy_policy ||
            "Citizen Privacy Active: Your reports show exact GPS; neighbors' show ~120m approximate zones."}
        </p>
      </div>

      {/* Citizen Voice Briefing Strip */}
      {voiceSummary && (
        <section className="rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-teal-900">
              <Volume2 className="h-4 w-4 text-teal-700" />
              <span>Voice Map Briefing ({voiceSummary.ward_label})</span>
            </div>
            {speaking ? (
              <button
                type="button"
                onClick={stopSpeech}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white"
              >
                <VolumeX className="h-3.5 w-3.5" />
                Stop Voice
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  speakText(
                    voiceSummary.voice_summary_text,
                    voiceSummary.speech_locale
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 font-semibold text-white hover:bg-teal-700"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Listen Briefing
              </button>
            )}
          </div>
          <p className="mt-2 leading-relaxed text-slate-800">
            {voiceSummary.voice_summary_text}
          </p>
        </section>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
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

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Categories</option>
            {Object.entries(bundle?.strings.categories || {}).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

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
          {onlyMine ? "My Reports Only" : "All Ward Reports"}
        </button>
      </div>

      {/* Interactive Leaflet Citizen Map (always citizen privacy mode on citizen shell) */}
      <InteractiveCivicMap
        mode="citizen"
        wards={rogWards}
        pins={visiblePins}
        droppedPin={droppedPin}
        onPinSelect={setSelectedPin}
        onMapClick={handleMapClick}
        heightClassName="h-[360px]"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1">
          <Compass className="h-3.5 w-3.5 text-teal-600" />
          Tap anywhere on the map to reverse-geocode nearest Jaipur ward/landmark.
        </span>
        {droppedPin && (
          <span className="rounded-lg bg-teal-50 px-2.5 py-1 font-semibold text-teal-900">
            Pin: {droppedPin.label}
          </span>
        )}
      </div>

      {/* Selected Pin Inspection + Voice Readout */}
      {selectedPin && (
        <section className="rounded-2xl border border-sky-200 bg-white p-4 text-xs shadow-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-sky-600" />
              <span className="font-mono font-bold text-teal-700">
                {selectedPin.id}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                {selectedPin.location_precision === "approximate"
                  ? "~120m Privacy Zone"
                  : "Exact (Your Report)"}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                speakText(
                  selectedPin.regional_complaint_text,
                  bundle?.language.speech_locale || "hi-IN"
                )
              }
              className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-2.5 py-1 font-semibold text-white"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Read Report Aloud
            </button>
          </div>
          <p className="text-sm font-medium text-slate-900">
            {selectedPin.regional_complaint_text}
          </p>
          {selectedPin.safety_precautions.length > 0 && (
            <div className="rounded-xl bg-amber-50 p-2.5 text-amber-950">
              <strong>Safety Note:</strong> {selectedPin.safety_precautions[0]}
            </div>
          )}
        </section>
      )}

      {/* Visible Pins Cards */}
      <div className="grid gap-3 sm:grid-cols-2">
        {visiblePins.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setSelectedPin(c)}
            className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left text-xs shadow-xs transition hover:border-teal-400"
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
                {c.location_precision} GPS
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
          </button>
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
