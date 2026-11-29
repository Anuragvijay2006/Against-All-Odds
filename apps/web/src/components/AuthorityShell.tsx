"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CloudRain,
  LayoutGrid,
  ListChecks,
  MapPin,
  Smartphone,
} from "lucide-react";
import type { UserPublic } from "@/lib/api";

interface AuthorityShellProps {
  user: UserPublic | null;
  openCount?: number;
  subtitle?: string;
  onSwitchAccount?: (email: string, password: string) => void;
  children: React.ReactNode;
}

const DEMO_ACCOUNTS = [
  { label: "Authority (JMC)", email: "officer@cvi.in", pass: "authority123" },
  { label: "Citizen View", email: "citizen@cvi.in", pass: "citizen123" },
];

function initialsFor(name?: string | null): string {
  if (!name) return "JV";
  const parts = name.trim().split(/\s+/).filter((p) => !p.startsWith("("));
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AuthorityShell({
  user,
  openCount,
  subtitle = "Here's what's happening across Jaipur wards today.",
  onSwitchAccount,
  children,
}: AuthorityShellProps) {
  const pathname = usePathname();
  const firstName = user?.full_name?.split(" ")[0] || "Officer";

  const navLinks = [
    {
      href: "/authority/dashboard",
      label: "Overview & Queue",
      icon: LayoutGrid,
      badge: openCount,
    },
    {
      href: "/authority",
      label: "Triage & Photo AI",
      icon: ListChecks,
    },
    {
      href: "/authority/map",
      label: "Live GIS Map",
      icon: MapPin,
    },
    {
      href: "/authority/predictions",
      label: "Predictions & Calls",
      icon: CloudRain,
    },
  ];

  return (
    <div className="min-h-screen px-2 py-3 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[1160px] rounded-[24px] border border-[#e4e9e3] bg-[#edf1ec] p-2 sm:p-4">
        <div className="grid min-h-[640px] overflow-hidden rounded-[18px] border border-[#e8ede8] bg-white shadow-[0_17px_45px_rgba(41,74,58,0.09)] lg:grid-cols-[210px_minmax(0,1fr)]">
          {/* Left Sidebar (Desktop) & Top Nav Strip (Mobile) */}
          <aside className="border-b border-[#edf0eb] bg-[#fbfcfa] p-4 lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between gap-2 lg:block">
              <Link href="/authority/dashboard" className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#147d61] text-white shadow-[0_6px_14px_rgba(20,125,97,0.22)]">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <line x1="6" y1="9" x2="6" y2="15" />
                    <line x1="10" y1="5" x2="10" y2="19" />
                    <line x1="14" y1="7" x2="14" y2="17" />
                    <line x1="18" y1="10" x2="18" y2="14" />
                  </svg>
                </span>
                <span className="font-display text-sm font-extrabold text-[#18332d]">
                  Civic Voice
                </span>
              </Link>

              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-lg border border-[#e8ede8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#18332d] lg:hidden"
              >
                <Smartphone className="h-3.5 w-3.5 text-[#147d61]" />
                Citizen App
              </Link>
            </div>

            <div className="mt-4 lg:mt-6">
              <div className="hidden text-[10px] font-bold uppercase tracking-[0.12em] text-[#85918c] lg:block">
                WORKSPACE
              </div>
              <nav
                aria-label="Authority Workspace"
                className="mt-2 flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
              >
                {navLinks.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex shrink-0 items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-xs transition ${
                        active
                          ? "bg-[#e8f3ec] font-bold text-[#16684f]"
                          : "font-medium text-[#75817b] hover:bg-[#f1f5f1] hover:text-[#18332d]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {typeof item.badge === "number" && (
                        <span className="rounded-full bg-[#dceddf] px-2 py-0.5 text-[10px] font-bold text-[#1c7656]">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="mt-6 hidden border-t border-[#e9eee8] pt-4 lg:block">
              <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#85918c]">
                CITIZEN MOBILE
              </div>
              <Link
                href="/"
                className="mt-2 flex items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-medium text-[#75817b] hover:bg-[#f1f5f1] hover:text-[#18332d]"
              >
                <Smartphone className="h-4 w-4" />
                Open Voice App
              </Link>
            </div>
          </aside>

          {/* Main Workspace */}
          <div className="flex min-w-0 flex-col p-4 sm:p-6 space-y-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl font-extrabold tracking-tight text-[#18332d]">
                  Good morning, {firstName}
                </h1>
                <p className="text-xs text-[#849089]">{subtitle}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onSwitchAccount &&
                  DEMO_ACCOUNTS.map((acct) => {
                    const active = user?.email === acct.email;
                    return (
                      <button
                        key={acct.email}
                        type="button"
                        onClick={() => onSwitchAccount(acct.email, acct.pass)}
                        className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                          active
                            ? "border-[#147d61] bg-[#e7f3ed] text-[#0e604b]"
                            : "border-[#e6ebe6] bg-white text-[#75817b] hover:text-[#18332d]"
                        }`}
                      >
                        {acct.label}
                      </button>
                    );
                  })}
                <span className="hidden rounded-full border border-[#e6ebe6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#18332d] sm:inline-flex">
                  Jaipur Pilot
                </span>
                <span
                  aria-label="Notifications"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e6ebe6] bg-white text-[#76847e]"
                >
                  <Bell className="h-3.5 w-3.5" />
                </span>
                <span
                  title={user?.full_name || "Authority Officer"}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#efe7d9] text-[11px] font-bold text-[#725d40]"
                >
                  {initialsFor(user?.full_name)}
                </span>
              </div>
            </header>

            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
