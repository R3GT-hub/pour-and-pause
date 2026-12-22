# Bake n Bliss: cafe ordering app

Guests scan the cafe QR code and order. No table number is required. The order appears live on your owner page.
You tap **Mark ready** to open the customer’s WhatsApp message, then **Mark delivered** after receiving payment. No database to install. Payment QR codes are generated locally.

## Run it on your computer
    npm ci
    OWNER_PASSWORD="choose-a-long-password" node server.js
Open http://localhost:3000 (guests) and http://localhost:3000/owner (you). Needs Node 18 or newer.

## Put it online (needed for QR codes to work)
Use any host that runs Node and offers permanent storage (Railway, Render, Fly.io, a small VPS).
1. Upload this folder, or push it to GitHub and connect it to the host.
2. Install command: `npm ci`. Start command: `node server.js`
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
The bundled menu contains 56 bakery items, 32 orderable beverage variants and a disabled Matcha coming-soon item. Hot latte flavours and Nutella/peanut-butter iced lattes are separate entries so order cards and receipts identify the selected flavour.
Confirmed sizes: loaves 400 g, cookie packs 250 g, brownies 100 g. The Bread Collection is no longer on the current menu.
Chocolate packs contain 6 pieces: Almond INR 220, Coconut INR 180, Pistachio INR 240.
No cost prices are included in the public menu data.

### Apply the new menu on an existing deployment
The December 2026 beverages update runs once on startup: it replaces saved beverage categories with the confirmed drinks while keeping the saved bakery categories and prices. The original saved menu is backed up to DATA_DIR/menu.json.before-beverages-2026-12-07. DATA_DIR/beverages-2026-12-07.applied records completion. Keep this marker file so later restarts retain owner edits to drink prices and availability.
No Load updated menu action is needed for this deployment. That owner control still loads the entire bundled Bakery and Beverages menu into a draft; saving that draft replaces the whole menu, so use it only when a full reset is intended.
Each save backs up the previous saved menu to DATA_DIR/menu.json.backup.
Use the section dropdown to place a category in Bakery or Beverages. Category catchy lines
and item subcategories can be edited. Blank prices mean unavailable; enter a confirmed selling
price and untick Sold out to enable an item. Matcha has no price and remains unavailable until the owner explicitly enables it.

## Customer menu QR button
Show QR code in the header opens the menu QR on Home, Bakery and Beverages.
The QR opens https://bake-n-bliss.up.railway.app/ and can also be downloaded.
The image is included locally at public/menu-qr.png; no external QR service is used.
Deploy server.js, public/index.html and public/menu-qr.png for this feature.
There is no menu import needed for this update.


## Current checkout

Customers order with their name and phone number. Mark ready opens a WhatsApp message draft. The order stays live until the owner receives payment and clicks Mark delivered. Email receipt collection, sending, configuration and retry controls have been removed. No Gmail authorization is required. Existing saved orders are preserved. You may delete the GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN variables from Railway if you added them.

Paytm remains inactive. Its earlier implementation is preserved in deferred-paytm.patch for a future merge.


## WhatsApp receipts from the owner

After **Mark ready** is saved successfully, the owner dashboard opens a WhatsApp chat addressed to that order’s customer. The owner must tap **Send**, using their logged-in WhatsApp or WhatsApp Business account. The website cannot choose the sending account, send automatically or track WhatsApp delivery.

The ready message includes the order reference, date, quantities, saved final prices, collection/payment instructions, a personalized BnB closing and the feedback link. For UPI orders reported paid (or confirmed by the owner), it says **Please collect your order.** and omits **Amount due**. Unpaid UPI orders retain the amount due and a UPI payment reminder; counter orders retain the counter payment reminder. A customer report still does not verify receipt of money. Local 10-digit numbers default to India (+91); international numbers should include their country code. The customer’s number must have WhatsApp.

If WhatsApp does not open, tap **Open WhatsApp** in the centered dialog or use the link on the ready order card. Opening a draft does not mean it was sent. A failed status save does not open a message. Repeated ready requests retain the timestamp and do not reopen the draft automatically.

### Ready and payment workflow

Orders move through **Preparing → Ready / awaiting payment → Delivered**. Ready orders remain on the Live orders list, including when hidden from All orders. The guest’s tracking screen also shows that the order is ready for collection and payment.

Only a ready order can be marked delivered. Clicking **Mark delivered** is the owner’s confirmation that payment has been received; this is manual confirmation, with no payment gateway verification. It saves delivery and payment-confirmation timestamps and removes the live card without opening WhatsApp again. A delivered order’s receipt can still be reopened from All orders. Legacy delivered orders retain their existing state and do not gain a payment claim without confirmation.

**Undo delivery** returns an order to ready and clears the delivery/payment-confirmation timestamps. **Undo ready** returns it to preparing. Neither undo opens WhatsApp. Lifetime customer positions, saved feedback and hidden-history flags are retained. Status and payment confirmation persist across restarts.

The email feature remains removed and Paytm remains inactive. No new Railway variables or dependencies are needed. Deploy `order-status.js` with the updated `server.js`, `whatsapp-receipt.js`, `feedback.js`, `public/owner.html`, `public/index.html`, README and tests. Keep all other current files. Run `npm test` before pushing, then reload the owner page after deployment.

Reference: [WhatsApp click to chat](https://faq.whatsapp.com/5913398998672934/).


## Owner expense tracker

Open **Expense tracker** in the owner dashboard, or visit `/owner/expenses`. It opens a separate page using the same owner login. No additional account or Railway variable is needed.

Each expense records:

- Your name and an expense name (required).
- Amount in INR, expense date, category and payment method (required).
- Vendor / paid to, bill or transaction reference, and notes (optional).
- Creation and last-update timestamps, stored automatically.

Names are entered by the person recording the expense; the existing shared owner password does not identify individual staff members. Anyone with owner access can review, add, edit or delete expenses. Deletion asks for confirmation. Stale edits and deletions are rejected if another owner has changed the same entry in the meantime.

The page shows today's expenses, this month's expenses, and a total for the currently filtered history. Search by expense, person, vendor, reference or notes; filter by date range, category and person. Category totals and CSV exports use the filtered view. The page refreshes the list every 30 seconds while visible, with a manual Refresh button available too.

Amounts are stored as integer paise. Expenses persist separately in `DATA_DIR/expenses.json`, using the same existing Railway persistent volume as orders. Keep this file in your backups, and continue running one app process/replica with that volume. Expense totals are shown on the expense page; the existing order earnings totals are unchanged.

The JSON APIs under `/api/expenses` require the owner session. The page presents owner sign-in if the session has expired. Duplicate retries of the same save request do not add a second entry. A failed disk write does not update the in-memory ledger. An unreadable expense file stops startup rather than silently discarding records.

Deploy these changed/new files with this feature: `server.js`, `expenses.js`, `public/owner.html`, `public/expenses.html`, `package.json`, `tests/expenses.test.js`, and this README. Keep the existing `whatsapp-receipt.js` and its test. Run `npm test` to check the receipt and expense modules.

Expense history displays the latest three entries within a bounded scrollable region (long entries remain capped). Scroll inside it for earlier entries. Filters, totals and CSV export still include all matching records.


## Returning customer lifetime tags

Live order cards show **2nd order · lifetime**, **3rd order · lifetime**, and so on. First orders have no badge. Customers are matched by **phone number only**. Names are still recorded and displayed on each order, but a different spelling or completely different name using the same number shares the same lifetime history. The Customers section and Repeat customers figure use this same grouping; the latest recorded name is used for the customer summary.

Phone punctuation and country-code formatting are normalized, with local ten-digit numbers treated as Indian (+91). Full international numbers are retained, so different countries are not merged merely because the last ten digits match. This is matching of entered numbers, without phone ownership verification.

On first startup after this update, existing name-and-phone histories are merged by normalized phone number. Retained orders (including hidden entries) are numbered chronologically within the combined history. Known historical counts for records previously deleted are retained as an offset. When dates for deleted records are unavailable, their original exact positions cannot be reconstructed. Orders permanently deleted before any lifetime tracking cannot be recovered.

Migrated and new records persist `customerIdentityVersion: 2` and their own `customerOrderNumber` in `DATA_DIR/orders.json`. Later orders do not change the position of earlier migrated orders. Delivery, Undo and clearing a list do not increase or reset a count. Legacy counters in `DATA_DIR/customer-history.json` are read and combined; new counter keys use normalized phone numbers. Keep both files in volume backups. Repeated restarts do not add the legacy counts again.

No new Railway settings or dependencies are needed. Deploy the updated `customer-history.js` and `public/owner.html`. Keep the existing `server.js`, `whatsapp-receipt.js`, `expenses.js` and `order-history.js`. The expense tracker, WhatsApp receipts, retained order history and inactive Paytm status are preserved. Run `npm test` for phone-only matching, migration, counter retention and existing expense/receipt/history checks.


## Clear entries from All orders, retaining backend history

The **Clear list** button in the **All orders** section removes every currently displayed entry after confirmation. It follows both the date-range filter and the search input; use All time and clear the search to clear the whole list. The request takes a snapshot of the displayed order IDs, so orders arriving afterward are not accidentally included.

Both **Clear list** and the individual **Delete** buttons now save `hiddenFromOrderHistoryAt` on each selected record in `DATA_DIR/orders.json`. They do not delete the underlying orders, customer contact details, items, amounts or lifetime positions. The hidden state survives restarts. This is a visual cleanup, not permanent deletion of personal data.

Only the All orders table and its CSV export exclude hidden entries. Live cards remain until delivery, even if their history entries were hidden. The Customers section, earnings, product-selling quantities/revenue, repeat-customer calculations, and the expense tracker are preserved. A new order by the same customer appears normally, with its next lifetime number. Hidden historical rows do not reappear when those orders are marked delivered.

Owner-only `POST /api/orders/hide` accepts the exact order IDs to hide; invalid or unknown IDs reject the whole request. Repeated requests are idempotent. Individual `DELETE /api/orders/:id` now hides that order's history entry with the same retention behavior. No broader customer-profile removal or clear-customer action was added.

Deploy the changed `server.js` and `public/owner.html` plus the new `order-history.js`. Keep `customer-history.js`, `whatsapp-receipt.js` and `expenses.js` deployed as well. No new dependencies or Railway settings are needed. `npm test` includes history retention and idempotency checks.


## Feedback links in WhatsApp receipts

Each WhatsApp receipt now ends with a BnB feedback invitation and a private link. The owner still opens the receipt in their own WhatsApp account and taps Send. Built-in WhatsApp reply buttons need the WhatsApp Business API; this implementation uses the existing website and needs no WhatsApp API account.

The link opens a branded mobile-friendly page with **Loved it!**, **Okay** and **Needs improvement**, plus an optional comment of up to 500 characters. Customers do not sign in. They choose an option and tap **Send feedback**. Merely opening a link (including link previews) does not submit anything.

The owner dashboard has a dedicated **Feedback** tab with counts for each choice, customer/order references, comments and submission times. The **Dashboard** tab keeps live orders, reports, menu and customer history together. Feedback is stored on the underlying order in `DATA_DIR/orders.json`; clearing an entry from All orders does not remove its feedback. The feedback list has a bounded height with scrolling.

Every new and retained order receives a random 256-bit feedback token, saved persistently. Existing orders receive tokens on startup without changing order values or lifetime positions. The token grants access to that order's feedback form, so anyone holding a forwarded link can use it; this is not phone ownership verification. Feedback is accepted for ready and delivered orders, so the ready message’s link works immediately. One response is allowed per order. Identical retries return the existing response; different submissions cannot overwrite it.

Public `GET /api/feedback/:token` returns only the order number, order date and any feedback previously submitted through that same link. It does not return customer contact details or order items. `POST /api/feedback/:token` validates the selection/comment, rate-limits attempts and saves atomically. Owner records remain protected by the existing login. Invalid links show an unavailable message, and unconfirmed sends retain the selected choice/comment for retry.

The default public link origin is `https://bake-n-bliss.up.railway.app`. If the app moves to a different domain, set optional Railway variable `SITE_URL` to its HTTPS origin (for example `https://cafe.example.com`, without a path). Local development also supports `http://localhost:PORT` or `http://127.0.0.1:PORT`. No new variable is needed for the existing hosted site.

Deploy these updated/new files together: `server.js`, `whatsapp-receipt.js`, `feedback.js`, `public/owner.html`, `public/feedback.html`, `tests/feedback.test.js`, and this README. Keep all current customer-history, order-history and expense files. `npm test` covers token persistence, feedback validation, retry behavior and receipt link formatting alongside the existing checks.

Reference: [Meta WhatsApp reply-button API](https://www.postman.com/meta/whatsapp-business-platform/request/ne00kt6/send-reply-button).

The owner Feedback tab supports keyboard arrow navigation, remains selected when its `#feedback` URL is reloaded, and keeps updating with the existing owner polling. Its badge shows the number of responses, and its list scrolls without increasing the dashboard page length indefinitely.


## Cancel a live order

Preparing and Ready cards have a **Cancel order** button. Confirming removes the order from Live orders and marks it **Cancelled** in All orders. The customer’s tracking screen also shows Cancelled. No WhatsApp draft opens, and no payment is marked received. Dismissing confirmation or a failed save leaves the live order unchanged.

Cancellation is final: delivered orders cannot be cancelled, and cancelled orders cannot be marked ready or delivered. An order updated by another owner is checked before a conflicting cancellation is saved.

Cancelled records, customer phone/lifetime placement counts, original items/prices, any feedback and hidden-history flags stay on the server across restarts. Lifetime counts and Total orders still represent all orders placed, including cancellations. Cancelled amounts are excluded from earnings, average order value, customer spending, earnings charts and product sales. Existing order-history Delete and Clear list still only hide table entries; they do not cancel live orders. Expenses are unchanged.

Deploy `order-status.js`, `public/owner.html`, `public/index.html`, this README and the updated `tests/order-status.test.js` / `tests/whatsapp-receipt.test.js` together. The existing server uses the shared status module; no new dependencies or Railway variables are required. Run `npm test` and reload both guest and owner pages after deployment.


## Customer list search and ordering

Customers contains one row per normalized phone number, regardless of the names entered. Local Indian numbers and their +91 equivalents share a row; identical names with different numbers remain separate. The name/phone shown come from the latest order. Rows are sorted by last order time, newest first, and the Last order column includes time.

Search customers by name or phone using the search box above the table. Name search also matches previously used names for the same number, and phone search accepts spacing, punctuation and a +91 prefix for local numbers. Searching only filters this table: counts, spending and other reports are unchanged, and the search remains active when the dashboard refreshes. Hidden order history remains included. Existing cancellation rules for spending and lifetime placements are preserved.

Deploy the updated `public/owner.html` and README, then refresh the owner page. No server changes, settings or dependencies are needed.


## Menu price ordering

Bakery and Beverages show items from lowest final price to highest within each category. Category headings, filters and the Jars subcategory remain in place; Jars are also sorted by price. Equal-price items retain their existing order. Items without a confirmed price appear last in their group. Sorting applies when rendering the customer menu, so saved menu order, owner editing and cart amounts are unchanged. Owner price updates are sorted when the customer page next loads the menu.

Deploy `public/index.html` and this README, then refresh the customer page. No server changes or dependencies are required.


## Owner manual orders and live editing

Use **Add order** above Live orders for counter or phone orders. Enter the customer’s phone first: a matching normalized phone number fills the latest recorded name, including customers whose order-history rows were hidden. The name remains editable. Changing an autofilled number to an unknown number clears the autofilled name. Kitchen notes are specific to the order and are not copied from previous visits. Choose items and quantities, review the total, and save. Manual entry remains available to authenticated owners when public ordering is paused; public ordering stays blocked.

Manual orders start in Preparing and appear in Live orders, All orders, customer counts and reports. They follow the existing Ready → WhatsApp draft → payment → Delivered flow. Creation saves a request ID on the order: retrying the same request returns the saved order across restarts; reusing that ID with different details is rejected. Neither adding nor editing automatically opens WhatsApp.

Use **Edit order** on a Preparing or Ready card to change the name, phone, items, quantities or kitchen note. Saving returns the order to Preparing and clears readiness; mark it Ready again when appropriate to generate the updated WhatsApp message. Delivered and Cancelled orders cannot be edited. A version check rejects stale edits and status clicks rather than overwriting another owner’s changes.

Totals are calculated on the server. Retained items keep their saved unit prices; new items use current menu prices. Existing unavailable/removed lines may be retained or reduced, but not increased. Sold-out or unpriced new items cannot be added. Orders require 1–30 distinct items with quantities of 1–20. Customer contact/name and note lengths are validated.

Editing keeps the order ID, daily order number, original placement time, feedback token/response and hidden-history flag. Name changes and equivalent phone formats do not increment lifetime counts. A correction to a different phone assigns the next lifetime position for that phone; the previous phone’s known placement counter is retained for history. Corrected customer details, item totals and spending are reflected in the owner’s reports after saving. No prior WhatsApp message can be changed after it was sent.

Deploy **all** of `server.js`, new `order-entry.js`, `order-status.js`, `public/owner.html`, `tests/order-entry.test.js` and README. Keep the current `public/index.html` for menu price sorting and all existing modules/tests. No dependencies or Railway variables are required. Run `npm test` before pushing and reload the owner page after deployment.


## Confirmed beverages website update

The old sample drinks are removed. Categories are Hot Coffee, Cold Coffees, Frappe, Iced Lattes, Signature and Matcha. Confirmed prices are used for customer checkout and the owner’s manual-order form. Items remain sorted from lowest to highest price within each category. All drinks have local SVG illustrations; unavailable Matcha cannot be added or ordered through the API.

Hot lattes are Hazelnut, Caramel, Vanilla and Spanish at INR 109 each. The INR 99 flavoured iced latte is offered as separate Nutella and Peanut Butter items. Other drink prices match the supplied menu. This creates 32 priced variants from the 28 printed menu lines. The bakery catalog follows the live snapshot described below. Existing orders and their saved line amounts are not repriced or deleted; retired drinks may still appear in historical records. Retired or unavailable saved-cart entries are removed when the menu loads.

The one-time update writes the saved menu atomically before marking the update complete. An interrupted marker write can be retried; the original backup is kept. An unreadable saved menu or marker stops startup rather than overwriting custom menu data. Later owner menu edits persist normally.

Deploy `menu.json`, new `menu-updates.js`, `server.js`, `public/index.html`, `public/owner.html`, `tests/menu-updates.test.js` and README together. Keep all current ordering, status, customer/history, feedback, expense and manual-entry modules. No new dependencies or Railway variables are needed. Run `npm test`, push and let Railway restart; then refresh the Beverages page. Nothing needs to be deleted manually from the volume.


## Signature drinks highlight

The Beverages Signature filter has an accent border and selected colour. Its section is framed with a warm gold-toned background; all five drinks carry a **BnB Signature** badge. Light and dark themes are supported. The decoration is tied to the beverages category named Signature, so filters, prices, availability and cart behaviour continue to use the menu data. The Bakery page has no signature decoration. This update also corrects a drink-garnish condition that had accidentally been inserted into the bakery cookie illustration renderer.

Deploy the updated `public/index.html` for this visual change. If the confirmed beverages update is not yet deployed, include all files listed in that update, especially `menu.json`, `menu-updates.js` and `server.js`. No new dependencies or settings are required.


## Live menu snapshot - 7 December 2026

The bundled `menu.json` is synced directly from https://bake-n-bliss.up.railway.app/api/menu. It contains 56 bakery products, 32 orderable beverage variants and the disabled Matcha placeholder (89 records total). All live names, descriptions, tags, pack sizes, availability and selling prices are retained. Cookie packs are 250 g; Signatures are INR 149 each. The four new products are chocolate Tart / Fruit Tart (INR 49 each), and white chocolate doughnut / dark chocolate doughnut (INR 59 each). They have distinct inline SVG illustrations. Avocado Toast and the Bread Collection are removed from the bundled menu.

The new products were already present in the live server’s saved menu when fetched. This update synchronizes the code’s deployment template and PDF; it does not insert duplicate records or change existing orders. The live saved menu remains authoritative on redeployment. Keep the existing beverages-update marker file on the data volume to preserve later owner edits. Fresh installations start from this current template; normal redeployments retain the existing owner-managed menu. No additional data migration is required for the current live site.

Deploy changed `menu.json`, `public/index.html`, `tests/menu-updates.test.js` and README. Keep all previously deployed modules, especially `menu-updates.js`, `server.js` and manual-order dependencies. Run `npm test` before pushing. Existing order item amounts, repeat customer history, expenses and feedback are untouched. No new dependencies or Railway settings are required. Do not load the full template in the owner dashboard simply to deploy the illustration changes.


## Café contact details

Address: Nath Ji Tower, Near D-Mart, Sch. No. 8, Alwar. Café WhatsApp: +91 9001610298. Home, Bakery and Beverages use this address and number for contact and cake enquiries.

Owners must use the WhatsApp account registered to +91 9001610298 to send ready messages and receipts. Click-to-chat links target the customer’s phone; they cannot select, authenticate or enforce the sender account. The sender is the account selected in WhatsApp on that device. No automatic sending is configured.


## Nearby customer ordering

Browsing and cake enquiries remain available everywhere. Public checkout requests a fresh precise device location when Place order is pressed; customer orders must be within 1,000 metres of D-Mart Gandhinagar, Alwar (27.5414925, 76.6085013), the centre approved by the owner. The centre and radius live in `location-policy.json`; deploy `order-location.js`, that configuration, `server.js` and `public/index.html` together. No additional Railway variables are required.

The server validates the location before assigning customer history or saving an order. Missing or invalid coordinates, accuracy worse than 250 metres, samples over two minutes old or over 30 seconds in the future, and points outside the radius are rejected. Denied/unavailable location keeps the cart intact and directs customers to staff. A new location is requested on each attempt. Location coordinates are used for validation only and are not added to saved orders. Existing orders, receipts and tracking remain unchanged. Authenticated manual owner orders are exempt, including when public ordering is paused.

This is a deterrent to remote orders, not proof of presence: client coordinates and timestamps can be forged. If the cart moves, update the approved centre before deployment. Revert the feature commit to restore the previous checkout.


## One-time test-data cleanup — 14 December 2026

The owner confirmed that all current customer orders and expenses were test data. `test-data-cleanup.js` runs before stores are loaded on startup, removes orders with timestamps at or before 2026-12-14T08:39:16.640Z and expenses created at or before that cutoff, and rebuilds customer lifetime counts from any newer retained orders. Feedback on removed orders disappears with them. Menu, prices, availability, ordering settings, location settings and assets are preserved.

A private recovery directory and complete staged plan are saved under DATA_DIR before live files change. Startup resumes an interrupted cleanup from that plan. A validated marker prevents cleanup from repeating on restarts, so later customer orders and expenses remain intact. These files are not served by the website. `/health` reports the applied cleanup version without exposing customer data. Deploy `test-data-cleanup.js` with `server.js`.


## Scheduled offers

Open **Owner → Offers** (`/owner/offers`) with the existing owner sign-in. Create a title and optional customer message, choose start/end date and time in **IST**, and enable the offer. Supported pricing rules:

- Percentage or fixed-rupee discounts on the entire menu, selected sections, categories or products; optional minimum regular cart spend, minimum eligible quantity and maximum discount.
- Fixed-price combos containing up to ten exact products and quantities. Customers can add the required products together from the offer banner.
- Free products, including Buy X get Y and Buy X get X. Qualify through exact required purchases, minimum cart spend, minimum eligible quantity, or a combination. A free product is added automatically as a separate FREE line; customers add only their paid purchases. Free quantities do not count toward qualifying purchases or spend.

Combos and gifts can repeat up to an owner-defined maximum per order (default one); all purchase and spend conditions must be met again for each repetition. Free quantities are limited to twenty per order. One qualifying offer applies per order: the greatest total saving wins, comparing rupee discounts with the regular menu value of free products. Ties use stable offer IDs. Offers never stack, and there are no customer redemption limits, coupon codes, stock quotas, recurring schedules or online payment integration in this version. To run another day, edit or create a dated offer. Offers are empty by default; deployment does not publish a promotion.

Public banners appear on Home, Bakery and Beverages. Scheduled offers activate at the start instant and end exclusively at the end instant. All menu cards and the browsing cart bar show regular prices, including during active offers. Only checkout shows the qualified offer: actual amount, highlighted offer discount/savings and final amount to pay; free gifts appear separately as FREE with their regular value. This keeps price presentation consistent for products above and below minimum-spend conditions. Browser banners refresh every fifteen seconds and check schedule boundaries each second. The server checks the schedule and availability on every quote and placement. Missing/sold-out required combo products or gifts pause that rule until available again. Disable ends an offer early; Delete removes the rule without changing saved orders.

`offers-engine.js` shares display arithmetic with the browser, but `/api/quote` and checkout always calculate prices on the server. A SHA-256 quote fingerprint prevents silently accepting a changed total or offer: if the offer expires, is edited or disabled, or products/prices change between review and placement, checkout returns `409 PRICE_CHANGED` with a new quote and asks for another review. Changing the quantity triggers a new quote. Browser-supplied amounts, discounts, free-line flags and totals are ignored. Nearby-location validation still applies to public orders; manual authenticated orders remain exempt.

Manual orders and live edits use the same quote flow. Retained paid items preserve their regular saved unit price; edited orders recalculate current offers and replace free lines rather than compounding discounts or carrying expired gifts forward. Delivered/cancelled orders remain uneditable. Orders persist the chosen offer title, revision, type, applications, regular subtotal, rupee discount, original unit prices and any free lines. Paid line discounts are allocated in integer paise so report revenue sums to the final total. Gifts contribute quantity but zero revenue to product reports. WhatsApp messages show regular line prices, the saved discount, free products and final total. CSV exports include subtotal, discount and offer.

Rules are saved atomically in `DATA_DIR/offers.json`. Creation request IDs prevent duplicate saves; revisions reject stale updates, toggles and deletes. An unreadable/invalid file stops startup instead of silently removing offers. Existing customers, menu, expenses and orders require no migration. No new packages or Railway variables are needed.

Deploy together: `offers.js`, `offers-engine.js`, `server.js`, `order-entry.js`, `whatsapp-receipt.js`, `public/offers.html`, `public/index.html`, `public/owner.html`, and the offer tests. Run `npm test` before pushing. Rollback: revert the feature's code commit; keep `offers.json` and order data on the volume. Older code ignores the offer file, and saved totals/line amounts remain available.


### Offer arrival announcement

New live offers now open a branded gold/chocolate announcement when a customer visits Home, Bakery or Beverages. It shows the discount, combo price or FREE benefit, offer name, message, conditions and IST expiry. Customers can browse multiple offers, choose Explore this offer to focus its menu banner, or dismiss using Close, Maybe later, Escape or the backdrop. A persistent See offers strip below the header always reopens the announcement.

Dismissals apply only to the current visit. The popup appears again on a fresh page load, when reopening a closed tab, or returning to a backgrounded/restored page. Live offers are refreshed before a resumed visit may show the popup, so a disabled or expired offer is not announced from stale memory. An immediate same-tab navigation between Home, Bakery and Beverages carries dismissals through a one-use sessionStorage handoff, consumed by the destination within fifteen seconds; this avoids interrupting ordinary menu browsing. Legacy localStorage dismissals are ignored. New offer revisions are still announced during a visit. Returning while checkout, order tracking or the QR dialog is open does not interrupt it or reset its dismissals. No customer identity is stored; if sessionStorage is blocked, dismissals still work on the current page. Announcements wait while checkout or the QR dialog is open, stay hidden for future/disabled/ended/unavailable offers, and respect reduced-motion preferences. No example promotions are published by the code update.

The See offers strip stays sticky directly beneath the site header. Category filters sit below both bars. ResizeObserver measures their actual heights across phone/desktop layouts and when the offer strip appears/disappears, updating sticky and anchor-scroll offsets without leaving a gap when no offers are live.

Inline offer cards have extra space above the offers heading (32px desktop, 24px phone), a continuous slow gold sheen and sparse edge sparkles. Decorations do not intercept clicks or change card dimensions. Reduced-motion preferences keep the decoration static; the popup glitter remains a brief opening burst.


## Location-based payment
Customers can order from any distance. Guest orders **under 300 metres** use **Counter payment**. Orders **300 metres or farther away** use **UPI Payment**; there is no maximum ordering distance. The server validates fresh coordinates and determines the payment method; a client-supplied payment choice is ignored. Location is used only to select the payment route, not to enforce an ordering area. Browser coordinates are not proof of physical presence. Owner-created orders use counter payment.

The café's payment destination is configured in `payment-config.json`: `akshayyadav0777@ybl`, with the display name `Bake n Bliss`. Railway Variables `UPI_VPA` and `UPI_NAME` override these defaults. An explicitly empty `UPI_VPA` disables online payment: nearby orders still work, while distant orders are rejected with an explanation rather than silently switching to counter payment. The configured ID has not been verified against a bank; check the recipient shown in the payment app before launch.

Customers with UPI orders see a locally generated, amount-specific QR and an Open UPI app link. The dashboard and history show **UPI Payment** or **Counter payment**. “I have paid” is self-reported, explicitly shown as such, and never confirms money received. Staff must verify receipt before marking delivered. No gateway/webhook verification is included.

Editing a UPI order switches it to counter payment, preserves the previous payment report for reconciliation, disables further online payment requests and removes the QR/link on the customer's next status refresh (every three seconds). The app rechecks the latest order before opening a UPI link. A QR already scanned or saved outside the website cannot be revoked: reconcile any previous UPI transfer before collecting again. Cancelled and delivered orders also stop serving QR codes. Only the latest order ID is saved for same-tab tracking; payment details are refreshed from the server.

## Bakery price update - 21 December 2026
Both muffins are ₹39; both doughnuts ₹49; Chocolate Lava ₹59. Cookie 250 g packs: Jeera ₹120, Butter/Coconut ₹140 each, Oatmeal/Chocolate Chip ₹160 each, Pistachio ₹220. Chocolate packs of six: Coconut ₹160, Almond ₹200, Pistachio ₹240. Veg Puff ₹39 and Paneer Puff ₹59. Deployment applies these sixteen prices once to matching bakery items in the saved menu, retaining descriptions, pack sizes, availability, custom products and historical order amounts. The previous saved menu is backed up as `menu.json.before-bakery-prices-2026-12-21`; later owner price edits survive restarts.

## Menu revision - 22 December 2026
The one-time `menu-revision-2026-12-22` update removes both doughnuts, Fresh Fruit Pastry, Pistachio Caramelised Nuts Brownie, Fruit Tart, Apple Crumble, Chocolate Tart, Mango Mousse and Banana Walnut Muffin. It renames Chocolate Pistachio Kunafa to Dubai Pistachio Kunafa and marks it and Lotus Cheesecake as Jars. Turkish Pistachio Baklava is a 500 g pack at ₹1,230, including its visible pack badge. Chocolate packs: Coconut ₹140, Almond ₹160, Pistachio ₹200; Assorted Chocolates ₹180, described as a mix of all three flavours. Assorted uses a three-photo composition of the existing chocolate photos. Every remaining price ending in 9, including beverages, rounds up to the next ten; unpriced items remain unpriced. The saved menu is backed up as `menu.json.before-menu-revision-2026-12-22`; later dashboard edits survive restart. Historical orders, receipts and their saved prices are not migrated.

### Baklava correction
Turkish Pistachio Baklava is **500 g at ₹1,230**, correcting both the earlier ₹230 figure and the one-piece label. A separate one-time `baklava-500g-1230-2026-12-22` correction updates this product even if the main December 22 menu revision has already run. Other menu changes and historical order amounts are retained, and the saved menu is backed up before the correction.

## Berry muffins - 22 December 2026
Blueberry Muffin and Strawberry Muffin are added at ₹40 each in Muffins and Cupcakes, with matching product photographs. A one-time `berry-muffins-2026-12-22` saved-menu update adds missing variants without overwriting existing variant prices or availability. Existing banana-muffin removal and historical orders remain intact; the saved menu is backed up before the update.
