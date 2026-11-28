"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Compass,
  MapPin,
  RefreshCw,
  Send,
  Upload,
  WifiOff,
} from "lucide-react";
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

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Scanner state + fallback
  const [cameraActive, setCameraActive] = useState(false);
  const [scannerFallbackOpen, setScannerFallbackOpen] = useState(false);
  const [scannerStatusMsg, setScannerStatusMsg] = useState<string | null>(null);
  const [scannerMode, setScannerMode] = useState<ScannerMode>("manual_category");
  const [mediaDataUrl, setMediaDataUrl] = useState<string | null>(null);

  // Complaint fields
  const [category, setCategory] = useState(
    voiceNote?.suggestedCategory || "damaged_road"
  );
  const [severity, setSeverity] = useState<"low" | "moderate" | "high" | "critical">(
    "moderate"
  );
  const [description, setDescription] = useState(voiceNote?.transcript || "");
  const [landmarksText, setLandmarksText] = useState("");

  // GPS state + fallback
  const [selectedWardId, setSelectedWardId] = useState(
    user?.ward_id || "WARD-JPR-14"
  );
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [locationSource, setLocationSource] =
    useState<LocationSource>("ward_centroid");
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [gpsFallbackOpen, setGpsFallbackOpen] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);

  // Submit state
  const [submitting, setSubmitting] = useState(false);
  const [resultBanner, setResultBanner] = useState<{
    mode: "synced" | "queued";
    message: string;
    complaintId?: string;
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

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const selectedWard =
    wards.find((w) => w.id === selectedWardId) || wards[0] || null;

  const detectGps = useCallback(async () => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGpsFallbackOpen(true);
      setLocationSource("ward_centroid");
      setGpsStatusMsg(
        voiceStrings?.gps_fallback ||
          "Geolocation unavailable. Please select a ward or drop a manual pin."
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

  async function startCameraScan() {
    setScannerStatusMsg(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setScannerFallbackOpen(true);
      setScannerMode("scanner_fallback");
      setScannerStatusMsg(
        voiceStrings?.scanner_fallback ||
          "Camera unavailable on this device. Upload a photo or choose a category manually."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setScannerFallbackOpen(true);
      setScannerMode("scanner_fallback");
      setScannerStatusMsg(
        voiceStrings?.scanner_fallback ||
          "Camera permission denied or unavailable. Use photo upload or manual category."
      );
    }
  }

  function captureCameraFrame() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    const width = 480;
    const height = video.videoHeight
      ? Math.round((video.videoHeight / video.videoWidth) * width)
      : 320;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(video, 0, 0, width, height);
      setMediaDataUrl(canvas.toDataURL("image/jpeg", 0.72));
      setScannerMode("camera_scan");
      setScannerFallbackOpen(false);
      setScannerStatusMsg("Captured 5s scanner snapshot.");
    }
    stopCamera();
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxW = 640;
        const scale = Math.min(1, maxW / img.width);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setMediaDataUrl(canvas.toDataURL("image/jpeg", 0.72));
          setScannerMode("photo_upload");
          setScannerStatusMsg(`Uploaded photo: ${file.name}`);
        }
      };
      if (typeof reader.result === "string") {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  }

  function handlePinDrop(e: React.MouseEvent<HTMLDivElement>) {
    if (!selectedWard) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = (e.clientX - rect.left) / rect.width - 0.5;
    const yRatio = (e.clientY - rect.top) / rect.height - 0.5;
    // ±0.015 deg (~1.5 km) interactive box around selected ward center
    const pinLat = Number((selectedWard.center_lat - yRatio * 0.03).toFixed(6));
    const pinLng = Number((selectedWard.center_lng + xRatio * 0.03).toFixed(6));
    setLat(pinLat);
    setLng(pinLng);
    setLocationSource("manual_pin");
    setGpsStatusMsg(
      `Manual pin dropped in ${selectedWard.name} (${pinLat.toFixed(4)}, ${pinLng.toFixed(4)})`
    );
  }

  async function handleSave(forceOffline: boolean) {
    setFormError(null);
    setResultBanner(null);

    if (description.trim().length < 4) {
      setFormError("Please enter at least a brief 4+ character description.");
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
        media_data_url: mediaDataUrl,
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
          complaintId: res.complaint?.id,
          message: `Report ${res.complaint?.id || ""} submitted & routed to ${
            res.complaint?.assigned_department || "department"
          }.`,
        });
      }
      setDescription("");
      setLandmarksText("");
      setMediaDataUrl(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save draft.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
        <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
          Screen 2 • Camera, GPS &amp; Offline Fallbacks
        </span>
        <h2 className="mt-0.5 text-lg font-bold text-slate-900">
          {bundle?.strings.home.problem_scanner || "Problem Scanner"}
        </h2>
        <p className="mt-1 text-xs text-slate-700">
          Works seamlessly with live camera + GPS, or falls back to photo upload, manual
          category, manual ward pin, and IndexedDB offline drafts.
        </p>
      </div>

      {/* Submission Result Banner */}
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
          <Link
            href="/complaints"
            className="mt-2 inline-block font-bold underline"
          >
            View in My Complaints →
          </Link>
        </div>
      )}

      {/* 1. Problem Scanner + Scanner Fallback */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            1. Visual Scan or Fallback
          </h3>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            Mode: {scannerMode}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {!cameraActive ? (
            <button
              type="button"
              onClick={startCameraScan}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Camera className="h-4 w-4" />
              Open Camera Scanner
            </button>
          ) : (
            <button
              type="button"
              onClick={captureCameraFrame}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Camera className="h-4 w-4" />
              Capture Snapshot
            </button>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100">
            <Upload className="h-4 w-4" />
            {shellStrings?.upload_photo || "Upload Photo"}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              setScannerFallbackOpen((v) => !v);
              setScannerMode("manual_category");
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {shellStrings?.manual_category || "Manual Fallback"}
          </button>
        </div>

        {cameraActive && (
          <div className="overflow-hidden rounded-xl border border-slate-300 bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="max-h-60 w-full object-cover"
            />
          </div>
        )}

        {(scannerFallbackOpen || scannerStatusMsg) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {scannerStatusMsg ||
              voiceStrings?.scanner_fallback ||
              "Camera scan unavailable. Choose a category manually or upload an image."}
          </div>
        )}

        {mediaDataUrl && (
          <div className="relative overflow-hidden rounded-xl border border-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={mediaDataUrl}
              alt="Captured civic issue preview"
              className="max-h-48 w-full object-cover"
            />
            <button
              type="button"
              onClick={() => {
                setMediaDataUrl(null);
                setScannerMode("manual_category");
              }}
              className="absolute right-2 top-2 rounded-lg bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              Remove Photo
            </button>
          </div>
        )}

        {/* Category & Severity */}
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
            Jaipur Ward (Auto-matched or Manual Fallback)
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

        {/* Manual Pin Pad */}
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
              <div className="absolute left-2 top-2 rounded bg-white/90 px-2 py-0.5 font-mono text-[10px] text-slate-700">
                Center: {selectedWard.center_lat.toFixed(4)},{" "}
                {selectedWard.center_lng.toFixed(4)}
              </div>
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
            Nearby Landmark (Helps field crew even if GPS is weak)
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

      {/* 3. Issue Details & Offline-Safe Submission */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          3. Issue Summary &amp; Offline-Safe Submit
        </h3>

        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe the civic issue in your preferred language..."
          className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
        />

        {formError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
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
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-60"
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
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold disabled:opacity-60 ${
              isOffline
                ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                : "border border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200"
            }`}
          >
            <RefreshCw className="h-4 w-4" />
            {shellStrings?.save_offline || "Save Draft Offline"}
          </button>
        </div>
      </section>
    </div>
  );
}
