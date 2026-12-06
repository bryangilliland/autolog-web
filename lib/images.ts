export interface PreparedImage {
  blob: Blob;
  mimeType: string;
  fileName: string;
  width: number;
  height: number;
  resized: boolean;
}

export async function prepareReceiptImage(file: File): Promise<PreparedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a JPEG, PNG, or WebP photo.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This browser could not open that photo. Use a JPEG or PNG.");
  }

  const maxEdge = 2000;
  const largest = Math.max(bitmap.width, bitmap.height);
  const scale = largest > maxEdge ? maxEdge / largest : 1;
  const resized = scale < 1 || file.size > 1_500_000;
  const keepOriginal =
    !resized && (file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp");
  if (keepOriginal) {
    const width = bitmap.width;
    const height = bitmap.height;
    bitmap.close();
    return {
      blob: file,
      mimeType: file.type,
      fileName: file.name || "receipt.jpg",
      width,
      height,
      resized: false,
    };
  }

  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This browser could not prepare that photo.");
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("This browser could not store that photo.");
  const base = (file.name || "receipt").replace(/\.[^.]+$/, "") || "receipt";
  return { blob, mimeType: "image/jpeg", fileName: `${base}.jpg`, width, height, resized: true };
}
