"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { SyncStatusBadge } from "@/components/nav/sync-status-badge";
import { Button } from "@/components/ui/button";
import {
  formatLocalDateDisplay,
  formatLocalDateLong,
  shiftLocalDate,
} from "@/lib/date";
import { useTodayDate } from "@/lib/use-today";

interface DateNavigatorProps {
  date: string;
  onChangeDate: (nextDate: string) => void;
  title?: string;
}

export function DateNavigator({
  date,
  onChangeDate,
  title,
}: DateNavigatorProps) {
  const today = useTodayDate();

  if (!date || !today) {
    return (
      <header className="flex h-10 items-center justify-between gap-3">
        <div className="h-8 w-44 animate-pulse rounded-lg bg-muted/50" />
        <div className="md:hidden">
          <SyncStatusBadge />
        </div>
      </header>
    );
  }

  const isToday = date === today;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={() => onChangeDate(shiftLocalDate(date, -1))}
          aria-label="Vorheriger Tag"
        >
          <ChevronLeft className="size-4" />
        </Button>

        <button
          type="button"
          onClick={() => onChangeDate(today)}
          title={
            isToday
              ? formatLocalDateLong(date)
              : "Zurück zu Heute springen"
          }
          className="min-w-28 rounded-lg px-2.5 py-1 text-center transition-colors hover:bg-accent"
        >
          <p className="text-sm font-semibold leading-tight">
            {title && isToday ? title : formatLocalDateDisplay(date, today)}
          </p>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {date}
          </p>
        </button>

        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={() => onChangeDate(shiftLocalDate(date, 1))}
          aria-label="Nächster Tag"
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>

      <div className="md:hidden">
        <SyncStatusBadge />
      </div>
    </header>
  );
}
