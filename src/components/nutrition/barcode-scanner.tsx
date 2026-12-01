"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BarcodeDetector } from "barcode-detector/ponyfill";
import {
  Camera,
  Keyboard,
  Loader2,
  Plus,
  ScanBarcode,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { localDb, upsertLocalRecord, type LocalProduct } from "@/db/local";
import type { NormalizedOffProduct } from "@/lib/off-normalizer";

interface BarcodeScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onProductReady: (product: LocalProduct) => void;
  onCreateMissingBarcode: (ean: string) => void;
}

function BarcodeScannerBody({
  onOpenChange,
  onProductReady,
  onCreateMissingBarcode,
}: Omit<BarcodeScannerDialogProps, "open">) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanningLockRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [manualEan, setManualEan] = useState("");
  const [notFoundEan, setNotFoundEan] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const lookupBarcode = useCallback(
    async (rawEan: string) => {
      const ean = rawEan.replace(/\D/g, "");
      if (ean.length < 6) {
        toast.error("Barcode zu kurz.");
        return;
      }

      if (scanningLockRef.current) return;
      scanningLockRef.current = true;
      setLookingUp(true);
      setNotFoundEan(null);

      try {
        const localMatch = await localDb.products
          .where("barcode")
          .equals(ean)
          .filter((p) => p.deletedAt === null)
          .first();

        if (localMatch) {
          stopCamera();
          onOpenChange(false);
          onProductReady(localMatch);
          return;
        }

        if (typeof navigator !== "undefined" && !navigator.onLine) {
          stopCamera();
          setNotFoundEan(ean);
          toast.info("Offline – Produkt lokal nicht gefunden.");
          return;
        }

        const response = await fetch(`/api/barcode/${encodeURIComponent(ean)}`);
        const data = (await response.json()) as {
          found?: boolean;
          product?: NormalizedOffProduct;
          error?: string;
        };

        if (data.found && data.product) {
          const savedProduct = await upsertLocalRecord("products", {
            barcode: data.product.barcode,
            name: data.product.name,
            brand: data.product.brand,
            categoryId: null,
            kcalPer100g: data.product.kcalPer100g,
            proteinPer100g: data.product.proteinPer100g,
            carbsPer100g: data.product.carbsPer100g,
            fatPer100g: data.product.fatPer100g,
            fiberPer100g: data.product.fiberPer100g,
            sugarPer100g: data.product.sugarPer100g,
            saltPer100g: data.product.saltPer100g,
            microsPer100g: data.product.microsPer100g,
            defaultServingG: data.product.defaultServingG,
            servingLabel: data.product.servingLabel,
            source: "off",
            isFavorite: false,
          });

          toast.success(`Gefunden: ${savedProduct.name}`);
          stopCamera();
          onOpenChange(false);
          onProductReady(savedProduct);
          return;
        }

        stopCamera();
        setNotFoundEan(ean);
      } catch {
        stopCamera();
        setNotFoundEan(ean);
        toast.error("Fehler beim Barcode-Lookup.");
      } finally {
        setLookingUp(false);
        scanningLockRef.current = false;
      }
    },
    [onOpenChange, onProductReady, stopCamera],
  );

  useEffect(() => {
    let cancelled = false;

    async function startScanner() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          "Kamera wird in diesem Browser/Kontext nicht unterstützt (HTTPS erforderlich).",
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        await video.play();
        setCameraActive(true);
        setCameraError(null);

        const detector = new BarcodeDetector({
          formats: ["ean_13", "ean_8", "upc_a", "upc_e"],
        });

        let lastDetectAt = 0;

        const scanLoop = async (timestamp: number) => {
          if (cancelled || !streamRef.current || !videoRef.current) return;

          if (
            !scanningLockRef.current &&
            videoRef.current.readyState >= 2 &&
            timestamp - lastDetectAt > 180
          ) {
            lastDetectAt = timestamp;
            try {
              const results = await detector.detect(videoRef.current);
              const firstCode = results[0]?.rawValue;
              if (firstCode) {
                void lookupBarcode(firstCode);
                return;
              }
            } catch {
              // Einzelnes Frame ignorieren
            }
          }

          rafRef.current = requestAnimationFrame((ts) => {
            void scanLoop(ts);
          });
        };

        rafRef.current = requestAnimationFrame((ts) => {
          void scanLoop(ts);
        });
      } catch {
        if (!cancelled) {
          setCameraError(
            "Kamera-Zugriff blockiert oder keine Kamera verfügbar. Nutze unten die manuelle Eingabe.",
          );
        }
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [lookupBarcode, stopCamera]);

  function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!manualEan.trim()) return;
    void lookupBarcode(manualEan);
  }

  return (
    <div className="space-y-4">
      {notFoundEan ? (
        <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-center">
          <p className="text-sm font-medium">
            Barcode <span className="font-mono">{notFoundEan}</span> nicht gefunden
          </p>
          <p className="text-xs text-muted-foreground">
            Weder lokal noch bei Open Food Facts hinterlegt. Du kannst das Produkt jetzt direkt anlegen.
          </p>
          <div className="flex justify-center gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Schließen
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
              onClick={() => {
                const code = notFoundEan;
                onOpenChange(false);
                onCreateMissingBarcode(code);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              Produkt anlegen
            </Button>
          </div>
        </div>
      ) : (
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="size-full object-cover"
          />

          {cameraActive && !lookingUp && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-32 w-64 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]">
                <div className="h-full w-full animate-pulse rounded-xl border border-emerald-300/40" />
              </div>
            </div>
          )}

          {lookingUp && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 text-white">
              <Loader2 className="size-7 animate-spin text-emerald-400" />
              <p className="text-sm font-medium">Suche Produktdaten…</p>
            </div>
          )}

          {cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-950/90 p-5 text-center">
              <Camera className="size-8 text-muted-foreground" />
              <p className="text-xs text-muted-foreground">{cameraError}</p>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleManualSubmit} className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Keyboard className="size-3.5" />
          <span>Manuelle Barcode-Eingabe</span>
        </div>
        <div className="flex gap-2">
          <Input
            inputMode="numeric"
            value={manualEan}
            onChange={(e) => setManualEan(e.target.value)}
            placeholder="z. B. 4056489123456"
            disabled={lookingUp}
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={lookingUp || manualEan.trim().length < 6}
          >
            Suchen
          </Button>
        </div>
      </form>
    </div>
  );
}

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onProductReady,
  onCreateMissingBarcode,
}: BarcodeScannerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanBarcode className="size-5 text-emerald-400" />
            Barcode scannen
          </DialogTitle>
          <DialogDescription>
            EAN-13 / EAN-8 / UPC-Barcode in den Rahmen halten oder manuell eingeben.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <BarcodeScannerBody
            onOpenChange={onOpenChange}
            onProductReady={onProductReady}
            onCreateMissingBarcode={onCreateMissingBarcode}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
