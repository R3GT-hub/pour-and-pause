# Bake n Bliss: cafe ordering app

Guests scan the cafe QR code and order. No table number is required. The order appears live on your owner page.
You tap **Mark delivered** so nothing is served twice. No database to install, no dependencies.

## Run it on your computer
    OWNER_PASSWORD="choose-a-long-password" node server.js
Open http://localhost:3000 (guests) and http://localhost:3000/owner (you). Needs Node 18 or newer.

## Put it online (needed for QR codes to work)
Use any host that runs Node and offers permanent storage (Railway, Render, Fly.io, a small VPS).
1. Upload this folder, or push it to GitHub and connect it to the host.
2. Start command: `node server.js`
3. Environment variables:
   - `OWNER_PASSWORD`  your password, at least 8 characters (required)
   - `DATA_DIR`        a folder on a persistent disk, for example `/data`, so orders survive restarts
   - `TZ`              optional, defaults to Asia/Kolkata
4. Attach a persistent volume at the `DATA_DIR` path. Without one, many hosts erase your orders on every restart.
5. Use the https address the host gives you.

## QR codes
Use one QR code pointing to `https://bake-n-bliss.up.railway.app/`.
Older QR codes with table fragments still open the menu; the fragments are ignored.
Paste each into any free QR generator and print it.

## Daily use
Open `https://YOUR-ADDRESS/owner` on a tablet or phone, sign in, and tap "Turn sound on".
New orders ring and appear at the top. Totals, top items, customers and a CSV download are further down.

## Change the menu or prices
Use the **Menu** section on the owner page: add or remove items and categories, change prices, pick a picture,
and mark things **Sold out**. Tap **Save menu** and guests see it straight away.
The live menu is stored on the data disk (`DATA_DIR/menu.json`). The `menu.json` in this folder is only the starting
menu, copied the first time the app starts, so editing that file later does not change a menu that is already live.
Prices are always taken from the server's menu, never from the guest's browser.

## Back up
All orders live in one file: `DATA_DIR/orders.json`. Copy it now and then.

## Stop and resume orders
On the owner page, tap **Stop orders** and confirm. Tap **Resume orders** to reopen.
Guest pages update within about four seconds; the server immediately rejects new orders while paused,
including submissions from pages already open. Carts are kept so guests can continue when ordering resumes.
Existing orders can still be tracked and marked delivered, and the menu can still be edited.
The setting is stored in `DATA_DIR/settings.json` and survives restarts when DATA_DIR is on a persistent volume.
Back up this file together with `orders.json` and `menu.json`. A first deployment starts with orders open.

## Orders without tables
New orders do not store a table number. The guest page, owner dashboard and CSV export identify orders by order number and customer details. Existing saved orders remain unchanged and can still be delivered.

## Bakery and Beverages pages
The customer home page offers Bakery (/bakery) and Beverages (/beverages).
Both pages retain the item cards, category filters, ordering and Stop/Resume behaviour.
The cart is shared between pages in the same browser tab. Jars is within Desserts.
The bundled menu contains 57 bakery items and 10 sample beverages with temporary prices.
Confirmed sizes: loaves 400 g, cookie packs 200 g, breads 450 g, brownies 100 g.
Chocolate packs contain 6 pieces: Almond INR 80, Coconut INR 60, Pistachio INR 100.
No cost prices are included in the public menu data.

### Apply the new menu on an existing deployment
The saved menu on your volume takes priority over menu.json, preserving owner edits.
After deploying, open owner > Menu > Load updated menu. Review the draft and Save menu.
This publishes the bundled Bakery and Beverages menu; it replaces the previous menu.
Each save backs up the previous saved menu to DATA_DIR/menu.json.backup.
Use the section dropdown to place a category in Bakery or Beverages. Category catchy lines
and item subcategories can be edited. Blank prices mean unavailable; enter a confirmed selling
price and untick Sold out to enable an item. Review the sample drink prices before opening orders.
