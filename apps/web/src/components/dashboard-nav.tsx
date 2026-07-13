"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useWalkthrough } from "@/components/walkthrough-provider";
import {
  Activity,
  BookOpen,
  Boxes,
  GitBranch,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  RefreshCcw,
  Settings,
  Shield,
  Sparkles,
  Terminal,
  Upload,
} from "lucide-react";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/brain", label: "BRAIN Connect", icon: Shield },
  { href: "/dashboard/llm", label: "LLM Keys", icon: KeyRound },
  { href: "/dashboard/pipeline", label: "Pipeline", icon: Activity },
  { href: "/dashboard/research", label: "Research / Notebooks", icon: Terminal },
  { href: "/dashboard/quota", label: "Quota", icon: Boxes },
  { href: "/dashboard/alphas", label: "Alphas", icon: Sparkles },
  { href: "/dashboard/lineage", label: "Lineage", icon: GitBranch },
  { href: "/dashboard/submit", label: "Submit Queue", icon: ListOrdered },
  { href: "/dashboard/correlation", label: "Correlation", icon: Boxes },
  { href: "/dashboard/fields", label: "Fields / KB", icon: BookOpen },
  { href: "/dashboard/how-it-works", label: "How It Works", icon: HelpCircle },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export function DashboardNav() {
  const pathname = usePathname();
  const { startTour, resetTours } = useWalkthrough();

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-slate-800 bg-slate-950/80">
      <div className="border-b border-slate-800 px-4 py-4">
        <Link href="/dashboard" className="block">
          <div className="font-mono text-lg font-bold tracking-tight text-emerald-400">
            WADQUANT
          </div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-slate-500">
            BRAIN pipeline
          </div>
        </Link>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {NAV.map((item) => {
          const active =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2 rounded-sm px-2.5 py-2 text-xs font-medium transition-colors",
                active
                  ? "bg-slate-800 text-emerald-300"
                  : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-slate-800 p-3 space-y-2">
        <button
          type="button"
          onClick={() => {
            resetTours();
            startTour(pathname);
          }}
          className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-[10px] text-slate-500 transition-colors hover:bg-slate-800 hover:text-emerald-400"
        >
          <RefreshCcw className="h-3 w-3" />
          Replay page tour
        </button>
        <div className="flex items-center gap-1 text-[10px] text-slate-600">
          <Upload className="h-3 w-3" />
          Simulations paced to limit−1
        </div>
      </div>
    </aside>
  );
}
