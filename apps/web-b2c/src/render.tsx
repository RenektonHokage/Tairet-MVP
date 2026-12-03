import { createRoot } from "react-dom/client";
import App from "./App";
import { warmPublicRoute } from "./lib/publicQueryClient";
import { resolvePublicEntry } from "./components/prelaunch/publicPaths";
import { prepareMeasurement } from "./components/prelaunch/analyticsRuntime";
import "./index.css";

prepareMeasurement();
const publicEntry = resolvePublicEntry(window.location, true);
if (publicEntry) window.history.replaceState(window.history.state, "", publicEntry);
warmPublicRoute(location.hash);
createRoot(document.getElementById("root")!).render(<App />);
