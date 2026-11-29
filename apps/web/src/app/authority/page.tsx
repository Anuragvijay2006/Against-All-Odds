"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  EyeOff,
  GitMerge,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlink2,
} from "lucide-react";
import {
  AuthorityTriageResponse,
  PrivacyBlurPreviewResponse,
  UserPublic,
  fetchAuthorityTriage,
  loginDemo,
  mergeDuplicateCluster,
  previewPrivacyBlur,
  runComplaintTriage,
  unmergeDuplicateCluster,
} from "@/lib/api";

const DEMO_SWITCH_ACCOUNTS = [
  { label: "Authority (JMC Engineer)", email: "officer@cvi.in", pass: "authority123" },
  { label: "Citizen (Hindi)", email: "citizen@cvi.in", pass: "citizen123" },
];

const SAMPLE_BLUR_FRAME =
  "data:image/jpeg;base64,CVI_JAIPUR_STREET_FRAME_WITH_BYSTANDER_AND_VEHICLE_PLATE_SAMPLE_01";

export default function AuthorityTriagePage() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<UserPublic | null>(null);
  const [triage, setTriage] = useState<AuthorityTriageResponse | null>(null);
  const [wardFilter, setWardFilter] = useState<string>("ALL");
  const [verdictFilter, setVerdictFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [manualPrimaryId, setManualPrimaryId] = useState<string>("");
  const [manualChildId, setManualChildId] = useState<string>("");

  const [blurPreview, setBlurPreview] = useState<PrivacyBlurPreviewResponse | null>(null);
  const [blurCategory, setBlurCategory] = useState<string>("damaged_road");
  const [redactFaces, setRedactFaces] = useState<boolean>(true);
  const [redactPlates, setRedactPlates] = useState<boolean>(true);

  const loadTriage = useCallback(
    async (activeToken: string, ward: string, verdict: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAuthorityTriage(activeToken, ward, verdict);
        setTriage(res);
      } catch (err) {
        setTriage(null);
        setErrorMsg(err instanceof Error ? err.message : "Failed to load Phase 3 triage queue.");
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
        await loadTriage(auth.access_token, "ALL", "ALL");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Backend unavailable on port 8000.");
        setLoading(false);
      }
    }
    init();
  }, [loadTriage]);

  async function handleAccountSwitch(email: string, pass: string) {
    setErrorMsg(null);
    setNotice(null);
    try {
      const auth = await loginDemo(email, pass);
      setToken(auth.access_token);
      setUser(auth.user);
      await loadTriage(auth.access_token, wardFilter, verdictFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Switch failed.");
    }
  }

  async function handleTriageAction(
    complaintId: string,
    overrideVerdict?: "verified" | "flagged"
  ) {
    if (!token) return;
    setBusyId(complaintId);
    setNotice(null);
    try {
      const res = await runComplaintTriage(token, complaintId, {
        redact_faces: true,
        redact_plates: true,
        override_verdict: overrideVerdict ?? null,
      });
      setNotice(
        `Triage updated for ${res.complaint_id}: ${res.verdict.toUpperCase()} (${Math.round(
          res.authenticity_score * 100
        )}%)`
      );
      await loadTriage(token, wardFilter, verdictFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Triage update failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMerge(primaryId: string, childId: string) {
    if (!token || !primaryId || !childId) return;
    setBusyId(`${primaryId}->${childId}`);
    setNotice(null);
    try {
      const res = await mergeDuplicateCluster(token, primaryId, [childId]);
      setNotice(
        `Merged into cluster ${res.primary_complaint_id}. Retained IDs: ${res.retained_member_ids.join(
          ", "
        )} (Priority ${res.updated_priority_score}).`
      );
      setManualPrimaryId("");
      setManualChildId("");
      await loadTriage(token, wardFilter, verdictFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Merge failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnmerge(complaintId: string) {
    if (!token) return;
    setBusyId(complaintId);
    setNotice(null);
    try {
      const res = await unmergeDuplicateCluster(token, complaintId);
      setNotice(
        res.detached
          ? `Detached ${res.complaint_id} from cluster ${res.previous_cluster_id} (ID retained).`
          : `${res.complaint_id} is not in a cluster.`
      );
      await loadTriage(token, wardFilter, verdictFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unmerge failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handlePreviewBlur(dataUrl: string) {
    if (!token) return;
    setBusyId("blur-preview");
    setErrorMsg(null);
    try {
      const res = await previewPrivacyBlur(token, {
        media_data_url: dataUrl,
        category: blurCategory,
        redact_faces: redactFaces,
        redact_plates: redactPlates,
      });
      setBlurPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Privacy blur preview failed.");
    } finally {
      setBusyId(null);
    }
  }

  function handleBlurFileUpload(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        handlePreviewBlur(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  const rogBadgeStyle = (level: "red" | "orange" | "green") => {
    if (level === "red") return "bg-rose-100 text-rose-800 border-rose-300";
    if (level === "orange") return "bg-amber-100 text-amber-800 border-amber-300";
    return "bg-emerald-100 text-emerald-800 border-emerald-300";
  };

  const verdictBadgeStyle = (verdict: string) => {
    if (verdict === "verified") return "bg-emerald-100 text-emerald-800";
    if (verdict === "flagged") return "bg-rose-100 text-rose-800";
    return "bg-amber-100 text-amber-900";
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      <header className="border-b border-slate-800 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-300">
              <ShieldCheck className="h-4 w-4" />
              Phase 3 • Authenticity, Privacy Blur, Clustering &amp; R/O/G Density
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight">
              JMC Authority Triage Workbench
            </h1>
            <p className="text-xs text-slate-300">
              Signed in as {user?.full_name || "..."} ({user?.role || "guest"})
              {user?.department ? ` • ${user.department}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {DEMO_SWITCH_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                onClick={() => handleAccountSwitch(acct.email, acct.pass)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  user?.email === acct.email
                    ? "bg-teal-500 text-slate-950"
                    : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                {acct.label}
              </button>
            ))}
            <Link
              href="/authority/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Dashboard &amp; Analytics
            </Link>
            <Link
              href="/authority/predictions"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              Calls &amp; Predictions
            </Link>
            <Link
              href="/authority/map"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Layers className="h-3.5 w-3.5" />
              Exact GIS Map
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Citizen Shell
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-300 bg-teal-50 px-4 py-3 text-xs font-semibold text-teal-950">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded-lg px-2 py-0.5 text-teal-700 hover:bg-teal-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
            <div className="flex items-center gap-2 font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Access / Triage Notice</span>
            </div>
            <p className="mt-1 text-xs">{errorMsg}</p>
          </div>
        )}

        {/* Filters & KPI Strip */}
        {triage && (
          <>
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="text-[11px] font-bold uppercase text-slate-500">Total Reports</div>
                <div className="mt-1 text-2xl font-bold text-slate-900">{triage.counts.total}</div>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-emerald-700">Verified</div>
                <div className="mt-1 text-2xl font-bold text-emerald-950">
                  {triage.counts.verified}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-amber-800">Review Needed</div>
                <div className="mt-1 text-2xl font-bold text-amber-950">
                  {triage.counts.review_needed}
                </div>
              </div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-rose-700">Flagged</div>
                <div className="mt-1 text-2xl font-bold text-rose-950">
                  {triage.counts.flagged}
                </div>
              </div>
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-indigo-700">
                  Merged Clusters
                </div>
                <div className="mt-1 text-2xl font-bold text-indigo-950">
                  {triage.counts.active_clusters}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="text-[11px] font-bold uppercase text-slate-500">
                  R / O / G Wards
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-sm font-bold">
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800">
                    {triage.density.summary.red_wards}R
                  </span>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                    {triage.density.summary.orange_wards}O
                  </span>
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                    {triage.density.summary.green_wards}G
                  </span>
                </div>
              </div>
            </section>

            {/* R/O/G Ward Density Board */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
                    <Layers className="h-4 w-4 text-teal-600" />
                    Red / Orange / Green (R/O/G) Ward Density
                  </h2>
                  <p className="text-xs text-slate-500">
                    Combines active severity load, duplicate cluster density, asset condition, and predictive alerts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter ward"
                    value={wardFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setWardFilter(next);
                      loadTriage(token, next, verdictFilter);
                    }}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    <option value="ALL">All Wards</option>
                    <option value="WARD-JPR-14">Ward 14 - Johari Bazaar</option>
                    <option value="WARD-JPR-18">Ward 18 - Malviya Nagar</option>
                    <option value="WARD-JPR-22">Ward 22 - Mansarovar</option>
                    <option value="WARD-JPR-09">Ward 09 - MI Road</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => loadTriage(token, wardFilter, verdictFilter)}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                    Refresh
                  </button>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {triage.density.wards.map((w) => (
                  <div
                    key={w.ward_id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-700">{w.ward_id}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${rogBadgeStyle(
                          w.density_level
                        )}`}
                      >
                        {w.density_level} ({w.density_score})
                      </span>
                    </div>
                    <div className="mt-1 font-bold text-slate-900">{w.ward_name}</div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full ${
                          w.density_level === "red"
                            ? "bg-rose-600"
                            : w.density_level === "orange"
                            ? "bg-amber-500"
                            : "bg-emerald-600"
                        }`}
                        style={{ width: `${w.density_score}%` }}
                      />
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-1 text-[11px] text-slate-600">
                      <span>Active: {w.active_complaints}</span>
                      <span>Crit/High: {w.critical_high_count}</span>
                      <span>Clustered: {w.duplicate_cluster_count}</span>
                      <span>Flagged: {w.flagged_count ?? 0}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Duplicate Clustering (Retain IDs) + Privacy Blur Lab */}
            <section className="grid gap-5 lg:grid-cols-2">
              {/* Duplicate Cluster Manager */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
                    <GitMerge className="h-4 w-4 text-indigo-600" />
                    Duplicate Merging (Retain All Citizen IDs)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Merges spatially/visually duplicate complaints under a primary lead while preserving every original CVI ID.
                  </p>
                </div>

                {/* Active Clusters */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">
                    Active Clusters ({triage.clusters.active_clusters.length})
                  </div>
                  {triage.clusters.active_clusters.length === 0 ? (
                    <p className="text-xs text-slate-500">No merged clusters in current filter.</p>
                  ) : (
                    triage.clusters.active_clusters.map((cl) => (
                      <div
                        key={cl.primary_complaint_id}
                        className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-indigo-900">
                            Lead {cl.primary_complaint_id} • {cl.cluster_size} reports
                          </span>
                          <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">
                            Priority {cl.priority_score}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600">
                          Retained IDs: {cl.retained_ids.join(", ")}
                        </div>
                        <div className="mt-2 space-y-1.5">
                          {cl.members.map((m) => (
                            <div
                              key={m.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-slate-200"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-semibold text-slate-900">
                                  {m.id}
                                </span>{" "}
                                <span className="text-[11px] text-slate-500">
                                  {m.is_primary ? "(Primary)" : "(Merged Duplicate)"}
                                </span>
                                <p className="truncate text-[11px] text-slate-600">
                                  {m.english_translation}
                                </p>
                              </div>
                              {!m.is_primary && (
                                <button
                                  type="button"
                                  disabled={busyId === m.id}
                                  onClick={() => handleUnmerge(m.id)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  <Unlink2 className="h-3 w-3" />
                                  Unmerge
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Candidate Duplicate Pairs */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Auto-Detected Candidates ({triage.clusters.candidate_pairs.length})
                  </div>
                  {triage.clusters.candidate_pairs.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No unmerged duplicate candidates detected within 200m.
                    </p>
                  ) : (
                    triage.clusters.candidate_pairs.map((pair) => (
                      <div
                        key={`${pair.suggested_primary_id}-${pair.candidate_duplicate_id}`}
                        className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-amber-950">
                            {pair.suggested_primary_id} + {pair.candidate_duplicate_id}
                          </span>
                          <button
                            type="button"
                            disabled={
                              busyId ===
                              `${pair.suggested_primary_id}->${pair.candidate_duplicate_id}`
                            }
                            onClick={() =>
                              handleMerge(
                                pair.suggested_primary_id,
                                pair.candidate_duplicate_id
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                          >
                            <GitMerge className="h-3 w-3" />
                            Merge (Retain IDs)
                          </button>
                        </div>
                        <div className="mt-1 text-[11px] text-amber-900">
                          {pair.match_reasons.join(" • ")}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Manual Merge Controls */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs font-bold text-slate-700">Manual Cluster Merge</div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <select
                      aria-label="Primary complaint ID"
                      value={manualPrimaryId}
                      onChange={(e) => setManualPrimaryId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">Primary ID...</option>
                      {triage.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.id} ({item.category})
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Duplicate complaint ID"
                      value={manualChildId}
                      onChange={(e) => setManualChildId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">Duplicate ID...</option>
                      {triage.items
                        .filter((item) => item.id !== manualPrimaryId)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.id} ({item.category})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!manualPrimaryId || !manualChildId || busyId !== null}
                      onClick={() => handleMerge(manualPrimaryId, manualChildId)}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Merge Cluster
                    </button>
                  </div>
                </div>
              </div>

              {/* Face & License-Plate Privacy Blurring Lab */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
                    <EyeOff className="h-4 w-4 text-teal-600" />
                    Face &amp; License-Plate Privacy Blurring
                  </h2>
                  <p className="text-xs text-slate-500">
                    Automatically runs on every uploaded scan frame, generating a redacted `blurred_url` and 64-bit `pHash`.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <select
                    aria-label="Blur test category"
                    value={blurCategory}
                    onChange={(e) => setBlurCategory(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold"
                  >
                    <option value="damaged_road">Damaged Road</option>
                    <option value="drainage">Drainage</option>
                    <option value="garbage">Garbage</option>
                    <option value="water_leak">Water Leak</option>
                    <option value="infrastructure_damage">Infrastructure Damage</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={redactFaces}
                      onChange={(e) => setRedactFaces(e.target.checked)}
                    />
                    Blur Faces
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={redactPlates}
                      onChange={(e) => setRedactPlates(e.target.checked)}
                    />
                    Blur Plates
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === "blur-preview"}
                    onClick={() => handlePreviewBlur(SAMPLE_BLUR_FRAME)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Test Sample Frame Blur
                  </button>
                  <label className="cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100">
                    Upload Image to Blur
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleBlurFileUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>

                {blurPreview && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-teal-900">
                        pHash: {blurPreview.phash}
                      </span>
                      <span className="rounded-full bg-teal-100 px-2 py-0.5 font-semibold text-teal-900">
                        {blurPreview.faces_blurred} face(s), {blurPreview.plates_blurred} plate(s) redacted
                      </span>
                    </div>
                    <img
                      src={blurPreview.blurred_url}
                      alt="Privacy-blurred civic scan preview"
                      className="h-44 w-full rounded-xl border border-slate-200 bg-slate-900 object-contain"
                    />
                  </div>
                )}
              </div>
            </section>

            {/* Authenticity Triage Queue */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Authenticity &amp; Media Triage Queue ({triage.items.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Multi-signal scoring: scanner provenance, pHash replay check, spatial bounds, and text quality.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {["ALL", "verified", "review_needed", "flagged"].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        setVerdictFilter(v);
                        loadTriage(token, wardFilter, v);
                      }}
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize ${
                        verdictFilter === v
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {v.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {triage.items.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 p-4 text-xs"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-teal-700">
                            {item.id}
                          </span>
                          {item.parent_cluster_id && (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                              Clustered → {item.parent_cluster_id}
                            </span>
                          )}
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-bold uppercase ${verdictBadgeStyle(
                            item.authenticity_verdict
                          )}`}
                        >
                          {item.authenticity_verdict.replace("_", " ")} (
                          {Math.round(item.authenticity_score * 100)}%)
                        </span>
                      </div>

                      <p className="font-semibold text-slate-900">
                        {item.english_translation}
                      </p>
                      <p className="text-slate-600">{item.regional_complaint_text}</p>

                      <div className="flex flex-wrap gap-2 text-[11px] text-slate-500">
                        <span>{item.ward_id}</span>
                        <span>• {item.category}</span>
                        <span>• Priority {item.priority_score}</span>
                        <span>
                          • GPS {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                        </span>
                      </div>

                      {item.authenticity_flags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {item.authenticity_flags.map((flag) => (
                            <span
                              key={flag}
                              className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700"
                            >
                              {flag}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Audit Checks */}
                      <div className="space-y-1 rounded-xl bg-slate-50 p-2.5">
                        {item.authenticity_checks.map((chk) => (
                          <div key={chk.check} className="flex items-start gap-1.5 text-[11px]">
                            <span
                              className={`mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full ${
                                chk.status === "pass"
                                  ? "bg-emerald-500"
                                  : chk.status === "warn"
                                  ? "bg-amber-500"
                                  : "bg-rose-500"
                              }`}
                            />
                            <span className="text-slate-700">
                              <strong>{chk.check}:</strong> {chk.detail}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Privacy-Blurred Media Preview */}
                      {item.media.length > 0 && (
                        <div className="space-y-1.5">
                          {item.media.map((m) => (
                            <div
                              key={m.id}
                              className="rounded-xl border border-slate-200 bg-slate-50 p-2"
                            >
                              <div className="mb-1 flex items-center justify-between text-[10px] text-slate-600">
                                <span className="font-mono">pHash: {m.phash || "pending"}</span>
                                <span className="font-semibold text-teal-700">
                                  {m.privacy_blurred ? "Privacy Blurred" : "Raw Scan"}
                                </span>
                              </div>
                              <img
                                src={m.url}
                                alt={`Complaint ${item.id} media`}
                                className="h-32 w-full rounded-lg bg-slate-900 object-contain"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleTriageAction(item.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Re-run Triage &amp; Blur
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleTriageAction(item.id, "verified")}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Verify
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleTriageAction(item.id, "flagged")}
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        <ShieldAlert className="h-3 w-3" />
                        Flag Suspect
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
