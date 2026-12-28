import { cleanupProviderConnections } from "@/lib/localDb";

process.setMaxListeners(20);

// Defer startup work so the first HTTP request (login → dashboard) isn't starved by DB cleanup.
const STARTUP_DEFER_MS = 3000;

// Survive Next.js hot reload
const g = global.__appSingleton ??= { signalHandlersRegistered: false };

export async function initializeApp() {
  try {
    // Exit promptly on signals; DB adapters and usage repos flush from their own handlers.
    if (!g.signalHandlersRegistered) {
      const cleanup = () => process.exit();
      process.on("SIGINT", cleanup);
      process.on("SIGTERM", cleanup);
      g.signalHandlersRegistered = true;
    }

    setTimeout(() => {
      cleanupProviderConnections().catch((e) => console.error("[InitApp] deferred startup failed:", e.message));
    }, STARTUP_DEFER_MS);
  } catch (error) {
    console.error("[InitApp] Error:", error);
  }
}

export default initializeApp;
