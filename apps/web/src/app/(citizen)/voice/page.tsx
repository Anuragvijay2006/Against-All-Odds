"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertOctagon,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Mic,
  MicOff,
  ReceiptText,
  Send,
  ShieldAlert,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import {
  FiveSecondScanner,
  ScanCaptureResult,
} from "@/components/FiveSecondScanner";
import {
  LocationSource,
  ScannerMode,
  VoiceReceipt,
  VoiceTranscribeResponse,
  fetchComplaintOnlyTts,
  submitVoiceComplaint,
  transcribeVoice,
} from "@/lib/api";
import { useCitizen } from "@/lib/citizenContext";

type BrowserSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export default function VoiceAssistantScreen() {
  const {
    token,
    bundle,
    langCode,
    user,
    wards,
    isOffline,
    voiceNote,
    setVoiceNote,
    submitOrQueueComplaint,
    applyServerPointsUpdate,
  } = useCitizen();

  // Start at Step 2 if coming directly from Problem Scanner with scan results
  const [step, setStep] = useState<1 | 2 | 3 | 4>(
    voiceNote?.frames?.length || voiceNote?.detectedState ? 2 : 1
  );

  // Step 1 scan context
  const [frames, setFrames] = useState<string[]>(voiceNote?.frames || []);
  const [scannerMode, setScannerMode] = useState<ScannerMode>(
    voiceNote?.scannerMode || "five_second_scan"
  );
  const [category, setCategory] = useState(
    voiceNote?.suggestedCategory || "damaged_road"
  );
  const [severity, setSeverity] = useState<
    "low" | "moderate" | "high" | "critical"
  >(voiceNote?.severity || "moderate");
  const [damageHypothesis, setDamageHypothesis] = useState<string | null>(
    voiceNote?.damageOriginHypothesis || null
  );
  const [safetyAlert, setSafetyAlert] = useState(voiceNote?.safetyAlert);

  // Location context
  const [wardId, setWardId] = useState(
    voiceNote?.wardId || user?.ward_id || "WARD-JPR-14"
  );
  const [lat] = useState<number | null>(voiceNote?.lat ?? null);
  const [lng] = useState<number | null>(voiceNote?.lng ?? null);
  const [locationSource] = useState<LocationSource>(
    voiceNote?.locationSource || "ward_centroid"
  );
  const [landmarksText, setLandmarksText] = useState(
    voiceNote?.landmarksText || ""
  );

  // Step 2 ASR state
  const [rawTranscript, setRawTranscript] = useState(
    voiceNote?.transcript || ""
  );
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [micFallbackMsg, setMicFallbackMsg] = useState<string | null>(null);
  const [processingAsr, setProcessingAsr] = useState(false);

  // Step 3 Composed / Confirmed Complaint state
  const [interpreted, setInterpreted] =
    useState<VoiceTranscribeResponse | null>(null);
  const [formalComplaintText, setFormalComplaintText] = useState("");

  // Step 4 Submission & Receipt state
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<VoiceReceipt | null>(null);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const speakText = useCallback(
    (text: string, localeOverride?: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setMicFallbackMsg("Speech synthesis is unavailable on this browser.");
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang =
        localeOverride || bundle?.language.speech_locale || "hi-IN";
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [bundle?.language.speech_locale]
  );

  function stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }

  const handleScanComplete = useCallback(
    (result: ScanCaptureResult) => {
      setFrames(result.frames);
      setScannerMode(result.scannerMode);
      setCategory(result.analysis.detected_category);
      setSeverity(result.analysis.severity);
      setDamageHypothesis(result.analysis.damage_origin_hypothesis);
      setSafetyAlert(result.analysis.safety_alert);

      if (result.analysis.safety_alert.is_urgent) {
        speakText(result.analysis.safety_alert.prefix);
      }
    },
    [speakText]
  );

  function startVoiceCapture() {
    setMicFallbackMsg(null);
    if (typeof window === "undefined") return;

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setMicFallbackMsg(
        voiceStrings?.noise_fallback ||
          "Browser ASR unavailable. Please type your description below."
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = bundle?.language.speech_locale || "hi-IN";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript || "";
        if (spoken.trim()) {
          setRawTranscript((prev) => (prev ? `${prev} ${spoken}` : spoken));
        } else {
          setMicFallbackMsg(
            voiceStrings?.noise_fallback ||
              "Background noise made it hard to hear. Please retry or edit text."
          );
        }
      };
      recognition.onerror = () => {
        setMicFallbackMsg(
          voiceStrings?.noise_fallback ||
            "Microphone error or background noise detected. Please type below."
        );
        setIsListening(false);
      };
      recognition.onend = () => setIsListening(false);

      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setMicFallbackMsg(
        voiceStrings?.noise_fallback ||
          "Could not start microphone. Please type your complaint below."
      );
    }
  }

  async function runAsrInterpretation() {
    setErrorMsg(null);
    setProcessingAsr(true);
    try {
      if (!isOffline && token) {
        const res = await transcribeVoice(token, {
          raw_transcript: rawTranscript.trim() || null,
          audio_base64: rawTranscript.trim() ? null : "mock-audio-stream",
          language_code: langCode,
          scanner_category: category,
          scanner_severity: severity,
          landmarks_text: landmarksText.trim() || null,
        });
        setInterpreted(res);
        setCategory(res.detected_category);
        setSeverity(res.severity);
        setFormalComplaintText(res.tts_complaint_only_text);
        setDamageHypothesis(res.damage_origin_hypothesis);
        setSafetyAlert(res.safety_alert);
        if (res.noise_detected && res.noise_fallback_prompt) {
          setMicFallbackMsg(res.noise_fallback_prompt);
        }
      } else {
        const text =
          rawTranscript.trim() ||
          `${categories[category] || category} issue near ${
            landmarksText || wardId
          }`;
        const localRes: VoiceTranscribeResponse = {
          language_code: langCode,
          speech_locale: bundle?.language.speech_locale || "hi-IN",
          noise_detected: rawTranscript.trim().length < 4,
          noise_fallback_prompt: voiceStrings?.noise_fallback || null,
          raw_transcript: text,
          corrected_transcript: text,
          detected_category: category,
          detected_category_label: categories[category] || category,
          detected_state: "offline draft",
          severity,
          regional_complaint_text: text,
          tts_complaint_only_text: text,
          english_translation: text,
          confirm_prompt: (
            voiceStrings?.confirm_interpretation ||
            "I understood that {issue} is {state}. Is that correct?"
          )
            .replace("{issue}", categories[category] || category)
            .replace("{state}", "reported"),
          ready_to_submit_prompt:
            voiceStrings?.ready_to_submit ||
            "Your complaint is ready. Would you like to submit it?",
          damage_origin_hypothesis: damageHypothesis,
          safety_alert: safetyAlert || {
            is_urgent: severity === "high" || severity === "critical",
            prefix:
              voiceStrings?.safety_standard_prefix ||
              "Safety Note: Please keep these precautions in mind.",
            precautions: ["Stay clear of the hazard area."],
          },
          sla_hours: 48,
        };
        setInterpreted(localRes);
        setFormalComplaintText(localRes.tts_complaint_only_text);
      }
      setStep(3);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not interpret complaint."
      );
    } finally {
      setProcessingAsr(false);
    }
  }

  async function playComplaintOnlyTts() {
    const textToRead = formalComplaintText.trim();
    if (!textToRead) return;
    if (!isOffline && token) {
      try {
        const tts = await fetchComplaintOnlyTts(token, textToRead, langCode);
        speakText(tts.complaint_only_text, tts.speech_locale);
        return;
      } catch {
        // Fallback to direct speech synthesis
      }
    }
    speakText(textToRead);
  }

  async function handleFinalSubmit() {
    setErrorMsg(null);
    if (formalComplaintText.trim().length < 4) {
      setErrorMsg("Complaint text must be at least 4 characters.");
      return;
    }

    setSubmitting(true);
    try {
      if (!isOffline && token) {
        const res = await submitVoiceComplaint(token, {
          ward_id: wardId,
          category,
          severity,
          lat,
          lng,
          location_source: locationSource,
          scanner_mode: scannerMode,
          landmarks_text: landmarksText.trim() || wardId,
          language_code: langCode,
          raw_transcript: rawTranscript.trim() || formalComplaintText.trim(),
          corrected_transcript: formalComplaintText.trim(),
          regional_complaint_text: formalComplaintText.trim(),
          damage_origin_hypothesis: damageHypothesis,
          frames,
        });
        setReceipt(res.receipt);
        setVoiceNote(null);
        await applyServerPointsUpdate(res.receipt.total_reward_points);
      } else {
        await submitOrQueueComplaint(
          {
            ward_id: wardId,
            category,
            severity,
            lat,
            lng,
            location_source: locationSource,
            scanner_mode: scannerMode,
            landmarks_text: landmarksText.trim() || wardId,
            language_code: langCode,
            regional_complaint_text: formalComplaintText.trim(),
            raw_transcript: rawTranscript.trim() || formalComplaintText.trim(),
            corrected_transcript: formalComplaintText.trim(),
            damage_origin_hypothesis: damageHypothesis,
            media_data_url: frames[0] || null,
          },
          true
        );
        setQueuedNotice(
          shellStrings?.saved_offline_notice ||
            "Saved to IndexedDB offline queue. It will auto-sync when online."
        );
        setVoiceNote(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function resetFlow() {
    setStep(1);
    setFrames([]);
    setRawTranscript("");
    setFormalComplaintText("");
    setInterpreted(null);
    setReceipt(null);
    setQueuedNotice(null);
    setSafetyAlert(undefined);
  }

  return (
    <div className="space-y-4">
      {/* Header & 4-Step Progress Bar */}
      <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
              Screen 1 • 4-Step Voice Flow ({bundle?.language.native_name || "हिन्दी"})
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900">
              {bundle?.strings.home.voice_assistant || "AI Voice Assistant"}
            </h2>
          </div>

          {isSpeaking && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <VolumeX className="h-3.5 w-3.5" /> Stop Audio
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center text-[11px] font-bold">
          {[
            { num: 1 as const, title: "1. Scan" },
            { num: 2 as const, title: "2. Describe" },
            { num: 3 as const, title: "3. Confirm" },
            { num: 4 as const, title: "4. Receipt" },
          ].map((item) => (
            <button
              key={item.num}
              type="button"
              disabled={Boolean(receipt || queuedNotice)}
              onClick={() => setStep(item.num)}
              className={`rounded-xl py-1.5 transition ${
                step === item.num
                  ? "bg-teal-600 text-white shadow-xs"
                  : step > item.num
                  ? "bg-teal-200 text-teal-950"
                  : "bg-white/70 text-slate-500"
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>
      </div>

      {/* STEP 1: Welcome + 5s Problem Scanner */}
      {step === 1 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 p-3">
            <p className="text-sm text-slate-800">
              {voiceStrings?.welcome_scan ||
                "Welcome! Please open the 5s Problem Scanner and point your camera at the civic issue."}
            </p>
            <button
              type="button"
              onClick={() =>
                speakText(
                  voiceStrings?.welcome_scan ||
                    "Welcome to Civic Voice Intelligence."
                )
              }
              className="shrink-0 rounded-xl bg-teal-600 p-2 text-white"
              aria-label="Listen to welcome prompt"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>

          <FiveSecondScanner
            initialCategory={category}
            onScanComplete={handleScanComplete}
            onManualCategoryChange={(cat) => {
              setCategory(cat);
              setScannerMode("manual_category");
            }}
          />

          <button
            type="button"
            onClick={() => setStep(2)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-bold text-white hover:bg-teal-700"
          >
            Next: Describe Problem (Voice ASR)
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>
      )}

      {/* STEP 2: Describe Problem (ASR + Noise Correction) */}
      {step === 2 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-medium text-slate-800">
              {voiceStrings?.describe_problem ||
                "Please describe the problem naturally in your preferred language."}
            </p>
            <button
              type="button"
              onClick={() =>
                speakText(
                  voiceStrings?.describe_problem ||
                    "Please describe the problem."
                )
              }
              className="shrink-0 rounded-xl bg-teal-600 p-2 text-white"
              aria-label="Listen to describe prompt"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>

          {safetyAlert?.is_urgent && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-950">
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{safetyAlert.prefix}</span>
            </div>
          )}

          <button
            type="button"
            onClick={startVoiceCapture}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold ${
              isListening
                ? "bg-rose-600 text-white"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="h-4 w-4" /> Listening...
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" /> Tap to Speak (
                {bundle?.language.speech_locale || "hi-IN"})
              </>
            )}
          </button>

          {micFallbackMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{micFallbackMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="voice-raw-transcript"
              className="block text-xs font-semibold text-slate-700"
            >
              Spoken Transcript / Typed Fallback
            </label>
            <textarea
              id="voice-raw-transcript"
              rows={3}
              value={rawTranscript}
              onChange={(e) => setRawTranscript(e.target.value)}
              placeholder="Speak or type here (ASR noise correction runs automatically)..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="voice-landmark"
              className="block text-xs font-semibold text-slate-700"
            >
              Landmark (Optional)
            </label>
            <input
              id="voice-landmark"
              type="text"
              value={landmarksText}
              onChange={(e) => setLandmarksText(e.target.value)}
              placeholder="e.g., Near Sanganeri Gate Petrol Pump"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1 rounded-2xl border border-slate-300 px-4 py-3 text-xs font-bold text-slate-700"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
            <button
              type="button"
              disabled={processingAsr}
              onClick={runAsrInterpretation}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {processingAsr ? "Interpreting..." : "Next: Confirm Complaint"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: Confirm Interpretation + TTS Complaint-Only */}
      {step === 3 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2 rounded-xl bg-teal-50 p-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                AI Interpretation Check
              </div>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">
                {interpreted?.confirm_prompt ||
                  "Please confirm your formal complaint text below."}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                interpreted?.confirm_prompt &&
                speakText(interpreted.confirm_prompt)
              }
              className="shrink-0 rounded-xl bg-teal-600 p-2 text-white"
              aria-label="Listen to confirmation question"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>

          {/* Strict Complaint-Only TTS Card */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                Formal Complaint Text (TTS Complaint-Only)
              </span>
              <button
                type="button"
                onClick={playComplaintOnlyTts}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Listen (Complaint Only)
              </button>
            </div>
            <textarea
              rows={3}
              value={formalComplaintText}
              onChange={(e) => setFormalComplaintText(e.target.value)}
              className="w-full rounded-xl border border-indigo-200 bg-white p-3 text-sm text-slate-900"
            />
            {interpreted &&
              interpreted.raw_transcript &&
              interpreted.raw_transcript !== interpreted.corrected_transcript && (
                <p className="text-[11px] text-indigo-800">
                  ASR Noise-Corrected from: “{interpreted.raw_transcript}”
                </p>
              )}
          </div>

          {safetyAlert && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                safetyAlert.is_urgent
                  ? "border-rose-300 bg-rose-50 text-rose-950"
                  : "border-amber-200 bg-amber-50 text-amber-950"
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold">
                <ShieldAlert className="h-4 w-4" />
                <span>{safetyAlert.prefix}</span>
              </div>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {safetyAlert.precautions.map((p, idx) => (
                  <li key={idx}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="voice-ward-confirm"
                className="block text-xs font-semibold text-slate-700"
              >
                Ward
              </label>
              <select
                id="voice-ward-confirm"
                value={wardId}
                onChange={(e) => setWardId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
              >
                {wards.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="voice-category-confirm"
                className="block text-xs font-semibold text-slate-700"
              >
                Category ({severity})
              </label>
              <select
                id="voice-category-confirm"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
              >
                {Object.entries(categories).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1 rounded-2xl border border-slate-300 px-4 py-3 text-xs font-bold text-slate-700"
            >
              <ArrowLeft className="h-4 w-4" /> Edit Voice
            </button>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-bold text-white hover:bg-teal-700"
            >
              Yes, Looks Correct
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 4: Ready to Submit & Digital Receipt */}
      {step === 4 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          {!receipt && !queuedNotice ? (
            <>
              <div className="flex items-start justify-between gap-2 rounded-xl bg-emerald-50 p-3">
                <p className="text-sm font-semibold text-emerald-950">
                  {voiceStrings?.ready_to_submit ||
                    "Your complaint is ready. Would you like to submit it?"}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    speakText(
                      voiceStrings?.ready_to_submit ||
                        "Your complaint is ready to submit."
                    )
                  }
                  className="shrink-0 rounded-xl bg-emerald-600 p-2 text-white"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <div>
                  <strong>Category:</strong>{" "}
                  {categories[category] || category} ({severity})
                </div>
                <div>
                  <strong>Ward:</strong> {wardId} ({locationSource})
                </div>
                <div>
                  <strong>Scan Frames:</strong> {frames.length} ({scannerMode})
                </div>
                <p className="pt-1 text-sm font-medium text-slate-900">
                  “{formalComplaintText}”
                </p>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1 rounded-2xl border border-slate-300 px-4 py-3 text-xs font-bold text-slate-700"
                >
                  <ArrowLeft className="h-4 w-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleFinalSubmit}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {submitting
                    ? "Submitting..."
                    : isOffline
                    ? shellStrings?.save_offline || "Save Offline Draft"
                    : shellStrings?.submit_now || "Submit Complaint"}
                </button>
              </div>
            </>
          ) : receipt ? (
            <div className="space-y-3">
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-base font-bold">
                    <ReceiptText className="h-5 w-5 text-emerald-700" />
                    Official Civic Receipt
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      speakText(receipt.tts_complaint_only_text, receipt.speech_locale)
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Listen
                  </button>
                </div>

                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <strong>Receipt #:</strong>{" "}
                    <span className="font-mono">{receipt.receipt_number}</span>
                  </div>
                  <div>
                    <strong>Complaint ID:</strong>{" "}
                    <span className="font-mono font-bold">{receipt.complaint_id}</span>
                  </div>
                  <div>
                    <strong>Ward:</strong> {receipt.ward_name}
                  </div>
                  <div>
                    <strong>Department:</strong> {receipt.assigned_department}
                  </div>
                  <div>
                    <strong>Est. SLA:</strong> {receipt.estimated_sla_hours} hours
                  </div>
                  <div className="inline-flex items-center gap-1 font-bold text-amber-800">
                    <Award className="h-3.5 w-3.5" />+{receipt.points_awarded} pts (Total:{" "}
                    {receipt.total_reward_points})
                  </div>
                </div>
              </div>

              {receipt.safety_alert && (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    receipt.safety_alert.is_urgent
                      ? "border-rose-300 bg-rose-50 text-rose-950"
                      : "border-amber-200 bg-amber-50 text-amber-950"
                  }`}
                >
                  <div className="font-bold">{receipt.safety_alert.prefix}</div>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {receipt.safety_alert.precautions.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Link
                  href="/complaints"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white"
                >
                  <CheckCircle2 className="h-4 w-4" /> View in My Complaints
                </Link>
                <button
                  type="button"
                  onClick={resetFlow}
                  className="rounded-2xl border border-slate-300 px-4 py-3 text-xs font-bold text-slate-800"
                >
                  New Report
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <div className="flex items-center gap-2 text-sm font-bold">
                <WifiOff className="h-4 w-4" /> Queued Offline in IndexedDB
              </div>
              <p>{queuedNotice}</p>
              <div className="flex gap-2">
                <Link
                  href="/complaints"
                  className="rounded-xl bg-amber-500 px-3 py-2 font-bold text-slate-950"
                >
                  View Offline Queue
                </Link>
                <button
                  type="button"
                  onClick={resetFlow}
                  className="rounded-xl border border-amber-400 bg-white px-3 py-2 font-bold text-amber-950"
                >
                  New Report
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
