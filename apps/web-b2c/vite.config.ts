import { defineConfig, loadEnv, normalizePath } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { publicPageEntries } from "./publicPageEntries";
import { holidayPreviews } from "./scripts/holiday-previews";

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
  let entry: string | undefined;
  return {
    envDir: __dirname,
    define: { __HOLIDAY_PREVIEWS__: JSON.stringify(holidayPreviews(path.join(__dirname, "public"))) },
    server: { host: true, port: 5174 },
    plugins: [
      react(),
      publicPageEntries(),
      {
        name: "tairet-identify-html-entry",
        generateBundle: {
          order: "pre",
          handler(_options, bundle) {
            const html = normalizePath(path.resolve(__dirname, "index.html"));
            entry = Object.values(bundle).find(item =>
              item.type === "chunk" && item.isEntry && item.facadeModuleId === html
            )?.fileName;
          },
        },
      },
    ],
    build: {
      modulePreload: {
        // Lazy pages import shared helpers from the already executing entry.
        // Use its exact filename: several unrelated chunks are also named index.
        resolveDependencies(_filename, deps, { hostType }) {
          return hostType === "js" && entry ? deps.filter(file => file !== entry) : deps;
        },
      },
    },
    resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  };
});
