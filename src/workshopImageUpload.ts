import { maxPlannerImageCharacters, type PlannerImage } from "./plannerImages";
import { readDrawing, type DrawingReader } from "./drawingPreview";

export type WorkshopAttachment = {
  image: PlannerImage;
  pdf?: { reader: DrawingReader; page: number; pages: number };
};

export async function workshopPdfPage(reader: DrawingReader, page: number, signal: AbortSignal): Promise<PlannerImage> {
  const drawing = await reader.preview(page, signal);
  const label = ` · page ${page}`;
  return { name: `${drawing.name.slice(0, 120 - label.length)}${label}`, dataUrl: drawing.image };
}

export async function prepareWorkshopAttachment(file: File, signal: AbortSignal): Promise<WorkshopAttachment> {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
    const image = await prepareWorkshopImage(file);
    signal.throwIfAborted();
    return { image };
  }
  const reader = await readDrawing(file, signal);
  try {
    signal.throwIfAborted();
    if (!reader.pages) throw Error("Choose a PDF drawing.");
    return { image: await workshopPdfPage(reader, 1, signal), pdf: { reader, page: 1, pages: reader.pages } };
  } catch (error) {
    reader.close();
    throw error;
  }
}

export async function prepareWorkshopImage(file: File): Promise<PlannerImage> {
  if (file.size > 20 * 1024 * 1024) throw Error("Choose an image smaller than 20 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw Error("Couldn’t read that image. Try a JPG, PNG, or WebP.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.75, 0.55, 0.35]) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= maxPlannerImageCharacters)
        return { name: file.name.trim().slice(0, 120) || "Reference image", dataUrl };
    }
    throw Error("This picture is too large to attach. Try a smaller image.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
