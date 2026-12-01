"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, ExternalLink, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface StorageObjectItem {
  key: string;
  size: number;
  contentType: string;
  lastModified: number | null;
  url: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ObjectStorageCard() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<StorageObjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const loadObjects = useCallback(async () => {
    try {
      const response = await fetch("/api/storage?prefix=progress");
      if (!response.ok) return;
      const data = (await response.json()) as {
        ok?: boolean;
        items?: StorageObjectItem[];
      };
      if (data.ok && Array.isArray(data.items)) {
        setItems(data.items);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadObjects();
  }, [loadObjects]);

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("prefix", "progress");

      const response = await fetch("/api/storage", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        ok?: boolean;
        key?: string;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? "Upload fehlgeschlagen");
      }

      toast.success("Datei in Neon Object Storage hochgeladen");
      await loadObjects();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Upload fehlgeschlagen",
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(key: string) {
    try {
      const response = await fetch(
        `/api/storage?key=${encodeURIComponent(key)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        throw new Error("Löschen fehlgeschlagen");
      }
      setItems((prev) => prev.filter((item) => item.key !== key));
      toast.success("Objekt gelöscht");
    } catch {
      toast.error("Objekt konnte nicht gelöscht werden.");
    }
  }

  return (
    <Card className="border-border/70 bg-card/80">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Camera className="size-4 text-emerald-400" />
            Fortschrittsfotos & Dateien
          </CardTitle>
          <Badge variant="secondary" className="text-[10px]">
            Neon Object Storage (uploads)
          </Badge>
        </div>
        <CardDescription className="text-xs">
          Privater S3-kompatibler Bucket (`uploads`) auf dem aktiven Neon-Branch mit zeitlich begrenzten Presigned URLs.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,.txt"
            onChange={(e) => void handleFileSelect(e)}
            className="hidden"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Upload className="mr-1.5 size-4" />
            )}
            {uploading ? "Lädt hoch…" : "Datei / Foto hochladen"}
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {loading ? "Lädt…" : `${items.length} Objekt(e)`}
          </span>
        </div>

        {items.length > 0 && (
          <div className="divide-y divide-border/50 rounded-xl border border-border/60">
            {items.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-foreground">
                    {item.key}
                  </p>
                  <p className="text-muted-foreground tabular-nums">
                    {formatBytes(item.size)} · {item.contentType}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                    title="Presigned URL öffnen"
                  >
                    <ExternalLink className="size-3.5" />
                  </a>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => void handleDelete(item.key)}
                    aria-label="Objekt löschen"
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
