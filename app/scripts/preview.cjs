// The portable archive serves its static assets on loopback only.
const { createServer } = require("node:http");
const { readFile } = require("node:fs");
const { join, extname } = require("node:path");
const { execFile } = require("node:child_process");

const mime = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".txt": "text/plain; charset=utf-8",
};
const port = process.argv.includes("--test") ? 0 : 5173;
const server = createServer((req, res) => {
  const name = req.url === "/" ? "index.html" : req.url.slice(1);
  const allowed = /^(index\.html|catalog\.json|NOTICES\.txt|(?:covers|assets)\/[A-Za-z0-9_-]+\.[a-z]+)$/;
  if (!allowed.test(name) || !mime[extname(name)]) return res.writeHead(404).end();
  readFile(join(__dirname, "site", name), (err, bytes) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": mime[extname(name)], "Cache-Control": "no-store" });
    res.end(bytes);
  });
});
server.on("error", e => {
  console.error(e.code === "EADDRINUSE" ? "Port 5173 is busy. Check http://127.0.0.1:5173/" : e.message);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  const url = "http://127.0.0.1:" + server.address().port + "/";
  console.log(url);
  if (port && process.platform === "win32") execFile("explorer.exe", [url]);
});
