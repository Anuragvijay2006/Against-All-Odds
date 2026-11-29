"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Crown,
  History,
  Lock,
  Shield,
  Sprout,
  Star,
  Trophy,
  Users,
} from "lucide-react";
import { RewardsProfileResponse, fetchRewardsProfile } from "@/lib/api";
import { useCitizen } from "@/lib/citizenContext";

function MilestoneIcon({ badge }: { badge: string }) {
  const lower = badge.toLowerCase();
  if (lower.includes("crown")) return <Crown className="h-5 w-5" />;
  if (lower.includes("trophy")) return <Trophy className="h-5 w-5" />;
  if (lower.includes("star")) return <Star className="h-5 w-5" />;
  if (lower.includes("shield")) return <Shield className="h-5 w-5" />;
  return <Sprout className="h-5 w-5" />;
}

export default function CitizenRewardsProfilePage() {
  const { token, user, bundle, isOffline, switchDemoAccount } = useCitizen();
  const [profile, setProfile] = useState<RewardsProfileResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const rewardStrings = bundle?.strings.rewards;

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) {
        setLoading(false);
        return;
      }
      if (user?.role !== "citizen") {
        setProfile(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchRewardsProfile(token);
        if (active) setProfile(res);
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load rewards profile.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [token, user?.role, user?.reward_points]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Phase 7 • Citizen Civic Incentives
          </span>
          <h2 className="mt-0.5 text-lg font-bold text-slate-900">
            {rewardStrings?.title || "Civic Rewards Profile"}
          </h2>
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Home
        </Link>
      </div>

      {user && user.role !== "citizen" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-xs space-y-3">
          <p className="font-semibold text-slate-800">
            Citizen Rewards Profiles are only available for Citizen accounts (currently signed in as{" "}
            <span className="font-bold">{user.full_name}</span>).
          </p>
          <button
            type="button"
            disabled={isOffline}
            onClick={() => switchDemoAccount("citizen@cvi.in", "citizen123")}
            className="rounded-xl bg-teal-600 px-3.5 py-2 font-bold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            Switch to Citizen (Aarav Sharma)
          </button>
        </section>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs font-medium text-rose-900">
          {errorMsg}
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs font-semibold text-slate-500">
          Loading civic rewards &amp; milestones...
        </div>
      )}

      {profile && (
        <>
          {/* Hero Tier & Milestone Progress */}
          <section className="rounded-2xl bg-slate-900 p-5 text-white shadow-md space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-1 text-xs font-bold text-amber-300">
                  <MilestoneIcon badge={profile.current_tier.badge} />
                  {profile.current_tier.name}
                </div>
                <div className="mt-2 text-3xl font-extrabold tracking-tight">
                  {profile.total_points}{" "}
                  <span className="text-sm font-semibold text-slate-300">
                    {rewardStrings?.points_label || "Total Civic Points"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-300">{profile.current_tier.perk}</p>
              </div>

              <div className="rounded-xl bg-slate-800 px-3.5 py-2.5 text-right text-xs">
                <div className="text-slate-400">Ward Rank</div>
                <div className="text-lg font-bold text-teal-300">
                  #{profile.stats.rank}{" "}
                  <span className="text-xs font-normal text-slate-400">
                    / {profile.stats.total_citizens}
                  </span>
                </div>
              </div>
            </div>

            {profile.next_milestone && (
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-200">
                  <span>
                    {rewardStrings?.next_milestone || "Next Milestone"}:{" "}
                    <strong>{profile.next_milestone.name}</strong>
                  </span>
                  <span className="font-mono font-bold text-amber-300">
                    {profile.points_to_next} pts to go ({profile.progress_pct}%)
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={profile.progress_pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Milestone progress"
                  className="h-3 w-full overflow-hidden rounded-full bg-slate-800"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-teal-400 to-amber-400 transition-all"
                    style={{ width: `${profile.progress_pct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
              <div className="rounded-xl bg-slate-800/80 p-2.5">
                <div className="text-slate-400">Reports</div>
                <div className="mt-0.5 text-base font-bold">{profile.stats.total_reports}</div>
              </div>
              <div className="rounded-xl bg-slate-800/80 p-2.5">
                <div className="text-slate-400">Resolved</div>
                <div className="mt-0.5 text-base font-bold text-emerald-300">
                  {profile.stats.resolved_reports}
                </div>
              </div>
              <div className="rounded-xl bg-slate-800/80 p-2.5">
                <div className="text-slate-400">Ledger Events</div>
                <div className="mt-0.5 text-base font-bold text-amber-300">
                  {profile.stats.ledger_events}
                </div>
              </div>
            </div>
          </section>

          {/* Milestones Track */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Award className="h-4 w-4 text-amber-600" />
              {rewardStrings?.milestones_title || "Civic Milestones"}
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {profile.milestones.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3 text-xs ${
                    m.unlocked
                      ? "border-emerald-200 bg-emerald-50/70"
                      : "border-slate-200 bg-slate-50 opacity-85"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <span
                        className={`rounded-lg p-1.5 ${
                          m.unlocked
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        <MilestoneIcon badge={m.badge} />
                      </span>
                      <span>{m.name}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-700">
                      {m.unlocked ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      {m.target_points} pts
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-600">{m.perk}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Points Ledger History */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="h-4 w-4 text-teal-600" />
              {rewardStrings?.history_title || "Points & Milestone History"} ({profile.history.length})
            </h3>
            {profile.history.length === 0 ? (
              <p className="text-xs text-slate-500">
                Submit verified reports or confirm resolved repairs to earn Civic Points.
              </p>
            ) : (
              <div className="space-y-2">
                {profile.history.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{entry.reason}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        {entry.complaint_id && (
                          <span className="font-mono font-semibold text-teal-700">
                            {entry.complaint_id}
                          </span>
                        )}
                        <span>{new Date(entry.created_at).toLocaleDateString()}</span>
                        {entry.milestone_unlocked && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                            Unlocked: {entry.milestone_unlocked}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-mono font-bold text-emerald-800">
                      +{entry.points_delta}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Privacy-Safe Ward Leaderboard */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Users className="h-4 w-4 text-indigo-600" />
                {rewardStrings?.leaderboard_title || "Ward Civic Leaderboard"}
              </h3>
              <span className="text-[11px] text-slate-500">Names masked for privacy</span>
            </div>
            <div className="space-y-2">
              {profile.leaderboard.map((row) => (
                <div
                  key={`${row.rank}-${row.display_name}`}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs ${
                    row.is_current_user
                      ? "border border-teal-300 bg-teal-50 font-bold text-teal-950"
                      : "border border-slate-100 bg-slate-50 text-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 font-mono font-bold text-slate-500">#{row.rank}</span>
                    <div>
                      <div>
                        {row.display_name} {row.is_current_user ? "(You)" : ""}
                      </div>
                      <div className="text-[11px] font-normal text-slate-500">
                        {row.ward_id || "Jaipur"} • {row.tier_name}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-amber-800">
                    {row.reward_points} pts
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
