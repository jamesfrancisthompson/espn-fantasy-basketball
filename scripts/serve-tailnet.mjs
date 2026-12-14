import { createServer } from "node:http";
import { readFile, readdir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = fileURLToPath(new URL("../", import.meta.url));

async function snapshot(privateDir, suffix) {
  const directories = (await readdir(privateDir)).filter(name =>
    /^\d{4}-\d+-\d+$/.test(name) && name.endsWith(suffix)
  ).sort().reverse();
  for (const directory of directories) {
    try {
      const generation = await realpath(join(privateDir, directory, "current"));
      const parts = await Promise.all(["season", "schedule"].map(name => readFile(join(generation, name + ".json"), "utf8")));
      return '{"season":' + parts[0] + ',"schedule":' + parts[1] + '}';
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  throw Error("No completed league snapshot.");
}

export function courtviewServer(config, privateDir, root = appRoot, revision = "") {
  if (!config.login || !/^\d+$/.test(config.leagueId) || !/^\d+$/.test(config.teamId)) throw Error("Invalid private site settings.");
  const suffix = "-" + config.leagueId + "-" + config.teamId;
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    // Tailscale Serve sets this header from its authenticated incoming connection.
    if (req.headers["tailscale-user-login"] !== config.login) return res.writeHead(403).end();
    if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
    try {
      let body, type;
      if (req.url === "/snapshot.json") {
        body = await snapshot(privateDir, suffix);
        type = "application/json";
      } else if (req.url === "/") {
        const html = await readFile(join(root, "ios/Courtview/Interface.html"), "utf8");
        let releaseScript = "";
        if (/^[a-f0-9]{40}$/.test(revision)) {
          res.setHeader("X-Courtview-Revision", revision);
          releaseScript = `<script type="module" src="/web-release.js" data-revision="${revision}"></script>`;
        }
        body = html.replace("</head>", releaseScript + '<link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"></head>');
        type = "text/html; charset=utf-8";
      } else if (req.url === "/apple-touch-icon.png") {
        body = await readFile(join(root, "ios/Courtview/Assets.xcassets/AppIcon.appiconset/Courtview.png"));
        type = "image/png";
      } else {
        const url = req.url;
        if (/^\/[a-z][a-z-]*\.js$/.test(url)) type = "text/javascript";
        else if (url === "/styles.css") type = "text/css";
        else if (url === "/courtview.svg") type = "image/svg+xml";
        else if (/^\/fonts\/spectral-(regular|semibold|bold)\.ttf$/.test(url)) type = "font/ttf";
        else return res.writeHead(404).end();
        body = await readFile(join(root, "dist", url.slice(1)));
      }
      res.writeHead(200, { "Content-Type": type }).end(req.method === "HEAD" ? undefined : body);
    } catch (error) {
      res.writeHead(error.code === "ENOENT" ? 404 : 503).end("Resource unavailable.");
    }
  });
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const config = JSON.parse(await readFile("tailnet-site.json", "utf8"));
  courtviewServer(config, resolve("private"), appRoot, process.env.COURTVIEW_WEB_REVISION).listen(19880, "127.0.0.1");
}
