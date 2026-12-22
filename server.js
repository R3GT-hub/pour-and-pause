// Bake n Bliss: ordering server. Run npm install first; needs Node 18 or newer.
// Paytm remains inactive; the earlier integration is preserved in deferred-paytm.patch.
// Start with:  OWNER_PASSWORD="your-long-password" node server.js
process.env.TZ = process.env.TZ || "Asia/Kolkata";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const QRCode=require('qrcode');

const { createExpenseStore, ExpenseError, categories, paymentMethods } = require("./expenses");
const { hideOrderHistory, OrderHistoryError } = require("./order-history");
const {applyBeveragesUpdate,separateCookiesAndChocolates,applyBaklavaUpdate,applyBakeryPriceUpdate} = require("./menu-updates");
const { OrderStatusError, transitionOrder } = require("./order-status");
const { FeedbackError, ensureFeedbackToken, feedbackUrl, submitFeedback } = require("./feedback");
const { createCustomerHistory, customerKey } = require("./customer-history");
const { OrderEntryError, orderDetails, editOrder } = require("./order-entry");
const { whatsappReceipt } = require("./whatsapp-receipt");
const {applyTestDataCleanup}=require("./test-data-cleanup");
const {createLocationPolicy,OrderLocationError}=require("./order-location");
const {OfferError,createOfferStore,quote,requireQuote}=require("./offers");
const {applyBerryMuffins}=require('./muffin-update');
const {applyMenuRevision,applyBaklavaPriceCorrection}=require('./menu-revision-2026-12-22');
const locationPolicy=createLocationPolicy(require("./location-policy.json"));
const ownerOrder = o => ({...o, customerId:customerHistory.customerId(o), lifetimeOrderCount:customerHistory.count(o), whatsappReceiptUrl:whatsappReceipt(o)});
const PORT = process.env.PORT || 3000;
const PASS = process.env.OWNER_PASSWORD;
const DATA = process.env.DATA_DIR || path.join(__dirname, "data");
if (!PASS || PASS.length < 8) { console.error("Set OWNER_PASSWORD (at least 8 characters)."); process.exit(1); }
const paymentConfig=require('./payment-config.json');
const UPI_VPA=(process.env.UPI_VPA??paymentConfig.upiVpa??'').trim(),UPI_NAME=(process.env.UPI_NAME??paymentConfig.upiName??'Bake n Bliss').trim();
if(UPI_VPA&&!/^[\w.\-]{2,256}@[a-zA-Z0-9]{2,64}$/.test(UPI_VPA)){console.error('UPI_VPA looks invalid.');process.exit(1)}
function guestOrder(o){
 const paymentMethod=o.payment?.method||'counter';
 const result={id:o.id,no:o.no,status:o.status,revision:o.revision||1,total:o.total,paymentMethod,customerSays:o.payment?.customerSays||null,edited:o.payment?.reason==='order_edited',previousCustomerSays:o.payment?.previousPayment?.customerSays||null};
 if(paymentMethod==='upi'&&UPI_VPA&&!['cancelled','delivered'].includes(o.status))result.upiUrl='upi://pay?'+new URLSearchParams({pa:UPI_VPA,pn:UPI_NAME,am:o.total.toFixed(2),cu:'INR',tr:o.id+'r'+(o.revision||1),tn:'BnB order #'+o.no});
 return result;
}

fs.mkdirSync(DATA, { recursive: true });
const testDataCleanup=applyTestDataCleanup(DATA);
const expenseStore = createExpenseStore(DATA);
const offerStore=createOfferStore(DATA);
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
MENU=applyBakeryPriceUpdate(DATA,MENU);
MENU=applyMenuRevision(DATA,MENU);
MENU=applyBaklavaPriceCorrection(DATA,MENU);
MENU=applyBerryMuffins(DATA,MENU);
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

function makeOrder(b,paymentMethod='counter') {
  const details=orderDetails(b,ITEM),priced=quote(details,MENU,offerStore.list());requireQuote(b,priced);
  const {name,phone,note}=details;
  const now = Date.now();
  return {
    feedbackToken:crypto.randomBytes(32).toString("hex"),
    id: crypto.randomBytes(6).toString("hex"), no: orders.reduce((max,o)=>dayKey(o.ts)===dayKey(now)&&Number.isSafeInteger(o.no)?Math.max(max,o.no):max,0)+1,
    ts: now, name, phone, ...priced, note, status: "new", revision:1,payment:{method:paymentMethod},
  };
}

const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-src https://www.google.com https://maps.google.com; frame-ancestors 'none'",
};
const page = (res, f) => { res.writeHead(200, PAGE_HEADERS); fs.createReadStream(path.join(__dirname, "public", f)).pipe(res); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), p = url.pathname, m = req.method;
  try {
    if (m == "GET" && ["/", "/bakery", "/beverages", "/bakery/", "/beverages/"].includes(p)) return page(res, "index.html");
    if(m==="GET"&&/^\/feedback\/[a-f0-9]{64}$/.test(p))return page(res,"feedback.html");
    if(m==="GET"&&["/owner/offers","/owner/offers/"].includes(p))return page(res,"offers.html");
    if(m==="GET"&&p==="/offers-engine.js"){res.writeHead(200,{"Content-Type":"text/javascript; charset=utf-8","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"});return fs.createReadStream(path.join(__dirname,"offers-engine.js")).pipe(res)}
    if (m == "GET" && p == "/owner") return page(res, "owner.html");
    if (m == "GET" && ["/owner/expenses", "/owner/expenses/"].includes(p)) return page(res, "expenses.html");
    if (m == "GET" && p == "/menu-qr.png") {
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" });
      return fs.createReadStream(path.join(__dirname, "public", "menu-qr.png")).pipe(res);
    }
    if (m == "GET" && ["/logo.png", "/hero-bnb.png", "/hero-bakery.png", "/hero-beverages.png"].includes(p)) { res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" }); return fs.createReadStream(path.join(__dirname, "public", p.slice(1))).pipe(res); }
    if (m === "GET" && ["/signature-coconut-v1.jpg","/signature-orange-v1.jpg","/signature-vietnamese-v1.jpg","/signature-cinnamon-v1.jpg","/signature-ginger-v1.jpg","/beverage-espresso-v1.jpg","/beverage-americano-v1.jpg","/beverage-cappuccino-v1.jpg","/beverage-hazelnut-latte-v1.jpg","/beverage-caramel-latte-v1.jpg","/beverage-vanilla-latte-v1.jpg","/beverage-spanish-latte-v1.jpg","/beverage-classic-cold-coffee-v1.jpg","/beverage-nutella-cold-coffee-v1.jpg","/beverage-blended-mocha-v1.jpg","/beverage-strawberry-cloud-coffee-v1.jpg","/beverage-cranberry-cloud-coffee-v1.jpg","/beverage-chocolate-espresso-v1.jpg","/beverage-choco-chip-frappe-v1.jpg","/beverage-chocolate-caramel-frappe-v1.jpg","/beverage-irish-mocha-frappe-v1.jpg","/beverage-blueberry-frappe-v1.jpg","/beverage-brownie-frappe-v1.jpg","/beverage-hazelnut-frappe-v1.jpg","/beverage-biscoff-frappe-v1.jpg","/beverage-iced-latte-v1.jpg","/beverage-nutella-iced-latte-v1.jpg","/beverage-peanut-butter-iced-latte-v1.jpg","/beverage-iced-honey-latte-v1.jpg","/beverage-iced-caramel-latte-v1.jpg","/beverage-salted-spanish-caramel-latte-v1.jpg","/beverage-salted-caramel-vanilla-latte-v1.jpg","/beverage-matcha-v1.jpg","/bakery-butter-croissant-v1.jpg","/bakery-chocolate-croissant-v1.jpg","/bakery-apple-danish-v1.jpg","/bakery-blueberry-danish-v1.jpg","/bakery-cheese-danish-v1.jpg","/bakery-cinnamon-roll-v1.jpg","/bakery-double-chocolate-muffin-v1.jpg","/bakery-blueberry-muffin-v1.jpg","/bakery-strawberry-muffin-v1.jpg","/bakery-banana-walnut-muffin-v1.jpg","/bakery-banana-walnut-loaf-v1.jpg","/bakery-marble-loaf-v1.jpg","/bakery-lemon-loaf-v1.jpg","/bakery-chocolate-loaf-v1.jpg","/bakery-plum-loaf-v1.jpg","/bakery-caramelized-banana-french-toast-v1.jpg","/bakery-lemon-blueberry-french-toast-v1.jpg","/bakery-cheese-garlic-toast-v1.jpg","/bakery-chocolate-chip-cookie-v1.jpg","/bakery-oatmeal-cookie-v1.jpg","/bakery-butter-cookie-v1.jpg","/bakery-coconut-cookie-v1.jpg","/bakery-jeera-cookie-v1.jpg","/bakery-pistachio-cookie-v1.jpg","/bakery-almond-chocolate-v1.jpg","/bakery-coconut-chocolate-v1.jpg","/bakery-pistachio-chocolate-v1.jpg","/bakery-classic-chocolate-brownie-v1.jpg","/bakery-walnut-brownie-v1.jpg","/bakery-lotus-biscoff-caramel-brownie-v1.jpg","/bakery-pistachio-caramelised-nuts-brownie-v1.jpg","/bakery-apple-crumble-v1.jpg","/bakery-lotus-cheesecake-v1.jpg","/bakery-blueberry-cheesecake-v1.jpg","/bakery-strawberry-cheesecake-v1.jpg","/bakery-chocolate-lava-v1.jpg","/bakery-strawberry-tres-leches-v1.jpg","/bakery-dubai-chocolate-pie-v1.jpg","/bakery-chocolate-pistachio-kunafa-v1.jpg","/bakery-italian-tiramisu-v1.jpg","/bakery-chocolate-mousse-v1.jpg","/bakery-mango-mousse-v1.jpg","/bakery-strawberry-falooda-v1.jpg","/bakery-chocolate-tart-v1.jpg","/bakery-fruit-tart-v1.jpg","/bakery-veg-puff-v1.jpg","/bakery-paneer-puff-v1.jpg","/bakery-peri-peri-croissant-v1.jpg","/bakery-coleslaw-sandwich-v1.jpg","/bakery-veg-bruschetta-v1.jpg","/bakery-peri-peri-fries-v1.jpg","/bakery-dutch-chocolate-pastry-v1.jpg","/bakery-red-velvet-pastry-v1.jpg","/bakery-chocolate-hazelnut-pastry-v1.jpg","/bakery-fresh-fruit-pastry-v1.jpg","/bakery-black-forest-pastry-v1.jpg","/bakery-turkish-pistachio-baklava-v1.jpg","/bakery-nutella-dry-fruit-baklava-v1.jpg","/bakery-mix-nuts-baklava-v1.jpg","/bakery-white-chocolate-doughnut-v1.jpg","/bakery-dark-chocolate-doughnut-v1.jpg"].includes(p)) { res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" }); return fs.createReadStream(path.join(__dirname,"public",p.slice(1))).pipe(res); }
    if (m == "GET" && p == "/health") return json(res, 200, { ok: true, testDataCleanup:testDataCleanup.version });
    if (m == "GET" && p == "/api/menu-template") {
      if (!authed(req)) return json(res, 401, { error: "Not signed in." });
      return json(res, 200, cleanMenu(JSON.parse(fs.readFileSync(path.join(__dirname, "menu.json"), "utf8"))));
    }
    if (m == "GET" && p == "/api/menu") return json(res, 200, MENU);

    if(m==="GET"&&p==="/api/offers"){const now=Date.now();return json(res,200,{offers:offerStore.list().filter(o=>o.endsAt>now&&require('./offers-engine').usable(o,MENU,Math.max(now,o.startsAt))).map(({requestId,createdAt,updatedAt,...o})=>o),serverTime:now})}
    if(p==="/api/owner/offers"||p.startsWith("/api/owner/offers/")){
      if(!authed(req))return json(res,401,{error:"Not signed in."});
      if(m==="GET"&&p==="/api/owner/offers")return json(res,200,{offers:offerStore.list(),serverTime:Date.now()});
      let b;try{b=await readBody(req)}catch(_){return json(res,400,{error:"Invalid offer request."})}
      if(m==="POST"&&p==="/api/owner/offers")return json(res,201,offerStore.add(b,MENU));
      const match=p.match(/^\/api\/owner\/offers\/([a-f0-9]{24})$/);
      if(match&&m==="PATCH")return json(res,200,offerStore.toggle(match[1],b.enabled,b.revision));
      if(match&&m==="PUT")return json(res,200,offerStore.update(match[1],b,MENU));
      if(match&&m==="DELETE"){offerStore.remove(match[1],b.revision);return json(res,200,{ok:true})}
      return json(res,404,{error:"Not found"});
    }
    if(m==="POST"&&p==="/api/quote"){
      if(limited("quote:"+ipOf(req),300,60000))return json(res,429,{error:"Please wait a moment before refreshing the total."});
      let b;try{b=await readBody(req)}catch(_){return json(res,400,{error:"Invalid quote request."})}if(!b||typeof b!=="object"||Array.isArray(b))return json(res,400,{error:"Invalid quote request."});let existing=null;
      if(b.orderId){if(!authed(req))return json(res,401,{error:"Not signed in."});existing=orders.find(o=>o.id===b.orderId);if(!existing)return json(res,404,{error:"Order not found."});if(!['new','ready'].includes(existing.status))return json(res,409,{error:"This order is no longer live."})}
      const details=orderDetails({name:'Quote',phone:'9999999999',items:b.items},ITEM,existing);return json(res,200,quote(details,MENU,offerStore.list()));
    }
    if (m === "GET" && p === "/api/order-location") return json(res,200,locationPolicy.info());
    if (m == "GET" && p == "/api/ordering") return json(res, 200, { acceptingOrders });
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
      let o; try { const body=await readBody(req);const {paymentMethod}=locationPolicy.validate(body?.location);if(paymentMethod==='upi'&&!UPI_VPA)return json(res,503,{code:'UPI_UNAVAILABLE',error:'Online UPI payment is unavailable. Please visit the counter to order.'});o=makeOrder(body,paymentMethod); } catch (e) { if(e instanceof OfferError)throw e;if(e instanceof OrderLocationError)return json(res,e.status,{code:e.code,error:e.message});return json(res, 400, { error: e instanceof OrderEntryError ? e.message : typeof e == "string" ? e : "Bad request" }); }
      // Recheck after reading the body: the owner may have paused during upload.
      if (!acceptingOrders) return json(res, 503, { code: "ORDERS_PAUSED", error: pausedMessage });
      const rollbackCustomer = customerHistory.assign(o);
      orders.push(o);
      try { save(); } catch (e) { orders.pop(); rollbackCustomer(); throw e; }
      return json(res, 201, guestOrder(o));
    }
    let r = p.match(/^\/api\/orders\/([0-9a-f]{12})\/status$/);
    if (m == "GET" && r) { const o = orders.find(x => x.id == r[1]); return o ? json(res, 200, guestOrder(o)) : json(res, 404, { error: "Not found" }); }
    const qrMatch=p.match(/^\/api\/orders\/([0-9a-f]{12})\/payment-qr$/);
    if(m==='GET'&&qrMatch){
      if(limited('qr'+ipOf(req),120,60000))return json(res,429,{error:'Please wait before refreshing the payment QR.'});
      const o=orders.find(x=>x.id===qrMatch[1]);if(!o)return json(res,404,{error:'Not found'});
      const payment=guestOrder(o);if(!payment.upiUrl||String(payment.revision)!==url.searchParams.get('revision'))return json(res,409,{error:'Online payment is no longer available. Refresh your order.'});
      const svg=await QRCode.toString(payment.upiUrl,{type:'svg',margin:4,width:240});
      res.writeHead(200,{'Content-Type':'image/svg+xml','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(svg);
    }
    const paymentMatch=p.match(/^\/api\/orders\/([0-9a-f]{12})\/payment$/);
    if(m==='POST'&&paymentMatch){
      if(limited('payment'+ipOf(req),120,600000))return json(res,429,{error:'Too many attempts. Please try again later.'});
      let b;try{b=await readBody(req,2000)}catch(_){return json(res,400,{error:'Invalid payment response.'})}
      const o=orders.find(x=>x.id===paymentMatch[1]);if(!o)return json(res,404,{error:'Not found'});
      if(o.payment?.method!=='upi'||['cancelled','delivered'].includes(o.status)||b.revision!==(o.revision||1))return json(res,409,{error:'The order changed. Refresh it before paying.'});
      if(!['paid','unpaid'].includes(b.outcome))return json(res,400,{error:'Invalid payment response.'});
      const next={...o,payment:{...o.payment,customerSays:b.outcome,reportedAt:Date.now()}},previous=orders;
      orders=orders.map(x=>x.id===o.id?next:x);try{save()}catch(e){orders=previous;throw e}
      return json(res,200,guestOrder(next));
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
        let next;try{next=editOrder(order,body,ITEM,Date.now(),details=>{const priced=quote(details,MENU,offerStore.list());requireQuote(body,priced);return priced});}catch(e){if(e instanceof OrderEntryError)return json(res,e.status,{error:e.message});throw e;}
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
  } catch (e) { if(e instanceof OfferError||e instanceof OrderEntryError)return json(res,e.status,{error:e.message,...(e.code?{code:e.code}:{}),...(e.quote?{quote:e.quote}:{})});json(res, 500, { error: "Server error" }); }
}).listen(PORT, "0.0.0.0", () => console.log("Bake n Bliss running on port " + PORT));
