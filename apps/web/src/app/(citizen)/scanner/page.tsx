"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  MapPin,
  RefreshCw,
  Send,
  WifiOff,
} from "lucide-react";
import {
  FiveSecondScanner,
  ScanCaptureResult,
} from "@/components/FiveSecondScanner";
import {
  LocationSource,
  ScannerMode,
  fetchNearestWard,
} from "@/lib/api";
import { useCitizen } from "@/lib/citizenContext";
import { findNearestWardLocal } from "@/lib/offlineDb";

const SEVERITIES: Array<{
  value: "low" | "moderate" | "high" | "critical";
  label: string;
}> = [
  { value: "low", label: "Low" },
  { value: "moderate", label: "Moderate" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical / Urgent" },
];

export default function ProblemScannerScreen() {
  const router = useRouter();
  const {
    bundle,
    langCode,
    wards,
    user,
    isOffline,
    voiceNote,
    setVoiceNote,
    submitOrQueueComplaint,
  } = useCitizen();

  const [scannerMode, setScannerMode] = useState<ScannerMode>(
    voiceNote?.scannerMode || "five_second_scan"
  );
  const [frames, setFrames] = useState<string[]>(voiceNote?.frames || []);
  const [detectedState, setDetectedState] = useState<string>(
    voiceNote?.detectedState || ""
  );
  const [damageHypothesis, setDamageHypothesis] = useState<string | null>(
    voiceNote?.damageOriginHypothesis || null
  );
  const [safetyAlert, setSafetyAlert] = useState(voiceNote?.safetyAlert);

  const [category, setCategory] = useState(
    voiceNote?.suggestedCategory || "damaged_road"
  );
  const [severity, setSeverity] = useState<
    "low" | "moderate" | "high" | "critical"
  >(voiceNote?.severity || "moderate");
  const [description, setDescription] = useState(voiceNote?.transcript || "");
  const [landmarksText, setLandmarksText] = useState(
    voiceNote?.landmarksText || ""
  );

  // GPS state + fallback
  const [selectedWardId, setSelectedWardId] = useState(
    voiceNote?.wardId || user?.ward_id || "WARD-JPR-14"
  );
  const [lat, setLat] = useState<number | null>(voiceNote?.lat ?? null);
  const [lng, setLng] = useState<number | null>(voiceNote?.lng ?? null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [locationSource, setLocationSource] = useState<LocationSource>(
    voiceNote?.locationSource || "ward_centroid"
  );
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [gpsFallbackOpen, setGpsFallbackOpen] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resultBanner, setResultBanner] = useState<{
    mode: "synced" | "queued";
    message: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const voiceStrings = bundle?.strings.voice_flow;
  const shellStrings = bundle?.strings.citizen_shell;
  const categories = bundle?.strings.categories || {
    damaged_road: "Damaged Road",
    drainage: "Drainage Blockage",
    garbage: "Garbage Accumulation",
    water_leak: "Water Leak",
    broken_streetlight: "Broken Streetlight",
    infrastructure_damage: "Infrastructure Damage",
  };

  const selectedWard =
    wards.find((w) => w.id === selectedWardId) || wards[0] || null;

  const handleScanComplete = useCallback((result: ScanCaptureResult) => {
    setFrames(result.frames);
    setScannerMode(result.scannerMode);
    setCategory(result.analysis.detected_category);
    setSeverity(result.analysis.severity);
    setDetectedState(result.analysis.detected_state);
    setDamageHypothesis(result.analysis.damage_origin_hypothesis);
    setSafetyAlert(result.analysis.safety_alert);
  }, []);

  const detectGps = useCallback(async () => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGpsFallbackOpen(true);
      setLocationSource("ward_centroid");
      setGpsStatusMsg(
        voiceStrings?.gps_fallback ||
          "Geolocation unavailable. Select a ward or drop a manual pin."
      );
      return;
    }

    setDetectingGps(true);
    setGpsStatusMsg("Requesting GPS coordinates...");

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const detectedLat = Number(pos.coords.latitude.toFixed(6));
        const detectedLng = Number(pos.coords.longitude.toFixed(6));
        setLat(detectedLat);
        setLng(detectedLng);
        setGpsAccuracy(Math.round(pos.coords.accuracy));
        setLocationSource("gps");
        setGpsFallbackOpen(false);
        setGpsStatusMsg(
          `GPS locked (${detectedLat.toFixed(4)}, ${detectedLng.toFixed(4)} • ±${Math.round(
            pos.coords.accuracy
          )}m)`
        );

        try {
          if (!isOffline) {
            const nearest = await fetchNearestWard(detectedLat, detectedLng);
            setSelectedWardId(nearest.nearest_ward.id);
          } else {
            const localNearest = findNearestWardLocal(
              wards,
              detectedLat,
              detectedLng
            );
            if (localNearest) setSelectedWardId(localNearest.id);
          }
        } catch {
          const localNearest = findNearestWardLocal(
            wards,
            detectedLat,
            detectedLng
          );
          if (localNearest) setSelectedWardId(localNearest.id);
        } finally {
          setDetectingGps(false);
        }
      },
      (err) => {
        setDetectingGps(false);
        setGpsFallbackOpen(true);
        setLocationSource("ward_centroid");
        setGpsStatusMsg(
          `${
            voiceStrings?.gps_fallback ||
            "GPS signal is weak or permission denied."
          } (${err.message})`
        );
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 }
    );
  }, [isOffline, wards, voiceStrings?.gps_fallback]);

  function handlePinDrop(e: React.MouseEvent<HTMLDivElement>) {
    if (!selectedWard) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = (e.clientX - rect.left) / rect.width - 0.5;
    const yRatio = (e.clientY - rect.top) / rect.height - 0.5;
    const pinLat = Number((selectedWard.center_lat - yRatio * 0.03).toFixed(6));
    const pinLng = Number((selectedWard.center_lng + xRatio * 0.03).toFixed(6));
    setLat(pinLat);
    setLng(pinLng);
    setLocationSource("manual_pin");
    setGpsStatusMsg(
      `Manual pin dropped in ${selectedWard.name} (${pinLat.toFixed(4)}, ${pinLng.toFixed(4)})`
    );
  }

  function handoffToVoiceFlow() {
    setVoiceNote({
      transcript: description.trim(),
      languageCode: langCode,
      suggestedCategory: category,
      severity,
      detectedState,
      frames,
      scannerMode,
      damageOriginHypothesis: damageHypothesis,
      safetyAlert,
      wardId: selectedWardId,
      lat,
      lng,
      locationSource,
      landmarksText: landmarksText.trim(),
    });
    router.push("/voice");
  }

  async function handleSave(forceOffline: boolean) {
    setFormError(null);
    setResultBanner(null);

    if (description.trim().length < 4) {
      setFormError("Please enter at least a brief 4+ character description or use the 4-Step Voice Flow.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ward_id: selectedWardId,
        category,
        severity,
        lat,
        lng,
        location_source: locationSource,
        scanner_mode: scannerMode,
        landmarks_text:
          landmarksText.trim() || selectedWard?.name || "Jaipur Ward Area",
        language_code: langCode,
        regional_complaint_text: description.trim(),
        raw_transcript: voiceNote?.transcript || description.trim(),
        corrected_transcript: description.trim(),
        damage_origin_hypothesis: damageHypothesis,
        media_data_url: frames[0] || null,
      };

      const res = await submitOrQueueComplaint(payload, forceOffline);
      setVoiceNote(null);

      if (res.mode === "queued") {
        setResultBanner({
          mode: "queued",
          message:
            shellStrings?.saved_offline_notice ||
            "Saved to IndexedDB offline queue. It will auto-sync when online.",
        });
      } else {
        setResultBanner({
          mode: "synced",
          message: `Report ${res.complaint?.id || ""} submitted & routed to ${
            res.complaint?.assigned_department || "department"
          }.`,
        });
      }
      setDescription("");
      setLandmarksText("");
      setFrames([]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save draft.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
        <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
          Screen 2 • 5s AI Problem Scanner + Fallbacks
        </span>
        <h2 className="mt-0.5 text-lg font-bold text-slate-900">
          {bundle?.strings.home.problem_scanner || "Problem Scanner"}
        </h2>
        <p className="mt-1 text-xs text-slate-700">
          Run a 5-second camera sweep for instant issue + safety alert detection, or fall
          back to photo upload, manual category, manual ward pin, and offline drafts.
        </p>
      </div>

      {resultBanner && (
        <div
          className={`rounded-2xl border p-4 text-xs ${
            resultBanner.mode === "queued"
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-emerald-300 bg-emerald-50 text-emerald-950"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-bold">
            {resultBanner.mode === "queued" ? (
              <WifiOff className="h-4 w-4 text-amber-700" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            )}
            <span>
              {resultBanner.mode === "queued"
                ? "Queued in IndexedDB"
                : "Submitted Successfully"}
            </span>
          </div>
          <p className="mt-1">{resultBanner.message}</p>
          <Link href="/complaints" className="mt-2 inline-block font-bold underline">
            View in My Complaints →
          </Link>
        </div>
      )}

      {/* 1. 5s Problem Scanner + Fallbacks */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            1. 5-Second Scanner or Fallback
          </h3>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            Mode: {scannerMode}
          </span>
        </div>

        <FiveSecondScanner
          autoStart
          initialCategory={category}
          onScanComplete={handleScanComplete}
          onManualCategoryChange={(cat) => {
            setCategory(cat);
            setScannerMode("manual_category");
          }}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="scanner-category"
              className="block text-xs font-semibold text-slate-700"
            >
              Issue Category
            </label>
            <select
              id="scanner-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900"
            >
              {Object.entries(categories).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="scanner-severity"
              className="block text-xs font-semibold text-slate-700"
            >
              Severity
            </label>
            <select
              id="scanner-severity"
              value={severity}
              onChange={(e) =>
                setSeverity(
                  e.target.value as "low" | "moderate" | "high" | "critical"
                )
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900"
            >
              {SEVERITIES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* 2. GPS & Location Fallback */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            2. Location &amp; GPS Fallback
          </h3>
          <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
            Source: {locationSource}
            {gpsAccuracy ? ` (±${gpsAccuracy}m)` : ""}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={detectingGps}
            onClick={detectGps}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
          >
            <Compass
              className={`h-4 w-4 ${detectingGps ? "animate-spin" : ""}`}
            />
            {shellStrings?.retry_gps || "Detect GPS"}
          </button>

          <button
            type="button"
            onClick={() => setGpsFallbackOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800"
          >
            <MapPin className="h-4 w-4" />
            {shellStrings?.manual_pin || "Drop Manual Pin / Ward Fallback"}
          </button>
        </div>

        {gpsStatusMsg && (
          <div
            className={`rounded-xl border p-3 text-xs ${
              gpsFallbackOpen
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-sky-200 bg-sky-50 text-sky-900"
            }`}
          >
            {gpsStatusMsg}
          </div>
        )}

        <div>
          <label
            htmlFor="scanner-ward"
            className="block text-xs font-semibold text-slate-700"
          >
            Jaipur Ward
          </label>
          <select
            id="scanner-ward"
            value={selectedWardId}
            onChange={(e) => {
              setSelectedWardId(e.target.value);
              if (locationSource !== "gps") {
                setLocationSource("ward_centroid");
              }
            }}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900"
          >
            {wards.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.city})
              </option>
            ))}
          </select>
        </div>

        {gpsFallbackOpen && selectedWard && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600">
              Tap anywhere inside {selectedWard.name} grid to drop a manual pin:
            </div>
            <div
              role="button"
              tabIndex={0}
              onClick={handlePinDrop}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  setLat(selectedWard.center_lat);
                  setLng(selectedWard.center_lng);
                  setLocationSource("manual_pin");
                }
              }}
              className="relative h-36 w-full cursor-crosshair overflow-hidden rounded-xl border border-slate-300 bg-gradient-to-br from-teal-50 via-sky-50 to-slate-100"
            >
              <div
                className="absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)",
                  backgroundSize: "24px 24px",
                }}
              />
              {lat !== null && lng !== null && (
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 text-rose-600"
                  style={{
                    left: `${Math.min(
                      92,
                      Math.max(
                        8,
                        ((lng - selectedWard.center_lng) / 0.03 + 0.5) * 100
                      )
                    )}%`,
                    top: `${Math.min(
                      92,
                      Math.max(
                        8,
                        ((selectedWard.center_lat - lat) / 0.03 + 0.5) * 100
                      )
                    )}%`,
                  }}
                >
                  <MapPin className="h-6 w-6 fill-rose-500 text-white drop-shadow" />
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="scanner-landmarks"
            className="block text-xs font-semibold text-slate-700"
          >
            Nearby Landmark
          </label>
          <input
            id="scanner-landmarks"
            type="text"
            value={landmarksText}
            onChange={(e) => setLandmarksText(e.target.value)}
            placeholder="e.g., Near Sanganeri Gate Petrol Pump"
            className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900"
          />
        </div>
      </section>

      {/* 3. Continue to 4-Step Voice Flow or Submit Directly */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <button
          type="button"
          onClick={handoffToVoiceFlow}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
        >
          Continue to 4-Step Voice Flow (ASR + TTS Confirm)
          <ArrowRight className="h-4 w-4" />
        </button>

        <div className="border-t border-slate-100 pt-3 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Or Quick Direct Submit / Offline Draft
          </div>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the civic issue..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900"
          />

          {formError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            {!isOffline && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSave(false)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {submitting
                  ? "Submitting..."
                  : shellStrings?.submit_now || "Submit Report"}
              </button>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSave(true)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-900 hover:bg-slate-200"
            >
              <RefreshCw className="h-4 w-4" />
              {shellStrings?.save_offline || "Save Draft Offline"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
