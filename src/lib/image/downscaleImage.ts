import { downscaleWith, offscreenPort } from "./downscale";

/** Runs in a worker so the main thread never blocks. */
export function downscaleImage(source: Blob): Promise<Blob> {
  if (typeof Worker === "undefined") return downscaleWith(offscreenPort, source);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./downscale.worker.ts", import.meta.url));
    const finish = (blob: unknown) => {
      worker.terminate();
      if (blob instanceof Blob) resolve(blob);
      else reject(new Error("The image could not be opened."));
    };
    worker.onmessage = (event: MessageEvent<unknown>) => {
      finish(event.data);
    };
    worker.onerror = () => {
      finish(null);
    };
    worker.postMessage(source);
  });
}
