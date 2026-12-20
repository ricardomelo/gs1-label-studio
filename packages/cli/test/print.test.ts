import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import type { Server as HttpServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { syntaxEngine } from "@gs1-label-studio/core";
import { hriFont } from "../../core/test/font.ts";
import { makeLabel } from "../src/commands.ts";
import { run } from "../src/main.ts";
import { PrinterError, printerAddress, sendToPrinter } from "../src/print.ts";
import { originAllowed, serve, STUDIO_ORIGIN } from "../src/serve.ts";

// Direct printing to a network printer (backlog 3.8 a, ADR 0011): gs1ls print and gs1ls serve's POST /v1/print send
// the print file, byte for byte the one gs1ls label makes (whose symbols ADR 0002's tests read back), to a printer
// listening for raw printing, here a fake one; the printer's refusals and silence said; only the studio's pages and
// the origins named may print through the API from a browser.

const engine = await syntaxEngine();
const DATA = "(00)095060001343520000";

/** A printer listening for raw printing: every connection's bytes kept, its side closed when told (or never). */
function fakePrinter(options: { keepOpen?: boolean } = {}) {
  const jobs: Buffer[] = [];
  const sockets: Socket[] = [];
  const server: Server = createServer({ allowHalfOpen: Boolean(options.keepOpen) }, (socket) => {
    sockets.push(socket);
    const chunks: Buffer[] = [];
    socket.on("data", (chunk: Buffer) => chunks.push(chunk));
    socket.on("end", () => jobs.push(Buffer.concat(chunks)));
  });
  const ready = new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
  const close = () => new Promise<void>((resolve) => {
    sockets.forEach((s) => s.destroy());
    server.close(() => resolve());
  });
  return { jobs, ready, close };
}

/** A port nobody listens on: one taken and given back. */
async function closedPort(): Promise<number> {
  const server = createServer();
  const port = await new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

const zpl = async () => (await makeLabel(engine, hriFont(), { data: DATA, format: "zpl" })).bytes;

describe("the printer's address", () => {
  it("is a host or IP address, port 9100 unless named, IPv6 in brackets", () => {
    expect(printerAddress("192.168.1.50")).toEqual({ host: "192.168.1.50", port: 9100 });
    expect(printerAddress(" printer.local:6101 ")).toEqual({ host: "printer.local", port: 6101 });
    expect(printerAddress("[fe80::1]")).toEqual({ host: "fe80::1", port: 9100 });
    expect(printerAddress("[::1]:9101")).toEqual({ host: "::1", port: 9101 });
    for (const bad of ["", "http://printer", "printer:0", "printer:70000", "a b", "printer:"]) {
      expect(() => printerAddress(bad), bad).toThrow(/printer/);
    }
  });
});

describe("gs1ls print", () => {
  const printer = fakePrinter();
  let port: number;
  beforeAll(async () => (port = await printer.ready));
  afterAll(printer.close);

  it("sends the file gs1ls label made, byte for byte", async () => {
    const bytes = await zpl();
    expect(new TextDecoder().decode(bytes)).toMatch(/^\^XA[\s\S]*\^XZ\s*$/);
    const dir = mkdtempSync(join(tmpdir(), "gs1ls-print-"));
    writeFileSync(join(dir, "label.zpl"), bytes);
    const result = await run(["print", join(dir, "label.zpl"), "--printer", `127.0.0.1:${port}`]);
    expect(result).toEqual({ status: 0, stdout: "", stderr: `${bytes.length} bytes sent to 127.0.0.1:${port}\n` });
    expect(new Uint8Array(printer.jobs.at(-1)!)).toEqual(bytes);
  });

  it("says when the printer refuses the connection, and what is missing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gs1ls-print-"));
    writeFileSync(join(dir, "label.zpl"), await zpl());
    const closed = await closedPort();
    const refused = await run(["print", join(dir, "label.zpl"), "--printer", `127.0.0.1:${closed}`]);
    expect(refused).toEqual({ status: 1, stdout: "", stderr: `The printer at 127.0.0.1:${closed} refused the connection: is raw printing on port ${closed} enabled?\n` });
    expect((await run(["print", join(dir, "label.zpl")])).status).toBe(2);
    expect((await run(["print", "--printer", "127.0.0.1"])).status).toBe(2);
    expect((await run(["print", join(dir, "label.zpl"), "--printer", "127.0.0.1", "--timeout", "0"])).status).toBe(2);
    writeFileSync(join(dir, "empty.zpl"), "");
    expect(await run(["print", join(dir, "empty.zpl"), "--printer", `127.0.0.1:${port}`])).toEqual({ status: 2, stdout: "", stderr: "The print file is empty.\n" });
  });

  it("is done once the printer has the file, though the printer keeps its side open", async () => {
    const open = fakePrinter({ keepOpen: true });
    const openPort = await open.ready;
    const started = Date.now();
    await sendToPrinter({ host: "127.0.0.1", port: openPort }, new TextEncoder().encode("^XA^XZ"), 5000);
    expect(Date.now() - started).toBeLessThan(3000);
    expect(open.jobs.map(String)).toEqual(["^XA^XZ"]);
    await open.close();
  });

  it("gives up on a printer that stops taking the file", async () => {
    // A printer that reads nothing: once the system's buffers are full, nothing moves until the time allowed runs out
    const stuck = createServer((socket) => socket.pause());
    const stuckPort = await new Promise<number>((resolve) => stuck.listen(0, "127.0.0.1", () => resolve((stuck.address() as AddressInfo).port)));
    const error = await sendToPrinter({ host: "127.0.0.1", port: stuckPort }, new Uint8Array(64 * 1024 * 1024), 500).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PrinterError);
    expect([(error as PrinterError).message, (error as PrinterError).timedOut]).toEqual([`The printer at 127.0.0.1:${stuckPort} did not answer within 0.5 s.`, true]);
    stuck.close();
  });
});

describe("POST /v1/print", () => {
  const printer = fakePrinter();
  let port: number;
  let api: HttpServer;
  let base: string;
  beforeAll(async () => {
    port = await printer.ready;
    api = await serve(engine, hriFont(), { port: 0, origins: ["https://labels.example.com/"] });
    base = `http://127.0.0.1:${(api.address() as AddressInfo).port}/v1`;
  });
  afterAll(async () => {
    await printer.close();
    await new Promise<void>((resolve) => api.close(() => resolve()));
  });

  const print = (file: Uint8Array | string, printerName: string, headers: Record<string, string> = {}) =>
    fetch(`${base}/print?printer=${encodeURIComponent(printerName)}`, { method: "POST", body: file as BodyInit, headers: { "Content-Type": "application/octet-stream", ...headers } });

  it("sends the body to the printer as it is, for a program and for the studio's pages", async () => {
    const bytes = await zpl();
    const response = await print(bytes, `127.0.0.1:${port}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ printer: `127.0.0.1:${port}`, bytes: bytes.length });
    expect(new Uint8Array(printer.jobs.at(-1)!)).toEqual(bytes);
    for (const origin of [STUDIO_ORIGIN, "http://localhost:5173", "https://labels.example.com"]) {
      const fromPage = await print("^XA^FO10,10^FDpage^FS^XZ", `127.0.0.1:${port}`, { Origin: origin });
      expect([fromPage.status, fromPage.headers.get("access-control-allow-origin")], origin).toEqual([200, origin]);
      expect(String(printer.jobs.at(-1))).toBe("^XA^FO10,10^FDpage^FS^XZ");
    }
  });

  it("refuses a page from another site, and sends nothing", async () => {
    const before = printer.jobs.length;
    const response = await print("^XA^XZ", `127.0.0.1:${port}`, { Origin: "https://elsewhere.example" });
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect((await response.json()).error).toBe("A page at https://elsewhere.example may not print through gs1ls serve: start it with --origin https://elsewhere.example to allow it.");
    const preflight = await fetch(`${base}/print?printer=127.0.0.1`, { method: "OPTIONS", headers: { Origin: "https://elsewhere.example", "Access-Control-Request-Method": "POST" } });
    expect(preflight.status).toBe(403);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(printer.jobs.length).toBe(before);
  });

  it("answers the studio's preflight, Chromium's private network question included", async () => {
    const preflight = await fetch(`${base}/print?printer=127.0.0.1`, {
      method: "OPTIONS",
      headers: { Origin: STUDIO_ORIGIN, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type", "Access-Control-Request-Private-Network": "true" },
    });
    expect(preflight.status).toBe(204);
    expect(Object.fromEntries(["access-control-allow-origin", "access-control-allow-methods", "access-control-allow-headers", "access-control-allow-private-network"].map((h) => [h, preflight.headers.get(h)]))).toEqual({
      "access-control-allow-origin": STUDIO_ORIGIN,
      "access-control-allow-methods": "GET, POST",
      "access-control-allow-headers": "Content-Type, Accept-Language",
      "access-control-allow-private-network": "true",
    });
    // The other routes answer the studio's pages too; a page elsewhere gets no CORS header
    const check = await fetch(`${base}/check`, { method: "POST", body: JSON.stringify({ data: DATA }), headers: { "Content-Type": "application/json", Origin: STUDIO_ORIGIN } });
    expect([check.status, check.headers.get("access-control-allow-origin")]).toEqual([200, STUDIO_ORIGIN]);
    const elsewhere = await fetch(`${base}/check`, { method: "POST", body: JSON.stringify({ data: DATA }), headers: { "Content-Type": "application/json", Origin: "https://elsewhere.example" } });
    expect([elsewhere.status, elsewhere.headers.get("access-control-allow-origin")]).toEqual([200, null]);
  });

  it("says when the printer refuses, does not answer, or is not named", async () => {
    const closed = await closedPort();
    const refused = await print("^XA^XZ", `127.0.0.1:${closed}`);
    expect([refused.status, (await refused.json()).error]).toEqual([502, `The printer at 127.0.0.1:${closed} refused the connection: is raw printing on port ${closed} enabled?`]);
    const unnamed = await fetch(`${base}/print`, { method: "POST", body: "^XA^XZ" });
    expect(unnamed.status).toBe(400);
    expect((await print("^XA^XZ", "http://printer")).status).toBe(400);
    expect((await print("", `127.0.0.1:${port}`)).status).toBe(400);
    expect((await fetch(`${base}/print`)).status).toBe(405);
    const slow = await serve(engine, hriFont(), { port: 0, print: () => Promise.reject(new PrinterError("The printer at 10.0.0.9:9100 did not answer within 10 s.", true)) });
    const late = await fetch(`http://127.0.0.1:${(slow.address() as AddressInfo).port}/v1/print?printer=10.0.0.9`, { method: "POST", body: "^XA^XZ" });
    expect([late.status, (await late.json()).error]).toEqual([504, "The printer at 10.0.0.9:9100 did not answer within 10 s."]);
    await new Promise<void>((resolve) => slow.close(() => resolve()));
  });

  it("allows the studio's site, this machine's development servers and the origins named, nothing else", () => {
    expect(originAllowed(STUDIO_ORIGIN)).toBe(true);
    expect(originAllowed("http://localhost:5173")).toBe(true);
    expect(originAllowed("http://127.0.0.1:4173")).toBe(true);
    expect(originAllowed("http://[::1]:8000")).toBe(true);
    expect(originAllowed("https://ricardomelo.github.io.evil.example")).toBe(false);
    expect(originAllowed("http://localhost.evil.example")).toBe(false);
    expect(originAllowed("https://ricardomelo.github.io:8443")).toBe(false);
    expect(originAllowed("null")).toBe(false);
    expect(originAllowed("https://labels.example.com", ["https://labels.example.com/"])).toBe(true);
  });
});
