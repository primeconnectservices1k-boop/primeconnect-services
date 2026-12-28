const ALLOWED_ORIGIN = "https://primeconnectservices1k-boop.github.io";
const DEFAULT_API_BASE = "https://sandbox.qikink.com";

function cors(origin) {
  return {
    "Access-Control-Allow-Origin":
      origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : "null",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Key, Authorization",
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


const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100000;
const encoder = new TextEncoder();

function bytesToHex(bytes) {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}
function randomHex(length = 32) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}
async function sha256(value) {
  return bytesToHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}
async function passwordHash(password, saltHex) {
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map(x => parseInt(x, 16)));
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, material, 256);
  return bytesToHex(bits);
}
async function issueSession(db, customerId) {
  const token = randomHex(32);
  const tokenHash = await sha256(token);
  await db.prepare("INSERT INTO customer_sessions (customer_id, token_hash, expires_at) VALUES (?, ?, datetime('now', ?))")
    .bind(customerId, tokenHash, "+" + SESSION_DAYS + " days").run();
  return token;
}
async function getCustomer(request, db) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length > 200) return null;
  const tokenHash = await sha256(token);
  const row = await db.prepare(`
    SELECT c.id, c.full_name, c.mobile, c.email
    FROM customer_sessions s JOIN customers c ON c.id=s.customer_id
    WHERE s.token_hash=? AND s.expires_at > datetime('now') AND c.is_active=1
    LIMIT 1
  `).bind(tokenHash).first();
  return row || null;
}
function clean(value, max = 200) {
  return String(value ?? "").trim().slice(0, max);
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
      const dbBound = !!env.DB;
      return json({
        service: "PrimeConnect Services",
        status: dbBound ? "ready" : "degraded",
        mode: "sandbox",
        checks: {
          database_binding: dbBound,
          qikink_credentials_configured: !!(env.QIKINK_CLIENT_ID && env.QIKINK_CLIENT_SECRET),
          admin_key_configured: !!env.ADMIN_API_KEY
        },
        note: "This is a configuration/liveness check only; it does not verify database migrations, payment processing or Qikink order fulfilment."
      }, dbBound ? 200 : 503, origin);
    }


    // Customer signup: mobile number is the account login identifier.
    if (path === "/api/auth/signup" && request.method === "POST") {
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const clientIp = clean(request.headers.get("CF-Connecting-IP") || "unknown", 80);
        const signupKey = await sha256("signup|" + clientIp);
        const signupLock = await env.DB.prepare("SELECT identifier FROM auth_rate_limits WHERE identifier=? AND locked_until > datetime('now') LIMIT 1").bind(signupKey).first();
        if (signupLock) return json({ error: "Too many signup attempts. Please wait 15 minutes before trying again." }, 429, origin);
        await env.DB.prepare(`
          INSERT INTO auth_rate_limits (identifier,window_started_at,attempts,locked_until)
          VALUES (?,datetime('now'),1,NULL)
          ON CONFLICT(identifier) DO UPDATE SET
            attempts=CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE attempts+1 END,
            window_started_at=CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE window_started_at END,
            locked_until=CASE
              WHEN (CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE attempts+1 END) >= 5
              THEN datetime('now','+15 minutes') ELSE NULL END
        `).bind(signupKey).run();
        const nowLocked = await env.DB.prepare("SELECT identifier FROM auth_rate_limits WHERE identifier=? AND locked_until > datetime('now') LIMIT 1").bind(signupKey).first();
        if (nowLocked) return json({ error: "Too many signup attempts. Please wait 15 minutes before trying again." }, 429, origin);
        const d = await request.json();
        const name = clean(d.full_name, 100);
        const mobile = clean(d.mobile, 20).replace(/\s+/g, "");
        const email = clean(d.email, 160).toLowerCase();
        const password = String(d.password || "");
        if (name.length < 2 || !/^\d{10}$/.test(mobile) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || password.length < 10 || password.length > 128) {
          return json({ error: "Enter a name, valid 10-digit mobile, valid email if provided, and password of at least 10 characters." }, 400, origin);
        }
        const salt = randomHex(16);
        const hash = await passwordHash(password, salt);
        const result = await env.DB.prepare(
          "INSERT INTO customers (full_name,mobile,email,password_salt,password_hash) VALUES (?,?,?,?,?)"
        ).bind(name,mobile,email || null,salt,hash).run();
        const token = await issueSession(env.DB, result.meta.last_row_id);
        return json({ ok:true, token, customer:{ id:result.meta.last_row_id, full_name:name, mobile, email } }, 201, origin);
      } catch (e) {
        if (String(e).toLowerCase().includes("unique")) return json({ error:"This mobile number is already registered. Please login." },409,origin);
        console.error("Signup error",e);
        return json({ error:"Could not create account." },500,origin);
      }
    }

    // Customer login.
    if (path === "/api/auth/login" && request.method === "POST") {
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const d = await request.json();
        const mobile = clean(d.mobile,20).replace(/\s+/g,"");
        const password = String(d.password || "");
        const clientIp = clean(request.headers.get("CF-Connecting-IP") || "unknown",80);
        const rateKey = await sha256(clientIp + "|" + mobile);
        const lock = await env.DB.prepare("SELECT identifier FROM auth_rate_limits WHERE identifier=? AND locked_until > datetime('now') LIMIT 1").bind(rateKey).first();
        if (lock) return json({error:"Too many login attempts. Please wait 15 minutes before trying again."},429,origin);
        const row = await env.DB.prepare("SELECT id,full_name,mobile,email,password_salt,password_hash,is_active FROM customers WHERE mobile=? LIMIT 1").bind(mobile).first();
        let valid = false;
        if (row && row.is_active === 1 && password.length <= 128) {
          const candidate = await passwordHash(password,row.password_salt);
          valid = candidate === row.password_hash;
        }
        if (!valid) {
          await env.DB.prepare(`
            INSERT INTO auth_rate_limits (identifier,window_started_at,attempts,locked_until)
            VALUES (?,datetime('now'),1,NULL)
            ON CONFLICT(identifier) DO UPDATE SET
              attempts=CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE attempts+1 END,
              window_started_at=CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE window_started_at END,
              locked_until=CASE
                WHEN (CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE attempts+1 END) >= 5
                THEN datetime('now','+15 minutes') ELSE NULL END
          `).bind(rateKey).run();
          return json({error:"Invalid mobile number or password."},401,origin);
        }
        await env.DB.prepare("DELETE FROM auth_rate_limits WHERE identifier=?").bind(rateKey).run();
        const token = await issueSession(env.DB,row.id);
        return json({ok:true,token,customer:{id:row.id,full_name:row.full_name,mobile:row.mobile,email:row.email}},200,origin);
      } catch(e) {
        console.error("Login error",e);
        return json({error:"Could not login."},500,origin);
      }
    }

    if (path === "/api/auth/me" && request.method === "GET") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer = await getCustomer(request,env.DB);
      return customer ? json({ok:true,customer},200,origin) : json({error:"Please login."},401,origin);
    }

    if (path === "/api/auth/logout" && request.method === "POST") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const auth = request.headers.get("Authorization") || "";
      const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      if (token) await env.DB.prepare("DELETE FROM customer_sessions WHERE token_hash=?").bind(await sha256(token)).run();
      return json({ok:true},200,origin);
    }

    // Customer profile editing. Mobile remains the verified login identifier.
    if (path === "/api/account/profile" && request.method === "PATCH") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer = await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      try {
        const d = await request.json();
        const name = clean(d.full_name,100);
        const email = clean(d.email,160).toLowerCase();
        if (name.length < 2) return json({error:"Name must contain at least 2 characters."},400,origin);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({error:"Enter a valid email address."},400,origin);
        await env.DB.prepare("UPDATE customers SET full_name=?,email=?,updated_at=datetime('now') WHERE id=?")
          .bind(name,email || null,customer.id).run();
        return json({ok:true,customer:{id:customer.id,full_name:name,mobile:customer.mobile,email:email || null}},200,origin);
      } catch(e) { console.error("Profile update error",e); return json({error:"Could not update profile."},500,origin); }
    }

    // Change password only after verifying the current password; revoke old sessions.
    if (path === "/api/auth/change-password" && request.method === "POST") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer = await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      try {
        const d = await request.json();
        const currentPassword = String(d.current_password || "");
        const nextPassword = String(d.new_password || "");
        if (nextPassword.length < 10 || nextPassword.length > 128) return json({error:"New password must be 10 to 128 characters."},400,origin);
        const row = await env.DB.prepare("SELECT password_salt,password_hash FROM customers WHERE id=? LIMIT 1").bind(customer.id).first();
        if (!row || currentPassword.length > 128 || await passwordHash(currentPassword,row.password_salt) !== row.password_hash) return json({error:"Current password is incorrect."},401,origin);
        const salt = randomHex(16);
        const hash = await passwordHash(nextPassword,salt);
        await env.DB.batch([
          env.DB.prepare("UPDATE customers SET password_salt=?,password_hash=?,updated_at=datetime('now') WHERE id=?").bind(salt,hash,customer.id),
          env.DB.prepare("DELETE FROM customer_sessions WHERE customer_id=?").bind(customer.id)
        ]);
        const token = await issueSession(env.DB,customer.id);
        return json({ok:true,token,message:"Password changed. Other sessions have been signed out."},200,origin);
      } catch(e) { console.error("Password change error",e); return json({error:"Could not change password."},500,origin); }
    }

    // Saved addresses.
    if (path === "/api/account/addresses" && request.method === "GET") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer = await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      const rows = await env.DB.prepare("SELECT id,label,recipient_name,mobile,address,city,state,pincode,is_default FROM customer_addresses WHERE customer_id=? ORDER BY is_default DESC,id DESC").bind(customer.id).all();
      return json({ok:true,addresses:rows.results || []},200,origin);
    }
    if (path === "/api/account/addresses" && request.method === "POST") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer = await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      try {
        const d=await request.json();
        const recipient=clean(d.recipient_name,100), mobile=clean(d.mobile,20).replace(/\s+/g,"");
        const address=clean(d.address,300), city=clean(d.city,80), state=clean(d.state,80), pin=clean(d.pincode,6);
        if (!recipient || !/^\d{10}$/.test(mobile) || !address || !city || !state || !/^\d{6}$/.test(pin)) return json({error:"Complete all address fields with valid mobile and PIN code."},400,origin);
        const count=await env.DB.prepare("SELECT COUNT(*) AS n FROM customer_addresses WHERE customer_id=?").bind(customer.id).first();
        const isDefault=count.n===0 || d.is_default===true ? 1 : 0;
        if (isDefault) await env.DB.prepare("UPDATE customer_addresses SET is_default=0 WHERE customer_id=?").bind(customer.id).run();
        const result=await env.DB.prepare("INSERT INTO customer_addresses (customer_id,label,recipient_name,mobile,address,city,state,pincode,is_default) VALUES (?,?,?,?,?,?,?,?,?)")
          .bind(customer.id,clean(d.label,30)||"Home",recipient,mobile,address,city,state,pin,isDefault).run();
        return json({ok:true,addressId:result.meta.last_row_id},201,origin);
      } catch(e) { console.error("Address save error",e); return json({error:"Could not save address."},500,origin); }
    }

    const addressMatch = path.match(/^\/api\/account\/addresses\/(\d+)$/);
    if (addressMatch && (request.method === "PATCH" || request.method === "DELETE")) {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer = await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      const addressId = Number(addressMatch[1]);
      const existing = await env.DB.prepare("SELECT id,is_default FROM customer_addresses WHERE id=? AND customer_id=? LIMIT 1").bind(addressId,customer.id).first();
      if (!existing) return json({error:"Address not found."},404,origin);
      try {
        if (request.method === "DELETE") {
          await env.DB.prepare("DELETE FROM customer_addresses WHERE id=? AND customer_id=?").bind(addressId,customer.id).run();
          if (existing.is_default) {
            const next = await env.DB.prepare("SELECT id FROM customer_addresses WHERE customer_id=? ORDER BY id DESC LIMIT 1").bind(customer.id).first();
            if (next) await env.DB.prepare("UPDATE customer_addresses SET is_default=1,updated_at=datetime('now') WHERE id=? AND customer_id=?").bind(next.id,customer.id).run();
          }
          return json({ok:true,deleted:true},200,origin);
        }
        const d = await request.json();
        const recipient=clean(d.recipient_name,100), mobile=clean(d.mobile,20).replace(/\s+/g,"");
        const address=clean(d.address,300), city=clean(d.city,80), state=clean(d.state,80), pin=clean(d.pincode,6);
        if (!recipient || !/^\d{10}$/.test(mobile) || !address || !city || !state || !/^\d{6}$/.test(pin)) return json({error:"Complete all address fields with valid mobile and PIN code."},400,origin);
        const makeDefault = d.is_default === true || existing.is_default === 1;
        if (makeDefault) await env.DB.prepare("UPDATE customer_addresses SET is_default=0 WHERE customer_id=?").bind(customer.id).run();
        await env.DB.prepare("UPDATE customer_addresses SET label=?,recipient_name=?,mobile=?,address=?,city=?,state=?,pincode=?,is_default=?,updated_at=datetime('now') WHERE id=? AND customer_id=?")
          .bind(clean(d.label,30)||"Home",recipient,mobile,address,city,state,pin,makeDefault?1:0,addressId,customer.id).run();
        return json({ok:true,updated:true,addressId},200,origin);
      } catch(e) { console.error("Address change error",e); return json({error:"Could not update address."},500,origin); }
    }

    // Customer cart: prices are deliberately not accepted from the browser.
    if (path === "/api/cart" && request.method === "GET") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer=await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      const rows=await env.DB.prepare("SELECT id,product_key,product_name,variant,sku,quantity,custom_name,custom_text,print_placement,design_file FROM cart_items WHERE customer_id=? ORDER BY id DESC").bind(customer.id).all();
      return json({ok:true,items:rows.results||[]},200,origin);
    }
    if (path === "/api/cart" && request.method === "POST") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer=await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      try {
        const d=await request.json();
        const key=clean(d.product_key,100), name=clean(d.product_name,120), variant=clean(d.variant,100), sku=clean(d.sku,100);
        const qty=Number(d.quantity||1);
        if (!key || !name || !Number.isInteger(qty) || qty<1 || qty>20) return json({error:"Invalid product or quantity."},400,origin);
        await env.DB.prepare(`
          INSERT INTO cart_items (customer_id,product_key,product_name,variant,sku,quantity,custom_name,custom_text,print_placement,design_file)
          VALUES (?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(customer_id,product_key,variant,sku) DO UPDATE SET
            quantity=MIN(cart_items.quantity+excluded.quantity,20),
            custom_name=excluded.custom_name,custom_text=excluded.custom_text,
            print_placement=excluded.print_placement,design_file=excluded.design_file,
            updated_at=datetime('now')
        `).bind(customer.id,key,name,variant,sku,qty,clean(d.custom_name,100),clean(d.custom_text,300),clean(d.print_placement,60),clean(d.design_file,500)).run();
        return json({ok:true,message:"Added to cart. Final price is confirmed by PrimeConnect before payment."},200,origin);
      } catch(e) { console.error("Cart add error",e); return json({error:"Could not update cart."},500,origin); }
    }
    const cartUpdate=path.match(/^\/api\/cart\/(\d+)$/);
    if (cartUpdate && request.method === "PATCH") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer=await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      try {
        const d=await request.json();
        const quantity=Number(d.quantity);
        if (!Number.isInteger(quantity) || quantity<1 || quantity>20) return json({error:"Quantity must be a whole number from 1 to 20."},400,origin);
        const result=await env.DB.prepare("UPDATE cart_items SET quantity=?,updated_at=datetime('now') WHERE id=? AND customer_id=?")
          .bind(quantity,Number(cartUpdate[1]),customer.id).run();
        if (!result.meta.changes) return json({error:"Cart item not found."},404,origin);
        return json({ok:true,updated:true,quantity},200,origin);
      } catch(e) { console.error("Cart update error",e); return json({error:"Could not update cart item."},500,origin); }
    }
    const cartDelete=path.match(/^\/api\/cart\/(\d+)$/);
    if (cartDelete && request.method === "DELETE") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer=await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      const result=await env.DB.prepare("DELETE FROM cart_items WHERE id=? AND customer_id=?").bind(Number(cartDelete[1]),customer.id).run();
      return json({ok:true,deleted:result.meta.changes>0},200,origin);
    }


    // Cart checkout creates an enquiry order only. No client-supplied price is trusted.
    if (path === "/api/cart/checkout" && request.method === "POST") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer=await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      try {
        const d=await request.json();
        const addressId=Number(d.id || d.address_id);
        if(!Number.isInteger(addressId)||addressId<1) return json({error:"Choose one of your saved delivery addresses."},400,origin);
        const savedAddress=await env.DB.prepare(
          "SELECT recipient_name,mobile,address,city,state,pincode FROM customer_addresses WHERE id=? AND customer_id=? LIMIT 1"
        ).bind(addressId,customer.id).first();
        if(!savedAddress) return json({error:"The selected delivery address was not found in your account. Refresh addresses and try again."},404,origin);
        const recipient=clean(savedAddress.recipient_name,100);
        const mobile=clean(savedAddress.mobile,20).replace(/\s+/g,"");
        const address=clean(savedAddress.address,300), city=clean(savedAddress.city,80), state=clean(savedAddress.state,80), pin=clean(savedAddress.pincode,6);
        const paymentChoice=clean(d.payment_method,40) || "To be confirmed";
        if (!["UPI","Cash on Delivery","To be confirmed"].includes(paymentChoice)) return json({error:"Choose UPI, Cash on Delivery or leave payment to be confirmed."},400,origin);
        if (!recipient || !/^\d{10}$/.test(mobile) || !address || !city || !state || !/^\d{6}$/.test(pin)) {
          return json({error:"Your saved delivery address is incomplete. Please edit it before checkout."},400,origin);
        }
        const cart=await env.DB.prepare("SELECT * FROM cart_items WHERE customer_id=? ORDER BY id").bind(customer.id).all();
        const items=cart.results || [];
        if (!items.length) return json({error:"Your cart is empty."},400,origin);
        const totalQty=items.reduce((n,x)=>n+Number(x.quantity),0);
        if (totalQty>20) return json({error:"Please split this request into orders of 20 items or fewer."},400,origin);

        const productSummary=items.map(x=>x.product_name).join(", ").slice(0,500);
        const first=items[0];
        const insert=await env.DB.prepare(`
          INSERT INTO orders (
            customer_name,mobile,address,city,state,pincode,product,variant,
            custom_name,custom_text,print_placement,design_file,payment_method,
            instructions,quantity,unit_price,total_price,payment_status,delivery_status
          ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        `).bind(
          recipient,mobile,address,city,state,pin,productSummary,
          items.length===1 ? (first.variant || "") : "MULTI",
          first.custom_name || "",first.custom_text || "",first.print_placement || "",
          first.design_file || "", paymentChoice,
          "CART ENQUIRY ONLY: payment preference is not a payment. Confirm product availability, exact variants, printing, shipping and final price before collecting any payment.",
          totalQty,0,0,"Pending","Pending"
        ).run();
        const orderId=insert.meta.last_row_id;
        const stmts=[
          env.DB.prepare("INSERT INTO customer_order_links (order_id,customer_id) VALUES (?,?)").bind(orderId,customer.id),
          ...items.map(x=>env.DB.prepare(`
            INSERT INTO order_items (order_id,product,variant,sku,quantity,unit_price,line_total,custom_name,custom_text,print_placement,design_file)
            VALUES (?,?,?,?,?,0,0,?,?,?,?)
          `).bind(
            orderId,x.product_name,x.variant,x.sku,x.quantity,x.custom_name,x.custom_text,x.print_placement,x.design_file
          )),
          env.DB.prepare("DELETE FROM cart_items WHERE customer_id=?").bind(customer.id)
        ];
        await env.DB.batch(stmts);
        return json({ok:true,orderId,message:"Your order enquiry was saved. PrimeConnect will confirm availability and final price before any payment."},201,origin);
      } catch(e) {
        console.error("Cart checkout error",e);
        return json({error:"Could not submit your cart. Please try again."},500,origin);
      }
    }

    if (path === "/api/my/orders" && request.method === "GET") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer=await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      const rows=await env.DB.prepare(`
        SELECT o.id,o.order_date,o.product,o.variant,o.quantity,o.total_price,o.status,o.payment_status,o.delivery_status,
               o.address,o.city,o.state,o.pincode,o.payment_method,o.instructions
        FROM customer_order_links l JOIN orders o ON o.id=l.order_id
        WHERE l.customer_id=? ORDER BY o.id DESC LIMIT 100
      `).bind(customer.id).all();
      return json({ok:true,orders:rows.results||[]},200,origin);
    }

    const myOrderItemsMatch=path.match(/^\/api\/my\/orders\/(\d+)\/items$/);
    if (myOrderItemsMatch && request.method === "GET") {
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      const customer=await getCustomer(request,env.DB);
      if (!customer) return json({error:"Please login."},401,origin);
      const orderId=Number(myOrderItemsMatch[1]);
      const owned=await env.DB.prepare("SELECT order_id FROM customer_order_links WHERE order_id=? AND customer_id=? LIMIT 1").bind(orderId,customer.id).first();
      if (!owned) return json({error:"Order not found."},404,origin);
      try {
        const rows=await env.DB.prepare("SELECT product,variant,sku,quantity,unit_price,line_total,custom_name,custom_text,print_placement FROM order_items WHERE order_id=? ORDER BY id").bind(orderId).all();
        return json({ok:true,orderId,items:rows.results||[]},200,origin);
      } catch(e) { console.error("Customer order items error",e); return json({error:"Could not load order items."},500,origin); }
    }

    if (path === "/api/orders" && request.method === "POST") {
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        // Public enquiry form abuse protection: 5 submissions per IP per 15 minutes.
        const clientIp = clean(request.headers.get("CF-Connecting-IP") || "unknown", 80);
        const rateKey = await sha256("public-order|" + clientIp);
        const lock = await env.DB.prepare(
          "SELECT identifier FROM auth_rate_limits WHERE identifier=? AND locked_until > datetime('now') LIMIT 1"
        ).bind(rateKey).first();
        if (lock) return json({error:"Too many order requests. Please wait 15 minutes before trying again."},429,origin);

        const rawBody = await request.text();
        if (rawBody.length > 20000) return json({error:"Order request is too large. Please reduce the notes or design details."},413,origin);
        const data = JSON.parse(rawBody);
        const name = clean(data.customer_name,100);
        const mobile = clean(data.mobile,20).replace(/\\s+/g,"");
        const product = clean(data.product,160);
        const address = clean(data.address,300);
        const city = clean(data.city,80);
        const state = clean(data.state,80);
        const pincode = clean(data.pincode,6);
        const quantity = Number(data.quantity || 1);

        if (name.length < 2 || !/^\\d{10}$/.test(mobile) || product.length < 2) {
          return json({error:"Enter your name, valid 10-digit mobile number and choose a product."},400,origin);
        }
        if (pincode && !/^\\d{6}$/.test(pincode)) {
          return json({error:"Enter a valid 6-digit PIN code."},400,origin);
        }
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
          return json({error:"Quantity must be between 1 and 20."},400,origin);
        }

        await env.DB.prepare(`
          INSERT INTO auth_rate_limits (identifier,window_started_at,attempts,locked_until)
          VALUES (?,datetime('now'),1,NULL)
          ON CONFLICT(identifier) DO UPDATE SET
            attempts=CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE attempts+1 END,
            window_started_at=CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN datetime('now') ELSE window_started_at END,
            locked_until=CASE
              WHEN (CASE WHEN window_started_at <= datetime('now','-15 minutes') THEN 1 ELSE attempts+1 END) >= 5
              THEN datetime('now','+15 minutes') ELSE NULL END
        `).bind(rateKey).run();
        const nowLocked = await env.DB.prepare(
          "SELECT identifier FROM auth_rate_limits WHERE identifier=? AND locked_until > datetime('now') LIMIT 1"
        ).bind(rateKey).first();
        if (nowLocked) return json({error:"Too many order requests. Please wait 15 minutes before trying again."},429,origin);

        // Browser-supplied prices are never authoritative; this public form is enquiry-only.
        const unitPrice = 0;
        const totalPrice = 0;
        const result = await env.DB.prepare(`
          INSERT INTO orders (
            customer_name, mobile, address, city, state, pincode, product,
            variant, custom_name, custom_text, print_placement, design_file,
            payment_method, instructions, quantity, unit_price, total_price,
            payment_status, delivery_status
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          name, mobile, address, city, state, pincode, product,
          clean(data.variant,200), clean(data.custom_name,100), clean(data.custom_text,500),
          clean(data.print_placement,60), clean(data.design_file,200),
          clean(data.payment_method,40), clean(data.instructions,1000),
          quantity, unitPrice, totalPrice, "Pending", "Pending"
        ).run();

        return json({
          ok:true,
          message:"Order enquiry saved. No payment has been collected.",
          orderId:result.meta.last_row_id,
          quantity, unitPrice, totalPrice,
          paymentStatus:"Pending",
          deliveryStatus:"Pending"
        },201,origin);
      } catch (error) {
        console.error("Order save error:", error);
        return json({error:"Could not save order request. Please try again."},500,origin);
      }
    }

    // Admin-only private product research records. These are not public storefront products.
    if (path === "/admin/products" && request.method === "GET") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const result = await env.DB.prepare(`
          SELECT id,product_key,product_name,category,description,qikink_product_id,
                 base_cost,sku_count,verification_status,admin_notes,created_at,updated_at
          FROM admin_products ORDER BY id DESC LIMIT 500
        `).all();
        return json({ ok:true, products:result.results || [] },200,origin);
      } catch (error) {
        console.error("Admin products list error",error);
        return json({ error:"Product records unavailable. Apply migration 002 first." },503,origin);
      }
    }

    if (path === "/admin/products" && request.method === "POST") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const d = await request.json();
        const key = clean(d.product_key,80).toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-");
        const name = clean(d.product_name,160);
        const category = clean(d.category,80);
        const description = clean(d.description,1000);
        const qikinkId = clean(d.qikink_product_id,80);
        const notes = clean(d.admin_notes,1000);
        const baseCost = d.base_cost === "" || d.base_cost === null || d.base_cost === undefined ? null : Number(d.base_cost);
        const skuCount = Number(d.sku_count || 0);
        if (key.length < 2 || name.length < 2) return json({error:"Product key and product name are required."},400,origin);
        if (baseCost !== null && (!Number.isFinite(baseCost) || baseCost < 0)) return json({error:"Base cost must be a valid non-negative number."},400,origin);
        if (!Number.isInteger(skuCount) || skuCount < 0 || skuCount > 10000) return json({error:"SKU count must be a whole number from 0 to 10000."},400,origin);
        const result = await env.DB.prepare(`
          INSERT INTO admin_products
            (product_key,product_name,category,description,qikink_product_id,base_cost,sku_count,verification_status,admin_notes)
          VALUES (?,?,?,?,?,?,?,'Draft',?)
        `).bind(key,name,category,description,qikinkId,baseCost,skuCount,notes).run();
        return json({ok:true,id:result.meta.last_row_id,verification_status:"Draft"},201,origin);
      } catch (error) {
        if (String(error).toLowerCase().includes("unique")) return json({error:"This product key already exists."},409,origin);
        console.error("Admin product create error",error);
        return json({error:"Could not save product record. Apply migration 002 and retry."},503,origin);
      }
    }

    const productMatch = path.match(/^\/admin\/products\/(\d+)$/);
    if (productMatch && request.method === "PATCH") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const d = await request.json();
        const status = clean(d.verification_status,30);
        const name = clean(d.product_name,160);
        const category = clean(d.category,80);
        const description = clean(d.description,1000);
        const qikinkId = clean(d.qikink_product_id,80);
        const notes = clean(d.admin_notes,1000);
        const baseCost = d.base_cost === "" || d.base_cost === null || d.base_cost === undefined ? null : Number(d.base_cost);
        const skuCount = Number(d.sku_count);
        const id = Number(productMatch[1]);
        if (!Number.isInteger(id) || id < 1) return json({error:"Invalid product record ID."},400,origin);
        if (!["Draft","Needs Review","Verified","Archived"].includes(status)) return json({error:"Invalid verification status."},400,origin);
        if (name.length < 2) return json({error:"Product name must contain at least 2 characters."},400,origin);
        if (baseCost !== null && (!Number.isFinite(baseCost) || baseCost < 0)) return json({error:"Base cost must be a valid non-negative number."},400,origin);
        if (!Number.isInteger(skuCount) || skuCount < 0 || skuCount > 10000) return json({error:"SKU count must be a whole number from 0 to 10000."},400,origin);
        const result = await env.DB.prepare(`
          UPDATE admin_products
          SET product_name=?,category=?,description=?,qikink_product_id=?,base_cost=?,sku_count=?,
              verification_status=?,admin_notes=?,updated_at=datetime('now')
          WHERE id=?
        `).bind(name,category,description,qikinkId,baseCost,skuCount,status,notes,id).run();
        return json({ok:true,updated:result.meta.changes>0,id,verification_status:status},200,origin);
      } catch (error) {
        console.error("Admin product update error",error);
        return json({error:"Could not update product record. Apply migration 002 first."},503,origin);
      }
    }

    // Admin-only customer directory. Never return password hashes or session tokens.
    if (path === "/admin/customers" && request.method === "GET") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const result = await env.DB.prepare(`
          SELECT c.id,c.full_name,c.mobile,c.email,c.created_at,c.is_active,
            COUNT(DISTINCT l.order_id) AS order_count,
            MAX(o.order_date) AS last_order_date
          FROM customers c
          LEFT JOIN customer_order_links l ON l.customer_id=c.id
          LEFT JOIN orders o ON o.id=l.order_id
          GROUP BY c.id
          ORDER BY c.id DESC
          LIMIT 500
        `).all();
        return json({ ok:true, customers:result.results || [] },200,origin);
      } catch (error) {
        console.error("Admin customers error",error);
        return json({ error:"Could not load customers. Confirm the customer-account migration has been applied." },503,origin);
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

    // Admin-only order line items. Older orders may legitimately have no order_items rows.
    const itemsMatch = path.match(/^\/admin\/orders\/(\d+)\/items$/);
    if (itemsMatch && request.method === "GET") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const orderId = Number(itemsMatch[1]);
        const result = await env.DB.prepare(`
          SELECT id,order_id,product,variant,sku,quantity,unit_price,line_total,
                 custom_name,custom_text,print_placement,design_file,created_at
          FROM order_items
          WHERE order_id=?
          ORDER BY id ASC
        `).bind(orderId).all();
        return json({ ok:true, orderId, items:result.results || [] },200,origin);
      } catch (error) {
        console.error("Admin order items error",error);
        return json({ error:"Item details are not available. Confirm migration 001 has been applied." },503,origin);
      }
    }

    // Manual payment verification: only an admin-confirmed UTR can mark an order Paid.
    const verifyPaymentMatch = path.match(/^\/admin\/orders\/(\d+)\/verify-payment$/);
    if (verifyPaymentMatch && request.method === "POST") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const orderId = Number(verifyPaymentMatch[1]);
        const d = await request.json();
        const reference = clean(d.transaction_reference,100);
        const amount = Number(d.confirmed_amount);
        const note = clean(d.admin_note,500);
        if (reference.length < 6) return json({error:"Enter the UPI/bank transaction reference (at least 6 characters)."},400,origin);
        if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return json({error:"Enter a valid confirmed amount greater than zero."},400,origin);
        if (!note) return json({error:"Add a short note confirming that you checked the payment in your bank/UPI account."},400,origin);
        const order = await env.DB.prepare("SELECT id,quantity,payment_status FROM orders WHERE id=? LIMIT 1").bind(orderId).first();
        if (!order) return json({error:"Order not found."},404,origin);
        if (order.payment_status === "Paid") return json({error:"This order is already marked Paid. Do not record another receipt against it."},409,origin);
        const quantity = Math.max(1,Number(order.quantity)||1);
        const unitPrice = Math.round((amount/quantity)*100)/100;
        // Make the receipt insert and Paid transition conditional inside one D1 batch.
        // This prevents two concurrent admin requests from recording separate receipts for one order.
        const paymentWrite = await env.DB.batch([
          env.DB.prepare(`
            INSERT INTO payment_verifications (order_id,transaction_reference,confirmed_amount,admin_note)
            SELECT ?,?,?,?
            WHERE EXISTS (
              SELECT 1 FROM orders WHERE id=? AND payment_status <> 'Paid'
            )
          `).bind(orderId,reference,amount,note,orderId),
          env.DB.prepare(`
            UPDATE orders
            SET total_price=?,unit_price=?,payment_status='Paid'
            WHERE id=? AND payment_status <> 'Paid'
              AND EXISTS (
                SELECT 1 FROM payment_verifications
                WHERE order_id=? AND transaction_reference=?
              )
          `).bind(amount,unitPrice,orderId,orderId,reference)
        ]);
        if (!paymentWrite[0]?.meta?.changes || !paymentWrite[1]?.meta?.changes) {
          return json({error:"Payment was not recorded. The order may already be Paid; refresh the order and payment history."},409,origin);
        }
        return json({ok:true,orderId,payment_status:"Paid",confirmed_amount:amount,transaction_reference:reference},200,origin);
      } catch (error) {
        if (String(error).toLowerCase().includes("unique")) return json({error:"This transaction reference has already been recorded."},409,origin);
        console.error("Manual payment verification error",error);
        return json({error:"Could not record payment verification. Apply migration 003 first."},503,origin);
      }
    }

    if (path.match(/^\/admin\/orders\/\d+\/payment-history$/) && request.method === "GET") {
      if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, origin);
      if (!env.DB) return json({ error: "Database binding DB missing" }, 503, origin);
      try {
        const orderId = Number(path.match(/^\/admin\/orders\/(\d+)\/payment-history$/)[1]);
        const result = await env.DB.prepare("SELECT transaction_reference,confirmed_amount,admin_note,verified_at FROM payment_verifications WHERE order_id=? ORDER BY id DESC")
          .bind(orderId).all();
        return json({ok:true,history:result.results||[]},200,origin);
      } catch(error) {
        console.error("Payment history error",error);
        return json({error:"Payment history unavailable. Apply migration 003 first."},503,origin);
      }
    }

    // Admin price quote: records an audit entry and updates the customer-visible order total.
    const quoteMatch = path.match(/^\/admin\/orders\/(\d+)\/quote$/);
    if (quoteMatch && request.method === "POST") {
      if (!authorized(request, env)) return json({error:"Unauthorized"},401,origin);
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      try {
        const orderId = Number(quoteMatch[1]);
        const d = await request.json();
        const amount = Number(d.quoted_amount);
        const note = clean(d.admin_note,500);
        if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || !note) {
          return json({error:"Enter a valid final amount (up to ₹10,00,000) and an admin note."},400,origin);
        }
        const result = await env.DB.batch([
          env.DB.prepare(`
            INSERT INTO order_price_quotes (order_id,quoted_amount,admin_note)
            SELECT ?,?,? WHERE EXISTS (
              SELECT 1 FROM orders WHERE id=? AND payment_status <> 'Paid'
            )
          `).bind(orderId,amount,note,orderId),
          env.DB.prepare(`
            UPDATE orders SET total_price=?
            WHERE id=? AND payment_status <> 'Paid'
              AND EXISTS (
                SELECT 1 FROM order_price_quotes
                WHERE order_id=? AND quoted_amount=? AND admin_note=?
              )
          `).bind(amount,orderId,orderId,amount,note)
        ]);
        if (!result[0]?.meta?.changes || !result[1]?.meta?.changes) {
          return json({error:"Quote was not saved. Check the order exists and is not already Paid."},409,origin);
        }
        return json({ok:true,orderId,quoted_amount:amount,message:"Final price quote saved. Payment is still pending and must be confirmed separately."},200,origin);
      } catch (error) {
        console.error("Order quote error",error);
        return json({error:"Could not save price quote. Apply migration 005 first."},503,origin);
      }
    }

    if (path.match(/^\/admin\/orders\/\d+\/quote-history$/) && request.method === "GET") {
      if (!authorized(request, env)) return json({error:"Unauthorized"},401,origin);
      if (!env.DB) return json({error:"Database binding DB missing"},503,origin);
      try {
        const orderId = Number(path.match(/^\/admin\/orders\/(\d+)\/quote-history$/)[1]);
        const rows = await env.DB.prepare("SELECT quoted_amount,admin_note,created_at FROM order_price_quotes WHERE order_id=? ORDER BY id DESC").bind(orderId).all();
        return json({ok:true,quotes:rows.results||[]},200,origin);
      } catch (error) {
        console.error("Order quote history error",error);
        return json({error:"Price quote history unavailable. Apply migration 005 first."},503,origin);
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
          payment_status: ["Pending", "Failed", "Refunded"],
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
        if (field === "payment_status") {
          const current = await env.DB.prepare(
            "SELECT payment_status FROM orders WHERE id=? LIMIT 1"
          ).bind(orderId).first();
          if (!current) return json({error:"Order not found."},404,origin);
          if (current.payment_status === "Paid") {
            return json({error:"A verified Paid order cannot be downgraded from this status control. Use a separately audited refund process."},409,origin);
          }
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
          body,
          signal: AbortSignal.timeout(10000)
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