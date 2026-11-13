// Pour & Pause: ordering server. No dependencies, needs Node 18 or newer.
// Start with:  OWNER_PASSWORD="your-long-password" node server.js
process.env.TZ = process.env.TZ || "Asia/Kolkata";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const PASS = process.env.OWNER_PASSWORD;
const DATA = process.env.DATA_DIR || path.join(__dirname, "data");
if (!PASS || PASS.length < 8) { console.error("Set OWNER_PASSWORD (at least 8 characters)."); process.exit(1); }

fs.mkdirSync(DATA, { recursive: true });
const FILE = path.join(DATA, "orders.json");
let orders = [];
try { orders = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch {}
const save = () => { const t = FILE + ".tmp"; fs.writeFileSync(t, JSON.stringify(orders)); fs.renameSync(t, FILE); };

const MENU = JSON.parse(fs.readFileSync(path.join(__dirname, "menu.json"), "utf8"));
const PRICE = new Map(MENU.flatMap(g => g.i).map(x => [x[0], x[2]])); // prices are decided here, never by the browser

const sessions = new Map(), hits = new Map();
setInterval(() => hits.clear(), 3600e3).unref();
const limited = (key, max, ms) => { const n = Date.now(), a = (hits.get(key) || []).filter(t => n - t < ms); a.push(n); hits.set(key, a); return a.length > max; };
const ipOf = req => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",").pop().trim();
const dayKey = t => { const d = new Date(t); return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); };

const json = (res, code, obj, h = {}) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", ...h }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((ok, no) => {
  let b = ""; req.on("data", c => { b += c; if (b.length > 20000) { no(new Error("Too large")); req.destroy(); } });
  req.on("end", () => { try { ok(JSON.parse(b || "{}")); } catch (e) { no(new Error("Bad request")); } });
});
const cookies = req => Object.fromEntries((req.headers.cookie || "").split(";").map(c => c.trim().split("=")).filter(a => a[0]));
const authed = req => (sessions.get(cookies(req).sid) || 0) > Date.now();
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(), crypto.createHash("sha256").update(b).digest());

function makeOrder(b) {
  const name = String(b.name || "").trim().slice(0, 60);
  const phone = String(b.phone || "").replace(/[^\d+]/g, "").slice(0, 15);
  const note = String(b.note || "").trim().slice(0, 300);
  const table = Math.floor(+b.table);
  if (!name) throw "Please enter your name.";
  if (phone.replace(/\D/g, "").length < 10) throw "Please enter a valid phone number.";
  if (!(table >= 1 && table <= 30)) throw "Invalid table number.";
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 30) throw "Your order is empty.";
  const items = b.items.map(x => {
    const n = String(x && x.n), q = Math.floor(+(x && x.q));
    if (!PRICE.has(n) || !(q >= 1 && q <= 20)) throw "An item in your order is not available.";
    return { n, q, amt: PRICE.get(n) * q };
  });
  const now = Date.now();
  return {
    id: crypto.randomBytes(6).toString("hex"), no: orders.filter(o => dayKey(o.ts) == dayKey(now)).length + 1,
    ts: now, table, name, phone, items, total: items.reduce((s, i) => s + i.amt, 0), note, status: "new",
  };
}

const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
};
const page = (res, f) => { res.writeHead(200, PAGE_HEADERS); fs.createReadStream(path.join(__dirname, "public", f)).pipe(res); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), p = url.pathname, m = req.method;
  try {
    if (m == "GET" && p == "/") return page(res, "index.html");
    if (m == "GET" && p == "/owner") return page(res, "owner.html");
    if (m == "GET" && p == "/logo.png") { res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" }); return fs.createReadStream(path.join(__dirname, "public", "logo.png")).pipe(res); }
    if (m == "GET" && p == "/health") return json(res, 200, { ok: true });
    if (m == "GET" && p == "/api/menu") return json(res, 200, MENU);

    if (m == "POST" && p == "/api/orders") {
      if (limited("o" + ipOf(req), 6, 600e3)) return json(res, 429, { error: "Too many orders. Please ask a staff member." });
      let o; try { o = makeOrder(await readBody(req)); } catch (e) { return json(res, 400, { error: typeof e == "string" ? e : "Bad request" }); }
      orders.push(o); save();
      return json(res, 201, { id: o.id, no: o.no });
    }
    let r = p.match(/^\/api\/orders\/([0-9a-f]{12})\/status$/);
    if (m == "GET" && r) { const o = orders.find(x => x.id == r[1]); return o ? json(res, 200, { status: o.status }) : json(res, 404, { error: "Not found" }); }

    if (m == "POST" && p == "/api/login") {
      if (limited("l" + ipOf(req), 8, 600e3)) return json(res, 429, { error: "Too many attempts. Try again later." });
      const b = await readBody(req);
      if (!same(String(b.password || ""), PASS)) return json(res, 401, { error: "Wrong password." });
      const t = crypto.randomBytes(24).toString("hex"); sessions.set(t, Date.now() + 30 * 864e5);
      const secure = req.headers["x-forwarded-proto"] == "https" ? "; Secure" : "";
      return json(res, 200, { ok: true }, { "Set-Cookie": `sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure}` });
    }
    if (m == "POST" && p == "/api/logout") { sessions.delete(cookies(req).sid); return json(res, 200, { ok: true }, { "Set-Cookie": "sid=; HttpOnly; Path=/; Max-Age=0" }); }

    if (p.startsWith("/api/orders")) { // everything below is owner-only
      if (!authed(req)) return json(res, 401, { error: "Not signed in." });
      if (m == "GET" && p == "/api/orders") return json(res, 200, orders);
      r = p.match(/^\/api\/orders\/([0-9a-f]{12})$/);
      const o = r && orders.find(x => x.id == r[1]);
      if (!o) return json(res, 404, { error: "Not found" });
      if (m == "PATCH") {
        const s = (await readBody(req)).status;
        if (s != "new" && s != "delivered") return json(res, 400, { error: "Bad status" });
        o.status = s; o.deliveredAt = s == "delivered" ? Date.now() : undefined; save();
        return json(res, 200, o);
      }
      if (m == "DELETE") { orders = orders.filter(x => x !== o); save(); return json(res, 200, { ok: true }); }
    }
    json(res, 404, { error: "Not found" });
  } catch (e) { json(res, 500, { error: "Server error" }); }
}).listen(PORT, "0.0.0.0", () => console.log("Pour & Pause running on port " + PORT));
