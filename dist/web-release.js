// Each page compares its own release with the one currently serving requests.
const revision = document.querySelector('script[src="/web-release.js"]').dataset.revision;
let checking = false;
async function checkRelease() {
  if (document.hidden || checking) return;
  checking = true;
  try {
    const response = await fetch("/", { method: "HEAD", cache: "no-store" });
    const current = response.headers.get("X-Courtview-Revision");
    if (response.ok && current && current !== revision) location.reload();
  } catch {
    // The Mac or tailnet can be offline. Retry on the next check.
  } finally {
    checking = false;
  }
}
document.addEventListener("visibilitychange", checkRelease);
window.addEventListener("pageshow", checkRelease);
setInterval(checkRelease, 300_000);
