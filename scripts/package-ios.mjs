// Build a self-contained document for WKWebView's stable, private HTTPS origin.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { validateData } from "../dist/model.js";
import { usableSchedule } from "../dist/league.js";

const root = new URL("../dist/", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const dataURL = async (path, type) =>
  "data:" + type + ";base64," + (await readFile(new URL(path, root))).toString("base64");
const scriptJSON = (value) => JSON.stringify(value).replaceAll("<", "\\u003c");
const output = process.argv[2];
if (!output) throw Error("Pass the output HTML path as the first argument.");

async function snapshot(name) {
  try {
    return JSON.parse(await read("data/" + name + ".json"));
  } catch (cause) {
    throw Error("Generate dist/data/" + name + ".json before building. See COURTVIEW.md.", { cause });
  }
}
const season = validateData(await snapshot("season"));
const schedule = await snapshot("schedule");
if (!usableSchedule(schedule, season.season)) throw Error("Supply a fixture snapshot for " + season.season);

const images = { "courtview.svg": await dataURL("courtview.svg", "image/svg+xml") };
let css = await read("styles.css");
for (const [, path] of css.matchAll(/url\((fonts\/[^)]+)\)/g)) {
  css = css.replace("url(" + path + ")", "url(" + await dataURL(path, "font/ttf") + ")");
}

const imports = {};
for (const file of await readdir(root)) {
  if (!file.endsWith(".js")) continue;
  // Data URL modules need named imports because they have no relative base URL.
  const source = (await read(file)).replace(/(from\s+")\.\//g, "$1courtview/");
  imports["courtview/" + file] = "data:text/javascript;base64," + Buffer.from(source).toString("base64");
}
const fontLicenses = await Promise.all(
  ["fonts/spectral-LICENSE.txt"].map(read),
);
const html = (await readFile(new URL("../ios/Courtview/Interface.html", import.meta.url), "utf8"))
  .replace('href="courtview.svg"', () => 'href="' + images["courtview.svg"] + '"')
  .replace('<link rel="stylesheet" href="styles.css" />', () => "<style>" + css + "</style>")
  .replace('<script type="module" src="app.js"></script>', () => [
    '<script type="application/json" id="font-licenses">' + scriptJSON(fontLicenses) + '</script>',
    '<script>globalThis.courtviewResources=' + scriptJSON({ images, season, schedule }) + '</script>',
    '<script type="importmap">' + scriptJSON({ imports }) + '</script>',
    '<script type="module">import "courtview/app.js";</script>',
  ].join("\n"));
await writeFile(output, html);
