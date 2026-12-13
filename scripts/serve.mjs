#!/usr/bin/env node
/**
 * Serve the built game (dist/) for playing: plain HTTP for this machine, and
 * HTTPS for other devices on the network (Edge on Windows or Xbox only lets a
 * page use a controller over a secure connection). Node built-ins only.
 *
 *   node scripts/serve.mjs                       http on :5173
 *   node scripts/serve.mjs --port 5443 --https .superpowers/certs   https on :5443 (key.pem, cert.pem)
 */
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const port = Number(opt("--port", "5173"));
const certs = opt("--https", undefined);
const root = path.resolve(opt("--root", "dist"));

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".bin": "application/octet-stream",
  ".md": "text/markdown; charset=utf-8", ".ico": "image/x-icon", ".map": "application/json",
};

const handler = (req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  let file = path.join(root, url);
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "content-type": "text/plain" }).end("not found");
      return;
    }
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
      "cache-control": url.endsWith("version.json") || url.endsWith(".html") || url === "/" ? "no-store" : "no-cache",
    });
    res.end(data);
  });
};

const server = certs
  ? https.createServer({ key: fs.readFileSync(path.join(certs, "key.pem")), cert: fs.readFileSync(path.join(certs, "cert.pem")) }, handler)
  : http.createServer(handler);
server.listen(port, "0.0.0.0", () => console.log(`serving ${root} on ${certs ? "https" : "http"}://0.0.0.0:${port}`));
