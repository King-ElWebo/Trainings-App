"use client";

import { DailyCheckinCard } from "@/components/checkin/daily-checkin-card";
import { QuickWeightCard } from "@/components/progress/quick-weight-card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTodayDate } from "@/lib/use-today";

interface WeightCheckinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate?: string;
}

export function WeightCheckinDialog({
  open,
  onOpenChange,
  defaultDate,
}: WeightCheckinDialogProps) {
  const today = useTodayDate();
  const effectiveDate = defaultDate || today;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Gewicht & Daily Check-In</DialogTitle>
          <DialogDescription>
            Datum: {effectiveDate} – Änderungen speichern sofort lokal in Dexie.
          </DialogDescription>
        </DialogHeader>

        {open && effectiveDate && (
          <div className="space-y-3">
            <QuickWeightCard date={effectiveDate} />
            <DailyCheckinCard date={effectiveDate} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
