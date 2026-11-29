"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Camera,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Upload,
} from "lucide-react";
import { AuthorityShell } from "@/components/AuthorityShell";
import {
  AuthorityDashboardResponse,
  AuthorityWorkflowItem,
  UserPublic,
  fetchAuthorityDashboard,
  loginDemo,
  updateComplaintWorkflowStatus,
} from "@/lib/api";
import { speakAloud, stopSpeaking } from "@/lib/speech";

const SAMPLE_RESOLUTION_PHOTO =
  "data:image/jpeg;base64,CVI_JMC_AFTER_REPAIR_VERIFIED_RESOLUTION_PROOF_SAMPLE_2026";

const INSPECTOR_WAVEFORM = [
  10, 18, 26, 14, 24, 30, 12, 22, 28, 16, 20, 26, 14, 24, 18, 22, 12, 16,
];

export default function AuthorityDashboardPage() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<UserPublic | null>(null);
  const [dashboard, setDashboard] = useState<AuthorityDashboardResponse | null>(null);

  const [wardFilter, setWardFilter] = useState<string>("ALL");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [queueTab, setQueueTab] = useState<"All" | "Urgent" | "Open" | "Resolved">("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playingVoice, setPlayingVoice] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [aiVerifySummary, setAiVerifySummary] = useState<string | null>(null);

  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [deptById, setDeptById] = useState<Record<string, string>>({});
  const [photosById, setPhotosById] = useState<Record<string, string>>({});

  const loadDashboard = useCallback(
    async (activeToken: string, wardId: string, dept: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAuthorityDashboard(activeToken, {
          wardId,
          department: dept,
        });
        setDashboard(res);
        setSelectedId((prev) =>
          prev && res.items.some((i) => i.id === prev) ? prev : res.items[0]?.id || null
        );
      } catch (err) {
        setDashboard(null);
        setErrorMsg(err instanceof Error ? err.message : "Failed to load authority dashboard.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    async function init() {
      try {
        const auth = await loginDemo("officer@cvi.in", "authority123");
        setToken(auth.access_token);
        setUser(auth.user);
        await loadDashboard(auth.access_token, "ALL", "ALL");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Backend unavailable on port 8000.");
        setLoading(false);
      }
    }
    init();
    return () => stopSpeaking();
  }, [loadDashboard]);

  async function handleRoleSwitch(email: string, pass: string) {
    setNotice(null);
    setAiVerifySummary(null);
    try {
      const auth = await loginDemo(email, pass);
      setToken(auth.access_token);
      setUser(auth.user);
      await loadDashboard(auth.access_token, wardFilter, deptFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Role switch failed.");
    }
  }

  const filteredItems = useMemo(() => {
    if (!dashboard) return [];
    return dashboard.items.filter((item) => {
      if (queueTab === "Urgent") return item.severity === "critical" || item.severity === "high";
      if (queueTab === "Open") return item.status !== "Resolved";
      if (queueTab === "Resolved") return item.status === "Resolved";
      return true;
    });
  }, [dashboard, queueTab]);

  const selectedItem = useMemo(() => {
    return (
      filteredItems.find((i) => i.id === selectedId) ||
      filteredItems[0] ||
      dashboard?.items[0] ||
      null
    );
  }, [filteredItems, selectedId, dashboard]);

  async function handleTransition(item: AuthorityWorkflowItem, nextStatus: string) {
    if (!token) return;
    const resolutionPhoto = photosById[item.id];
    if (nextStatus === "Resolved" && !item.has_resolution_photo && !resolutionPhoto) {
      setErrorMsg(
        `Upload or attach an after-repair resolution photo for ${item.id} before marking it Resolved.`
      );
      return;
    }

    setBusyId(item.id);
    setErrorMsg(null);
    setNotice(null);
    setAiVerifySummary(null);
    try {
      const res = await updateComplaintWorkflowStatus(token, item.id, {
        new_status: nextStatus,
        assigned_department: deptById[item.id] || item.assigned_department || undefined,
        note: notesById[item.id] || undefined,
        resolution_photo_data_url: resolutionPhoto || undefined,
        sync_cluster: true,
      });
      const ver = res.resolution_photo?.resolution_verification;
      if (ver) {
        setAiVerifySummary(
          `Gemini Before-vs-After Photo Verification (${Math.round(ver.match_score * 100)}%): ${
            ver.verification_summary
          }`
        );
      }
      const clusterMsg =
        res.synced_cluster_ids.length > 0
          ? ` • Synced clustered IDs: ${res.synced_cluster_ids.join(", ")}`
          : "";
      const ptsMsg =
        res.citizen_points_awarded > 0
          ? ` • +${res.citizen_points_awarded} citizen points awarded`
          : "";
      setNotice(
        `${res.complaint_id}: ${res.old_status} → ${res.new_status}${ptsMsg}${clusterMsg}`
      );
      setNotesById((prev) => ({ ...prev, [item.id]: "" }));
      setPhotosById((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      await loadDashboard(token, wardFilter, deptFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Workflow update failed.");
    } finally {
      setBusyId(null);
    }
  }

  function handleFilePhoto(complaintId: string, file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotosById((prev) => ({ ...prev, [complaintId]: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  function toggleVoiceReport(item: AuthorityWorkflowItem) {
    if (playingVoice) {
      stopSpeaking();
      setPlayingVoice(false);
      return;
    }
    speakAloud(item.english_translation || item.regional_complaint_text, "en-IN", {
      onStart: () => setPlayingVoice(true),
      onEnd: () => setPlayingVoice(false),
    });
  }

  const maxCategoryCount = Math.max(
    1,
    ...(dashboard?.analytics.by_category.map((c) => c.total) || [1])
  );
  const maxTrendCount = Math.max(
    1,
    ...(dashboard?.analytics.trend_series.map((t) => Math.max(t.submitted, t.resolved)) || [1])
  );

  const priorityPill = (sev: string) => {
    if (sev === "critical" || sev === "high") return "bg-[#fde9e7] text-[#ba4a41]";
    if (sev === "moderate") return "bg-[#fff2dd] text-[#a97525]";
    return "bg-[#edf2ee] text-[#75827a]";
  };

  return (
    <AuthorityShell
      user={user}
      openCount={dashboard?.kpis.open_complaints}
      onSwitchAccount={handleRoleSwitch}
    >
      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#d9eee1] bg-[#eff7f1] px-4 py-2.5 text-xs font-semibold text-[#0e604b]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded px-2 py-0.5 text-[#147d61] hover:bg-[#d9eee1]"
          >
            Dismiss
          </button>
        </div>
      )}

      {aiVerifySummary && (
        <div className="flex items-start gap-2 rounded-xl border border-[#e0eee4] bg-[#e7f3ed] px-4 py-2.5 text-xs font-semibold text-[#0e604b]">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#147d61]" />
          <span>{aiVerifySummary}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-[#f5c7c2] bg-[#ffefed] p-3.5 text-xs text-[#a73d37]">
          <div className="flex items-center gap-2 font-bold">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Authority Access / Workflow Notice</span>
          </div>
          <p className="mt-1">{errorMsg}</p>
        </div>
      )}

      {dashboard && (
        <>
          {/* Sample 03 3-Column KPI Strip */}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-[12px] border border-[#e9eee9] bg-white p-4">
              <div className="text-xs font-medium text-[#76847e]">Open reports</div>
              <div className="font-display mt-1 text-3xl font-extrabold text-[#18332d]">
                {String(dashboard.kpis.open_complaints).padStart(2, "0")}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-[#16805e]">
                {dashboard.kpis.total_complaints} total reports tracked
              </div>
            </div>

            <div className="rounded-[12px] border border-[#e9eee9] bg-white p-4">
              <div className="text-xs font-medium text-[#76847e]">Need attention</div>
              <div className="font-display mt-1 text-3xl font-extrabold text-[#18332d]">
                {String(dashboard.kpis.sla_breach_count).padStart(2, "0")}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-[#a97730]">
                SLA exceeded • Avg {dashboard.kpis.avg_resolution_hours}h resolution
              </div>
            </div>

            <div className="rounded-[12px] border border-[#e9eee9] bg-white p-4">
              <div className="text-xs font-medium text-[#76847e]">Resolved</div>
              <div className="font-display mt-1 text-3xl font-extrabold text-[#18332d]">
                {dashboard.kpis.resolved_count}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-[#16805e]">
                ↑ {dashboard.kpis.resolution_rate}% rate • {dashboard.kpis.resolution_photos_count} proof photos
              </div>
            </div>
          </section>

          {/* Split Triage Table + Selected Report Inspector (Sample 03 Layout) */}
          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* Incoming Reports Table */}
            <div className="rounded-[14px] border border-[#e9eee9] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#18332d]">
                  Incoming reports ·{" "}
                  <span className="font-medium text-[#76847e]">
                    {filteredItems.length} shown
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(["All", "Urgent", "Open", "Resolved"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setQueueTab(tab)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        queueTab === tab
                          ? "bg-[#e8f3ec] text-[#17694f]"
                          : "text-[#76847e] hover:bg-[#f5f7f2]"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => loadDashboard(token, wardFilter, deptFilter)}
                    aria-label="Refresh dashboard"
                    className="rounded-lg border border-[#e8ede8] p-1 text-[#76847e] hover:text-[#18332d]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <select
                  aria-label="Filter by ward"
                  value={wardFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setWardFilter(next);
                    loadDashboard(token, next, deptFilter);
                  }}
                  className="rounded-lg border border-[#e8ede8] bg-[#fafbf9] px-2.5 py-1.5 text-[11px] font-semibold text-[#18332d]"
                >
                  <option value="ALL">All Wards</option>
                  <option value="WARD-JPR-14">Ward 14 - Johari Bazaar</option>
                  <option value="WARD-JPR-18">Ward 18 - Malviya Nagar</option>
                  <option value="WARD-JPR-22">Ward 22 - Mansarovar</option>
                  <option value="WARD-JPR-09">Ward 09 - MI Road</option>
                </select>

                <select
                  aria-label="Filter by department"
                  value={deptFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDeptFilter(next);
                    loadDashboard(token, wardFilter, next);
                  }}
                  className="rounded-lg border border-[#e8ede8] bg-[#fafbf9] px-2.5 py-1.5 text-[11px] font-semibold text-[#18332d]"
                >
                  <option value="ALL">All Departments</option>
                  {dashboard.filters.departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#edf0eb] text-[10px] font-bold uppercase tracking-wider text-[#85918c]">
                      <th className="py-2 pr-2">ISSUE</th>
                      <th className="py-2 pr-2">PRIORITY</th>
                      <th className="py-2 pr-2">STATUS</th>
                      <th className="py-2">ASSIGNED</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f4f0]">
                    {filteredItems.map((item) => {
                      const active = selectedItem?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedId(item.id)}
                          className={`cursor-pointer transition ${
                            active ? "bg-[#f1f8f3]" : "hover:bg-[#fafbf9]"
                          }`}
                        >
                          <td className="py-2.5 pr-2">
                            <div className="font-bold text-[#18332d]">{item.category.replace("_", " ")}</div>
                            <div className="text-[11px] text-[#76847e]">
                              {item.landmarks_text || item.ward_id} · {item.id}
                            </div>
                          </td>
                          <td className="py-2.5 pr-2">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${priorityPill(
                                item.severity
                              )}`}
                            >
                              {item.severity}
                            </span>
                          </td>
                          <td className="py-2.5 pr-2 text-[11px] font-semibold text-[#18332d]">
                            {item.status}
                          </td>
                          <td className="py-2.5 text-[11px] text-[#76847e]">
                            {item.assigned_department || "— Unassigned"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Selected Report Inspector */}
            {selectedItem && (
              <aside className="rounded-[14px] border border-[#e9eee9] bg-white p-4 text-xs space-y-3.5">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#85918c]">
                    SELECTED REPORT · {selectedItem.id}
                  </div>
                  <h2 className="font-display mt-1 text-base font-extrabold capitalize text-[#18332d]">
                    {selectedItem.category.replace("_", " ")}
                  </h2>
                  <p className="text-[11px] text-[#76847e]">
                    {selectedItem.ward_name} · GPS {selectedItem.lat.toFixed(4)},{" "}
                    {selectedItem.lng.toFixed(4)}
                  </p>
                </div>

                {/* Play Voice Report + Waveform */}
                <div className="rounded-[12px] bg-[#eaf4ee] p-2.5 space-y-2">
                  <button
                    type="button"
                    onClick={() => toggleVoiceReport(selectedItem)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <span className="flex items-center gap-2 font-bold text-[#0e604b]">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#177a5c] text-white">
                        {playingVoice ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        )}
                      </span>
                      {playingVoice ? "Playing voice report" : "Play voice report"}
                    </span>
                    <span className="font-mono text-[11px] text-[#84978c]">
                      {selectedItem.status}
                    </span>
                  </button>

                  <div aria-hidden="true" className="flex h-6 items-center justify-center gap-1">
                    {INSPECTOR_WAVEFORM.map((h, i) => (
                      <span
                        key={i}
                        className={`w-[2.5px] rounded-full bg-[#72b594] ${
                          playingVoice ? "animate-pulse" : ""
                        }`}
                        style={{ height: `${Math.min(22, h)}px` }}
                      />
                    ))}
                  </div>
                </div>

                {/* AI-Generated Transcript */}
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#85918c]">
                    AI-GENERATED TRANSCRIPT
                  </div>
                  <div className="mt-1 rounded-[10px] border border-[#edf0eb] bg-[#fafbf9] p-3 text-xs leading-relaxed text-[#18332d]">
                    “{selectedItem.english_translation}”
                  </div>
                  <p className="mt-1 text-[11px] text-[#76847e]">
                    Original: {selectedItem.regional_complaint_text}
                  </p>
                </div>

                {/* Before vs After Photos (Gemini Vision Verified) */}
                {(selectedItem.media.length > 0 || photosById[selectedItem.id]) && (
                  <div className="grid grid-cols-2 gap-2">
                    {selectedItem.media
                      .filter((m) => m.media_type === "scan_photo")
                      .slice(0, 1)
                      .map((m) => (
                        <div
                          key={m.id}
                          className="rounded-xl border border-[#e8ede8] bg-[#fafbf9] p-1.5"
                        >
                          <div className="mb-1 text-[10px] font-bold text-[#76847e]">
                            Before (Citizen Scan)
                          </div>
                          <img
                            src={m.url}
                            alt={`Before scan ${selectedItem.id}`}
                            className="h-24 w-full rounded-lg bg-[#18332d] object-contain"
                          />
                        </div>
                      ))}

                    {(photosById[selectedItem.id] ||
                      selectedItem.media.some((m) => m.media_type === "resolution_photo")) && (
                      <div className="rounded-xl border border-[#e0eee4] bg-[#eff7f1] p-1.5">
                        <div className="mb-1 text-[10px] font-bold text-[#0e604b]">
                          After (Resolution Proof)
                        </div>
                        <img
                          src={
                            photosById[selectedItem.id] ||
                            selectedItem.media.filter((m) => m.media_type === "resolution_photo").slice(-1)[0]?.url
                          }
                          alt={`Resolution proof ${selectedItem.id}`}
                          className="h-24 w-full rounded-lg bg-[#18332d] object-contain"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Route to Department & Workflow Actions */}
                <div className="space-y-2 border-t border-[#edf0eb] pt-3">
                  <label className="block text-[11px] font-semibold text-[#76847e]">
                    Route to department
                  </label>
                  <select
                    aria-label="Route to department"
                    value={
                      deptById[selectedItem.id] ??
                      selectedItem.assigned_department ??
                      "Roads & Drainage"
                    }
                    onChange={(e) =>
                      setDeptById((prev) => ({
                        ...prev,
                        [selectedItem.id]: e.target.value,
                      }))
                    }
                    className="w-full rounded-[10px] border border-[#e8ede8] bg-[#fafbf9] px-3 py-2 text-xs font-semibold text-[#18332d]"
                  >
                    {dashboard.filters.departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    placeholder="Officer work order / resolution note..."
                    value={notesById[selectedItem.id] || ""}
                    onChange={(e) =>
                      setNotesById((prev) => ({
                        ...prev,
                        [selectedItem.id]: e.target.value,
                      }))
                    }
                    className="w-full rounded-[10px] border border-[#e8ede8] px-3 py-1.5 text-xs text-[#18332d]"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#e8ede8] bg-[#fafbf9] px-2.5 py-1.5 text-[11px] font-semibold text-[#18332d] hover:bg-[#f1f5f1]">
                      <Upload className="h-3.5 w-3.5 text-[#147d61]" />
                      Upload Proof
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleFilePhoto(selectedItem.id, e.target.files?.[0])
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPhotosById((prev) => ({
                          ...prev,
                          [selectedItem.id]: SAMPLE_RESOLUTION_PHOTO,
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#e0eee4] bg-[#e7f3ed] px-2.5 py-1.5 text-[11px] font-semibold text-[#0e604b]"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {photosById[selectedItem.id] ? "Proof Ready" : "Sample Proof"}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedItem.allowed_next_statuses.map((nextSt) => (
                      <button
                        key={nextSt}
                        type="button"
                        disabled={busyId === selectedItem.id}
                        onClick={() => handleTransition(selectedItem, nextSt)}
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-[10px] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50 ${
                          nextSt === "Resolved"
                            ? "bg-[#17694f] hover:bg-[#0e604b]"
                            : nextSt === "Reopened"
                            ? "bg-[#ba4a41]"
                            : "bg-[#153f34] hover:bg-[#0e604b]"
                        }`}
                      >
                        {nextSt === "Resolved" && <CheckCircle2 className="h-3.5 w-3.5" />}
                        {nextSt === "Resolved" ? "Resolve + AI Verify" : nextSt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* History */}
                {selectedItem.history.length > 0 && (
                  <div className="border-t border-[#edf0eb] pt-2.5">
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#85918c]">
                      <Clock className="h-3 w-3" />
                      Audit Trail
                    </div>
                    <ul className="mt-1 space-y-1 text-[11px] text-[#76847e]">
                      {selectedItem.history.slice(-3).map((h) => (
                        <li key={h.id}>
                          <strong className="text-[#18332d]">{h.new_status}</strong> — {h.note}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </aside>
            )}
          </section>

          {/* Visual Analytics Charts */}
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-[14px] border border-[#e9eee9] bg-white p-4 space-y-3">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#76847e]">
                <BarChart3 className="h-4 w-4 text-[#147d61]" />
                Category Volume &amp; Resolution
              </h2>
              <div className="space-y-2.5">
                {dashboard.analytics.by_category.map((cat) => {
                  const totalPct = Math.round((cat.total / maxCategoryCount) * 100);
                  const resPct = Math.round((cat.resolved / maxCategoryCount) * 100);
                  return (
                    <div key={cat.category} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between font-semibold text-[#18332d]">
                        <span>{cat.category}</span>
                        <span className="text-[#76847e]">
                          {cat.resolved}/{cat.total} resolved
                        </span>
                      </div>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#edf1ec]">
                        <div
                          className="h-full rounded-full bg-[#cfe0d5]"
                          style={{ width: `${totalPct}%` }}
                        />
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-[#147d61]"
                          style={{ width: `${resPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[14px] border border-[#e9eee9] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#76847e]">
                  <TrendingUp className="h-4 w-4 text-[#147d61]" />
                  7-Day Submitted vs Resolved
                </h2>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1 text-[#76847e]">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#84b8a5]" />
                    Submitted
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#0e604b]">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#147d61]" />
                    Resolved
                  </span>
                </div>
              </div>
              <div className="grid h-36 grid-cols-7 items-end gap-2 rounded-xl border border-[#edf0eb] bg-[#fafbf9] px-3 pb-2 pt-4">
                {dashboard.analytics.trend_series.map((day) => {
                  const subH = Math.max(
                    day.submitted > 0 ? 14 : 4,
                    Math.round((day.submitted / maxTrendCount) * 100)
                  );
                  const resH = Math.max(
                    day.resolved > 0 ? 14 : 4,
                    Math.round((day.resolved / maxTrendCount) * 100)
                  );
                  return (
                    <div key={day.date} className="flex h-full flex-col items-center justify-end gap-1">
                      <div className="flex h-24 items-end gap-1">
                        <div
                          title={`Submitted: ${day.submitted}`}
                          className="w-2.5 rounded-t bg-[#84b8a5]"
                          style={{ height: `${subH}%` }}
                        />
                        <div
                          title={`Resolved: ${day.resolved}`}
                          className="w-2.5 rounded-t bg-[#147d61]"
                          style={{ height: `${resH}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-[#76847e]">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}
    </AuthorityShell>
  );
}
