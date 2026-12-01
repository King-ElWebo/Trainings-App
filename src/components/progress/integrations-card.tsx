"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  Copy,
  RefreshCw,
  Smartphone,
  Watch,
} from "lucide-react";
import { toast } from "sonner";
import { useSync } from "@/components/providers/sync-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

interface McpStatusResponse {
  ok: boolean;
  mcpConfigured: boolean;
  wearableConfigured: boolean;
  stravaConfigured: boolean;
  toolCount: number;
  tools: Array<{ name: string; description: string }>;
}

const SHORTCUT_JSON_TEMPLATE = JSON.stringify(
  {
    date: "YYYY-MM-DD",
    steps: 9500,
    activeKcal: 480,
    sleepMinutes: 455,
    restingHr: 52,
  },
  null,
  2,
);

const MCP_TOOL_LIST = [
  "get_weekly_summary",
  "correlate_performance_and_nutrition",
  "get_daily_notes_and_checkins",
  "get_training_progression",
  "get_nutrition_breakdown",
  "get_coaching_snapshot",
];

function subscribeNoop(): () => void {
  return () => {};
}

export function IntegrationsCard() {
  const { triggerSync } = useSync();
  const [stravaSyncing, setStravaSyncing] = useState(false);
  const [mcpChecking, setMcpChecking] = useState(false);
  const [mcpStatus, setMcpStatus] = useState<McpStatusResponse | null>(null);

  const origin = useSyncExternalStore(
    subscribeNoop,
    () => window.location.origin,
    () => "",
  );

  const healthUrl = origin
    ? `${origin}/api/wearables/health`
    : "/api/wearables/health";
  const stravaWebhookUrl = origin
    ? `${origin}/api/wearables/strava/webhook`
    : "/api/wearables/strava/webhook";
  const mcpUrl = origin ? `${origin}/api/mcp` : "/api/mcp";

  async function copyText(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} kopiert`);
    } catch {
      toast.error("Kopieren fehlgeschlagen.");
    }
  }

  async function handleStravaSync() {
    setStravaSyncing(true);
    try {
      const res = await fetch("/api/wearables/strava/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 14 }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        imported?: number;
        skipped?: number;
        error?: string;
      };

      if (!res.ok) {
        toast.error(data.error ?? "Strava-Sync fehlgeschlagen.");
        return;
      }

      toast.success(
        `Strava Sync: ${data.imported ?? 0} neu, ${data.skipped ?? 0} aktualisiert`,
      );
      await triggerSync();
    } catch {
      toast.error("Netzwerkfehler beim Strava-Sync.");
    } finally {
      setStravaSyncing(false);
    }
  }

  async function handleCheckMcpStatus() {
    setMcpChecking(true);
    try {
      const res = await fetch("/api/mcp/status", { cache: "no-store" });
      const data = (await res.json()) as McpStatusResponse & { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "MCP-Healthcheck fehlgeschlagen.");
        return;
      }
      setMcpStatus(data);
      toast.success(
        data.mcpConfigured
          ? `MCP bereit (${data.toolCount} Tools registriert)`
          : "MCP-Route aktiv (MCP_API_KEY noch nicht gesetzt)",
      );
    } catch {
      toast.error("MCP-Healthcheck nicht erreichbar.");
    } finally {
      setMcpChecking(false);
    }
  }

  return (
    <Card className="border-border/70 bg-card/80">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Watch className="size-4 text-emerald-400" />
          Wearables &amp; KI-Coach (MCP)
        </CardTitle>
        <CardDescription className="text-xs">
          Garmin via Apple Health iOS-Kurzbefehl, Strava-Import und stateless MCP-Server für ChatGPT / Claude.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* 1. Apple Health / Garmin (iOS Kurzbefehl) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Smartphone className="size-4 text-rose-400" />
              Apple Health / Garmin (iOS Kurzbefehl)
            </h3>
            {mcpStatus && (
              <Badge
                variant="outline"
                className={
                  mcpStatus.wearableConfigured
                    ? "border-emerald-500/40 text-emerald-300"
                    : "text-amber-300"
                }
              >
                {mcpStatus.wearableConfigured ? "Key aktiv" : "Key fehlt"}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-[11px] text-emerald-300">
              {healthUrl}
            </code>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => void copyText("Health-Endpoint", healthUrl)}
            >
              <Copy className="mr-1 size-3.5" />
              URL
            </Button>
          </div>

          <div className="space-y-1.5 rounded-xl border border-border/60 bg-muted/20 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">
                JSON-Payload-Vorlage (POST · Bearer `&lt;WEARABLE_API_KEY&gt;`)
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[11px]"
                onClick={() =>
                  void copyText("JSON-Vorlage", SHORTCUT_JSON_TEMPLATE)
                }
              >
                <Copy className="mr-1 size-3" />
                JSON
              </Button>
            </div>
            <pre className="overflow-x-auto text-[11px] leading-relaxed text-muted-foreground">
              {SHORTCUT_JSON_TEMPLATE}
            </pre>
          </div>

          <ol className="list-inside list-decimal space-y-1 text-xs text-muted-foreground">
            <li>In Garmin Connect Apple Health-Sync aktivieren.</li>
            <li>
              In iOS <strong>Kurzbefehle</strong> Schritte, aktive Kalorien, Schlaf &amp; Ruhepuls abrufen.
            </li>
            <li>
              Aktion <strong>Inhalte von URL abrufen</strong>: Methode{" "}
              <code>POST</code>, Header{" "}
              <code>Authorization: Bearer &lt;WEARABLE_API_KEY&gt;</code>, JSON-Body.
            </li>
            <li>
              Als tägliche Automation (z. B. <strong>08:30</strong> &amp;{" "}
              <strong>22:00 Uhr</strong>) ausführen.
            </li>
          </ol>
        </div>

        <Separator />

        {/* 2. Strava Sync */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Activity className="size-4 text-orange-400" />
              Strava Sync &amp; Webhook
            </h3>
            {mcpStatus && (
              <Badge
                variant="outline"
                className={
                  mcpStatus.stravaConfigured
                    ? "border-emerald-500/40 text-emerald-300"
                    : "text-muted-foreground"
                }
              >
                {mcpStatus.stravaConfigured ? "Konfiguriert" : "Optional"}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={stravaSyncing}
              onClick={() => void handleStravaSync()}
            >
              <RefreshCw
                className={`mr-1.5 size-4 ${stravaSyncing ? "animate-spin" : ""}`}
              />
              Strava jetzt synchronisieren (14 Tage)
            </Button>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2">
            <span className="shrink-0 text-[11px] text-muted-foreground">
              Webhook:
            </span>
            <code className="min-w-0 flex-1 truncate text-[11px] text-foreground">
              {stravaWebhookUrl}
            </code>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => void copyText("Webhook-URL", stravaWebhookUrl)}
            >
              <Copy className="mr-1 size-3.5" />
              URL
            </Button>
          </div>
        </div>

        <Separator />

        {/* 3. KI-Coach MCP-Server */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Bot className="size-4 text-emerald-400" />
              KI-Coach MCP-Server (ChatGPT / Claude)
            </h3>
            {mcpStatus && (
              <Badge
                variant="outline"
                className={
                  mcpStatus.mcpConfigured
                    ? "border-emerald-500/40 text-emerald-300"
                    : "text-amber-300"
                }
              >
                {mcpStatus.mcpConfigured
                  ? `${mcpStatus.toolCount} Tools aktiv`
                  : "MCP_API_KEY fehlt"}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-[11px] text-emerald-300">
              {mcpUrl}
            </code>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => void copyText("MCP-URL", mcpUrl)}
            >
              <Copy className="mr-1 size-3.5" />
              URL
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            Authentifizierung über{" "}
            <code>Authorization: Bearer &lt;MCP_API_KEY&gt;</code> (oder
            Fallback <code>?key=&lt;MCP_API_KEY&gt;</code>).
          </p>

          <div className="flex flex-wrap gap-1.5">
            {MCP_TOOL_LIST.map((toolName) => (
              <Badge
                key={toolName}
                variant="secondary"
                className="font-mono text-[10px]"
              >
                {toolName}
              </Badge>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={mcpChecking}
            onClick={() => void handleCheckMcpStatus()}
          >
            <CheckCircle2 className="mr-1.5 size-4 text-emerald-400" />
            {mcpChecking ? "Prüfe…" : "MCP-Healthcheck testen"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
