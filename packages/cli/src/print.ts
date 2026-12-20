// Direct printing to a network printer (backlog 3.8 a, ADR 0011): the print file written as it is to a TCP connection,
// port 9100 unless named (raw printing, which every printer of the studio's languages offers). The bytes are the
// download's, so the proofs of ADR 0002 hold; nothing is translated on the way.

import { connect } from "node:net";
import { UsageError } from "./commands.ts";

/** The raw printing port of label printers. */
export const RAW_PORT = 9100;

/** A printer that refused the connection or could not be reached (502), or did not answer in time (504). */
export class PrinterError extends Error {
  constructor(message: string, readonly timedOut = false) {
    super(message);
  }
}

/** host, host:port, [IPv6] or [IPv6]:port; the port 9100 unless named. */
export function printerAddress(text: string | undefined): { host: string; port: number } {
  const value = text?.trim() ?? "";
  const match = /^\[([0-9a-f:.]+)\](?::(\d+))?$/i.exec(value) ?? /^([a-z0-9.-]+)(?::(\d+))?$/i.exec(value);
  if (!match) throw new UsageError("The printer is its address: a host name or IP address, with :port when it is not 9100.");
  const port = match[2] === undefined ? RAW_PORT : Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new UsageError("The printer's port is from 1 to 65535.");
  return { host: match[1]!, port };
}

/** The file sent to the printer; resolves once the printer has taken it all and the connection is closed. */
export function sendToPrinter(address: { host: string; port: number }, bytes: Uint8Array, timeoutMs = 10_000): Promise<void> {
  if (!bytes.length) return Promise.reject(new UsageError("The print file is empty."));
  const name = `${address.host.includes(":") ? `[${address.host}]` : address.host}:${address.port}`;
  return new Promise((resolve, reject) => {
    const socket = connect({ host: address.host, port: address.port });
    let done = false;
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      socket.destroy();
      if (error) reject(error);
      else resolve();
    };
    // The time allowed for the connection and for the printer to take the file
    socket.setTimeout(timeoutMs, () => finish(new PrinterError(`The printer at ${name} did not answer within ${timeoutMs / 1000} s.`, true)));
    socket.once("error", (error: NodeJS.ErrnoException) =>
      finish(new PrinterError(error.code === "ECONNREFUSED" ? `The printer at ${name} refused the connection: is raw printing on port ${address.port} enabled?` : `The printer at ${name} could not be reached (${error.code ?? error.message}).`)));
    socket.once("connect", () => socket.end(bytes));
    // Sent once the file has gone and the connection is half closed; a printer that keeps its side open is given a
    // second to close it, then left (it has the file)
    socket.once("finish", () => setTimeout(() => finish(), 1000).unref());
    socket.once("close", (hadError) => {
      if (!hadError) finish();
    });
  });
}
