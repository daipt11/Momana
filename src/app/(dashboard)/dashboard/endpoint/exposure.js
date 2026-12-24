// Why remote exposure (Tunnel, Tailscale) must not start yet, or null when it may.
export function getExposureBlocker({ settingsLoaded, settingsFailed, requireLogin, hasPassword, requireApiKey }) {
  if (!settingsLoaded) {
    return settingsFailed
      ? "Settings could not be loaded. Reload the page and try again."
      : "Settings are still loading. Try again in a moment.";
  }
  if (!requireLogin) return "Enable \"Require login\" and set a custom password before activating the tunnel.";
  if (!hasPassword) return "Change the default dashboard password before activating the tunnel.";
  if (!requireApiKey) return "Enable \"Require API key\" before activating the tunnel.";
  return null;
}
