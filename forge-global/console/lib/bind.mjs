/**
 * Bind host rules for the Forge Console server.
 * Non-loopback hosts require FORGE_CONSOLE_TOKEN. Fail closed.
 */

export function isLoopbackHost(host) {
  const h = String(host || "").trim().toLowerCase();
  return h === "127.0.0.1" || h === "localhost" || h === "::1";
}

/**
 * @param {string} host
 * @param {string} token
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
export function assertBindAllowed(host, token) {
  if (isLoopbackHost(host)) return { ok: true };
  if (token && String(token).length > 0) return { ok: true };
  return {
    ok: false,
    message: "Refusing to listen on a public host without FORGE_CONSOLE_TOKEN.",
  };
}
