import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import tls from "node:tls";

const dir = mkdtempSync(path.join(tmpdir(), "yc-gallery-cert-"));
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
export const CERT = path.join(dir, "cert.pem");
const KEY = path.join(dir, "key.pem");
execFileSync("openssl", [
  "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "1",
  "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", KEY, "-out", CERT,
], { stdio: "ignore" });
tls.setDefaultCACertificates([...tls.getCACertificates("default"), readFileSync(CERT, "utf8")]);

export const png = (size = 64, fill = 1) => Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(size - 8, fill)]);
export const ico = (size = 64) => Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), Buffer.alloc(size - 6, 2)]);
export const jpeg = (size = 64) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 4, 3)]);
export const gif = (size = 64) => Buffer.concat([Buffer.from("GIF89a", "latin1"), Buffer.alloc(size - 6, 4)]);
export const webp = (size = 64) => Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBP", "latin1"), Buffer.alloc(size - 12, 5)]);
export const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>');

export async function standIn(t, routes) {
  const asked = [];
  const server = https.createServer({ key: readFileSync(KEY), cert: readFileSync(CERT) }, (request, response) => {
    asked.push(request.url);
    const route = routes[request.url];
    if (typeof route === "function") return route(request, response);
    if (Buffer.isBuffer(route) || typeof route === "string") return response.end(route);
    if (route?.location) return response.writeHead(route.status ?? 302, { Location: route.location }).end();
    response.writeHead(404).end("not here");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));
  return { site: `https://localhost:${server.address().port}`, port: server.address().port, asked };
}

export async function nobody() {
  const server = https.createServer({ key: readFileSync(KEY), cert: readFileSync(CERT) });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return `https://localhost:${port}`;
}
