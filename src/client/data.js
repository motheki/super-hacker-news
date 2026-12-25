// Only the browser turns data into markup. Never follow an API redirect to a document.
export async function loadData(href, signal) {
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch("/api" + href, {
    headers: { accept: "application/json" },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    redirect: "error",
  });
  if (response.status === 404) return null;
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("Data unavailable");
  }
  return response.json();
}
