import { Activity, Dumbbell, Flame, Timer } from "lucide-react";
import { SyncStatusBadge } from "@/components/nav/sync-status-badge";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function TrainingPage() {
  const roadmapItems = [
    {
      icon: Dumbbell,
      title: "Übungsbibliothek & Trainingspläne",
      description:
        "Eigene Templates (Push/Pull/Legs, Ober-/Unterkörper) mit Ziel-Sätzen und Wiederholungsbereichen.",
      phase: "Phase 4",
    },
    {
      icon: Timer,
      title: "Live-Workout-Tracker & Pausen-Timer",
      description:
        "Schnelle Satz-Erfassung im Gym inkl. RPE/RIR, Aufwärmsätzen und Progressive-Overload-Historie.",
      phase: "Phase 4",
    },
    {
      icon: Activity,
      title: "Wearable-Sync & Adaptive Kalorien",
      description:
        "Import von aktiven Kalorien, Schritten, Schlaf und Ruhepuls zur dynamischen Kaloriensteuerung.",
      phase: "Phase 5",
    },
  ];

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Training</h1>
          <p className="text-xs text-muted-foreground">
            Vorbereitet im Datenbank-Schema (`exercises`, `workouts`, `workoutSets`)
          </p>
        </div>
        <div className="md:hidden">
          <SyncStatusBadge />
        </div>
      </header>

      <Card className="border-emerald-500/25 bg-emerald-500/5">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <Flame className="size-5 text-emerald-400" />
              Trainings-Modul in Vorbereitung
            </CardTitle>
            <Badge variant="secondary">Phase 4 & 5</Badge>
          </div>
          <CardDescription>
            Alle Postgres-Tabellen für Übungen, Templates, Workouts und Sätze sind bereits angelegt. In Phase 1 liegt der Fokus auf dem täglichen Ernährungs- & Barcode-Tracking.
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        {roadmapItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title} className="border-border/70 bg-card/70">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-secondary text-emerald-400">
                    <Icon className="size-4" />
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    {item.phase}
                  </Badge>
                </div>
                <CardTitle className="pt-2 text-sm">{item.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
