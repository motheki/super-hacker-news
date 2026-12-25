// Issue the data request before the template bundle loads. Keep only the latest
// response in this tab and never reuse it longer than the old HTML browser TTL.
async function loadReader(path) {
  const post = /^\/post\/([1-9]\d*)$/u.exec(path);
  const user = /^\/user\/([a-zA-Z0-9_-]{1,15})$/u.exec(path);
  if (!user && !(post && Number.isSafeInteger(Number(post[1])))) return null;
  const key = "super-hn:reader:" + (post ? "post" : "user");
  const started = Date.now();
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved?.path === path && started >= saved.time && started - saved.time < 15000)
      return saved.data;
  } catch {
    /* Storage is optional. */
  }
  const url = post
    ? "https://api.hackerwebapp.com/item/" + post[1]
    : "https://api.hnpwa.com/v0/user/" + user[1] + ".json";
  const data = await readerJson(url);
  if (String(data?.id) === (post || user)[1]) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ path, time: started, data }));
    } catch {
      /* Large threads can exceed the tab's storage quota. */
    }
  }
  return data;
}

async function readerJson(url) {
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal: AbortSignal.timeout(900),
  });
  return response.ok ? response.json() : null;
}

// Only the static document opts into rendering. Server fallbacks stay self-contained.
if (document.currentScript.hasAttribute("data-reader")) {
  if (location.hostname === "super-hn.trevor-opiyo.workers.dev") {
    location.replace("https://superhn.org" + location.pathname + location.search + location.hash);
  } else {
    window.addEventListener(
      "error",
      (event) => {
        if (event.target?.id === "reader-module")
          location.replace("/render" + location.pathname + location.hash);
      },
      true,
    );
    if (location.search) history.replaceState(history.state, "", location.pathname + location.hash);
    window.readerData = loadReader(location.pathname).catch(() => null);
  }
}

// Wait for deliberate pointer intent. No list-wide prefetching or background polling.
if (!navigator.connection?.saveData) {
  let timer;
  let loading = document.currentScript.hasAttribute("data-reader");
  async function prepare(path) {
    if (!loading && /^\/(post|user)\//u.test(path)) {
      loading = true;
      const files = await fetch("/reader-assets.json").then((r) => r.json());
      for (const file of files) {
        const link = document.createElement("link");
        link.rel = "modulepreload";
        link.href = "/" + file;
        document.head.append(link);
      }
    }
  }
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const link = event.target.closest("a[data-prefetch]");
    if (
      !link ||
      (event.relatedTarget instanceof Node && link.contains(event.relatedTarget)) ||
      link.origin !== location.origin
    )
      return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      prepare(link.pathname).catch(() => {});
      loadReader(link.pathname).catch(() => {});
    }, 100);
    link.addEventListener("pointerleave", () => clearTimeout(timer), { once: true });
  });
}
