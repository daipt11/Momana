// Why remote exposure (Tunnel, Tailscale) must not start yet, or null when it may.
export function getExposureBlocker({ requireLogin, hasPassword, requireApiKey }) {
  if (!requireLogin) return "Enable \"Require login\" and set a custom password before activating the tunnel.";
  if (!hasPassword) return "Change the default dashboard password before activating the tunnel.";
  if (!requireApiKey) return "Enable \"Require API key\" before activating the tunnel.";
  return null;
}
