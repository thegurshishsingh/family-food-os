import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useRegisterSW } from "virtual:pwa-register/react";
import { motion, AnimatePresence } from "framer-motion";
import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isAppRoute, shouldShowUpdateBanner } from "@/lib/updatePrompt";

const PROJECT_ID = "ce671ed5-ffa8-4a88-b6c9-3b1b9dd2a511";

function canRegisterServiceWorker(): boolean {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return false;
  if (new URLSearchParams(window.location.search).get("sw") === "off") return false;
  try {
    if (window.self !== window.top) return false;
  } catch {
    return false;
  }

  const host = window.location.hostname.toLowerCase();
  const firstLabel = host.split(".")[0];
  const previewDomain = ["lovable.app", "gpt-eng.com", "gptengineer.run"].some((domain) =>
    host.endsWith(`.${domain}`),
  );
  if (previewDomain && /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(firstLabel)) return false;
  if (["lovable.app", "gpt-eng.com", "gptengineer.run"].some((domain) => host === `project--${PROJECT_ID}-dev.${domain}`)) return false;
  if (host === "lovableproject.com" || host.endsWith(".lovableproject.com")) return false;
  if (host === "lovableproject-dev.com" || host.endsWith(".lovableproject-dev.com")) return false;
  if (host === "beta.lovable.dev" || host.endsWith(".beta.lovable.dev")) return false;
  return true;
}

async function unregisterAppServiceWorker() {
  const registrations = await navigator.serviceWorker?.getRegistrations();
  await Promise.all(
    (registrations ?? [])
      .filter((registration) =>
        [registration.active, registration.waiting, registration.installing].some((worker) =>
          worker ? new URL(worker.scriptURL).pathname === "/sw.js" : false,
        ),
      )
      .map((registration) => registration.unregister()),
  );
}

function isStandaloneDisplay(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

const UpdatePromptRegistration = () => {
  const { pathname } = useLocation();
  const standalone = isStandaloneDisplay();
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const applyingUpdate = useRef(false);
  const waitingPath = useRef<string | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        // Re-check for a new build every 60 minutes.
        setInterval(() => {
          registration.update().catch(() => undefined);
        }, 60 * 60 * 1000);
      }
    },
  });

  // Browser tabs update silently. On product routes, wait for navigation or a hidden tab
  // so an in-progress form is never reloaded while someone is typing.
  useEffect(() => {
    if (!needRefresh || standalone) {
      waitingPath.current = null;
      applyingUpdate.current = false;
      return;
    }

    const applyUpdate = () => {
      if (applyingUpdate.current) return;
      applyingUpdate.current = true;
      void updateServiceWorker(true).catch(() => window.location.reload());
    };

    if (document.visibilityState === "hidden" || !isAppRoute(pathname)) {
      applyUpdate();
      return;
    }
    if (waitingPath.current === null) {
      waitingPath.current = pathname;
    } else if (waitingPath.current !== pathname) {
      applyUpdate();
      return;
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") applyUpdate();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [needRefresh, pathname, standalone, updateServiceWorker]);

  // Fire a browser notification once when an update appears (silent if no permission).
  useEffect(() => {
    if (!shouldShowUpdateBanner(standalone, pathname) || !needRefresh) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    try {
      const n = new Notification("Family Food OS — Update available", {
        body: "Tap to refresh and get the latest improvements.",
        icon: "/icon-192.png",
        tag: "ffos-update",
      });
      n.onclick = () => {
        window.focus();
        setDismissed(false);
      };
    } catch {
      // ignore — some browsers block constructed Notifications outside SW
    }
  }, [needRefresh, pathname, standalone]);

  // Reset dismissed flag whenever a *new* update arrives.
  useEffect(() => {
    if (needRefresh) setDismissed(false);
  }, [needRefresh]);

  const handleUpdate = async () => {
    setUpdating(true);
    try {
      await updateServiceWorker(true);
    } catch {
      window.location.reload();
    }
  };

  const visible = needRefresh && !dismissed && shouldShowUpdateBanner(standalone, pathname);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="update-banner"
          initial={{ y: -80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -80, opacity: 0 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="fixed top-0 inset-x-0 z-[100] px-3 pt-[env(safe-area-inset-top)]"
        >
          <div className="mx-auto max-w-screen-md mt-2 rounded-2xl border border-primary/20 bg-background/95 backdrop-blur-sm shadow-lg shadow-primary/10">
            <div className="flex items-center gap-3 p-3 sm:p-4">
              <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <RefreshCw className={`w-4 h-4 text-primary ${updating ? "animate-spin" : ""}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground leading-tight">
                  A new version is available
                </p>
                <p className="text-xs text-muted-foreground leading-tight mt-0.5">
                  Refresh to get the latest improvements.
                </p>
              </div>
              <Button
                size="sm"
                onClick={handleUpdate}
                disabled={updating}
                className="h-9 rounded-full px-4 shrink-0"
              >
                {updating ? "Updating…" : "Update"}
              </Button>
              <button
                type="button"
                aria-label="Dismiss update banner"
                onClick={() => {
                  setDismissed(true);
                  setNeedRefresh(false);
                }}
                disabled={updating}
                className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 shrink-0 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/** The single registration wrapper; previews, development and opted-out tabs stay unregistered. */
const UpdatePrompt = () => {
  const [allowed] = useState(canRegisterServiceWorker);
  useEffect(() => {
    if (!allowed) void unregisterAppServiceWorker().catch(() => undefined);
  }, [allowed]);
  return allowed ? <UpdatePromptRegistration /> : null;
};

export default UpdatePrompt;
