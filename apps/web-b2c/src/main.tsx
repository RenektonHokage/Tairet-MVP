import { venuePath } from "./components/prelaunch/publicPaths";
import { analyticsPage, publicLocation } from "./components/prelaunch/analyticsCatalog";

// The root also hosts private HashRouter callbacks. Inspect the public address before loading React.
const url = new URL(location.href);
const route = url.origin === "https://tairet.com.py" ? publicLocation(url) : null;
if (route && (analyticsPage(route.path, null) || venuePath.test(route.path))) {
  url.hostname = "www.tairet.com.py";
  location.replace(url.href);
} else {
  void import("./render").catch(() => {
    const notice = document.getElementById("app-startup");
    if (!notice) return;
    const retry = document.createElement("button");
    retry.textContent = "Reintentar";
    retry.onclick = () => location.reload();
    notice.style.pointerEvents = "auto";
    notice.replaceChildren("No pudimos cargar TAIRET. ", retry);
  });
}
