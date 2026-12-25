/**
 * PrimeConnect Services — Qikink Sandbox API bridge
 * Deploy as a Cloudflare Worker. Never put Qikink secrets in website code.
 *
 * Required Worker secrets:
 *   QIKINK_CLIENT_ID
 *   QIKINK_CLIENT_SECRET
 *   ADMIN_API_KEY
 *
 * Optional variable:
 *   QIKINK_API_BASE = https://sandbox.qikink.com
 */
const ALLOWED_ORIGIN = "https://primeconnectservices1k-boop.github.io";
const DEFAULT_API_BASE = "https://sandbox.qikink.com";

function cors(origin) {
  const allowed = origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : "null";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Key",
    "Vary": "Origin"
  };
}

function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(origin) }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(origin) });
    }

    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/health") {
      return json({ service: "PrimeConnect Qikink bridge", status: "ready", mode: "sandbox" }, 200, origin);
    }

    if (url.pathname === "/admin/test-auth" && request.method === "POST") {
      if (!env.ADMIN_API_KEY || request.headers.get("X-Admin-Key") !== env.ADMIN_API_KEY) {
        return json({ error: "Unauthorized" }, 401, origin);
      }
      if (!env.QIKINK_CLIENT_ID || !env.QIKINK_CLIENT_SECRET) {
        return json({ error: "Qikink credentials are not configured in Worker secrets." }, 503, origin);
      }

      const base = (env.QIKINK_API_BASE || DEFAULT_API_BASE).replace(/\/$/, "");
      const body = new URLSearchParams({
        ClientId: env.QIKINK_CLIENT_ID,
        client_secret: env.QIKINK_CLIENT_SECRET
      });

      try {
        const upstream = await fetch(base + "/api/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body
        });
        const result = await upstream.json().catch(() => ({}));
        if (!upstream.ok || !result.Accesstoken) {
          return json({
            ok: false,
            upstreamStatus: upstream.status,
            message: result.message || result.error || "Qikink authentication failed. Check Sandbox credentials and API base URL."
          }, 502, origin);
        }
        // Deliberately do not return or log the access token.
        return json({
          ok: true,
          clientId: result.ClientId || env.QIKINK_CLIENT_ID,
          expiresIn: result.expires_in || 3600,
          tokenReceived: true,
          note: "Sandbox authentication succeeded. Token is not exposed to the browser."
        }, 200, origin);
      } catch (error) {
        return json({ ok: false, message: "Could not reach Qikink Sandbox API." }, 502, origin);
      }
    }

    return json({ error: "Not found" }, 404, origin);
  }
};
