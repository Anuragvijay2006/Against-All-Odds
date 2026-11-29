"use client";

import { Eye, Globe, RefreshCw, Type, UserCheck, Wifi, WifiOff } from "lucide-react";
import { DEMO_ACCOUNTS, useCitizen } from "@/lib/citizenContext";

export default function LanguageAndOfflineSettingsScreen() {
  const {
    user,
    languages,
    langCode,
    bundle,
    drafts,
    complaints,
    isNetworkOnline,
    simulateOffline,
    isOffline,
    isSyncing,
    setSimulateOffline,
    changeLanguage,
    switchDemoAccount,
    syncNow,
    largeText,
    highContrast,
    setLargeText,
    setHighContrast,
  } = useCitizen();

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-300 bg-slate-900 p-4 text-white">
        <span className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
          Screen 5 • Language, Account &amp; Offline Sync
        </span>
        <h2 className="mt-0.5 text-lg font-bold">
          {bundle?.strings.home.language_settings || "Language Settings"}
        </h2>
      </div>

      {/* Language Selector */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Globe className="h-4 w-4 text-teal-600" />
          Regional Language Preference
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {languages.map((lang) => {
            const active = lang.code === langCode;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => changeLanguage(lang.code)}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                  active
                    ? "border-teal-600 bg-teal-50 font-bold text-teal-950"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>{lang.native_name}</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {lang.speech_locale}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Offline Simulation & IndexedDB Diagnostics */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            {isOffline ? (
              <WifiOff className="h-4 w-4 text-amber-600" />
            ) : (
              <Wifi className="h-4 w-4 text-emerald-600" />
            )}
            Offline Storage &amp; Sync Controls
          </div>
          <span className="text-xs font-semibold text-slate-600">
            Network: {isNetworkOnline ? "Online" : "Offline"}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs">
          <div>
            <div className="font-bold text-slate-900">
              Simulate Offline Mode (Demo/QA)
            </div>
            <div className="text-slate-600">
              Test queueing drafts in IndexedDB and auto-syncing when toggled back online.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSimulateOffline(!simulateOffline)}
            className={`rounded-xl px-3 py-1.5 font-bold ${
              simulateOffline
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-200 text-slate-800"
            }`}
          >
            {simulateOffline ? "Simulated Offline ON" : "Go Offline"}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="text-slate-500">IndexedDB Pending Drafts</div>
            <div className="mt-1 text-lg font-bold text-slate-900">
              {drafts.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="text-slate-500">Cached Reports</div>
            <div className="mt-1 text-lg font-bold text-slate-900">
              {complaints.length}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isOffline || isSyncing || drafts.length === 0}
          onClick={() => syncNow()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
          {isSyncing ? "Syncing..." : "Force Sync Offline Drafts"}
        </button>
      </section>

      {/* Accessibility Controls (WCAG Large Text & High Contrast) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Eye className="h-4 w-4 text-teal-600" />
          Accessibility Display Controls
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
          <button
            type="button"
            aria-pressed={largeText}
            onClick={() => setLargeText(!largeText)}
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
              largeText
                ? "border-teal-600 bg-teal-50 font-bold text-teal-950"
                : "border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Type className="h-4 w-4 text-teal-700" />
              Large Text Mode
            </span>
            <span>{largeText ? "ON" : "OFF"}</span>
          </button>

          <button
            type="button"
            aria-pressed={highContrast}
            onClick={() => setHighContrast(!highContrast)}
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
              highContrast
                ? "border-slate-900 bg-slate-900 font-bold text-white"
                : "border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Eye className="h-4 w-4" />
              High Contrast Borders
            </span>
            <span>{highContrast ? "ON" : "OFF"}</span>
          </button>
        </div>
      </section>

      {/* Account Switcher */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <UserCheck className="h-4 w-4 text-teal-600" />
          Demo Accounts
        </div>
        <div className="flex flex-wrap gap-2">
          {DEMO_ACCOUNTS.map((acct) => (
            <button
              key={acct.email}
              type="button"
              disabled={isOffline}
              onClick={() => switchDemoAccount(acct.email, acct.pass)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                user?.email === acct.email
                  ? "bg-teal-600 text-white"
                  : "bg-slate-100 text-slate-800 hover:bg-slate-200"
              }`}
            >
              {acct.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
