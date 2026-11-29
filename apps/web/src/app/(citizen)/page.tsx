"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Camera,
  CheckCircle2,
  ChevronRight,
  FileText,
  MapPin,
  Mic,
  Plus,
  RefreshCw,
  Square,
  Volume2,
  WifiOff,
} from "lucide-react";
import {
  FiveSecondScanner,
  FiveSecondScannerHandle,
  ScanCaptureResult,
} from "@/components/FiveSecondScanner";
import { fetchNearestWard, transcribeVoice } from "@/lib/api";
import { DEMO_ACCOUNTS, useCitizen } from "@/lib/citizenContext";
import { findNearestWardLocal } from "@/lib/offlineDb";
import {
  BrowserSpeechRecognition,
  createSpeechRecognition,
  speakAloud,
} from "@/lib/speech";

const WAVEFORM_HEIGHTS = [
  12, 20, 28, 16, 32, 24, 14, 30, 34, 18, 26, 22, 34, 16, 28, 20, 12, 26, 32,
  18, 24, 15, 11,
];

export default function VoiceFirstCitizenDashboard() {
  const router = useRouter();
  const {
    token,
    user,
    languages,
    langCode,
    bundle,
    wards,
    alerts,
    complaints,
    drafts,
    isOffline,
    isSyncing,
    apiError,
    changeLanguage,
    switchDemoAccount,
    setVoiceNote,
    syncNow,
  } = useCitizen();

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [hasSavedRecording, setHasSavedRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [preparingReview, setPreparingReview] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanResult, setScanResult] = useState<ScanCaptureResult | null>(null);

  const [wardId, setWardId] = useState(user?.ward_id || "WARD-JPR-14");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [locationLabel, setLocationLabel] = useState("Ward 14 · Near you");
  const [detectingGps, setDetectingGps] = useState(false);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const timerRef = useRef<number | null>(null);
  const scannerRef = useRef<FiveSecondScannerHandle | null>(null);

  const firstName = user?.full_name?.split(" ")[0] || "Citizen";
  const speechLocale = bundle?.language.speech_locale || "hi-IN";
  const activeWard = wards.find((w) => w.id === wardId) || wards[0];
  const userWardAlert = alerts.find((a) => a.ward_id === wardId) || alerts[0];

  useEffect(() => {
    if (user?.ward_id) setWardId(user.ward_id);
  }, [user?.ward_id]);

  useEffect(() => {
    if (activeWard && lat === null) {
      setLocationLabel(`${activeWard.name}`);
    }
  }, [activeWard, lat]);

  const stopRecording = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      /* ignore */
    }
    recognitionRef.current = null;
    setRecording(false);
    setHasSavedRecording(true);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
    };
  }, []);

  function startVoiceRecording() {
    setVoiceError(null);
    setRecordSeconds(0);
    setRecording(true);

    timerRef.current = window.setInterval(() => {
      setRecordSeconds((s) => {
        if (s >= 59) {
          stopRecording();
          return 60;
        }
        return s + 1;
      });
    }, 1000);

    const rec = createSpeechRecognition(speechLocale);
    if (!rec) {
      setVoiceError(
        "Live browser mic transcription is unavailable here — speak or type your issue below."
      );
      return;
    }

    recognitionRef.current = rec;
    rec.onresult = (ev) => {
      let combined = "";
      for (let i = 0; i < ev.results.length; i += 1) {
        combined += ev.results[i][0].transcript + " ";
      }
      setTranscript(combined.trim());
    };
    rec.onerror = () => {
      setVoiceError(
        bundle?.strings.voice_flow.noise_fallback ||
          "Could not capture clear speech. You can type or retry."
      );
    };
    rec.onend = () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecording(false);
      setHasSavedRecording(true);
    };
    try {
      rec.start();
    } catch {
      setVoiceError("Tap mic permission or type your civic issue below.");
    }
  }

  function detectLocation() {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setLocationLabel(activeWard ? `${activeWard.name} (Ward fallback)` : "Jaipur Ward");
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLat(nextLat);
        setLng(nextLng);
        try {
          if (!isOffline) {
            const nearest = await fetchNearestWard(nextLat, nextLng);
            setWardId(nearest.nearest_ward.id);
            setLocationLabel(`${nearest.nearest_ward.name} (${nextLat.toFixed(3)}, ${nextLng.toFixed(3)})`);
          } else {
            const local = findNearestWardLocal(wards, nextLat, nextLng);
            if (local) {
              setWardId(local.id);
              setLocationLabel(`${local.name} (${nextLat.toFixed(3)}, ${nextLng.toFixed(3)})`);
            }
          }
        } catch {
          setLocationLabel(`${nextLat.toFixed(4)}, ${nextLng.toFixed(4)}`);
        } finally {
          setDetectingGps(false);
        }
      },
      () => {
        setDetectingGps(false);
        setLocationLabel(activeWard ? `${activeWard.name} (Ward center)` : "Jaipur Ward");
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }

  async function handleReviewWithAi() {
    const cleanText = transcript.trim();
    if (!cleanText && !scanResult) {
      router.push("/voice");
      return;
    }

    setPreparingReview(true);
    try {
      let suggestedCat = scanResult?.analysis.detected_category || "damaged_road";
      let severity = scanResult?.analysis.severity || "moderate";
      let detectedState = scanResult?.analysis.detected_state || "";
      let hypothesis = scanResult?.analysis.damage_origin_hypothesis || null;
      let safetyAlert = scanResult?.analysis.safety_alert;

      if (cleanText && token && !isOffline) {
        const res = await transcribeVoice(token, {
          raw_transcript: cleanText,
          language_code: langCode,
          scanner_category: scanResult?.analysis.detected_category || null,
          scanner_severity: scanResult?.analysis.severity || null,
          landmarks_text: locationLabel,
        });
        suggestedCat = res.detected_category;
        severity = res.severity;
        detectedState = res.detected_state;
        hypothesis = res.damage_origin_hypothesis;
        safetyAlert = res.safety_alert;
      }

      setVoiceNote({
        transcript: cleanText,
        languageCode: langCode,
        suggestedCategory: suggestedCat,
        severity,
        detectedState,
        frames: scanResult?.frames || [],
        scannerMode: scanResult?.scannerMode || "manual_category",
        damageOriginHypothesis: hypothesis,
        safetyAlert,
        wardId,
        lat,
        lng,
        locationSource: lat !== null ? "gps" : "ward_centroid",
        landmarksText: locationLabel,
      });
      router.push("/voice");
    } catch {
      setVoiceNote({
        transcript: cleanText,
        languageCode: langCode,
        suggestedCategory: scanResult?.analysis.detected_category,
        severity: scanResult?.analysis.severity,
        frames: scanResult?.frames || [],
        scannerMode: scanResult?.scannerMode,
        wardId,
        lat,
        lng,
        locationSource: lat !== null ? "gps" : "ward_centroid",
        landmarksText: locationLabel,
      });
      router.push("/voice");
    } finally {
      setPreparingReview(false);
    }
  }

  const formattedTime = `00:${String(recordSeconds).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      {apiError && (
        <div className="rounded-2xl border border-[#ebd9b8] bg-[#fff8ec] p-3.5 text-xs text-[#796344]">
          <div className="flex items-center gap-2 font-bold">
            <WifiOff className="h-4 w-4 shrink-0 text-[#d59a41]" />
            <span>Offline Cache Mode</span>
          </div>
          <p className="mt-1">{apiError}</p>
        </div>
      )}

      {/* Sample 01 Inspired Voice-First Citizen Card */}
      <section className="rounded-[24px] border border-[#e8ede8] bg-white p-5 shadow-[0_14px_34px_rgba(41,74,58,0.08)] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#18332d]">
              Good morning, {firstName}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#76847e]">
              Tell us what needs attention in your neighborhood. Speak in the language you feel at home in.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              speakAloud(
                bundle?.strings.voice_flow.welcome_scan ||
                  "Welcome to Civic Voice Intelligence. Speak your issue or scan with the camera.",
                speechLocale
              )
            }
            aria-label="Play voice welcome guide"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e0eee4] bg-[#e7f3ed] text-[#147d61] hover:bg-[#d9eee1]"
          >
            <Volume2 className="h-4 w-4" />
          </button>
        </div>

        {/* Language Selector */}
        <div className="rounded-[12px] border border-[#edf0eb] bg-[#f7f9f6] px-3.5 py-2.5">
          <label
            htmlFor="home-language-select"
            className="block text-[10px] font-bold uppercase tracking-[0.12em] text-[#86918b]"
          >
            YOUR LANGUAGE
          </label>
          <select
            id="home-language-select"
            value={langCode}
            onChange={(e) => changeLanguage(e.target.value)}
            className="mt-0.5 w-full bg-transparent text-sm font-bold text-[#244239] focus:outline-none"
          >
            {languages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.native_name} · {lang.name}
              </option>
            ))}
          </select>
        </div>

        {/* Hero Emerald Voice Recording Card */}
        <div
          className="relative overflow-hidden rounded-[18px] p-4 text-white shadow-sm"
          style={{
            background: "linear-gradient(145deg, #1d8567, #11614d)",
          }}
        >
          <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -bottom-12 -left-12 h-40 w-40 rounded-full bg-white/5" />

          <div className="relative flex items-center justify-between text-xs">
            <span className="font-bold">Describe the issue</span>
            <span className="text-[11px] text-[#d2e8dd]">
              {recording
                ? `${formattedTime} recording`
                : hasSavedRecording
                ? `${formattedTime} saved`
                : "Up to 60 sec"}
            </span>
          </div>

          {/* 23-bar Voice Waveform */}
          <div
            aria-hidden="true"
            className="relative my-4 flex h-10 items-center justify-center gap-1"
          >
            {WAVEFORM_HEIGHTS.map((h, idx) => (
              <span
                key={idx}
                className={`w-[3px] rounded-full bg-[#b9e6d2] transition-all duration-300 ${
                  recording ? "animate-pulse opacity-100" : "opacity-85"
                }`}
                style={{
                  height: `${recording ? Math.max(10, (h + ((idx * 7) % 12)) % 36) : h}px`,
                }}
              />
            ))}
          </div>

          {!recording ? (
            <button
              type="button"
              onClick={startVoiceRecording}
              className="relative flex w-full items-center justify-center gap-2 rounded-[11px] bg-white px-4 py-2.5 text-xs font-bold text-[#17634e] shadow-xs transition hover:bg-[#f5f7f2]"
            >
              <Mic className="h-4 w-4 text-[#147d61]" />
              {hasSavedRecording ? "Record again" : "Start recording"}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="relative flex w-full items-center justify-center gap-2 rounded-[11px] bg-[#ffefed] px-4 py-2.5 text-xs font-bold text-[#a73d37] shadow-xs"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop recording
            </button>
          )}

          <p className="relative mt-2.5 text-center text-[11px] text-[#d3e7dd]">
            {recording
              ? "Recording in progress · tap to finish"
              : hasSavedRecording
              ? "Voice note saved · ready to review"
              : "Your message is private until you submit"}
          </p>
        </div>

        {/* Editable Live Transcript Preview */}
        {(transcript || voiceError || hasSavedRecording) && (
          <div className="space-y-1.5">
            {voiceError && (
              <p className="text-[11px] font-medium text-[#796344]">{voiceError}</p>
            )}
            <textarea
              rows={2}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Your spoken complaint appears here (or type directly)..."
              className="w-full rounded-[12px] border border-[#e8ede8] bg-[#fafbf9] px-3 py-2 text-xs text-[#18332d] focus:border-[#147d61] focus:outline-none"
            />
          </div>
        )}

        {/* 2 Context Tiles: Camera Scanner + Location */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setScannerOpen(true);
              scannerRef.current?.startScan();
            }}
            className={`flex items-center gap-2.5 rounded-[12px] border border-dashed p-3 text-left transition ${
              scanResult
                ? "border-[#147d61] bg-[#eff7f1]"
                : "border-[#d8e2d9] bg-[#fbfcfa] hover:border-[#147d61]"
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eaf4ee] text-[#147d61]">
              {scanResult ? <CheckCircle2 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[#18332d]">
                {scanResult
                  ? scanResult.analysis.detected_category_label
                  : "Scan or photo"}
              </div>
              <div className="truncate text-[10px] text-[#76847e]">
                {scanResult
                  ? `${scanResult.frames.length} frame(s) • ${Math.round(scanResult.analysis.confidence * 100)}%`
                  : "Instant 5s camera scan"}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={detectLocation}
            className="flex items-center gap-2.5 rounded-[12px] border border-dashed border-[#d8e2d9] bg-[#fbfcfa] p-3 text-left transition hover:border-[#147d61]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eaf4ee] text-[#147d61]">
              <MapPin className={`h-4 w-4 ${detectingGps ? "animate-pulse" : ""}`} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[#18332d]">
                {lat !== null ? "GPS attached" : "Attach GPS"}
              </div>
              <div className="truncate text-[10px] text-[#76847e]">
                {detectingGps ? "Detecting..." : "Near you"}
              </div>
            </div>
          </button>
        </div>

        {/* Inline Live 5s Camera Scanner (Gemini Vision Powered) */}
        <div
          className={
            scannerOpen
              ? "rounded-[16px] border border-[#e0eee4] bg-[#f7f9f6] p-3"
              : "hidden"
          }
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#0e604b]">
              <Camera className="h-4 w-4" />
              5s Live Camera &amp; Photo Scanner
            </span>
            <div className="flex items-center gap-3">
              <Link href="/scanner" className="font-semibold text-[#147d61] underline">
                Full screen
              </Link>
              <button
                type="button"
                onClick={() => {
                  scannerRef.current?.stopScan();
                  setScannerOpen(false);
                }}
                className="font-semibold text-[#76847e] hover:text-[#18332d]"
              >
                Close
              </button>
            </div>
          </div>
          <FiveSecondScanner
            ref={scannerRef}
            initialCategory={scanResult?.analysis.detected_category || "damaged_road"}
            onScanComplete={(res) => setScanResult(res)}
          />
        </div>

        {/* Detected Address Row */}
        <div className="flex items-center justify-between gap-2 px-1 text-xs">
          <span className="flex items-center gap-1.5 truncate text-[#4d6259]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#147d61]" />
            <span className="truncate">{locationLabel}</span>
          </span>
          <Link href="/map" className="shrink-0 font-semibold text-[#87928c] hover:text-[#147d61]">
            Map
          </Link>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          disabled={preparingReview}
          onClick={handleReviewWithAi}
          className="flex w-full items-center justify-center gap-2 rounded-[12px] bg-[#153f34] px-4 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-[#0e604b] disabled:opacity-60"
        >
          <span>{preparingReview ? "Analyzing with AI..." : "Review report"}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </section>

      {/* Pending Offline Drafts */}
      {drafts.length > 0 && (
        <section className="rounded-[16px] border border-[#ebd9b8] bg-[#fff8ec] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[#796344]">
                IndexedDB Offline Drafts ({drafts.length})
              </h3>
              <p className="text-[11px] text-[#796344]">
                {isOffline
                  ? "Waiting for network connection to auto-sync."
                  : "Connection ready — sync your queued drafts."}
              </p>
            </div>
            <button
              type="button"
              disabled={isOffline || isSyncing}
              onClick={() => syncNow()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#d59a41] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              Sync Now
            </button>
          </div>
        </section>
      )}

      {/* Secondary Quick Access Cards */}
      <section className="grid grid-cols-2 gap-3">
        <Link
          href="/complaints"
          className="flex items-center justify-between rounded-[16px] border border-[#e8ede8] bg-white p-3.5 shadow-xs transition hover:border-[#147d61]"
        >
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl bg-[#e7f3ed] p-2 text-[#147d61]">
              <FileText className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-bold text-[#18332d]">Track Progress</div>
              <div className="text-[11px] text-[#76847e]">{complaints.length} reports</div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-[#85918c]" />
        </Link>

        <Link
          href="/rewards"
          className="flex items-center justify-between rounded-[16px] border border-[#e8ede8] bg-white p-3.5 shadow-xs transition hover:border-[#147d61]"
        >
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl bg-[#fff8ec] p-2 text-[#d59a41]">
              <Award className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-bold text-[#18332d]">Civic Rewards</div>
              <div className="text-[11px] text-[#76847e]">
                {user?.reward_points ?? 0} points
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-[#85918c]" />
        </Link>
      </section>

      {/* Ward Predictive Advisory */}
      {userWardAlert && (
        <section className="rounded-[16px] border border-[#e8ede8] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#76847e]">
              <AlertTriangle className="h-3.5 w-3.5 text-[#d59a41]" />
              Ward Advisory
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                userWardAlert.risk_level === "red"
                  ? "bg-[#fde9e7] text-[#ba4a41]"
                  : userWardAlert.risk_level === "orange"
                  ? "bg-[#fff2dd] text-[#a97525]"
                  : "bg-[#d9eee1] text-[#197754]"
              }`}
            >
              {userWardAlert.risk_level} risk
            </span>
          </div>
          <p className="mt-1.5 text-xs font-bold text-[#18332d]">
            {userWardAlert.predicted_issue}
          </p>
          <p className="mt-0.5 text-[11px] text-[#76847e]">
            {userWardAlert.ward_id} • {userWardAlert.weather_trigger}
          </p>
        </section>
      )}

      {/* Demo Switcher + Authority Workspace Link */}
      <section className="rounded-[16px] border border-[#e8ede8] bg-white p-4 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#76847e]">
            Demo Account Switcher
          </span>
          <Link
            href="/authority/dashboard"
            className="inline-flex items-center gap-1 rounded-full bg-[#153f34] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0e604b]"
          >
            Authority Inbox
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {DEMO_ACCOUNTS.map((acct) => {
            const active = user?.email === acct.email;
            return (
              <button
                key={acct.email}
                type="button"
                disabled={isOffline}
                onClick={() => switchDemoAccount(acct.email, acct.pass)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                  active
                    ? "border-[#147d61] bg-[#e7f3ed] text-[#0e604b]"
                    : "border-[#e8ede8] bg-[#f7f9f6] text-[#75817b] hover:text-[#18332d]"
                }`}
              >
                {acct.label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
