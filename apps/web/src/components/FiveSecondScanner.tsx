"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  ScannerAnalyzeResponse,
  ScannerMode,
  analyzeScannerFrames,
} from "@/lib/api";
import { useCitizen } from "@/lib/citizenContext";

export interface ScanCaptureResult {
  frames: string[];
  scannerMode: ScannerMode;
  analysis: ScannerAnalyzeResponse;
}

interface FiveSecondScannerProps {
  initialCategory?: string;
  onScanComplete: (result: ScanCaptureResult) => void;
  onManualCategoryChange?: (category: string) => void;
}

export function FiveSecondScanner({
  initialCategory = "damaged_road",
  onScanComplete,
  onManualCategoryChange,
}: FiveSecondScannerProps) {
  const { token, bundle, langCode, isOffline } = useCitizen();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const framesRef = useRef<string[]>([]);

  const [cameraActive, setCameraActive] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [remainingMs, setRemainingMs] = useState(5000);
  const [capturedFrames, setCapturedFrames] = useState<string[]>([]);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [manualCategory, setManualCategory] = useState(initialCategory);
  const [analysis, setAnalysis] = useState<ScannerAnalyzeResponse | null>(null);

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

  const stopCameraAndTimers = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setScanning(false);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (cameraActive && video && streamRef.current) {
      video.srcObject = streamRef.current;
      video.play().catch(() => {
        /* autoplay handled by muted + playsInline */
      });
    }
  }, [cameraActive]);

  useEffect(() => {
    return () => {
      stopCameraAndTimers();
    };
  }, [stopCameraAndTimers]);

  const grabVideoFrame = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const canvas = document.createElement("canvas");
    const width = 480;
    const height = Math.round((video.videoHeight / video.videoWidth) * width);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.7);
  }, []);

  const buildLocalOfflineAnalysis = useCallback(
    (
      frames: string[],
      hintCategory: string,
      durationMs: number
    ): ScannerAnalyzeResponse => {
      const isUrgent =
        hintCategory === "infrastructure_damage" || hintCategory === "drainage";
      return {
        detected_category: hintCategory,
        detected_category_label: categories[hintCategory] || hintCategory,
        detected_state: "detected locally (offline)",
        severity: isUrgent ? "high" : "moderate",
        confidence: frames.length > 0 ? 0.82 : 0.65,
        frames_analyzed: frames.length,
        scan_duration_ms: durationMs,
        damage_origin_hypothesis:
          "Captured offline; full origin verification will run on sync.",
        safety_alert: {
          is_urgent: isUrgent,
          prefix: isUrgent
            ? voiceStrings?.safety_urgent_prefix ||
              "Urgent Safety Alert: Please stay back."
            : voiceStrings?.safety_standard_prefix ||
              "Safety Note: Please keep these precautions in mind.",
          precautions: isUrgent
            ? [
                "URGENT: Keep a safe 2-meter distance from the hazard.",
                "Warn pedestrians nearby if safe to do so.",
              ]
            : ["Avoid walking or driving directly over the damaged spot."],
        },
        fallback_recommended: frames.length === 0,
        fallback_prompt: null,
      };
    },
    [categories, voiceStrings]
  );

  const runAnalysis = useCallback(
    async (
      frames: string[],
      mode: ScannerMode,
      hintCat: string | null,
      durationMs: number
    ) => {
      setAnalyzing(true);
      try {
        let result: ScannerAnalyzeResponse;
        if (!isOffline && token) {
          result = await analyzeScannerFrames(token, {
            frames,
            hint_category: hintCat,
            language_code: langCode,
            scan_duration_ms: durationMs,
          });
        } else {
          result = buildLocalOfflineAnalysis(
            frames,
            hintCat || manualCategory,
            durationMs
          );
        }
        setAnalysis(result);
        setManualCategory(result.detected_category);
        setStatusMsg(
          `Scan complete (${result.frames_analyzed} frame(s) • ${Math.round(
            result.confidence * 100
          )}% confidence).`
        );
        onScanComplete({ frames, scannerMode: mode, analysis: result });
      } catch {
        const fallback = buildLocalOfflineAnalysis(
          frames,
          hintCat || manualCategory,
          durationMs
        );
        setAnalysis(fallback);
        setStatusMsg("Used local scanner fallback analysis.");
        onScanComplete({ frames, scannerMode: mode, analysis: fallback });
      } finally {
        setAnalyzing(false);
      }
    },
    [
      isOffline,
      token,
      langCode,
      manualCategory,
      buildLocalOfflineAnalysis,
      onScanComplete,
    ]
  );

  async function startFiveSecondScan() {
    setStatusMsg(null);
    setFallbackOpen(false);
    framesRef.current = [];
    setCapturedFrames([]);
    setRemainingMs(5000);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setFallbackOpen(true);
      setStatusMsg(
        voiceStrings?.scanner_fallback ||
          "Camera unavailable. Please upload a photo or choose a category manually."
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
      setScanning(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const startAt = Date.now();
      const sampleTargets = new Set([1000, 2800, 4400]);
      const sampled = new Set<number>();

      intervalRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startAt;
        const left = Math.max(0, 5000 - elapsed);
        setRemainingMs(left);

        for (const t of sampleTargets) {
          if (elapsed >= t && !sampled.has(t)) {
            sampled.add(t);
            const frame = grabVideoFrame();
            if (frame) {
              framesRef.current = [...framesRef.current, frame];
              setCapturedFrames(framesRef.current);
            }
          }
        }

        if (left <= 0) {
          const finalFrames = [...framesRef.current];
          if (finalFrames.length === 0) {
            const last = grabVideoFrame();
            if (last) finalFrames.push(last);
          }
          stopCameraAndTimers();
          runAnalysis(finalFrames, "five_second_scan", null, 5000);
        }
      }, 150);
    } catch {
      stopCameraAndTimers();
      setFallbackOpen(true);
      setStatusMsg(
        voiceStrings?.scanner_fallback ||
          "Camera permission denied. Upload a photo or choose a category manually."
      );
    }
  }

  function finishScanEarly() {
    const frame = grabVideoFrame();
    const finalFrames = frame ? [...framesRef.current, frame] : [...framesRef.current];
    const elapsed = 5000 - remainingMs;
    stopCameraAndTimers();
    runAnalysis(finalFrames, "five_second_scan", null, Math.max(500, elapsed));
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
          const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
          setCapturedFrames([dataUrl]);
          runAnalysis([dataUrl], "photo_upload", null, 1200);
        }
      };
      if (typeof reader.result === "string") {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  }

  function applyManualFallback(cat: string) {
    setManualCategory(cat);
    onManualCategoryChange?.(cat);
    const local = buildLocalOfflineAnalysis(capturedFrames, cat, 0);
    setAnalysis(local);
    onScanComplete({
      frames: capturedFrames,
      scannerMode: "manual_category",
      analysis: local,
    });
  }

  const progressPct = Math.round(((5000 - remainingMs) / 5000) * 100);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {!scanning ? (
          <button
            type="button"
            disabled={analyzing}
            onClick={startFiveSecondScan}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Camera className="h-4 w-4" />
            Start 5s Problem Scan
          </button>
        ) : (
          <button
            type="button"
            onClick={finishScanEarly}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white"
          >
            <Sparkles className="h-4 w-4" />
            Analyze Now ({(remainingMs / 1000).toFixed(1)}s)
          </button>
        )}

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100">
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
            stopCameraAndTimers();
            setFallbackOpen((v) => !v);
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {shellStrings?.manual_category || "Manual Fallback"}
        </button>
      </div>

      {/* Live 5s Scan Viewfinder (always mounted so videoRef attaches cleanly on mobile) */}
      <div
        className={`relative overflow-hidden rounded-2xl border border-indigo-400 bg-black ${
          cameraActive ? "block" : "hidden"
        }`}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="max-h-64 w-full object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 bg-slate-950/80 p-3 text-white">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>5s AI Sweep • {capturedFrames.length}/3 frames</span>
            <span>{(remainingMs / 1000).toFixed(1)}s left</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-700">
            <div
              className="h-full bg-teal-400 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {analyzing && (
        <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs font-semibold text-indigo-900">
          <Loader2 className="h-4 w-4 animate-spin" />
          Analyzing scanned frames &amp; safety hazards...
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
          {statusMsg}
        </div>
      )}

      {/* Captured Frame Thumbnails */}
      {capturedFrames.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {capturedFrames.map((src, i) => (
            <div
              key={i}
              className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`Scan frame ${i + 1}`}
                className="h-20 w-full object-cover"
              />
            </div>
          ))}
        </div>
      )}

      {/* Manual Fallback Category Selector */}
      {fallbackOpen && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
          <div className="text-xs font-semibold text-amber-950">
            {voiceStrings?.scanner_fallback ||
              "Select the civic issue category manually:"}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(categories).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyManualFallback(key)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  manualCategory === key
                    ? "bg-amber-600 text-white"
                    : "bg-white text-slate-800 border border-amber-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* AI Scan Detection + Urgent Safety Alert */}
      {analysis && (
        <div className="space-y-2.5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Detected: {analysis.detected_category_label}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 font-mono font-bold text-emerald-800">
                {Math.round(analysis.confidence * 100)}%
              </span>
            </div>
            <p className="mt-1">
              State: <strong>{analysis.detected_state}</strong> • Severity:{" "}
              <strong className="uppercase">{analysis.severity}</strong>
            </p>
            {analysis.damage_origin_hypothesis && (
              <p className="mt-1 text-emerald-900">
                Origin Hypothesis: {analysis.damage_origin_hypothesis}
              </p>
            )}
          </div>

          <div
            className={`rounded-xl border p-3 text-xs ${
              analysis.safety_alert.is_urgent
                ? "border-rose-300 bg-rose-50 text-rose-950"
                : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              {analysis.safety_alert.is_urgent ? (
                <AlertOctagon className="h-4 w-4 text-rose-600" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-amber-700" />
              )}
              <span>{analysis.safety_alert.prefix}</span>
            </div>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
              {analysis.safety_alert.precautions.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
