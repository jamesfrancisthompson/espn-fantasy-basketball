// Native builds embed their snapshots. Safari reads a pair from the private host.
let browserPair;
export function loadBrowserPair() {
  return fetch("./snapshot.json", { cache: "no-store", mode: "same-origin" }).then(response => {
    if (!response.ok) throw Error("The private league feed is unavailable. Check your Tailscale connection and reload.");
    return response.json();
  });
}

export async function readSnapshot(name) {
  if (globalThis.courtviewResources) return globalThis.courtviewResources[name];
  browserPair ??= loadBrowserPair();
  return (await browserPair)[name];
}

export function assetURL(path) {
  return globalThis.courtviewResources?.images[path] ?? path;
}
