/* Copies signs as WebP on iPad. Discord's iPad app puts a white background behind
 * pasted PNGs, but keeps WebP transparent. Safari's Clipboard API rejects WebP, so
 * the image is opened as its own document and copied from there. */
window.SignMakerIPadClipboard = (() => {
  // Safari allows the copy for ten seconds after a tap. Leave some room.
  const TAP_LIFETIME = 9000;
  let ready = null, tickURL = null;

  const isIPad = () => {
    const { userAgent = "", maxTouchPoints = 0 } = window.navigator || {};
    const { width = 0, height = 0 } = window.screen || {};
    // iPadOS identifies as a Mac by default. So does an iPhone that requests
    // desktop sites, but its screen is much narrower.
    return /\biPad\b/.test(userAgent) ||
      (/\bMacintosh\b/.test(userAgent) && maxTouchPoints > 1 && Math.min(width, height) >= 600);
  };

  const discard = () => {
    if (!ready) return;
    ready.frame.remove();
    URL.revokeObjectURL(ready.url);
    ready = null;
  };

  const readPixels = async png => {
    const image = await createImageBitmap(png);
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    image.close();
    return context.getImageData(0, 0, canvas.width, canvas.height);
  };

  const encode = ({ width, height, data }) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL("js/WebPEncoder.js", document.baseURI));
    const finish = (settle, value) => { worker.terminate(); settle(value); };
    worker.onmessage = ({ data: { file, error } }) => error
      ? finish(reject, new Error(error))
      : finish(resolve, new Blob([file], { type: "image/webp" }));
    worker.onerror = () => finish(reject, new Error("Unable to load the WebP encoder."));
    worker.postMessage({ width, height, pixels: data.buffer }, [data.buffer]);
  });

  const openImage = webp => new Promise((resolve, reject) => {
    const frame = document.createElement("iframe"), url = URL.createObjectURL(webp);
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
    frame.onload = () => resolve({ frame, url });
    frame.onerror = () => {
      frame.remove();
      URL.revokeObjectURL(url);
      reject(new Error("Unable to open the WebP image."));
    };
    frame.src = url;
    document.body.appendChild(frame);
  });

  const copyReady = () => {
    const copied = ready.frame.contentDocument?.execCommand("copy") === true;
    if (copied) discard();
    return copied;
  };

  /* Call straight from a tap. `key` identifies the artwork, and `render` returns
   * its PNG. Returns false when the tap expired first: the image is then kept, so
   * the next tap with the same key copies it immediately. */
  const copy = async (key, render) => {
    if (ready?.key === key && copyReady()) return true;
    discard();
    const started = performance.now();
    let settled = false, failure = null;
    const prepare = async () => {
      const image = await openImage(await encode(await readPixels(await render())));
      ready = { key, ...image };
    };
    const prepared = prepare().catch(error => { failure = error; }).finally(() => { settled = true; });

    // Safari forgets the tap after most asynchronous work, but carries it through
    // fetch. Keep fetching a local byte so the copy still belongs to the tap.
    // Timers would drop it, so this loop must not wait on anything else.
    tickURL ??= URL.createObjectURL(new Blob(["."]));
    do await fetch(tickURL); while (!settled && performance.now() - started < TAP_LIFETIME);
    if (settled && !failure && copyReady()) return true;

    await prepared;
    if (failure) throw failure;
    return false;
  };

  return { isIPad, copy };
})();
