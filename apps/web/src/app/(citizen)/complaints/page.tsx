"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  FileText,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  ComplaintItem,
  ResolutionFeedbackCallItem,
  fetchComplaintDetail,
  fetchMyFeedbackCalls,
  respondFeedbackCall,
} from "@/lib/api";
import { useCitizen } from "@/lib/citizenContext";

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
  const [selectedDetail, setSelectedDetail] = useState<ComplaintItem | null>(
    null
  );
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [feedbackCalls, setFeedbackCalls] = useState<ResolutionFeedbackCallItem[]>([]);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [busyCallId, setBusyCallId] = useState<string | null>(null);

  useEffect(() => {
    if (!token || isOffline) return;
    fetchMyFeedbackCalls(token)
      .then((res) => setFeedbackCalls(res.calls))
      .catch(() => {
        /* ignore offline */
      });
  }, [token, isOffline]);

  async function handleCallDecision(callId: string, satisfied: boolean) {
    if (!token || isOffline) return;
    setBusyCallId(callId);
    setCallNotice(null);
    try {
      const res = await respondFeedbackCall(token, callId, {
        satisfied,
        rating: satisfied ? 5 : 1,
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

  const shellStrings = bundle?.strings.citizen_shell;
  const visibleComplaints = filterMine
    ? complaints.filter((c) => c.is_own_complaint)
    : complaints;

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Screen 4 • Offline Queue &amp; Tracked Reports
          </span>
          <h2 className="mt-0.5 text-lg font-bold text-slate-900">
            {bundle?.strings.home.my_complaints || "My Complaints"}
          </h2>
        </div>

        <Link
          href="/scanner"
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
        >
          <Plus className="h-4 w-4" />
          New Report
        </Link>
      </div>

      {/* Pending Automated Resolution-Feedback Calls */}
      {feedbackCalls.some((c) => c.call_status === "queued") && (
        <section className="rounded-2xl border border-teal-300 bg-teal-50 p-4 space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-teal-950">
            <PhoneCall className="h-4 w-4 text-teal-700" />
            <span>Resolution Verification Call</span>
          </div>
          {callNotice && (
            <div className="rounded-xl bg-white px-3 py-2 font-semibold text-teal-900">
              {callNotice}
            </div>
          )}
          {feedbackCalls
            .filter((c) => c.call_status === "queued")
            .map((call) => (
              <div key={call.id} className="rounded-xl border border-teal-200 bg-white p-3 space-y-2">
                <div className="font-mono font-bold text-teal-700">{call.complaint_id}</div>
                <p className="text-slate-800">{call.prompt_script}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyCallId === call.id}
                    onClick={() => handleCallDecision(call.id, true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Yes, Fixed (+10 pts)
                  </button>
                  <button
                    type="button"
                    disabled={busyCallId === call.id}
                    onClick={() => handleCallDecision(call.id, false)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    No, Reopen Issue
                  </button>
                </div>
              </div>
            ))}
        </section>
      )}

      {/* IndexedDB Pending Offline Drafts */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            IndexedDB Offline Drafts ({drafts.length})
          </h3>
          {drafts.length > 0 && (
            <button
              type="button"
              disabled={isOffline || isSyncing}
              onClick={() => syncNow()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`}
              />
              {isSyncing
                ? shellStrings?.syncing || "Syncing..."
                : shellStrings?.sync_now || "Sync All Now"}
            </button>
          )}
        </div>

        {drafts.length === 0 ? (
          <p className="text-xs text-slate-500">
            No offline drafts pending. Reports created while offline are stored here in
            IndexedDB and auto-synced when connectivity returns.
          </p>
        ) : (
          <div className="space-y-2.5">
            {drafts.map((d) => (
              <div
                key={d.client_draft_id}
                className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-amber-900">
                    {bundle?.strings.categories[d.category] || d.category} •{" "}
                    {d.ward_id}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-950">
                      {d.sync_status}
                    </span>
                    <button
                      type="button"
                      aria-label="Delete draft"
                      onClick={() => deleteDraft(d.client_draft_id)}
                      className="rounded-lg p-1 text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-sm font-medium text-slate-900">
                  {d.regional_complaint_text}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-slate-600">
                  <span>Location: {d.location_source}</span>
                  <span>• Scanner: {d.scanner_mode}</span>
                  <span>
                    • Saved {new Date(d.created_offline_at).toLocaleTimeString()}
                  </span>
                </div>
                {d.last_error && (
                  <p className="mt-1 text-[11px] font-medium text-rose-700">
                    Last retry note: {d.last_error}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Synced / Cached Complaints */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <FileText className="h-4 w-4 text-teal-600" />
            Tracked Complaints ({visibleComplaints.length})
          </h3>
          <button
            type="button"
            onClick={() => setFilterMine((v) => !v)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
              filterMine
                ? "bg-teal-600 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {filterMine ? "My Reports Only" : "All Ward Reports"}
          </button>
        </div>

        <div className="space-y-2.5">
          {visibleComplaints.map((c) => {
            const expanded = selectedDetail?.id === c.id;
            return (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 p-3.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => openDetail(c)}
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-teal-700">
                      {c.id}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800">
                      {bundle?.strings.statuses[c.status] || c.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-slate-900">
                    {c.regional_complaint_text}
                  </p>
                  {c.english_translation && (
                    <p className="mt-1 italic text-slate-600">
                      EN: {c.english_translation}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-500">
                    <span>
                      {bundle?.strings.categories[c.category] || c.category}
                    </span>
                    <span>• {c.ward_id}</span>
                    {c.location_precision && (
                      <span>• {c.location_precision} GPS</span>
                    )}
                    {loadingDetailId === c.id && <span>• Loading...</span>}
                  </div>
                </button>

                {expanded && selectedDetail && (
                  <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                    {selectedDetail.safety_precautions?.length > 0 && (
                      <div className="rounded-xl bg-amber-50 p-2.5 text-amber-950">
                        <div className="flex items-center gap-1 font-bold">
                          <ShieldAlert className="h-3.5 w-3.5" />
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
                        <div className="flex items-center gap-1 font-bold text-slate-700">
                          <Clock className="h-3.5 w-3.5" />
                          Status Timeline
                        </div>
                        <ul className="mt-1 space-y-1 text-slate-600">
                          {selectedDetail.history.map((h) => (
                            <li key={h.id}>
                              <strong>{h.new_status}</strong> — {h.note}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selectedDetail.media &&
                      selectedDetail.media.some((m) => m.media_type === "resolution_photo") && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                          <div className="mb-1 text-[11px] font-bold text-emerald-900">
                            Resolution Proof Photo (After Repair)
                          </div>
                          {selectedDetail.media
                            .filter((m) => m.media_type === "resolution_photo")
                            .map((m) => (
                              <img
                                key={m.id}
                                src={m.url}
                                alt={`Resolution proof for ${selectedDetail.id}`}
                                className="h-32 w-full rounded-lg bg-slate-900 object-contain"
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
