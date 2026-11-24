import https from "node:https";
import type { IncomingMessage } from "node:http";
import { checkServerIdentity, TLSSocket } from "node:tls";

const host = "vpos.infonet.com.py";
export const bancardQueryOrigins = Object.freeze({
  staging: `https://${host}:8888`,
  production: `https://${host}`,
} as const);
export const bancardQueryPath = "/vpos/api/0.3/single_buy/confirmations";
export const maxQueryResponseBytes = 65536;
const endpoints = new Set(Object.values(bancardQueryOrigins).map(origin => origin + bancardQueryPath));

async function* readBody(message: IncomingMessage): AsyncGenerator<Uint8Array> {
  let bytes = 0;
  try {
    if (Number(message.headers["content-length"]) > maxQueryResponseBytes) throw Error("response_too_large");
    for await (const chunk of message) {
      bytes += chunk.length;
      if (bytes > maxQueryResponseBytes) throw Error("response_too_large");
      yield chunk;
    }
    if (!message.complete) throw Error("incomplete_response");
  } finally {
    if (!message.complete) message.destroy();
  }
}

// This is the query sender's transport. Only the canonical query payload and deadline are variable.
export const bancardQueryHttps: typeof fetch = async (input, init) => {
  const endpoint = input instanceof URL ? input.href : input;
  if (typeof endpoint !== "string" || !endpoints.has(endpoint) || init?.method !== "POST" ||
      init.redirect !== "error" || init.credentials !== "omit" || typeof init.body !== "string" || !init.signal) {
    throw Error("invalid_query_transport");
  }
  const payload = init.body;
  const signal = AbortSignal.any([init.signal, AbortSignal.timeout(30000)]);
  signal.throwIfAborted();
  return new Promise<Response>((resolve, reject) => {
    const req = https.request(endpoint, {
      method: "POST", agent: false, servername: host, rejectUnauthorized: true, checkServerIdentity,
      minVersion: "TLSv1.2", signal,
      headers: { Accept: "application/json", "Content-Type": "application/json", "Accept-Encoding": "identity" },
    }, message => {
      if (!(message.socket instanceof TLSSocket) || !message.socket.authorized) {
        message.destroy();
        reject(Error("unverified_server"));
        return;
      }
      const status = message.statusCode;
      if (!status || status < 200 || status > 599) {
        message.destroy();
        reject(Error("invalid_http_status"));
        return;
      }
      // Never follow a redirect or consume an error payload.
      if (status >= 300 || status === 204 || status === 205) {
        message.destroy();
        resolve(new Response(null, { status }));
        return;
      }
      resolve(new Response(readBody(message), { status }));
    });
    req.once("upgrade", (_message, socket) => { socket.destroy(); reject(Error("unexpected_upgrade")); });
    req.once("error", reject);
    req.end(payload);
  });
};
