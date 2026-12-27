const ALLOWED_ORIGIN = "https://primeconnectservices1k-boop.github.io";
const DEFAULT_API_BASE = "https://sandbox.qikink.com";

function cors(origin) {
  return {
    "Access-Control-Allow-Origin":
      origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : "null",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Key",
    "Vary": "Origin"
  };
}

function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...cors(origin)
    }
  });
}

function authorized(request, env) {
  return !!env.ADMIN_API_KEY &&
    request.headers.get("X-Admin-Key") === env.ADMIN_API_KEY;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: cors(origin)
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    console.log("DB binding check:", !!env.DB);

    if (path === "/" || path === "/health") {
      return json({
        service: "PrimeConnect Services",
        status: "ready",
        mode: "sandbox"
      }, 200, origin);
    }

    if (path === "/api/orders" && request.method === "POST") {
      if (!env.DB) {
        return json({ error: "Database binding DB missing" }, 503, origin);
      }

      try {
        const data = await request.json();
        const name = String(data.customer_name || "").trim();
        const mobile = String(data.mobile || "").trim();

        if (!name || !mobile) {
          return json({ error: "Customer name and mobile are required" }, 400, origin);
        }

        const quantity = Number(data.quantity || 1);
        const unitPrice = Number(data.unit_price || 0);

        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
          return json({ error: "Quantity must be between 1 and 20" }, 400, origin);
        }

        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          return json({ error: "Invalid unit price" }, 400, origin);
        }

        const totalPrice = Math.round(unitPrice * quantity * 100) / 100;

        const result = await env.DB.prepare(`
          INSERT INTO orders (
            customer_name, mobile, address, city, state, pincode, product,
            variant, custom_name, custom_text, print_placement, design_file,
            payment_method, instructions, quantity, unit_price, total_price,
            payment_status, delivery_status
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          name, mobile, String(data.address || ""), String(data.city || ""),
          String(data.state || ""), String(data.pincode || ""),
          String(data.product || ""), String(data.variant || ""),
          String(data.custom_name || ""), String(data.custom_text || ""),
          String(data.print_placement || ""), String(data.design_file || ""),
          String(data.payment_method || ""), String(data.instructions || ""),
          quantity, unitPrice, totalPrice, "Pending", "Pending"
        ).run();

        return json({
          ok: true,
          message: "Order request saved",
          orderId: result.meta.last_row_id,
          quantity, unitPrice, totalPrice,
          paymentStatus: "Pending",
          deliveryStatus: "Pending"
        }, 201, origin);
      } catch (error) {
        console.error("Order save error:", error);
        return json({ error: "Could not save order. Please try again." }, 500, origin);
      }
    }

    if (path === "/admin/orders" && request.method === "GET") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);

      try {
        const result = await env.DB.prepare(
          "SELECT * FROM orders ORDER BY id DESC LIMIT 200"
        ).all();
        return json({ ok: true, orders: result.results || [] }, 200, origin);
      } catch (error) {
        console.error("Admin orders error:", error);
        return json({ error: "Could not load orders" }, 500, origin);
      }
    }

    const match = path.match(/^\/admin\/orders\/(\d+)$/);
    if (match && request.method === "PATCH") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);

      try {
        const data = await request.json();
        const orderId = Number(match[1]);
        const statusFields = {
          status: ["Pending", "Confirmed", "Processing", "Shipped", "Completed", "Cancelled"],
          payment_status: ["Pending", "Paid", "Failed", "Refunded"],
          delivery_status: ["Pending", "Processing", "Shipped", "Out for Delivery", "Delivered", "Cancelled"]
        };
        const field = Object.keys(statusFields).find(
          key => Object.prototype.hasOwnProperty.call(data, key)
        );
        if (!field) {
          return json({ error: "Provide status, payment_status or delivery_status" }, 400, origin);
        }
        const value = data[field];
        if (!statusFields[field].includes(value)) {
          return json({ error: "Invalid " + field }, 400, origin);
        }
        const result = await env.DB.prepare(
          `UPDATE orders SET ${field} = ? WHERE id = ?`
        ).bind(value, orderId).run();
        return json({
          ok: true,
          updated: result.meta.changes > 0,
          orderId, field, value
        }, 200, origin);
      } catch (error) {
        console.error("Order update error:", error);
        return json({ error: "Could not update order" }, 500, origin);
      }
    }

    if (path === "/admin/test-auth" && request.method === "POST") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.QIKINK_CLIENT_ID || !env.QIKINK_CLIENT_SECRET) {
        return json({ error: "Qikink credentials are not configured" }, 503, origin);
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
            message: result.message || result.error || "Qikink authentication failed"
          }, 502, origin);
        }
        return json({
          ok: true,
          clientId: result.ClientId || env.QIKINK_CLIENT_ID,
          expiresIn: result.expires_in || 3600,
          tokenReceived: true
        }, 200, origin);
      } catch (error) {
        console.error("Qikink auth error:", error);
        return json({ ok: false, message: "Could not reach Qikink Sandbox API" }, 502, origin);
      }
    }

    return json({ error: "Not found" }, 404, origin);
  }
};