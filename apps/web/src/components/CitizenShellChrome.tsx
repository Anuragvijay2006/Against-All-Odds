"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Camera,
  FileText,
  Globe,
  Home,
  MapPin,
  Mic,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { useCitizen } from "@/lib/citizenContext";

function initialsFor(name?: string | null): string {
  if (!name) return "CV";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CitizenShellChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    bundle,
    user,
    drafts,
    isOffline,
    isSyncing,
    lastSyncNotice,
    clearSyncNotice,
    syncNow,
  } = useCitizen();

  const homeStrings = bundle?.strings.home;
  const shellStrings = bundle?.strings.citizen_shell;

  const navItems = [
    { href: "/", label: "Home", icon: Home },
    { href: "/voice", label: homeStrings?.voice_assistant || "Voice", icon: Mic },
    { href: "/scanner", label: homeStrings?.problem_scanner || "Scan", icon: Camera },
    { href: "/map", label: homeStrings?.civic_map || "Map", icon: MapPin },
    { href: "/complaints", label: homeStrings?.my_complaints || "Reports", icon: FileText },
  ];

  return (
    <div className="min-h-screen pb-24">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#147d61] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Calm Civic Voice Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#e8ede8] bg-[#f5f7f2]/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[#147d61] text-white shadow-[0_6px_14px_rgba(20,125,97,0.22)]">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
                <line x1="6" y1="9" x2="6" y2="15" />
                <line x1="10" y1="5" x2="10" y2="19" />
                <line x1="14" y1="7" x2="14" y2="17" />
                <line x1="18" y1="10" x2="18" y2="14" />
              </svg>
            </span>
            <div className="min-w-0">
              <div className="font-display truncate text-[15px] font-extrabold tracking-tight text-[#18332d]">
                Civic Voice
              </div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#76847e]">
                INTELLIGENCE
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                isOffline
                  ? "border-amber-300 bg-[#fff8ec] text-[#796344]"
                  : "border-[#dfe7e0] bg-white/80 text-[#18332d]"
              }`}
            >
              {isOffline ? (
                <WifiOff className="h-3 w-3 text-[#d59a41]" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-[#43a97f]" />
              )}
              <span className="hidden sm:inline">
                {isOffline
                  ? shellStrings?.offline || "Offline"
                  : shellStrings?.online || "Online"}
              </span>
            </span>

            {user?.role === "citizen" && (
              <Link
                href="/rewards"
                className="rounded-full border border-[#e0eee4] bg-[#e7f3ed] px-2.5 py-1 text-[11px] font-bold text-[#0e604b] hover:bg-[#d9eee1]"
              >
                {user.reward_points} pts
              </Link>
            )}

            <Link
              href="/settings"
              aria-label={homeStrings?.language_settings || "Language & Accessibility Settings"}
              className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold transition ${
                pathname === "/settings"
                  ? "border-[#147d61] bg-[#147d61] text-white"
                  : "border-[#e8ede8] bg-[#efe7d9] text-[#725d40] hover:border-[#147d61]"
              }`}
              title={user?.full_name || "Settings"}
            >
              {pathname === "/settings" ? <Globe className="h-4 w-4" /> : initialsFor(user?.full_name)}
            </Link>
          </div>
        </div>

        {/* Pending IndexedDB Offline Drafts Banner */}
        {drafts.length > 0 && (
          <div className="border-t border-[#ebd9b8] bg-[#fff8ec] px-4 py-2 text-xs text-[#796344]">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
              <span>
                {(shellStrings?.drafts_pending || "{count} offline draft(s) pending sync").replace(
                  "{count}",
                  String(drafts.length)
                )}
              </span>
              <button
                type="button"
                disabled={isOffline || isSyncing}
                onClick={() => syncNow()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#d59a41] px-2.5 py-1 font-semibold text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncing ? "animate-spin" : ""}`} />
                {isSyncing
                  ? shellStrings?.syncing || "Syncing..."
                  : shellStrings?.sync_now || "Sync Now"}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Sync Result Toast */}
      {lastSyncNotice && (
        <div className="mx-auto mt-3 max-w-2xl px-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#d9eee1] bg-[#eff7f1] px-3.5 py-2.5 text-xs font-medium text-[#18332d]">
            <span>{lastSyncNotice}</span>
            <button
              type="button"
              onClick={clearSyncNotice}
              className="rounded-md px-2 py-0.5 font-semibold text-[#147d61] hover:bg-[#d9eee1]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main id="main-content" className="mx-auto max-w-2xl px-4 py-4">
        {children}
      </main>

      {/* Clean Mobile Bottom Navigation */}
      <nav
        aria-label="Citizen Navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#e8ede8] bg-white/95 backdrop-blur"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold transition ${
                  active ? "text-[#0e604b]" : "text-[#76847e] hover:text-[#18332d]"
                }`}
              >
                <span
                  className={`rounded-xl p-1.5 ${
                    active ? "bg-[#e7f3ed] text-[#147d61]" : ""
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="max-w-[70px] truncate">{item.label}</span>
                {item.href === "/complaints" && drafts.length > 0 && (
                  <span className="absolute right-3 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d59a41] px-1 text-[10px] font-bold text-white">
                    {drafts.length}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
