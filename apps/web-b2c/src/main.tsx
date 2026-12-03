import { venuePath } from "./components/prelaunch/publicPaths";
import { analyticsPage, publicLocation } from "./components/prelaunch/analyticsCatalog";
import { watchAssetFailures } from "./lib/assetRecovery";

// The root also hosts private HashRouter callbacks. Inspect the public address before loading React.
const url = new URL(location.href);
const route = url.origin === "https://tairet.com.py" ? publicLocation(url) : null;
if (route && (analyticsPage(route.path, null) || venuePath.test(route.path))) {
  url.hostname = "www.tairet.com.py";
  location.replace(url.href);
} else {
  watchAssetFailures();
  void import("./render").catch(() => window.dispatchEvent(new Event("tairet:boot-error")));
}
