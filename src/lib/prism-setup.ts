/**
 * Prism reads these flags from an existing global while it loads, so this
 * module must be imported before "prismjs". Without them Prism treats the
 * Workers runtime as a Web Worker and registers a "message" listener.
 */
(globalThis as { Prism?: unknown }).Prism = {
  disableWorkerMessageHandler: true,
  manual: true,
};
