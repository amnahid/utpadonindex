"use client";

export interface WatermarkOptions {
  factoryName: string;
  agentCode: string;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  evidenceLabel: string;
}

export interface WatermarkedResult {
  blob: Blob;
  previewDataUrl: string;
  watermarkText: string;
  width: number;
  height: number;
}

export function formatDhakaTimestamp(date: Date = new Date()): string {
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date) + " BST"
  );
}

/**
 * Resizes captured image to max 1200px wide, JPEG 0.72, and burns in the
 * tamper-evident UtpadonIndex ground-truth watermark bar.
 */
export async function watermarkImageFile(
  file: File,
  options: WatermarkOptions
): Promise<WatermarkedResult> {
  const bitmap = await loadImageBitmap(file);
  const maxWidth = 1200;
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const targetW = Math.round(bitmap.width * scale);
  const targetH = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  ctx.drawImage(bitmap, 0, 0, targetW, targetH);

  const timestamp = formatDhakaTimestamp();
  const gpsPart =
    options.lat !== null && options.lng !== null
      ? `${options.lat.toFixed(5)}, ${options.lng.toFixed(5)} (±${Math.round(options.accuracyM ?? 0)}m)`
      : "GPS PENDING";

  const line1 = `UTPADONINDEX VERIFIED  |  ${options.evidenceLabel.toUpperCase()}  |  ${options.factoryName || "Unnamed Factory"}`;
  const line2 = `${gpsPart}  |  ${options.agentCode}  |  ${timestamp}`;
  const watermarkText = `${line1} • ${line2}`;

  const barHeight = Math.max(58, Math.round(targetH * 0.095));
  ctx.fillStyle = "rgba(6, 36, 28, 0.86)";
  ctx.fillRect(0, targetH - barHeight, targetW, barHeight);

  // Emerald verification stripe
  ctx.fillStyle = "#10b981";
  ctx.fillRect(0, targetH - barHeight, targetW, 3);

  const fontSize1 = Math.max(12, Math.min(18, Math.round(targetW * 0.017)));
  const fontSize2 = Math.max(11, Math.min(15, Math.round(targetW * 0.014)));
  const padX = Math.max(12, Math.round(targetW * 0.02));

  ctx.fillStyle = "#6ee7b7";
  ctx.font = `700 ${fontSize1}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textBaseline = "middle";
  ctx.fillText(line1, padX, targetH - barHeight * 0.65, targetW - padX * 2);

  ctx.fillStyle = "#ecfdf5";
  ctx.font = `500 ${fontSize2}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(line2, padX, targetH - barHeight * 0.28, targetW - padX * 2);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed to encode watermarked JPEG."))),
      "image/jpeg",
      0.72
    );
  });

  const previewDataUrl = canvas.toDataURL("image/jpeg", 0.55);

  return { blob, previewDataUrl, watermarkText, width: targetW, height: targetH };
}

async function loadImageBitmap(file: File): Promise<HTMLImageElement | ImageBitmap> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fallback to HTMLImageElement
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image file."));
    };
    img.src = url;
  });
}
