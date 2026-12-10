// Apps already running on this computer: a quick look at the ports dev servers usually use, for
// pages that answer with HTML. Lets the person capture from the app they already have running
// (with its backend and data) instead of Claude starting one. Only localhost is ever asked.

const PORTS = [
  3000, 3001, 3002, 3003, 3004, 3005, 3010, 3333, 4000, 4200, 4321, 5000, 5001, 5002, 5173, 5174,
  5175, 6006, 7000, 8000, 8001, 8080, 8081, 8443, 8787, 8888, 9000, 9001, 9090,
];

let cache = { at: 0, value: [] };

async function probe(port) {
  try {
    const res = await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(900), redirect: "follow" });
    const type = res.headers.get("content-type") || "";
    if (!type.includes("text/html")) return null;
    const html = (await res.text()).slice(0, 20000);
    // never offer another Puzo
    if (/<meta name="puzo"|<title>Puzo<\/title>|id="puzo-board"/i.test(html)) return null;
    const title = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i)?.[1]?.trim() || "";
    return { url: `http://localhost:${port}`, port, title };
  } catch {
    return null;
  }
}

/** Running apps, nearest-first by port; `skip` is Puzo's own port. Cached for 10s. */
export async function localApps(skip) {
  if (Date.now() - cache.at < 10000) return cache.value;
  const found = (await Promise.all(PORTS.filter((p) => p !== skip).map(probe))).filter(Boolean);
  cache = { at: Date.now(), value: found };
  return found;
}

/** A base URL a person may pick: http on localhost or 127.0.0.1, any port. */
export function isLocalUrl(u) {
  try {
    const x = new URL(u);
    return x.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(x.hostname) && !x.username && !x.password;
  } catch {
    return false;
  }
}
