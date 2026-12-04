import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { publicPageEntries } from "./publicPageEntries";

function checkCertificationConfig(mode: string) {
  const env = loadEnv(mode, __dirname, "VITE_EVENTS_CERT_AUTH_");
  const raw = env.VITE_EVENTS_CERT_AUTH_URL;
  const key = env.VITE_EVENTS_CERT_AUTH_PUBLIC_KEY;
  if (!raw && !key) return;
  let valid = false;
  try {
    const url = new URL(raw);
    const local = url.hostname === "127.0.0.1" && url.protocol === "http:";
    const parts = key.split(".");
    const publicKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key) ||
      (parts.length === 3 && JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).role === "anon");
    valid = (url.protocol === "https:" || local) && !url.username && !url.password &&
      !url.search && !url.hash && url.pathname === "/" && publicKey;
  } catch { /* Report only the setting name; never log a supplied value. */ }
  if (!valid) throw new Error("Invalid public certification Auth configuration");
}

export default defineConfig(({ mode }) => {
  checkCertificationConfig(mode);
  return {
    envDir: __dirname,
    server: { host: true, port: 5174 },
    plugins: [react(), publicPageEntries()],
    resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  };
});
