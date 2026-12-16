'use client';

import { useEffect, useState } from 'react';

/** The page goes on without an answer after this long. */
const LONGEST_MS = 2500;

let ready: Promise<void> | null = null;
let isReady = false;

/**
 * Resolves once the browser's graphics process answers. While a page is drawn for the first time, opening a canvas
 * waits behind that work and freezes the page (about 200 ms on a laptop, longer on a phone). Here a worker does the
 * waiting, once for all canvases.
 */
export function graphicsReady(): Promise<void> {
  ready ??= new Promise<void>((resolve) => {
    const go = () => {
      isReady = true;
      resolve();
    };
    try {
      const code = `try { new OffscreenCanvas(1, 1).getContext('webgl2') } finally { postMessage(0) }`;
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const worker = new Worker(url);
      const done = () => {
        clearTimeout(limit);
        worker.terminate();
        URL.revokeObjectURL(url);
        go();
      };
      const limit = setTimeout(done, LONGEST_MS);
      worker.onmessage = done;
      worker.onerror = done;
    } catch {
      go(); // no workers: the page waits itself, as it would have
    }
  });
  return ready;
}

/** Whether canvases can be opened without freezing the page. */
export function useGraphics(): boolean {
  const [on, setOn] = useState(isReady);
  useEffect(() => {
    let here = true;
    void graphicsReady().then(() => here && setOn(true));
    return () => {
      here = false;
    };
  }, []);
  return on;
}
