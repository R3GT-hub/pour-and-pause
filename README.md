# Bake n Bliss: cafe ordering app

Guests scan a table QR code and order. The order appears live on your owner page.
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
One per table: `https://YOUR-ADDRESS/#table-1`, `#table-2`, up to `#table-30`.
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
