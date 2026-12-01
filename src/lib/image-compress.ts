/**
 * Clientseitige Bildkompression über `<canvas>`:
 * Skaliert auf max. 1024px lange Kante und komprimiert als `image/jpeg` (~100–250 KB),
 * um sicher unter dem Vercel-Request-Payload-Limit zu bleiben.
 */
export async function compressImageToJpeg(
  file: File,
  maxDimension = 1024,
  quality = 0.78,
): Promise<{ blob: Blob; dataUrl: string }> {
  const imageBitmap = await createImageBitmap(file);

  try {
    const { width, height } = imageBitmap;
    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas-2D-Kontext nicht verfügbar.");
    }

    ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error("JPEG-Kompression fehlgeschlagen."));
          }
        },
        "image/jpeg",
        quality,
      );
    });

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    return { blob, dataUrl };
  } finally {
    imageBitmap.close();
  }
}
