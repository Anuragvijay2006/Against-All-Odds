"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  Mic,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Volume2,
} from "lucide-react";
import {
  ComplaintItem,
  ResolutionFeedbackCallItem,
  fetchComplaintDetail,
  fetchMyFeedbackCalls,
  respondFeedbackCall,
} from "@/lib/api";
import { useCitizen } from "@/lib/citizenContext";
import { createSpeechRecognition, speakAloud } from "@/lib/speech";

const JOURNEY_STEPS = ["Submitted", "Under Review", "Assigned", "In Progress", "Resolved"];

export default function MyComplaintsScreen() {
  const {
    token,
    bundle,
    complaints,
    drafts,
    isOffline,
    isSyncing,
    syncNow,
    deleteDraft,
    refreshComplaints,
  } = useCitizen();

  const [filterMine, setFilterMine] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<ComplaintItem | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [feedbackCalls, setFeedbackCalls] = useState<ResolutionFeedbackCallItem[]>([]);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [busyCallId, setBusyCallId] = useState<string | null>(null);
  const [listeningCallId, setListeningCallId] = useState<string | null>(null);

  const shellStrings = bundle?.strings.citizen_shell;
  const visibleComplaints = filterMine
    ? complaints.filter((c) => c.is_own_complaint)
    : complaints;

  useEffect(() => {
    if (!token || isOffline) return;
    fetchMyFeedbackCalls(token)
      .then((res) => setFeedbackCalls(res.calls))
      .catch(() => {
        /* ignore offline */
      });
  }, [token, isOffline]);

  async function openDetail(item: ComplaintItem) {
    if (selectedDetail?.id === item.id) {
      setSelectedDetail(null);
      return;
    }
    if (isOffline || !token) {
      setSelectedDetail(item);
      return;
    }
    setLoadingDetailId(item.id);
    try {
      const res = await fetchComplaintDetail(token, item.id);
      setSelectedDetail(res.complaint);
    } catch {
      setSelectedDetail(item);
    } finally {
      setLoadingDetailId(null);
    }
  }

  async function handleCallDecision(callId: string, satisfied: boolean, replyNote?: string) {
    if (!token || isOffline) return;
    setBusyCallId(callId);
    setCallNotice(null);
    try {
      const res = await respondFeedbackCall(token, callId, {
        satisfied,
        rating: satisfied ? 5 : 1,
        dtmf_or_voice_reply: replyNote,
      });
      setCallNotice(
        res.auto_reopened
          ? `Report ${res.call.complaint_id} automatically reopened for inspection.`
          : `Confirmed fixed! +${res.citizen_points_awarded} Civic Points awarded.`
      );
      const refreshed = await fetchMyFeedbackCalls(token);
      setFeedbackCalls(refreshed.calls);
      await refreshComplaints();
    } catch {
      /* ignore */
    } finally {
      setBusyCallId(null);
    }
  }

  function handleVoiceCallReply(call: ResolutionFeedbackCallItem) {
    const rec = createSpeechRecognition(call.speech_locale);
    if (!rec) {
      setCallNotice("Mic voice recognition unavailable — use the Yes / Reopen buttons below.");
      return;
    }
    setListeningCallId(call.id);
    rec.onresult = (ev) => {
      const text = ev.results[0]?.[0]?.transcript?.toLowerCase() || "";
      if (!text) return;
      const isNo =
        text.includes("no") ||
        text.includes("not") ||
        text.includes("reopen") ||
        text.includes("नहीं") ||
        text.includes("nahi") ||
        text.includes("2");
      rec.stop();
      setListeningCallId(null);
      handleCallDecision(call.id, !isNo, `Voice reply: "${text}"`);
    };
    rec.onerror = () => setListeningCallId(null);
    rec.onend = () => setListeningCallId(null);
    try {
      rec.start();
    } catch {
      setListeningCallId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#668075] hover:text-[#147d61]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
          <h2 className="font-display mt-0.5 text-xl font-extrabold text-[#18332d]">
            {bundle?.strings.home.my_complaints || "My Reports"}
          </h2>
        </div>

        <Link
          href="/scanner"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#153f34] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0e604b]"
        >
          <Plus className="h-4 w-4" />
          New Report
        </Link>
      </div>

      {/* Interactive AI Resolution-Feedback Verification Call Card */}
      {feedbackCalls.some((c) => c.call_status === "queued") && (
        <section className="rounded-[18px] border border-[#e0eee4] bg-[#eff7f1] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-bold text-[#0e604b]">
              <PhoneCall className="h-4 w-4 text-[#147d61]" />
              AI Resolution Verification Call
            </span>
            <span className="rounded-full bg-[#d9eee1] px-2.5 py-0.5 text-[10px] font-bold text-[#197754]">
              Action Needed
            </span>
          </div>
          {callNotice && (
            <div className="rounded-xl border border-[#e0eee4] bg-white px-3 py-2 font-semibold text-[#18332d]">
              {callNotice}
            </div>
          )}
          {feedbackCalls
            .filter((c) => c.call_status === "queued")
            .map((call) => (
              <div
                key={call.id}
                className="rounded-[14px] border border-[#e8ede8] bg-white p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#147d61]">{call.complaint_id}</span>
                  <button
                    type="button"
                    onClick={() => speakAloud(call.prompt_script, call.speech_locale)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#e7f3ed] px-2.5 py-1 font-semibold text-[#0e604b] hover:bg-[#d9eee1]"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Listen Call
                  </button>
                </div>
                <p className="leading-relaxed text-[#18332d]">{call.prompt_script}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyCallId === call.id}
                    onClick={() => handleCallDecision(call.id, true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#147d61] px-3 py-1.5 font-semibold text-white hover:bg-[#0e604b]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Yes, Fixed (+10 pts)
                  </button>
                  <button
                    type="button"
                    disabled={busyCallId === call.id}
                    onClick={() => handleCallDecision(call.id, false)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#ffefed] px-3 py-1.5 font-semibold text-[#a73d37]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    No, Reopen
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVoiceCallReply(call)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#e8ede8] bg-[#f7f9f6] px-3 py-1.5 font-semibold text-[#18332d]"
                  >
                    <Mic className="h-3.5 w-3.5 text-[#147d61]" />
                    {listeningCallId === call.id ? "Listening..." : "Speak Reply"}
                  </button>
                </div>
              </div>
            ))}
        </section>
      )}

      {/* IndexedDB Pending Offline Drafts */}
      {drafts.length > 0 && (
        <section className="rounded-[18px] border border-[#ebd9b8] bg-[#fff8ec] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[#796344]">
              Offline Drafts ({drafts.length})
            </h3>
            <button
              type="button"
              disabled={isOffline || isSyncing}
              onClick={() => syncNow()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#d59a41] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              {isSyncing ? shellStrings?.syncing || "Syncing..." : shellStrings?.sync_now || "Sync Now"}
            </button>
          </div>
          {drafts.map((d) => (
            <div
              key={d.client_draft_id}
              className="flex items-start justify-between gap-2 rounded-xl border border-[#ebd9b8] bg-white p-3 text-xs"
            >
              <div>
                <div className="font-semibold text-[#18332d]">{d.regional_complaint_text}</div>
                <div className="mt-1 text-[11px] text-[#76847e]">
                  {d.ward_id} • {d.sync_status}
                </div>
              </div>
              <button
                type="button"
                aria-label="Delete draft"
                onClick={() => deleteDraft(d.client_draft_id)}
                className="rounded-lg p-1 text-[#a73d37] hover:bg-[#ffefed]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Tracked Reports List (Sample 02 Inspired Journey Cards) */}
      <section className="rounded-[20px] border border-[#e8ede8] bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-[#18332d]">
            Tracked Reports ({visibleComplaints.length})
          </h3>
          <button
            type="button"
            onClick={() => setFilterMine((v) => !v)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              filterMine
                ? "bg-[#e7f3ed] text-[#0e604b]"
                : "bg-[#f5f7f2] text-[#76847e]"
            }`}
          >
            {filterMine ? "My Reports Only" : "All Ward Reports"}
          </button>
        </div>

        <div className="space-y-3">
          {visibleComplaints.map((c) => {
            const expanded = selectedDetail?.id === c.id;
            const currentStepIdx = Math.max(0, JOURNEY_STEPS.indexOf(c.status));
            return (
              <div
                key={c.id}
                className="rounded-[16px] border border-[#e0eee4] bg-[#eff7f1]/50 p-4 text-xs transition"
              >
                <button
                  type="button"
                  onClick={() => openDetail(c)}
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#d9eee1] px-2.5 py-0.5 text-[11px] font-bold text-[#197754]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#197754]" />
                      {bundle?.strings.statuses[c.status] || c.status}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#829089]">
                      {c.id}
                    </span>
                  </div>

                  <p className="mt-2 font-display text-sm font-bold text-[#18332d]">
                    {bundle?.strings.categories[c.category] || c.category}
                  </p>
                  <p className="mt-0.5 text-xs text-[#4d6259]">
                    {c.regional_complaint_text}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#77847d]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-[#147d61]" />
                      {c.landmarks_text || c.ward_id}
                    </span>
                    {loadingDetailId === c.id && <span>• Loading...</span>}
                  </div>
                </button>

                {expanded && selectedDetail && (
                  <div className="mt-3 space-y-3 rounded-[14px] border border-[#e8ede8] bg-white p-3.5">
                    {/* Vertical Report Journey */}
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#76847e]">
                        Your report journey
                      </div>
                      <ol className="mt-2 space-y-2 border-l border-[#dce5dd] pl-4">
                        {JOURNEY_STEPS.map((st, idx) => {
                          const done = idx < currentStepIdx || selectedDetail.status === "Resolved";
                          const current = idx === currentStepIdx && selectedDetail.status !== "Resolved";
                          return (
                            <li key={st} className="relative flex items-center justify-between text-xs">
                              <span
                                className={`absolute -left-[22px] flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] font-bold ${
                                  done || current
                                    ? "bg-[#d9eee1] text-[#187554]"
                                    : "bg-[#f1f3ef] text-[#a3ada6]"
                                }`}
                              >
                                {done ? <Check className="h-2.5 w-2.5" /> : current ? "•" : idx + 1}
                              </span>
                              <span
                                className={
                                  done || current
                                    ? "font-bold text-[#18332d]"
                                    : "text-[#85918c]"
                                }
                              >
                                {bundle?.strings.statuses[st] || st}
                              </span>
                            </li>
                          );
                        })}
                      </ol>
                    </div>

                    {selectedDetail.safety_precautions?.length > 0 && (
                      <div className="rounded-xl bg-[#fff8ec] p-2.5 text-[#796344]">
                        <div className="flex items-center gap-1 font-bold">
                          <ShieldAlert className="h-3.5 w-3.5 text-[#c3903e]" />
                          Safety Precautions
                        </div>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5">
                          {selectedDetail.safety_precautions.map((tip, i) => (
                            <li key={i}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selectedDetail.history && selectedDetail.history.length > 0 && (
                      <div>
                        <div className="flex items-center gap-1 font-bold text-[#18332d]">
                          <Clock className="h-3.5 w-3.5 text-[#147d61]" />
                          Status Timeline
                        </div>
                        <ul className="mt-1 space-y-1 text-[#76847e]">
                          {selectedDetail.history.map((h) => (
                            <li key={h.id}>
                              <strong className="text-[#18332d]">{h.new_status}</strong> — {h.note}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selectedDetail.media &&
                      selectedDetail.media.some((m) => m.media_type === "resolution_photo") && (
                        <div className="rounded-xl border border-[#e0eee4] bg-[#eff7f1] p-2.5">
                          <div className="mb-1 text-[11px] font-bold text-[#0e604b]">
                            Resolution Proof Photo (After Repair)
                          </div>
                          {selectedDetail.media
                            .filter((m) => m.media_type === "resolution_photo")
                            .map((m) => (
                              <img
                                key={m.id}
                                src={m.url}
                                alt={`Resolution proof for ${selectedDetail.id}`}
                                className="h-32 w-full rounded-lg bg-[#18332d] object-contain"
                              />
                            ))}
                        </div>
                      )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
