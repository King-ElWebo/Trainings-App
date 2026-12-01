"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Dumbbell,
  Plus,
  TrendingUp,
  Utensils,
} from "lucide-react";
import {
  QuickActionsProvider,
  useQuickActions,
} from "@/components/nav/quick-actions-provider";
import { SyncStatusBadge } from "@/components/nav/sync-status-badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Heute", icon: CalendarDays },
  { href: "/nutrition", label: "Ernährung", icon: Utensils },
  { href: "/training", label: "Training", icon: Dumbbell },
  { href: "/progress", label: "Fortschritt", icon: TrendingUp },
] as const;

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { openQuickAdd } = useQuickActions();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="flex min-h-dvh w-full bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-border/70 md:bg-sidebar md:p-4">
        <div className="flex items-center gap-2.5 px-2 pb-5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <Dumbbell className="size-5" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight">FitOS</p>
            <p className="text-[11px] text-muted-foreground">
              Local-First Coaching
            </p>
          </div>
        </div>

        <Button
          type="button"
          onClick={() => openQuickAdd()}
          className="mb-5 h-10 w-full justify-center gap-2 bg-emerald-500 font-semibold text-emerald-950 hover:bg-emerald-400"
        >
          <Plus className="size-4" />
          Schnell-Eintrag
        </Button>

        <nav className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border/60 pt-4">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-muted-foreground">Cloud Sync</span>
            <SyncStatusBadge />
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:px-8 md:py-7">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Hauptnavigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-background/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-2">
          {/* Tab 1: Heute */}
          <Link
            href="/"
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium transition-colors",
              isActive("/") ? "text-emerald-400" : "text-muted-foreground",
            )}
          >
            <CalendarDays className="size-5" />
            <span>Heute</span>
          </Link>

          {/* Tab 2: Ernährung */}
          <Link
            href="/nutrition"
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium transition-colors",
              isActive("/nutrition")
                ? "text-emerald-400"
                : "text-muted-foreground",
            )}
          >
            <Utensils className="size-5" />
            <span>Ernährung</span>
          </Link>

          {/* Zentraler + Button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => openQuickAdd()}
              aria-label="Schnell-Eintrag öffnen"
              className="flex size-12 -translate-y-2 items-center justify-center rounded-full bg-emerald-500 text-emerald-950 shadow-lg shadow-emerald-500/25 ring-4 ring-background transition-transform active:scale-95"
            >
              <Plus className="size-6 stroke-[2.5]" />
            </button>
          </div>

          {/* Tab 3: Training */}
          <Link
            href="/training"
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium transition-colors",
              isActive("/training")
                ? "text-emerald-400"
                : "text-muted-foreground",
            )}
          >
            <Dumbbell className="size-5" />
            <span>Training</span>
          </Link>

          {/* Tab 4: Fortschritt */}
          <Link
            href="/progress"
            className={cn(
              "flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium transition-colors",
              isActive("/progress")
                ? "text-emerald-400"
                : "text-muted-foreground",
            )}
          >
            <TrendingUp className="size-5" />
            <span>Fortschritt</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <QuickActionsProvider>
      <AppShellInner>{children}</AppShellInner>
    </QuickActionsProvider>
  );
}
