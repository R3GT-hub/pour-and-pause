// Bake n Bliss: ordering server. No dependencies, needs Node 18 or newer.
// Paytm remains inactive; the earlier integration is preserved in deferred-paytm.patch.
// Start with:  OWNER_PASSWORD="your-long-password" UPI_VPA="yourbusiness@bank" node server.js
process.env.TZ = process.env.TZ || "Asia/Kolkata";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");

const { createExpenseStore, ExpenseError, categories, paymentMethods } = require("./expenses");
const { hideOrderHistory, OrderHistoryError } = require("./order-history");
const {applyBeveragesUpdate,separateCookiesAndChocolates,applyBaklavaUpdate} = require("./menu-updates");
const { OrderStatusError, transitionOrder } = require("./order-status");
const { FeedbackError, ensureFeedbackToken, feedbackUrl, submitFeedback } = require("./feedback");
const { createCustomerHistory, customerKey } = require("./customer-history");
const { OrderEntryError, orderDetails, editOrder } = require("./order-entry");
const { whatsappReceipt } = require("./whatsapp-receipt");
const {applyTestDataCleanup}=require("./test-data-cleanup");
const {createLocationPolicy,OrderLocationError}=require("./order-location");
const locationPolicy=createLocationPolicy(require("./location-policy.json"));
const ownerOrder = o => ({...o, customerId:customerHistory.customerId(o), lifetimeOrderCount:customerHistory.count(o), whatsappReceiptUrl:whatsappReceipt(o)});
const PORT = process.env.PORT || 3000;
const PASS = process.env.OWNER_PASSWORD;
const DATA = process.env.DATA_DIR || path.join(__dirname, "data");
if (!PASS || PASS.length < 8) { console.error("Set OWNER_PASSWORD (at least 8 characters)."); process.exit(1); }

// UPI intent payments. Leave UPI_VPA unset to keep the option hidden. Use a business/merchant VPA.
const UPI_VPA = (process.env.UPI_VPA || "").trim(), UPI_NAME = process.env.UPI_NAME || "Bake n Bliss";
if (UPI_VPA && !/^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/.test(UPI_VPA)) { console.error("UPI_VPA looks invalid."); process.exit(1); }
const q = encodeURIComponent;
// The amount always comes from the server-side order total, never from the browser.
const upiQuery = o => `pa=${q(UPI_VPA)}&pn=${q(UPI_NAME)}&am=${o.total.toFixed(2)}&cu=INR&tr=${o.id}&tn=${q("BnB order #" + o.no)}`;

fs.mkdirSync(DATA, { recursive: true });
const testDataCleanup=applyTestDataCleanup(DATA);
const expenseStore = createExpenseStore(DATA);
const FILE = path.join(DATA, "orders.json");
let orders = [];
try { orders = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch {}
const save = () => { const t = FILE + ".tmp"; fs.writeFileSync(t, JSON.stringify(orders)); fs.renameSync(t, FILE); };
const customerHistory = createCustomerHistory(DATA, orders);
let feedbackTokensChanged=false;
for(const order of orders)if(ensureFeedbackToken(order))feedbackTokensChanged=true;
if(customerHistory.changed||feedbackTokensChanged)save();
// Check an explicitly configured public origin before serving receipt links.
feedbackUrl({feedbackToken:"0".repeat(64)});

// Persist ordering availability separately from orders and menu edits.
const SETTINGS_FILE = path.join(DATA, "settings.json");
let acceptingOrders = true;
try {
  const settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  if (typeof settings.acceptingOrders !== "boolean") throw new Error("Invalid ordering settings");
  acceptingOrders = settings.acceptingOrders;
} catch (e) {
  // Missing settings mean a first deployment. Unreadable settings must not reopen the cafe.
  if (e.code !== "ENOENT") throw e;
}
const pausedMessage = "We’re not taking orders right now. Please ask a staff member.";

// The menu. Each item is [name, description, price, tag, picture, soldOut].
// The first start copies the bundled menu.json onto the data disk; after that the owner edits it from the dashboard.
const KINDS = ["coffee", "chai", "cocoa", "cold", "bun", "toast", "avocado", "sandwich", "cake", "brownie", "jar"];
const MENU_FILE = path.join(DATA, "menu.json");
function cleanMenu(m) {
  if (!Array.isArray(m) || !m.length || m.length > 30) throw "A menu needs 1 to 30 categories.";
  m=separateCookiesAndChocolates(m);
  const seen = new Set();
  return m.map(g => {
    const c = String(g && g.c || "").trim().slice(0, 40);
    if (!c || !Array.isArray(g.i) || g.i.length > 60) throw "Each category needs a name and at most 60 items.";
    const section = g.s === "beverages" || (!g.s && /coffee|chai|tea|drink|beverage/i.test(c)) ? "beverages" : "bakery";
    return { c, s: section, tagline: String(g.tagline || "").trim().slice(0, 120), i: g.i.map(x => {
      if (!Array.isArray(x)) throw "Bad item.";
      const n = String(x[0] || "").trim().slice(0, 60), d = String(x[1] || "").trim().slice(0, 120), t = String(x[3] || "").trim().slice(0, 20);
      const p = x[2] === null || x[2] === "" ? null : Math.round(+x[2]), k = KINDS.includes(x[4]) ? x[4] : "coffee";
      if (!n) throw "Every item needs a name.";
      if (p !== null && !(p >= 1 && p <= 100000)) throw "The price of " + n + " must be between 1 and 100000.";
      if (seen.has(n.toLowerCase())) throw n + " appears twice. Item names must be different.";
      seen.add(n.toLowerCase());
      return [n, d, p, t, k, x[5] || p === null ? 1 : 0, String(x[6] || "").trim().slice(0, 40)];
    }) };
  });
}
let MENU;
try { MENU = cleanMenu(JSON.parse(fs.readFileSync(MENU_FILE, "utf8"))); }
catch(e) { if(e.code!=="ENOENT")throw new Error("Cannot read the saved menu. Restore menu.json before restarting."); MENU = cleanMenu(JSON.parse(fs.readFileSync(path.join(__dirname, "menu.json"), "utf8"))); }
MENU=applyBeveragesUpdate(DATA,MENU,cleanMenu(JSON.parse(fs.readFileSync(path.join(__dirname,"menu.json"),"utf8"))));
MENU=applyBaklavaUpdate(DATA,MENU,cleanMenu(JSON.parse(fs.readFileSync(path.join(__dirname,"menu.json"),"utf8"))));
const itemMap = () => new Map(MENU.flatMap(g => g.i).map(x => [x[0], x])); // prices are decided here, never by the browser
let ITEM = itemMap();

const sessions = new Map(), hits = new Map();
setInterval(() => hits.clear(), 3600e3).unref();
const limited = (key, max, ms) => { const n = Date.now(), a = (hits.get(key) || []).filter(t => n - t < ms); a.push(n); hits.set(key, a); return a.length > max; };
const ipOf = req => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",").pop().trim();
const dayKey = t => { const d = new Date(t); return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); };

const json = (res, code, obj, h = {}) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", ...h }); res.end(JSON.stringify(obj)); };
const readBody = (req, max = 20000) => new Promise((ok, no) => {
  let b = ""; req.on("data", c => { b += c; if (b.length > max) { no(new Error("Too large")); req.destroy(); } });
  req.on("end", () => { try { ok(JSON.parse(b || "{}")); } catch (e) { no(new Error("Bad request")); } });
});
const cookies = req => Object.fromEntries((req.headers.cookie || "").split(";").map(c => c.trim().split("=")).filter(a => a[0]));
const authed = req => (sessions.get(cookies(req).sid) || 0) > Date.now();
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(), crypto.createHash("sha256").update(b).digest());

// method is "counter" (default, also used for owner-entered orders) or "upi".
function makeOrder(b, method = "counter") {
  const {name,phone,note,items,total}=orderDetails(b,ITEM);
  const now = Date.now();
  return {
    feedbackToken:crypto.randomBytes(32).toString("hex"),
    id: crypto.randomBytes(6).toString("hex"), no: orders.reduce((max,o)=>dayKey(o.ts)===dayKey(now)&&Number.isSafeInteger(o.no)?Math.max(max,o.no):max,0)+1,
    ts: now, name, phone, items, total, note, status: "new", revision:1, payment: { method },
  };
}

const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-src https://www.google.com https://maps.google.com; frame-ancestors 'none'",
};
const page = (res, f) => { res.writeHead(200, PAGE_HEADERS); fs.createReadStream(path.join(__dirname, "public", f)).pipe(res); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), p = url.pathname, m = req.method;
  try {
    if (m == "GET" && ["/", "/bakery", "/beverages", "/bakery/", "/beverages/"].includes(p)) return page(res, "index.html");
    if(m==="GET"&&/^\/feedback\/[a-f0-9]{64}$/.test(p))return page(res,"feedback.html");
    if (m == "GET" && p == "/owner") return page(res, "owner.html");
    if (m == "GET" && ["/owner/expenses", "/owner/expenses/"].includes(p)) return page(res, "expenses.html");
    if (m == "GET" && p == "/menu-qr.png") {
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" });
      return fs.createReadStream(path.join(__dirname, "public", "menu-qr.png")).pipe(res);
    }
    if (m == "GET" && ["/logo.png", "/hero-bnb.png", "/hero-bakery.png", "/hero-beverages.png"].includes(p)) { res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" }); return fs.createReadStream(path.join(__dirname, "public", p.slice(1))).pipe(res); }
    if (m === "GET" && ["/signature-coconut-v1.jpg", "/signature-orange-v1.jpg", "/signature-vietnamese-v1.jpg", "/signature-cinnamon-v1.jpg", "/signature-ginger-v1.jpg"].includes(p)) { res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" }); return fs.createReadStream(path.join(__dirname,"public",p.slice(1))).pipe(res); }
    if (m == "GET" && p == "/health") return json(res, 200, { ok: true, testDataCleanup:testDataCleanup.version });
    if (m == "GET" && p == "/api/menu-template") {
      if (!authed(req)) return json(res, 401, { error: "Not signed in." });
      return json(res, 200, cleanMenu(JSON.parse(fs.readFileSync(path.join(__dirname, "menu.json"), "utf8"))));
    }
    if (m == "GET" && p == "/api/menu") return json(res, 200, MENU);

    if (m === "GET" && p === "/api/order-location") return json(res,200,locationPolicy.info());
    if (m == "GET" && p == "/api/ordering") return json(res, 200, { acceptingOrders, upiEnabled: !!UPI_VPA });
    if (m == "PUT" && p == "/api/ordering") {
      if (!authed(req)) return json(res, 401, { error: "Not signed in." });
      const b = await readBody(req);
      if (typeof b.acceptingOrders !== "boolean") return json(res, 400, { error: "acceptingOrders must be true or false." });
      const t = SETTINGS_FILE + ".tmp";
      fs.writeFileSync(t, JSON.stringify({ acceptingOrders: b.acceptingOrders }));
      fs.renameSync(t, SETTINGS_FILE);
      acceptingOrders = b.acceptingOrders;
      return json(res, 200, { acceptingOrders });
    }

    if (m == "POST" && p == "/api/orders") {
      if (!acceptingOrders) return json(res, 503, { code: "ORDERS_PAUSED", error: pausedMessage });
      if (limited("o" + ipOf(req), 6, 600e3)) return json(res, 429, { error: "Too many orders. Please ask a staff member." });
      let o; try {
        const body=await readBody(req);locationPolicy.validate(body?.location);
        const method = body?.paymentMethod === "upi" ? "upi" : "counter";
        if (method === "upi" && !UPI_VPA) throw "Online payment is not available right now.";
        o=makeOrder(body, method);
      } catch (e) { if(e instanceof OrderLocationError)return json(res,e.status,{code:e.code,error:e.message});return json(res, 400, { error: e instanceof OrderEntryError ? e.message : typeof e == "string" ? e : "Bad request" }); }
      // Recheck after reading the body: the owner may have paused during upload.
      if (!acceptingOrders) return json(res, 503, { code: "ORDERS_PAUSED", error: pausedMessage });
      const rollbackCustomer = customerHistory.assign(o);
      orders.push(o);
      try { save(); } catch (e) { orders.pop(); rollbackCustomer(); throw e; }
      return json(res, 201, { id: o.id, no: o.no, total: o.total, paymentMethod: o.payment.method,
        ...(o.payment.method === "upi" ? { upiQuery: upiQuery(o), vpa: UPI_VPA } : {}) });
    }
    let r = p.match(/^\/api\/orders\/([0-9a-f]{12})\/status$/);
    if (m == "GET" && r) { const o = orders.find(x => x.id == r[1]); return o ? json(res, 200, { status: o.status }) : json(res, 404, { error: "Not found" }); }

    // Customer's own answer after returning from their UPI app: paid, not paid, or switch to the counter.
    // This is self-reported; the owner still confirms the money before marking delivered.
    const payMatch = p.match(/^\/api\/orders\/([0-9a-f]{12})\/payment$/);
    if (m == "POST" && payMatch) {
      if (limited("pay" + ipOf(req), 30, 600e3)) return json(res, 429, { error: "Too many attempts." });
      let b; try { b = await readBody(req, 2000); } catch { return json(res, 400, { error: "Bad request" }); }
      const o = orders.find(x => x.id == payMatch[1]);
      if (!o) return json(res, 404, { error: "Not found" });
      if (o.payment?.method !== "upi" || ["cancelled", "delivered"].includes(o.status)) return json(res, 409, { error: "Payment can no longer be changed for this order." });
      if (!["paid", "unpaid", "counter"].includes(b.outcome)) return json(res, 400, { error: "Bad request" });
      const payment = b.outcome === "counter"
        ? { method: "counter", switchedFromUpiAt: Date.now() }
        : { ...o.payment, customerSays: b.outcome, reportedAt: Date.now() };
      const previous = orders;
      orders = orders.map(x => x.id === o.id ? { ...x, payment } : x); // revision unchanged so the owner's open card stays valid
      try { save(); } catch (e) { orders = previous; throw e; }
      return json(res, 200, { ok: true, method: payment.method });
    }

    const feedbackMatch=p.match(/^\/api\/feedback\/([a-f0-9]{64})$/);
    if(feedbackMatch&&["GET","POST"].includes(m)){
      let body;
      if(m==="POST"){
        if(limited("feedback:"+feedbackMatch[1],8,600e3)||limited("feedback-ip:"+ipOf(req),120,600e3))return json(res,429,{error:"Too many attempts. Please try again later."});
        try{body=await readBody(req,10000);}catch(_){return json(res,400,{error:"Invalid feedback request."});}
      }
      const order=orders.find(o=>o.feedbackToken===feedbackMatch[1]);
      if(!order)return json(res,404,{error:"This feedback link is unavailable."});
      if(!["ready","delivered"].includes(order.status))return json(res,409,{error:"Feedback is available once your order is ready."});
      if(m==="GET")return json(res,200,{orderNo:order.no,date:order.ts,feedback:order.feedback||null});
      let feedback;try{feedback=submitFeedback(order,body);}catch(e){if(e instanceof FeedbackError)return json(res,e.status,{error:e.message});throw e;}
      const previous=orders;orders=orders.map(o=>o.id===order.id?{...o,feedback}:o);
      try{save();}catch(e){orders=previous;throw e;}
      return json(res,200,{ok:true,feedback});
    }

    if (m == "POST" && p == "/api/login") {
      if (limited("l" + ipOf(req), 8, 600e3)) return json(res, 429, { error: "Too many attempts. Try again later." });
      const b = await readBody(req);
      if (!same(String(b.password || ""), PASS)) return json(res, 401, { error: "Wrong password." });
      const t = crypto.randomBytes(24).toString("hex"); sessions.set(t, Date.now() + 30 * 864e5);
      const secure = req.headers["x-forwarded-proto"] == "https" ? "; Secure" : "";
      return json(res, 200, { ok: true }, { "Set-Cookie": `sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure}` });
    }
    if (m == "POST" && p == "/api/logout") { sessions.delete(cookies(req).sid); return json(res, 200, { ok: true }, { "Set-Cookie": "sid=; HttpOnly; Path=/; Max-Age=0" }); }

    if (m == "PUT" && p == "/api/menu") { // owner edits the menu
      if (!authed(req)) return json(res, 401, { error: "Not signed in." });
      let clean; try { clean = cleanMenu((await readBody(req, 300000)).menu); } catch (e) { return json(res, 400, { error: typeof e == "string" ? e : "Bad request" }); }
      if (fs.existsSync(MENU_FILE)) fs.copyFileSync(MENU_FILE, MENU_FILE + ".backup");
      const t = MENU_FILE + ".tmp"; fs.writeFileSync(t, JSON.stringify(clean)); fs.renameSync(t, MENU_FILE);
      MENU = clean; ITEM = itemMap();
      return json(res, 200, MENU);
    }
    if (p === "/api/expenses" || p.startsWith("/api/expenses/")) {
      if (!authed(req)) return json(res, 401, {error:"Not signed in."});
      try {
        if (p === "/api/expenses" && m === "GET") return json(res, 200, {expenses:expenseStore.list(),categories,paymentMethods});
        if (p === "/api/expenses" && m === "POST") {
          let b; try { b=await readBody(req); } catch (_) { return json(res,400,{error:"Invalid expense request."}); }
          const {requestId,...entry}=expenseStore.add(b); return json(res,201,entry);
        }
        const match=p.match(/^\/api\/expenses\/([0-9a-f]{24})$/);
        if (match && ["PATCH","DELETE"].includes(m)) {
          let b; try { b=await readBody(req); } catch (_) { return json(res,400,{error:"Invalid expense request."}); }
          if (m === "DELETE") { expenseStore.remove(match[1],b.revision); return json(res,200,{ok:true}); }
          const {requestId,...entry}=expenseStore.update(match[1],b); return json(res,200,entry);
        }
        return json(res,404,{error:"Not found"});
      } catch (e) { if (e instanceof ExpenseError) return json(res,e.status,{error:e.message}); throw e; }
    }
    if (p.startsWith("/api/orders")) { // everything below is owner-only
      if (!authed(req)) return json(res, 401, { error: "Not signed in." });
      if (m == "GET" && p == "/api/orders") return json(res, 200, orders.map(ownerOrder));
      if(m==="POST"&&p==="/api/orders/manual"){
        let body;try{body=await readBody(req);}catch(_){return json(res,400,{error:"Invalid order."});}
        if(!body||typeof body!=="object"||Array.isArray(body)||!/^[a-f0-9-]{36}$/.test(body.requestId||""))return json(res,400,{error:"A request ID is required."});
        const fingerprint=crypto.createHash("sha256").update(JSON.stringify({name:body.name,phone:body.phone,note:body.note,items:body.items})).digest("hex");
        const retry=orders.find(o=>o.ownerRequestId===body.requestId);if(retry){if(retry.ownerRequestFingerprint!==fingerprint)return json(res,409,{error:"This request was already saved with different details. Close the form and check Live orders before adding another order."});return json(res,200,ownerOrder(retry));}
        let order;try{order=makeOrder(body);}catch(e){if(e instanceof OrderEntryError)return json(res,e.status,{error:e.message});throw e;}
        order.source="owner";order.ownerRequestId=body.requestId;order.ownerRequestFingerprint=fingerprint;
        const undo=customerHistory.assign(order);orders.push(order);try{save();}catch(e){orders.pop();undo();throw e;}
        return json(res,201,ownerOrder(order));
      }
      const editMatch=p.match(/^\/api\/orders\/([a-f0-9]{12})\/details$/);
      if(m==="PUT"&&editMatch){
        let body;try{body=await readBody(req);}catch(_){return json(res,400,{error:"Invalid order."});}
        const order=orders.find(o=>o.id===editMatch[1]);if(!order)return json(res,404,{error:"Order not found."});
        let next;try{next=editOrder(order,body,ITEM);}catch(e){if(e instanceof OrderEntryError)return json(res,e.status,{error:e.message});throw e;}
        let undo=()=>{};
        if(customerKey(next)!==customerKey(order)){customerHistory.preserve();undo=customerHistory.assign(next);}
        const previous=orders;orders=orders.map(o=>o.id===order.id?next:o);try{save();}catch(e){orders=previous;undo();throw e;}
        return json(res,200,ownerOrder(next));
      }
      if (m === "POST" && p === "/api/orders/hide") {
        let body;try{body=await readBody(req,200000);}catch(_){return json(res,400,{error:"Invalid order selection."});}
        let hidden;try{hidden=hideOrderHistory(orders,body?.ids);}catch(e){if(e instanceof OrderHistoryError)return json(res,e.status,{error:e.message});throw e;}
        const previous=orders;orders=hidden.orders;
        try{save();}catch(e){orders=previous;throw e;}
        return json(res,200,{ok:true,hiddenCount:hidden.hiddenCount,orders:orders.map(ownerOrder)});
      }
      r = p.match(/^\/api\/orders\/([0-9a-f]{12})$/);
      let o = r && orders.find(x => x.id == r[1]);
      if (!o) return json(res, 404, { error: "Not found" });
      if (m == "PATCH") {
        const body=await readBody(req);
        o=orders.find(x=>x.id===r[1]);
        if(body.revision!==undefined&&body.revision!==(o.revision||1))return json(res,409,{error:"This order changed. Review the updated live order and try again."});
        let updated;try{updated=transitionOrder(o,body);}catch(e){if(e instanceof OrderStatusError)return json(res,e.status,{error:e.message});throw e;}
        if(updated.changed){const previous=orders;orders=orders.map(x=>x.id===o.id?updated.order:x);try{save();}catch(e){orders=previous;throw e;}}
        return json(res,200,{...ownerOrder(updated.order),statusChanged:updated.changed,deliveryChanged:updated.changed});
      }
      if (m == "DELETE") { const hidden=hideOrderHistory(orders,[o.id]);const previous=orders;orders=hidden.orders;try {save();}catch(e){orders=previous;throw e;}return json(res,200,{ok:true}); }
    }
    json(res, 404, { error: "Not found" });
  } catch (e) { json(res, 500, { error: "Server error" }); }
}).listen(PORT, "0.0.0.0", () => console.log("Bake n Bliss running on port " + PORT));
