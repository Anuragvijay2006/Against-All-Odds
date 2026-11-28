"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
} from "lucide-react";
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
  const router = useRouter();
  const { bundle, langCode, voiceNote, setVoiceNote } = useCitizen();

  const [transcript, setTranscript] = useState(voiceNote?.transcript || "");
  const [selectedCategory, setSelectedCategory] = useState(
    voiceNote?.suggestedCategory || "damaged_road"
  );
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [micFallbackMsg, setMicFallbackMsg] = useState<string | null>(null);

  const voiceStrings = bundle?.strings.voice_flow;
  const categories = bundle?.strings.categories || {
    damaged_road: "Damaged Road",
    drainage: "Drainage Blockage",
    garbage: "Garbage Accumulation",
    water_leak: "Water Leak",
    broken_streetlight: "Broken Streetlight",
    infrastructure_damage: "Infrastructure Damage",
  };

  function speakPrompt(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setMicFallbackMsg("Speech synthesis is unavailable on this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = bundle?.language.speech_locale || "hi-IN";
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }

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
          "Browser speech recognition unavailable. Please type your description below."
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
          setTranscript((prev) => (prev ? `${prev} ${spoken}` : spoken));
        } else {
          setMicFallbackMsg(
            voiceStrings?.noise_fallback ||
              "Could not hear clearly. Please retry or type below."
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

  function continueToScanner() {
    setVoiceNote({
      transcript: transcript.trim(),
      languageCode: langCode,
      suggestedCategory: selectedCategory,
    });
    router.push("/scanner");
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
              Screen 1 • {bundle?.language.native_name || "हिन्दी"}
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900">
              {bundle?.strings.home.voice_assistant || "AI Voice Assistant"}
            </h2>
          </div>

          <button
            type="button"
            onClick={() =>
              isSpeaking
                ? stopSpeaking()
                : speakPrompt(
                    voiceStrings?.welcome_scan ||
                      "Welcome to Civic Voice Intelligence."
                  )
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-2 text-xs font-semibold text-white"
          >
            {isSpeaking ? (
              <>
                <VolumeX className="h-4 w-4" /> Stop
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4" /> Listen
              </>
            )}
          </button>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-800">
          {voiceStrings?.welcome_scan ||
            "Welcome to Civic Voice Intelligence! Please open the Problem Scanner and point your camera at the civic issue."}
        </p>
      </div>

      {/* Voice / Typed Description Capture */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            {voiceStrings?.describe_problem ||
              "Please describe the problem naturally in your preferred language."}
          </h3>
          <button
            type="button"
            onClick={() =>
              speakPrompt(
                voiceStrings?.describe_problem || "Please describe the problem."
              )
            }
            className="rounded-lg bg-slate-100 p-2 text-slate-700 hover:bg-slate-200"
            aria-label="Read prompt aloud"
          >
            <Volume2 className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={startVoiceCapture}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition ${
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
                <Mic className="h-4 w-4" /> Tap to Speak ({bundle?.language.speech_locale || "hi-IN"})
              </>
            )}
          </button>
        </div>

        {micFallbackMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{micFallbackMsg}</span>
          </div>
        )}

        <div>
          <label
            htmlFor="voice-transcript"
            className="block text-xs font-semibold text-slate-600"
          >
            Voice Transcript / Typed Fallback
          </label>
          <textarea
            id="voice-transcript"
            rows={4}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Describe the civic problem here (works offline too)..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-600">
            Suggested Issue Type
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {Object.entries(categories).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedCategory(key)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === key
                    ? "bg-teal-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={continueToScanner}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-bold text-white hover:bg-teal-700"
        >
          Continue to Problem Scanner &amp; GPS
          <ArrowRight className="h-4 w-4" />
        </button>
      </section>

      {/* Localized 4-Step Flow Preview */}
      {voiceStrings && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-1.5">
          <div className="font-bold uppercase tracking-wider text-slate-500">
            Multilingual Voice Flow Prompts Ready (Phase 2 Pipeline)
          </div>
          <p>
            <strong>Confirm:</strong> {voiceStrings.confirm_interpretation}
          </p>
          <p>
            <strong>Submit:</strong> {voiceStrings.ready_to_submit}
          </p>
        </section>
      )}
    </div>
  );
}
