import { downscaleWith, offscreenPort } from "./downscale";

self.onmessage = (event: MessageEvent<Blob>) => {
  downscaleWith(offscreenPort, event.data).then(
    (blob) => {
      self.postMessage(blob);
    },
    () => {
      self.postMessage(null);
    },
  );
};
