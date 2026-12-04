// Redrawing through a canvas both shrinks a photo and drops its EXIF block, which on a
// photographed prescription often carries the home's GPS position.
export const MAX_EDGE = 1600;
export const JPEG_QUALITY = 0.8;

/** Dimensions with the longest edge capped at `maxEdge`. Never enlarges. */
export function targetSize(width: number, height: number, maxEdge = MAX_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export interface Bitmap {
  readonly width: number;
  readonly height: number;
}

export interface CanvasPort<B extends Bitmap> {
  decode(source: Blob): Promise<B>;
  encode(bitmap: B, width: number, height: number, quality: number): Promise<Blob>;
}

/** Redraws an image at its target size, dropping its metadata. */
export async function downscaleWith<B extends Bitmap>(
  port: CanvasPort<B>,
  source: Blob,
): Promise<Blob> {
  const bitmap = await port.decode(source);
  const { width, height } = targetSize(bitmap.width, bitmap.height);
  return port.encode(bitmap, width, height, JPEG_QUALITY);
}

export const offscreenPort: CanvasPort<ImageBitmap> = {
  // "from-image" applies the EXIF rotation before the metadata is discarded.
  decode: (source) => createImageBitmap(source, { imageOrientation: "from-image" }),
  async encode(bitmap, width, height, quality) {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    // Transparent regions would otherwise encode as black in a JPEG.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return canvas.convertToBlob({ type: "image/jpeg", quality });
  },
};
