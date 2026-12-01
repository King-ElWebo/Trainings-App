"use client";

import { useState } from "react";
import { toast } from "sonner";
import { SyncStatusBadge } from "@/components/nav/sync-status-badge";
import { ActiveWorkoutView } from "@/components/training/active-workout-view";
import { ExercisesTab } from "@/components/training/exercises-tab";
import { TemplatesTab } from "@/components/training/templates-tab";
import { VolumeHistoryTab } from "@/components/training/volume-history-tab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { LocalWorkoutTemplate } from "@/db/local";
import { useTodayDate } from "@/lib/use-today";
import { startStrengthWorkoutInDexie } from "@/lib/workout-actions";

export default function TrainingPage() {
  const today = useTodayDate();
  const [activeTab, setActiveTab] = useState("active");

  async function handleStartFromTemplate(template: LocalWorkoutTemplate) {
    await startStrengthWorkoutInDexie({ template, date: today });
    setActiveTab("active");
    toast.success(`"${template.name}" gestartet`);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Training</h1>
          <p className="text-xs text-muted-foreground">
            Workouts, Progressive Overload, Pläne & Wochenvolumen
          </p>
        </div>
        <div className="md:hidden">
          <SyncStatusBadge />
        </div>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          if (typeof val === "string") setActiveTab(val);
        }}
      >
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
          <TabsTrigger value="active" className="text-xs">
            Aktives Workout
          </TabsTrigger>
          <TabsTrigger value="templates" className="text-xs">
            Pläne
          </TabsTrigger>
          <TabsTrigger value="exercises" className="text-xs">
            Übungen
          </TabsTrigger>
          <TabsTrigger value="volume" className="text-xs">
            Volumen & Historie
          </TabsTrigger>
        </TabsList>

        <TabsContent value="active" className="pt-2">
          <ActiveWorkoutView
            onSwitchToTemplates={() => setActiveTab("templates")}
          />
        </TabsContent>

        <TabsContent value="templates" className="pt-2">
          <TemplatesTab
            onStartTemplate={(tpl) => void handleStartFromTemplate(tpl)}
          />
        </TabsContent>

        <TabsContent value="exercises" className="pt-2">
          <ExercisesTab />
        </TabsContent>

        <TabsContent value="volume" className="pt-2">
          <VolumeHistoryTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
