/**
 * What changed in each release, and what to try on the phone. Shown on the
 * Developer screen as a tick-list (testChecklist.ts keeps the ticks). Add a
 * new entry at the top with every release that ships to phones.
 */
export interface ReleaseNote {
  release: string;
  changes: string[];
  test: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    release: '0.1.204',
    changes: ['Sell, Home counts and the pull list read up to 500 deliveries instead of 80, and the delivered list keeps the newest ones, so a busy day no longer drops orders from the counts.'],
    test: ['On Sell, check Packed, To pack and Not paid still match what Odoo shows. Nothing should look different with a small number of orders.'],
  },
  {
    release: '0.1.203',
    changes: [
      'Each role opens only its own screens, even by address: Recipes and Batches need Production, Jars in stock and Find a product need Inventory (or Production for Find a product). Developer stays open to everyone.',
      'Removed Clean up test data from the Developer screen (Justin asked).',
      'Find a product no longer lists Odoo’s discount items.',
    ],
    test: ['Sign in as a baker, then open Jars in stock by its address: it says the screen isn’t part of the role. Open Developer as anyone: it opens and has no Clean up test data. Open Find a product and check no discount items are listed.'],
  },
  {
    release: '0.1.202',
    changes: [
      'Searching recipes with no match says “Nothing found.”',
      'A bought ingredient with price 0 (a gift) no longer gets stuck at “pay the bill”.',
      'Amounts: a batch must be between 0.01 and 100,000, and a purchase over 100,000 is questioned. Stock counts can’t be below zero.',
      'An order with no quantity above zero can’t be confirmed; it says to add a line first.',
      'Customers and suppliers says so when the list is empty (for example when your login can’t see contacts).',
    ],
    test: ['Type a made-up word in Recipes and check “Nothing found.” shows. On Bought ingredients, enter a price of 0 and check it finishes without a stuck message. Try a stock count of -5 and check you get a note, not a save.'],
  },
  {
    release: '0.1.201',
    changes: ['Money and reports no longer shows $0.00 and 0 units when there is no signal; it shows a dash and says it needs Odoo.', 'A recipe with one ingredient says “1 ingredient”.', 'A name made only of spaces now counts as empty, so Save waits instead of Odoo saying no.'],
    test: ['Turn on airplane mode, open Money and reports, and check you see a dash and “No signal”, not $0.00. Open Recipes and check a one-ingredient recipe reads “1 ingredient”.'],
  },
  {
    release: '0.1.200',
    changes: ['Search and the + button are now together in the top corner of every tab. The round + no longer covers buttons like Pack it.', 'Sell shows each count once. The colored boxes are now the tabs: tap one to see those orders.'],
    test: ['On each tab, tap the magnifying glass and check search opens. Tap + and check Start a batch, I bought something and New quote or order all open.', 'Scroll Sell to the bottom and check nothing covers the buttons.', 'On Sell, tap Packed, To pack and Not paid. The box you tapped gets a ring and its orders show below. Waiting for stock opens its own page.'],
  },
  {
    release: '0.1.199',
    changes: [
      'New pull list. On Sell, under To pack, it adds up every product to take off the shelf for all the orders to pack. Show all orders, only those due today (late ones too), or only pickups, and tick each line as you go. It warns when the shelf has fewer than the orders need together.',
      'Quotes and orders opens straight to the list. The page with only one row is gone.',
    ],
    test: [
      'Open Sell, To pack, then Pull list. Check the numbers against two or three orders, and tick a line. Go back, open it again, and check the tick is still there.',
      'Tap Start packing and pack an order, then open Pull list again and check its products came off.',
      'Open Quotes and open orders, open a quote, and tap Back twice: first the list, then Sell. Open Products to sell and tap Back: you are on Sell.',
    ],
  },
  {
    release: '0.1.198',
    changes: [
      'Product names show without the code in front ("Cornstarch", not "[00000039] Cornstarch") everywhere: recipes, batches, running low, shopping list and packing.',
      'The shopping list leaves out things where enough is already on the way, so no more "buy 0". Running low says so on those.',
      'More counts overdue invoices and calls them invoices, not customers.',
      'On Buy, Deliveries and orders now has its own red dot, so the dots on the page add up to the one on the tab.',
      'Dates read like "Dec 9", and money has its $ and commas everywhere.',
      'Sell says Packed in both places. The lower button used to say Ready.',
    ],
    test: [
      'Open Recipes, Running low and Shopping list and check no name starts with a code in square brackets.',
      'Open Buy and check the red dots on Running low and Deliveries and orders add up to the dot on the Buy tab.',
      'Open Sell and check Packed shows the same number on top and in the list.',
    ],
  },
  {
    release: '0.1.197',
    changes: [
      'The app now notices when signal drops while it is open, says so, and carries on by itself when signal is back. Lists and counts stay as last seen instead of saying "No recipes yet" or "All clear".',
      'With weak signal, Save no longer spins for minutes. After about half a minute (a minute for bigger steps like confirming an order) the change is kept on the phone and sent later.',
      'Changes waiting to go to Odoo are safer: a save made while others are being sent is never lost, and changing the same thing twice without signal no longer blocks itself.',
      'A new contact, supplier, product or ingredient saved without signal that has the same name as one in Odoo now asks if it is the same one. Before, yours was quietly dropped.',
      'Evening dates are right: after 6 PM, payments, bills, late and due today used tomorrow’s date. Order, batch and report dates also show the day it was here.',
    ],
    test: [
      'Open Recipes and Batches, then turn on airplane mode. Open them again: a "No signal" bar shows and the lists are still there. Turn airplane mode off and wait about 15 seconds: the bar goes away.',
      'In airplane mode, change the same contact twice. Turn signal back on and check both changes are in Odoo and nothing is stuck under Waiting to send.',
      'In airplane mode, add a contact with the same name as one you have. With signal back, open Waiting to send and pick "It’s a different one, add mine".',
      'After 6 PM, mark a test order paid and check the date in Odoo is today.',
    ],
  },
  {
    release: '0.1.196',
    changes: [
      'Back fix in Business setup: Back from a page you opened off a door (like Units under Products and recipes) now goes back to that door, not past it to the top of Business setup.',
    ],
    test: [
      'Open Business setup, Products and recipes, then Units. Tap Back and check you are on Products and recipes. Tap Back again for Business setup, and once more for More.',
      'Open Online shop, Setup, Delivery and pickup. Tap Back twice and check you end on More.',
    ],
  },
  {
    release: '0.1.195',
    changes: [
      'More is now a to-do page for the owner. Under Needs you it lists overdue customers, new online orders and carts left behind (only the ones that are not zero), then Customers, Money, Online shop and Settings. The owner box now holds Business setup, with how many setup steps are done.',
      'Online shop has three tabs: Products (switch each product on or off), Orders (Online orders and Left in cart) and Setup (Specials, Delivery and pickup, Ways to pay, Checkout, categories, labels, settings, info). A strip on top shows products showing, new orders and carts left.',
      'Management is now Business setup. It has a search box, a Finish setting up list (products, ways to pay, delivery area, people, payment accounts), and six doors: Products and recipes, Where products sell, Online shop setup, Prices and payments, People and suppliers, Brand and Odoo.',
      'Website, Point of Sale and Sales are one screen, Where products sell, with Online shop, Register and Sales buttons.',
    ],
    test: [
      'Open More as the owner. Check Needs you lists only what is not zero, and the owner box says Business setup with a steps count.',
      'Open Online shop. Switch a product off and on in Products, open Orders, then open Setup and tap Delivery and pickup.',
      'Open Business setup. Type delivery in the search box and open a result. Open Where products sell and tap Register.',
    ],
  },
  {
    release: '0.1.194',
    changes: [
      'Money and reports: Stock value, Profit, Year vs last and Sales now say Loading… while they read Odoo, instead of showing a blank page. Stock value only reads shelves that have something on them, so it loads faster.',
    ],
    test: [
      'Open Money and reports, tap Stock value. Check it says Loading… and then shows the total and the list (it can take a few seconds on the real database).',
    ],
  },
  {
    release: '0.1.192',
    changes: [
      'Online shop is filled out, in three groups. The shop: Products on the shop, Shop categories, Labels (the tags on pictures) and Shop settings (products per page, columns, sort, add-to-cart, tax display). Selling: Specials, Delivery and pickup, Ways to pay (on or off) and Checkout (sign-in, emails, carts left behind). Customers: Online orders, Left in cart (with a Send reminder button that asks first) and Shop info (name, contact, social links).',
      'Each page is the matching Odoo form, so you can add and change categories, labels and ways to pay, and edit the shop settings, all saved to Odoo.',
    ],
    test: [
      'Open More, Management, then Online shop (as owner). Check the three groups of rows show.',
      'Open Shop categories and Labels. Open one, change something, save, and check it in Odoo. Add a new label.',
      'Open Shop settings and change Products per page. Save, then check it in Odoo, Website, Settings.',
      'Open Ways to pay. Turn one off and on again. Open Left in cart and tap a cart: it should ask before it sends anything.',
    ],
  },
  {
    release: '0.1.191',
    changes: [
      'Money and reports is redone. Two tabs at the top: Reports and Money. Reports opens with this month’s total, a line of sales each day and how it compares with the same days last month, then Sales, Profit, Stock value and Year vs last as tiles.',
      'The Money tab shows what customers owe, bills due (late ones counted), a bar of money in against money out this month, then Bills due, Cash, Sales tax, Add an expense and the Accountant packet.',
      'Sales has a daily line and a Week, Month, Year switch. Profit has sold-against-cost bars. Year vs last has a column chart, this year against last.',
    ],
    test: [
      'Open More, Money and reports (as owner). Check the month total, the line and the percent look right against Odoo.',
      'Tap Money. Check Customers owe and Bills due match Odoo, and the In and Out bar matches Cash in and out.',
      'Open Sales, Profit and Year vs last, and try Week, Month and Year.',
    ],
  },
  {
    release: '0.1.186',
    changes: [
      'Waste and spoilage is redone like Count stock. Batches that are expired or about to be are listed first under Toss soon (tap one, it comes ready to throw out). Below that, products are folded with their sizes and show how much is on hand, with All, Made and Ingredients filters (finished jars are included now). Tap a size to pick the batch (soonest use-by first), tap reasons, set how many, and save.',
      'Recent waste shows the last throw-outs with Undo. Undo puts the amount back on the shelf in Odoo as a normal stock add (Odoo keeps both entries), and only once.',
    ],
    test: [
      'Make, Stock, Waste and spoilage: check an expired or soon-to-expire batch shows under Toss soon with how many days. Tap it, tap a reason, tap Take off the stock, and check in Odoo a scrap is done and the stock went down.',
      'Search a jam, open its sizes, tap one size, pick the second batch, set 1, save. Check the right batch came down in Odoo.',
      'In Recent waste tap Undo on that entry. Check the stock is back in Odoo and the line says Put back. It cannot be undone twice.',
    ],
  },
  {
    release: '0.1.185',
    changes: ['Go to register now opens the register at its own address (/pos/ui/1), the one the installed Johnsons Home Pantry app covers, so it opens in that app instead of Chrome.'],
    test: ['Market: tap Go to register. The Johnsons Home Pantry app opens, not a Chrome tab.'],
  },
  {
    release: '0.1.184',
    changes: ['Go to register now asks Android for an installed app only (never the browser) before falling back, so the Johnsons Home Pantry app is picked even when Chrome would also take the link.'],
    test: ['Market: tap Go to register. The Johnsons Home Pantry app opens, not Chrome.'],
  },
  {
    release: '0.1.183',
    changes: ['Count stock: sizes are folded under their product with the amount on hand, and the letter badge and [code] are gone. A product with nothing on the shelves is no longer a dead end: "Add stock I found" asks for the place, batch number, use-by date and how many, and adds it in Odoo. The "Stock in the bottom bar" wording now says Make, then Stock.'],
    test: ['Make, Stock, Count stock: search jam. Tap Classic Strawberry Jam and see its sizes with amounts. Tap a size with none, tap Add stock I found, pick the place, type a new batch number, a use-by date and 3, Save count. In Odoo, Inventory, Physical Inventory (or the product on-hand) shows 3 in that batch.'],
  },
  {
    release: '0.1.182',
    changes: ['Market, Go to register now opens the Johnsons Home Pantry app on the tablet (if it is installed) instead of a web page. Needs the new app file (0.1.3); if the app is not installed it opens the browser as before.'],
    test: ['Market: tap Go to register. The Johnsons Home Pantry app opens in its own window, not Chrome. If Chrome opens instead, see the tablet step in the thread.'],
  },
  {
    release: '0.1.181',
    changes: ['Roles now give real Odoo access. Saving roles in People (or adding an employee with a sign-in) also adds or removes the matching groups on their Odoo user: Owner = administrator, Production = Manufacturing, Inventory = Inventory, Sales = Sales and Point of Sale, Shipping = Inventory and Sales. It asks first and says what it will change. You cannot take administrator from yourself or the last administrator.'],
    test: ['More, Management, People: open a test person with a sign-in, turn on Production, Save. Say yes. In Odoo, Settings, Users, that user now has Manufacturing user. Turn it off and save: it is gone.'],
  },
  {
    release: '0.1.180',
    changes: ['Settings now has a "Check for an update" button for everyone (it was only in Developer). If an update downloads, a Restart now button shows.'],
    test: ['Settings, App: tap Check for an update. It says this is the newest update, or downloads one and offers Restart now.'],
  },
  {
    release: '0.1.179',
    changes: ['Roles: when the phone cannot reach Odoo while reading your roles, it now says so (in Settings) and keeps the roles it already had, instead of showing "None yet".'],
    test: ['Settings, Read my roles again with signal: your roles show. With the phone offline-ish (weak signal test on the Developer screen), it shows a message instead of None yet.'],
  },
  {
    release: '0.1.178',
    changes: ['More, Management, People: new Add employee button. It makes the Employee in Odoo (name, job title, work email and phones), an optional sign-in, and their roles. People with no sign-in can get one added, and Odoo can email an invite.'],
    test: ['More, Management, People, Add employee: add a test person with a sign-in email and a role. They show in the list and in Odoo Employees. Open a person with no sign-in, add one, and tap the invite button.'],
  },
  {
    release: '0.1.176',
    changes: ['New in Management, Odoo setup: "Cost of a batch". It lists categories not on Average cost and switches them with one button (it asks first), so a batch gets its cost from the ingredients by itself.'],
    test: ['More, Management, Odoo setup: find Cost of a batch. Tap Switch these to Average cost, say yes. It then says every category is on Average cost.'],
  },
  {
    release: '0.1.175',
    changes: ['Invoices made from an order are posted right away, so drafts do not pile up. You can still reset or cancel one in Odoo.'],
    test: ['Sell, open a confirmed order, Make invoice: the invoice shows as posted (not Draft) in Odoo.'],
  },
  {
    release: '0.1.174',
    changes: [
      'Staff with a role (Baker, Seller, and so on) now see their role and their tabs. Before, only the owner got past "No role yet".',
      'Finishing a batch now takes the ingredients off the shelf and puts their cost on the batch. Before, Odoo 19 cancelled any ingredient you did not change, so stock never went down.',
      'Customers and suppliers also hide the delivery and invoice addresses that sit under your company and the people who sign in.',
    ],
    test: ['Sign in as someone who is not an Odoo administrator but has a role tag on their Employee: the role and tabs show, not "No role yet".', 'More, Customers and suppliers: "Johnson\'s Home Pantry" is not listed twice.', 'Make a batch and finish it without changing any amounts: the ingredient stock on the shelf goes down by the recipe amount.'],
  },
  {
    release: '0.1.173',
    changes: ['The Buy tab now has Check in a delivery and Purchase orders under Plan, so Email order and Send something back are one tap away.'],
    test: ['Buy: tap Check in a delivery, then Back, then Purchase orders. Both open and Back returns to the Buy tab.'],
  },
  {
    release: '0.1.172',
    changes: [
      'Customers and suppliers no longer list your own company, the people who sign in, or the old "Food app settings" contact. (You can archive "Food app settings" in Odoo Contacts.)',
      'Products no longer list Odoo\'s discount items ($ 10 on Discount, 10% on your order). They still show under Archived if you need them.',
      'Reports show the money sign ($) on sold, cost and stock numbers.',
      'Set levels lists ingredients only, with the name first and the code in small grey text.',
      'Batch screen: no more "Odoo:" words. The product name is the title and the amount to make sits below it.',
      'Settings: a long login wraps instead of being cut off.',
      'Today: "Orders to pack" shows once, and "All clear" only shows when nothing is waiting.',
      'Website orders: a clearer message when nothing is waiting to pack.',
      'Make and Sell show the last saved numbers at once, then update from Odoo.',
      'The round + button no longer sits on top of the last row (more room at the bottom of every page).',
    ],
    test: [
      'More, Customers and suppliers: no company, no "Food app settings", no yourself.',
      'Management, Products: no discount items at the top.',
      'Reports: numbers have a $.',
      'Buy, Running low, Set levels for a product: ingredient names without [code].',
      'Open a batch: title is the product, no "Odoo:" words.',
      'Scroll to the bottom of Make and Sell: the + button does not cover the last row.',
      'Open Make and Sell: counts show right away, not dashes.',
    ],
  },
  {
    release: '0.1.171',
    changes: ['Found by testing against the test Odoo: Stock counts and "Compute cost from recipe" no longer show a false "not an Odoo server" error (Odoo saved them, but answered with nothing). "Email it from Odoo" on a quote works again with Odoo 19. "Turn on batch numbers" in the management switches uses the right Odoo setting.'],
    test: ['Count stock for one product and save: no error, and the count shows in Odoo.', 'On a product with a recipe, tap Compute cost from recipe: no error, and the cost changes in Odoo.', 'Sell: open a quote for a customer with an email, tap Email it from Odoo: it says Odoo sent the email.', 'More, Odoo switches: batch numbers switch works (it is already on in the test Odoo, so just check it still reads On).'],
  },
  {
    release: '0.1.170',
    changes: ['Tapping a new-order alert opens that order on Website orders (it needs the order name in the alert, see the Odoo rule steps). If the order is not waiting to be packed, you land on the Website orders list instead.'],
    test: ['Set up the Odoo rule with the order name in the alert, then confirm a website test order: the alert shows, and tapping it opens that order. Try with the app closed, in the background, and signed out.'],
  },
  {
    release: '0.1.169',
    changes: ['A product now has "More pictures" on its Overview tab: add extra pictures (camera or gallery) that show on the online shop beside the main picture, and tap one to remove it. New pictures wait on the phone and go to Odoo when there is signal. The card only shows when this Odoo has product pictures (the website shop).'],
    test: ['On the test database: Products, open a product, Overview. Under the photo there is a More pictures card. Tap Add another picture and choose one: a small picture shows.', 'In Odoo, the product’s Extra Media (Sales tab, or the Website tab) lists it.', 'Turn on airplane mode and add another: it says it is saved on the phone. Turn signal back on and it appears.', 'Tap a small picture, choose Remove: it disappears here and in Odoo.'],
  },
  {
    release: '0.1.168',
    changes: ['On a purchase order there is now "Email the order to the vendor": Odoo sends the order with its own email, and the order shows as sent. It says plainly if the vendor has no email address. The purchase order form also has Payment terms now (for example Net 30), like Odoo’s Other Info tab.'],
    test: ['On the test database: Purchase orders, open a draft order for a vendor that has an email on their contact. Tap Email the order to the vendor, then Send. In Odoo the order should say Quotation Sent and the email shows in its chatter.', 'Try it for a vendor with no email: it says to add one on their contact.', 'Open an order, then its details: Payment terms is there. Pick Net 30 and save: Odoo’s order shows the same Payment Terms.'],
  },
  {
    release: '0.1.167',
    changes: ['Partly arrived orders: the order page now says part has arrived and the rest is still expected. When you check in less than was ordered, a "Don’t wait for the rest" switch tells Odoo not to keep the rest waiting. New "Return goods to the supplier" on a received order (owner and Inventory): pick how many to send back; Odoo makes the return and takes it out of stock. The supplier’s credit note is still made in Odoo.'],
    test: ['On the test database: make and confirm a purchase order with two ingredients. Check in the delivery with less than ordered for one ingredient. The order page should say part has arrived, and a new delivery for the rest should be waiting.', 'Make another order and check it in short, with Don’t wait for the rest on: no new delivery for the rest appears in Odoo.', 'On a received order tap Return goods to the supplier, type 1 for one line, tap Send back and confirm. In Odoo, Inventory, Deliveries shows a return, done, and the stock on hand dropped by 1.'],
  },
  {
    release: '0.1.166',
    changes: ['A finished batch now has an "Undo this batch" button (owner and Production), for a batch logged by mistake. It uses Odoo’s own Unbuild: the finished product comes out of stock and the ingredients go back in. It asks first, needs signal, and says plainly if the product is already sold or used.'],
    test: ['On the test database: finish a small batch (or use an old test one). Open it: under the batch number there is a "Made by mistake?" card.', 'Tap Undo this batch, then Keep it: nothing changes. Tap again and choose Undo batch: it says done, and in Odoo, Manufacturing, Unbuild Orders shows one for that batch, with the stock back where it was.', 'Open the same batch again: it says it was undone, with no button. Sign in as someone without the Production or Owner role: no undo card.'],
  },
  {
    release: '0.1.165',
    changes: ['Owner only: Management, Odoo setup now has an "Odoo settings" card that can turn on Batch numbers, Use-by dates, Oldest use-by first (the removal rule), Recipe steps (Work Orders) and Storage places in Odoo. Each button says what it will change and asks you to confirm first.'],
    test: ['On the test database as the owner: More, Management, Odoo setup. The Odoo settings card lists five settings, each On or Off.', 'Tap Turn on for one that is Off (Recipe steps is a safe one). It shows what it will change; tap Cancel: nothing changes. Tap it again and choose Turn on: it says it is on, and Odoo Manufacturing, Settings, Work Orders is now ticked.', 'Oldest use-by first says to turn on Use-by dates first until Use-by dates is on.', 'Sign in as a helper who is not an Odoo admin: Management and these buttons are not shown.'],
  },
  {
    release: '0.1.164',
    changes: ['The app now talks to Odoo 19 the newer way (/json/2) when it can, because the old way (/jsonrpc) is going away in Odoo 20. It signs in with an API key alone. If your Odoo or your sign-in (for example a password) can’t use the new way, the app quietly keeps using the old way, so nothing stops working. The Developer screen shows which way is in use and has a switch to force the old way.'],
    test: ['Sign out and sign in on the test database with an API key (Odoo: your picture, My Preferences, Account Security, New API Key). It should sign in as before.', 'More, Developer, Testing switches: it says "Now using: new way (/json/2)". Use the app for a minute (open Products, a recipe, Orders): everything loads and saves as before.', 'Turn on "Use the old connection" and open a few screens: they still work, and a TEST MODE label shows. Turn it off again.', 'Sign in with your password instead of a key: it still works and the Developer screen says "old way".'],
  },
  {
    release: '0.1.163',
    changes: ['Editing a product, ingredient, recipe or contact now notices if someone else changed it in Odoo after you opened it. Instead of silently overwriting their change you get a message. On the product and contact forms there is a "Save mine anyway" button; a change waiting to send shows the same choice on the Waiting screen.'],
    test: ['On the test database: open a contact in the app and change the phone number but do not save. In Odoo, change that contact’s notes and save. Back in the app tap Save: it should say someone changed it, with a Save mine anyway button.', 'Turn on airplane mode, edit a product and save (it waits). In Odoo change that product. Turn signal back on, More, Waiting to send: it says it was changed in Odoo, with Send mine anyway and Remove.', 'Edit something nobody else touched: it saves as before.'],
  },
  {
    release: '0.1.162',
    changes: ['If Odoo stops accepting your key (revoked or expired) while you are saving, the change is now kept and sent after you sign in again, instead of being lost. The sign-in screen says how many changes are waiting. Changes made by another person on the phone are held, with a button to send them as you. Plain http:// addresses are refused (except on a home network).'],
    test: ['On the test database: in Odoo, Preferences, Account Security, delete your API key. In the app, save something (for example a note on a product). You should land on Sign in with a message that your key stopped working and your change is kept.', 'Make a new API key in Odoo and sign in. More, Waiting to send: the change goes through and shows in Odoo.', 'Sign-in: type an address starting with http:// (not on your home network). It should say to use https://.'],
  },
  {
    release: '0.1.161',
    changes: ['A new or copied product now shows in Products to sell right away. Adding a value in Sizes and types no longer fails with "same default code": each size gets its own code (like GRP-01-REG).'],
    test: ['Add or duplicate a product, go back to Sell, Products to sell: it is there without Refresh. On Garlic Ranch Pretzel, Sizes and types, add regular to Spicy: it saves, and each size has its own code.'],
  },
  {
    release: '0.1.160',
    changes: ['Products to sell now hides categories with no products, and the empty card and extra Back button are gone. Add category moved to Management, Product categories.'],
    test: ['Sell, Products to sell: only categories with products show. Management, Product categories: add one, then it shows in the list.'],
  },
  {
    release: '0.1.159',
    changes: ['Owner only: a "Compute cost from recipe" button next to Cost on a product. It asks Odoo to set the cost from the recipe (same as Odoo’s Compute Price from BoM button).'],
    test: ['Products, open a product that has a recipe, Overview, Owner only: tap Compute cost from recipe. Cost should match what Odoo shows after its own button.'],
  },
  {
    release: '0.1.158',
    changes: ['Products to sell now lists every product (it stopped at the first 100 by name, so Cookies showed 9 instead of about 20).'],
    test: ['Sell, Products to sell: the Cookies count and list match Odoo Products filtered to Cookies, including copies made with Duplicate.'],
  },
  {
    release: '0.1.156',
    changes: ['A new product with no Internal reference now gets a short one made from its name (like PBC-01), the next free number, archived products counted. A new recipe with no Reference gets a readable one (like PBC-2026-12-06-k4) instead of food-app-….'],
    test: ['Products, New product: leave Internal reference blank and save. It should save with a code like PBC-01.', 'Make a new recipe and look at its Reference in Odoo.'],
  },
  {
    release: '0.1.155',
    changes: ['A product with only one variant (no sizes) now shows one plain Recipe on its Recipes tab, and finds a recipe Odoo has for the product. Add recipe makes it for that product. Units with the same name in Odoo now say what they hold.'],
    test: ['Recipe edit, Unit picker: if Odoo has two units with the same name, each now says what it holds. Merge or archive the extra one in Odoo, Inventory, Configuration, Units of Measure.', 'Products, Peanut Butter Cookies, Recipes tab: the recipe from Odoo shows. On a product with no recipe, Add recipe starts one.'],
  },
  {
    release: '0.1.154',
    changes: ['If Odoo refuses a new product because the Internal reference or Barcode is already used, the message now names the product that has it (and says if it is archived).'],
    test: ['Products, New product: type an Internal reference that another product already has and save. It should name that product.'],
  },
  {
    release: '0.1.153',
    changes: ['Push alerts, step 2. After you sign in, the phone signs up for alerts when your Odoo has the FS Crew add-on with push. Settings, Alerts has a switch to turn them off on this phone, and signing out takes the phone off the list. Developer, Push alerts also has a button that shows a test on this phone only, for people who are not Odoo administrators. The build now reads the Firebase file from the GOOGLE_SERVICES_JSON secret saved as base64.'],
    test: ['Sign in: Settings shows an Alerts switch (only with the add-on push on). Turn it off and on. Sign out and sign in as someone else. Developer, Show a test on this phone only shows an alert.'],
  },
  {
    release: '0.1.152',
    changes: ['New: push alerts, step 1. Developer has a Push alerts card with a Send test alert button. The FS Crew add-on in Odoo sends the alert. This needs a new APK (not just an update), a Firebase file in the build and the Firebase key saved in Odoo. New-order alerts come next.'],
    test: ['Install the new APK, sign in as an Odoo administrator. Developer, Push alerts, Send test alert: allow notifications, and a test alert shows on the phone.'],
  },
  {
    release: '0.1.151',
    changes: ['The app no longer asks the add-on who is an Owner. An Odoo administrator is an Owner, and the other roles come from Employee tags, as before. Nothing changes for you.'],
    test: ['Sign in as you (an Odoo admin): the Owner screens and Management show. Sign in as a helper: they do not. Developer, Add-on says Roles: From Employee tags.'],
  },
  {
    release: '0.1.150',
    changes: ['Developer is updated for the slimmer add-on: the Add-on card now says whether helpers can read settings and where Owner comes from, and this list covers what to test from 0.1.147 to 0.1.150. Recipe history (0.1.149) is also in this list. On a recipe, tap the three dots, then Recipe history, to see what was said and changed on it, newest first: your new version notes and why, and, if you install the free Odoo module Recipe change log (mrp_bom_tracking), each change to the ingredients and amounts. The Developer connection check lists that module as optional.'],
    test: [
      'Open a recipe, three dots, Recipe history: the Why notes from new versions show. Install mrp_bom_tracking on the test Odoo, change an amount in the app, then check the change shows in the history.',
      'Update the FS Crew add-on in Odoo to 1.1.0 or newer (Settings, FS Crew). Sign in as a helper: the cottage rules checklist shows, and Pay on delivery lists the payment accounts the owner chose. Developer, Add-on says Helpers can read settings: Yes.',
      'Someone with the Owner role in Odoo is still an Owner in the app; the other roles still follow their Employee tags.',
      'Buy ingredients with a bill, pay on delivery, count stock, move stock and add a photo: all still work.',
      'Developer, Connection check lists Recipe change log as optional (Found once mrp_bom_tracking is installed).',
    ],
  },
  {
    release: '0.1.149',
    changes: ['New: Recipe history. On a recipe, tap the three dots, then Recipe history, to see what was said and changed on it, newest first: your new version notes and why, and, if you install the free Odoo module Recipe change log (mrp_bom_tracking), each change to the ingredients and amounts. The Developer connection check lists that module as optional.'],
    test: ['Open a recipe, three dots, Recipe history: the Why notes from new versions show. Install mrp_bom_tracking on the test Odoo, change an amount in the app, then check the change shows in the history.'],
  },
  {
    release: '0.1.148',
    changes: ['Tidy-up, nothing you will see change: the app no longer tries the add-on one-tap actions (receive and bill, pay on delivery, count, move, photo) or its role list, since the slimmer add-on does not have them. Roles come from Employee tags, and the add-on can only say who is an Owner.'],
    test: ['Buy ingredients with a bill, pay on delivery, count stock, move stock and add a photo: all still work. Check someone with the Owner role in Odoo is still an Owner in the app.'],
  },
  {
    release: '0.1.147',
    changes: ['Helpers can now see the saved settings (payment accounts, cottage rules, nutrition text) when your Odoo has the FS Crew add-on 1.1.0 or newer. Before, only Odoo admins could read them. Without the add-on nothing changes. The old Copy settings to the add-on button is gone.'],
    test: ['Update the FS Crew add-on in Odoo (Settings, FS Crew). Sign in as a helper: the cottage rules checklist shows and Pay on delivery lists the payment accounts the owner chose.'],
  },
  {
    release: '0.1.146',
    changes: ['The slimmer FS Crew add-on no longer has the food calls, so the app stops using them: batch ticks, delivered, feedback, recipe reasons, event notes, kitchen logs and the checklist list use Odoo notes and Surveys again. Settings, roles and the one-tap actions stay ready for when the add-on offers them again.'],
    test: ['Tick a batch step, mark an order Delivered after Packed, save a kitchen check and a recipe new version: all still work and show.'],
  },
  {
    release: '0.1.145',
    changes: ['With the FS Crew add-on on your Odoo, Developer, Connection check reads which Odoo apps and settings are on from one call to the add-on, so it works for helpers too, not only Odoo admins. Without the add-on it works as before.'],
    test: ['Sign in as a helper with the add-on: Developer, Connection check lists what is installed. Without the add-on it still works for the owner.'],
  },
  {
    release: '0.1.144',
    changes: ['With the FS Crew add-on on your Odoo, the Today counts for batches to make and invoices not paid come from one call to the add-on. The numbers are the same. Traceability, the shopping list and the sold list keep using the app’s own reads for now, because the add-on’s versions do not show the same things yet.'],
    test: ['The Today card and the red dots show the same batch and unpaid-invoice counts with and without the add-on.'],
  },
  {
    release: '0.1.143',
    changes: ['With the FS Crew add-on on your Odoo, these jobs are done by Odoo in one step instead of several steps from the phone: receive and bill bought ingredients, invoice and take payment at delivery, apply a stock count, move stock between places, and save a product, batch or lot photo. A resend never does it twice. Without the add-on nothing changes.'],
    test: ['With the add-on: buy ingredients with a bill and pay: one bill, paid, stock received. Deliver an order and choose Cash: one invoice, paid. Count a line: stock matches. Move stock to Market. Add a product photo. Turn Pretend offline on, do one, turn it off: it goes through once. Without the add-on all of these work as before.'],
  },
  {
    release: '0.1.142',
    changes: ['With the FS Crew add-on on your Odoo, people’s roles are read from the add-on’s real Odoo groups instead of Employee tags, and Management, People saves roles there. Until someone is given a role in the add-on, the Employee tags still decide. Costs stay visible as before. Without the add-on nothing changes.'],
    test: ['With the add-on: give a helper a role in Management, People, Save. Sign in as them: they see that role’s screens. Developer, Connection check says roles are read from the add-on once any role is given there. Without the add-on roles still come from Employee tags.'],
  },
  {
    release: '0.1.141',
    changes: ['With the FS Crew add-on on your Odoo, Kitchen checks, the Tasting log and Shelf-life checks are saved as real Odoo records instead of Survey answers. The forms look the same, and there is no survey to set up. The batch checklist steps come from the add-on’s list when it has one. Recipe tests stay in the Test batches survey for now. Old survey entries stay in Odoo but are not shown in the new list. Without the add-on nothing changes.'],
    test: ['With the add-on: Safety, Kitchen checks: save an entry and see it in the list; it shows in Odoo under FS Crew, not in Surveys. Same for Tasting log and Shelf-life check. Open a batch: the checklist steps come from the add-on list if you made one. Without the add-on these still use Surveys.'],
  },
  {
    release: '0.1.140',
    changes: ['With the FS Crew add-on on your Odoo, batch checklist ticks, Delivered and Picked up, order feedback, the reason for a new recipe version, and market day and event lists are saved as real Odoo records (who and when included) instead of notes. Older notes still show. Delivered now only works on a packed order. Without the add-on nothing changes.'],
    test: ['With the add-on: tick a step on a batch, mark a packed order Delivered, rate an order, save a new recipe version with a reason, and save a market day list. Each shows as done, and in Odoo it is a record, not a note. An order still to pack cannot be marked Delivered. Without the add-on all of these save notes as before.'],
  },
  {
    release: '0.1.139',
    changes: ['With the FS Crew add-on on your Odoo, the app keeps its saved settings there, so helpers can save them too, not only Odoo admins. Management, Odoo setup, Settings in the add-on: shows a count, then one tap copies your saved settings across. Old copies stay. Without the add-on nothing changes.'],
    test: ['With the add-on: Management, Odoo setup, Settings in the add-on shows how many it will copy. Tap Copy settings. Then sign in as a helper and change Payment accounts or a product’s nutrition notes: it saves. Without the add-on that card is not there and settings work as before.'],
  },
  {
    release: '0.1.138',
    changes: ['The app now checks, after sign-in, whether the optional FS Crew add-on is on your Odoo and what it can do. Nothing looks different yet. Developer, Add-on shows what it found.'],
    test: ['Developer, Add-on: with the add-on installed it shows the version and its features; without it, it says Not installed. Everything else works as before either way.'],
  },
  {
    release: '0.1.137',
    changes: ['When a new app file (APK) is out, a bar shows "New app version" with a Download button. It downloads the APK from the repo\'s Latest APK release; open it and tap Install. Works as an update, so phones on an older APK get it too.'],
    test: ['On a phone with an older APK: open the app. The bar "New app version" shows. Tap Download, open the file, tap Install. After installing, the bar is gone.'],
  },
  {
    release: '0.1.136',
    changes: ['Every photo button now asks: Choose from gallery or Take photo. Needs the new app file (APK), not just an update.'],
    test: ['Product, Add photo: pick a picture from the gallery, and try Take photo. Also try the receipt photo and a batch photo.'],
  },
  {
    release: '0.1.135',
    changes: ['Clean up test data (Developer, owner only) stays, but the Odoo addon it uses is no longer in the app’s code: it is kept on the test server only. Without the addon, the box says it is not installed.'],
    test: ['On the test server (addon installed): Developer, Clean up test data, Check Odoo: counts show. On an Odoo without the addon: it says the addon is not installed.'],
  },
  {
    release: '0.1.134',
    changes: ['Developer, Clean up test data (owner only): delete test sales, Point of Sale, purchases, invoices and payments, and batches and stock in Odoo, one area at a time or all. Needs the new Odoo addon food_test_reset (folder odoo-addon/food_test_reset). Products, units, attributes, recipes, contacts and settings are kept. Counts show first; you turn on cleanup mode by typing the database name, then confirm.'],
    test: ['Back up Odoo, then try this on a COPY of the database first. Install the addon (Apps, Update Apps List, Install). Developer, Clean up test data, Check Odoo: counts show. Type the database name, Turn on cleanup mode, pick one small area (for example Purchases), Delete. Check in Odoo that only that area is gone. Then run the rest.'],
  },
  {
    release: '0.1.133',
    changes: ['Management, Selling: new Payment accounts page. Pick which of Odoo’s cash and bank accounts show when a customer pays at delivery or pickup. A name Odoo has twice (like Cash Bakery) is flagged.'],
    test: ['Management, Payment accounts: turn one off. Open a delivered stop on the Delivery board: that account is gone from the pay buttons. Turn it back on and it returns. Only the owner sees this page.'],
  },
  {
    release: '0.1.132',
    changes: ['Management, Selling: new Point of Sale and Sales pages, the same as Website. Point of Sale switches products on or off the register. Sales switches whether a product can be sold at all, and lists every finished product so ones switched off stay visible. Each tap saves to Odoo.'],
    test: ['Management, Point of Sale: flip a product off, check it is gone from the register in Odoo, flip it back. Management, Sales: flip a product to Off, check it stays in the list and Odoo shows Can be Sold unticked. Search and the filter should work on both.'],
  },
  {
    release: '0.1.131',
    changes: ['Product and ingredient edit, Main tab: new Unit of measure and Purchase unit pickers, from Odoo’s Units list. Odoo won’t switch to a different kind of unit once there is stock.'],
    test: ['Open an ingredient, Edit, Main tab. Change Unit of measure to another weight unit (for example oz to lb), Save, and check it in Odoo. Try a different kind of unit on one with stock: Odoo may refuse, and the app should say so.'],
  },
  {
    release: '0.1.130',
    changes: ['Management, Website: every product you sell, by category, each with a switch for the online shop. Search, and show only On or Off the website. Each tap saves to Odoo.'],
    test: ['Management, Website: flip a product off, then check it is gone from the shop in Odoo. Flip it back on. Try Search and the On / Off filter. With no signal, a flip waits and goes to Odoo later.'],
  },
  {
    release: '0.1.129',
    changes: ['Copy to sizes: the automatic jar only picks real jars (bought, not for sale, not made by a recipe), so a product like Bruschetta in a Jar is never picked by mistake.'],
    test: ['Copy main recipe to sizes: 4 oz, Quilted shows Mason Jar (Quilted, 4 oz), not a product you make.'],
  },
  {
    release: '0.1.128',
    changes: ['Copy to sizes: each size now picks the jar that matches it (for example 4 oz, Quilted gets Mason Jar (Quilted, 4 oz)) and shows it on the size card. Tap the Jar row to change it or pick No jar. If the main recipe has no jar line, the copy adds one, one per jar made.'],
    test: ['Copy main recipe to sizes: each ticked size shows a Jar row with the matching Mason Jar. Change one, tap Create, and open the new recipe: it has that jar, one per jar made.'],
  },
  {
    release: '0.1.127',
    changes: ['Product, Recipes tab: the Sizes list no longer shows a row for the plain product name. That is the Main recipe. Only the real sizes are listed, here and on the Copy to sizes page.'],
    test: ['Open a product with sizes, Recipes tab: Sizes lists only the sizes, with no row named after the product.'],
  },
  {
    release: '0.1.126',
    changes: ['Copy main recipe to sizes: jar and lid lines are no longer scaled like ingredients. They become one per jar made, and each size can pick its own jar or lid (tap the jar or lid row under the size).'],
    test: ['Copy to sizes on a product whose recipe has a Jar and a Lid: under each ticked size tap the Jar row and pick that size’s jar. Create: the new recipe has that jar, one per jar made, and the other ingredients scaled.'],
  },
  {
    release: '0.1.125',
    changes: ['Product, Recipes tab: one Main recipe card and a Sizes list (Uses main recipe, Own recipe, No recipe yet) instead of an Add recipe row per size. New button Copy main recipe to sizes: tick sizes, set how many it makes and the scale, and it creates a recipe per size in Odoo. Everything else is copied as is. Tap a size that uses the main recipe to copy for just that size.'],
    test: ['Open a product with sizes, Recipes tab: see Main recipe and Sizes.', 'Tap Copy main recipe to sizes, tick two sizes, set Scale to 2 on one, tap Create: each size now shows Own recipe, and the amounts are doubled on the scaled one.', 'On a product with no main recipe, Add main recipe starts one.'],
  },
  {
    release: '0.1.124',
    changes: ['Management, Options: each option now has a Shop category (the group its filters sit under in the shop), picked from the categories Odoo already has, or make a new one. It only shows when Odoo has the shop app.'],
    test: ['Management, Options, open Can Size: pick a Shop category and Save in Odoo. Check it in Odoo on the attribute.', 'Make a new category from the same page and see it in the list.'],
  },
  {
    release: '0.1.123',
    changes: ['Sizes and types on a product is now chips: each option (Can Size, Jar type, any other) is a card of values with the price on the chip. Tap a value to use the default price or set this product’s own. + Add opens a list where you tick several values at once or make new ones; Add an option picks the kind, then ticks values and shows how many sizes Odoo will make. New in Management: Options, a page for every option in Odoo with its display type, when sizes are made, shop filter, and each value’s free-text switch, default extra price and order. Changing a default can move the products that still follow it, only when you tap the button.'],
    test: ['Open a product, Sizes and types: values show as chips, with +$ on the ones with a price. Tap one, switch to This product only, save a price: the chip shows an outline and a pencil.', 'Tap + Add on an option, tick two values, Add: both appear.', 'Add an option: pick a kind, tick values, check the size count, add it.', 'Management, Options: open Can Size, change a default price, Save in Odoo. Tap Update to move the products that follow it.', 'As a non-owner, check Options is not in Management.'],
  },
  {
    release: '0.1.122',
    changes: ['Sell, Products to sell: every row now has small tags (For sale or Not for sale, and POS). New tabs: All, For sale, POS, Turned off, Archived. On a product’s Edit tab, Can be sold and Sold in Point of Sale move it in and out, and the new In use switch archives it (nothing is deleted). Bring it back by switching In use on again from the Archived tab.'],
    test: ['Products to sell: rows show For sale or Not for sale, and POS where it applies. Try each tab.', 'Open a product, Edit, switch In use off, save: it leaves the list and shows under Archived (and is archived in Odoo).', 'Open it from Archived, switch In use on, save: it is back.', 'Switch Sold in Point of Sale on for a product: it shows the POS tag and appears under POS.'],
  },
  {
    release: '0.1.121',
    changes: ['Sell, Products to sell: a new Turned off tab lists finished products that are not for sale (Can be sold is off), so you can find one and turn it back on. They no longer disappear between Sold and Archived.'],
    test: ['Open a product from Products to sell and turn Can be sold off. It leaves Sold and shows under Turned off.', 'Open it from Turned off, turn Can be sold back on: it is back under Sold, in its category.'],
  },
  {
    release: '0.1.120',
    changes: ['Product page: a small photo sits beside the price and stock, with an Add photo or Change photo button. It takes a picture with the camera and saves it as the product’s own picture in Odoo, so it also shows in the shop and Point of Sale. With no signal the photo waits on the phone.'],
    test: ['Open a product from Sell, Products to sell. Tap Add photo, take a picture: the thumbnail shows it.', 'Check the product in Odoo: its picture is the new photo, and the website shop shows it.', 'With no signal: take a photo. It says it is waiting, and it appears in Odoo once the phone is back online.'],
  },
  {
    release: '0.1.119',
    changes: ['Sell, Products to sell: products are grouped by category. Each category is a closed bar with a count; tap to open it. New Add category button makes a category in Odoo (it waits in the queue with no signal). Pick it on a product to move the product there.'],
    test: ['Sell, Products to sell: categories show as bars with counts. Tap one to open and close it.', 'Add category, type a name, save: the new bar shows, and Odoo has the category under Inventory, Product Categories.', 'Open a product, change its Product category to the new one, save: it shows in that bar.'],
  },
  {
    release: '0.1.118',
    changes: ['Sell tab: new Products to sell row. It lists the finished products you sell (search, Sold or Archived), opens the full product page to change one, and Add product makes a new one that can be sold. Management, Products still shows everything, ingredients too.'],
    test: ['Sell tab, Products to sell: jams and cookies show, plain ingredients do not. Open one, change the price, save, and check it in Odoo.', 'Add product: the new product is marked Can be sold and shows in the list.', 'Management, Products, All: ingredients and finished products both show.'],
  },
  {
    release: '0.1.117',
    changes: ['Shopping list, Make draft orders: only the items you ticked go in (all of them if none are ticked), each in its own unit, and an Open my orders button shows the drafts.'],
    test: ['Plan a short batch, Shopping list, tick two items, Make draft orders per supplier, then Open my orders. The draft has just those lines, in grams or ounces as shown.'],
  },
  {
    release: '0.1.116',
    changes: ['Management, Units: Add standard units. It first lists the common kitchen units Odoo is missing (mg, tsp, tbsp, fl oz, cup, pt, qt, Dozen and so on, each with its amount), then adds them when you tap. Units Odoo already has are not touched, and the amounts chain exactly (1 gal = 4 qt, 1 qt = 2 pt, 1 cup = 8 fl oz).'],
    test: ['Management, Units, Add standard units: check the list, then tap Add. Check Units in Odoo: tsp, tbsp, cup and the rest are there and lb, oz, g are unchanged.', 'Open the screen again: it says Nothing missing.'],
  },
  {
    release: '0.1.115',
    changes: ['Market day pages (Check out, Check out and check in, Day totals) now start with an event check. If an Odoo event covers the day, its name shows and your lists save on it. If not, a card offers Make event and continue, with the name Market day and the date filled in. The event is made in Odoo and covers the whole day; rename it later in Make, Events.'],
    test: ['Market, Day totals with no event for today: the No event card shows. Tap Make event and continue: the green event name shows, and Odoo has the new event.', 'Open Check out the same day: it shows the same event. Save a sheet, then check the event’s notes in Odoo.', 'With no signal and no saved event: the page says entries will wait.'],
  },
  {
    release: '0.1.114',
    changes: ['Recipe tests are now kept in Odoo Surveys, in a survey called Test batches (made the first time you save a test; needs the Surveys app). Unit helper matches are saved as a note on the ingredient. The delivery board no longer has a saved stop order (no up/down, no Sort by zip): stops show in zip order, with Open in Maps. Management, Odoo setup, Move settings to Odoo now copies each old line straight to its new home: unit matches to the ingredient, tests to Surveys, market day and event lists to the event. A market day with no event stays behind until you make the event. Nothing saves to system settings any more.'],
    test: ['Management, Odoo setup, Move settings to Odoo: tap it and read the message. Then in Odoo: Surveys has Test batches with an answer per test, and an ingredient’s chatter has a food-app-note:unit note.', 'Make, Recipe tests: add a test, Save, change its scores and Save again: the list shows one test with the newest scores.', 'Stock, Unit helper: save a match and see it on the ingredient’s row.', 'Delivery board: the stops are in zip order and there are no up/down arrows.', 'When it says Done, delete the Food app settings contact.'],
  },
  {
    release: '0.1.113',
    changes: ['Market day lines (what you take, drawer and day totals) and event bring lists and results are now saved as notes on the Odoo event, so any staff who can open the event can save them. Make an event for the market day first; the app says so if there is none. Lines saved before are still read.'],
    test: ['Make, Events: make an event for today, then in Market day save a Check out. Open the event in Odoo: its chatter has a note food-app-note:market.', 'Open the event in the app, Bring list and results, Save, then reopen: the text is still there.', 'With no event for the day, Save says to make one first.'],
  },
  {
    release: '0.1.112',
    changes: ['Saved details (unit matches, market days, test batches, events, routes) now go to Odoo’s own system settings instead of the Food app settings contact. Only Odoo admins can save these. Management, Odoo setup has a Move settings to Odoo button that copies the old lines across; after it says Done you can delete the contact. Use-by alerts now follow Odoo’s own Alert Date and expiration dates on each batch (set from the product’s Alert Time and Expiration Time in Odoo). The Alerts and shelf life page is gone.'],
    test: ['Management, Odoo setup, Move settings to Odoo: tap it, then check Settings, Technical, System Parameters in Odoo for food_app. lines. Delete the Food app settings contact after.', 'Stock, Unit helper: your saved matches are still there. Save a new one and check it in System Parameters.', 'Home: batches close to use-by match the batches whose Alert Date has come in Odoo.'],
  },
  {
    release: '0.1.111',
    changes: ['Removed what you don’t use: Tasks (and birthdays, thank-you reminders), seasons, closed days, the month goal and budgets. Home no longer shows Tasks, birthdays or season counts. Prices and seasons is now just Prices. Changes history on record pages stays.'],
    test: ['Home: no Tasks tile and no plus-button Task. Management, Prices: only Customer groups. Money: no Month goal or Budget. Open a contact: no birthday box. A product page still shows its Changes.'],
  },
  {
    release: '0.1.110',
    changes: ['Management, Units: a list of Odoo’s Units and Packagings (name, package type, what it contains, reference unit). Open one to change it, or add a new unit. This is Odoo’s own list, so a fixed match like 1 lb = 16 oz belongs here. Cups to pounds for one ingredient still goes in Stock, Unit helper.'],
    test: ['Management, Units: the list shows lb, oz and so on. Open one, change the name, Save, and check it in Odoo.', 'Add a unit (for example Case, contains 12 Units), Save, and check it in Odoo Units & Packagings.'],
  },
  {
    release: '0.1.109',
    changes: ['Stock, Unit helper now lists only ingredients (no finished jars), explains itself with an example (1 cup of sugar = 0.44 lb), and shows each ingredient’s saved match on its row.'],
    test: ['Stock, Unit helper: check only ingredients show, the top card is readable, and an ingredient you saved shows like 1 cup = 120 g. Others say Not set yet.'],
  },
  {
    release: '0.1.108',
    changes: ['Products: add or remove sizes and types right on the product page, like Odoo’s Attributes & Variants tab. On the Overview tab tap Add or remove sizes and types. Add a jar size or jar type value (pick one Odoo already has or type a new one), take one off, set each value’s extra price, add a whole new option like Jar size or Lid color, or remove an option. Odoo makes and archives the sizes itself.'],
    test: ['Management, Products, open Pepper Jelly, Overview, Add or remove sizes and types: add a new jar size, then check the product page shows the new size.', 'Tap a value, set an extra price, Save, and check the size price in Odoo.', 'Take a value off: its sizes are archived in Odoo, not deleted.'],
  },
  {
    release: '0.1.107',
    changes: ['Ingredients and sizes get a page of their own, like products. Ingredient page: Overview, Vendors (with the vendor’s own name, code and price dates), Stock, Buying (purchase history, Prices paid over time, and a Buy more button that makes a draft order) and Used in (recipes). Size page: Overview (jar size and type, barcode, reference, weight, volume), Stock, Batches, Recipe (with Add recipe), and History (stock history and changes). Edit at the top opens the full form. Products get a Purchase section (purchase taxes, bill what was, purchase description). Cost and prices paid show to the owner only.'],
    test: ['Stock, Ingredient list, open Apricot Halves: tap each tab. Tap Edit, then Done.', 'Vendors, Add a vendor: fill the vendor code and dates, Save, and check it in Odoo.', 'Tap Buy more: a draft purchase order to the first vendor is made in Odoo (not confirmed).', 'Open a product, tap a size: Overview, Stock, Batches, Recipe, History. On a size with no recipe tap Add recipe.', 'Sign in as a helper: no cost or prices paid anywhere on these pages.'],
  },
  {
    release: '0.1.106',
    changes: ['Product, variant, Batches and Changes pages now use the same white-card look as More and Management. The cream paper look and dashed borders are gone everywhere (recipe look removed), and the page background is a cooler neutral.'],
    test: ['Open a product that has a recipe (for example Pepper Jelly) and a recipe page: white cards, no cream, no dashed borders.', 'Open one of its sizes: the Variant, Batches and Changes tabs look the same.'],
  },
  {
    release: '0.1.105',
    changes: ['Jars in stock now shows every jar with stock, including jars that also go into a pack and products far down the A to Z list.', 'Start a batch counted in packs (like Pack of 6) now says how many single jars that adds to stock.', 'Each size (variant) has a Stock history tab: batches finished, sales, counts and adjustments, with date and amount.'],
    test: ['Make, Jars in stock: Pepper Jelly shows with its 8 oz count. Start a batch of Apricot Freezer Jam: a line under the amount says how many single jars it adds.'],
  },
  {
    release: '0.1.104',
    changes: [
      'Sell: the Done tab is now Not paid. It lists delivered and picked-up orders that are still unpaid, and an order leaves it once it is paid. A new Not paid button with a count sits with the other status buttons.',
      'Invoices: the filter buttons now read All, Paid, Owed, and All is what shows when you open the page.',
    ],
    test: [
      'Sell > Sold: deliver an order, open Not paid, tap Record payment and pick Cash. The order should drop off and the count go down.',
    ],
  },
  {
    release: '0.1.103',
    changes: [
      'Website orders, Pack: tap a line to take it from a different batch, or split it across batches. The suggested batch (oldest use-by first) stays the starting point. What you choose is written to the delivery in Odoo before it is packed.',
    ],
    test: [
      'Open a ready order with a batch-numbered product. Tap its line, move one jar to another batch with + and −, tap Use this. Check the line now lists both batches.',
      'Tap Pack. In Odoo, open the delivery and check the batches used match.',
      'Tap the line again and choose Back to the suggestion.',
    ],
  },
  {
    release: '0.1.102',
    changes: [
      'Batches: tap Select (or press and hold a batch) to pick several. Select all picks every batch on that tab. The bar at the bottom names the next step: Confirm, Start cooking or Finish. If Odoo refuses one (for example, not enough stock), it is named in a Result card and stays selected.',
      'Finishing several at once gives each batch today’s date and its batch name as the batch number, and a use-by from the product’s shelf life. It asks once more before it does.',
      'The red count on Make and Batches now refreshes a moment after you save, so it no longer shows batches you just finished.',
    ],
    test: [
      'Make > Batches > Planned: tap Select, Select all, then Confirm. Check the batches are Confirmed in Odoo.',
      'Press and hold one Cooking batch, add another, tap Finish, tap again. Check both are Finished with a batch number.',
      'Finish the last open batch and look at the red count on Make: it should clear within a few seconds.',
    ],
  },
  {
    release: '0.1.101',
    changes: [
      'Website orders, What to make: batches already planned in Odoo now count. Once planned, the item stops offering "Add to planned batches".',
      'Plan batches shows what is already planned in Odoo, not only the plan you are building.',
      'This week lists planned batches that have no day or a day outside this week.',
    ],
    test: [
      'Website orders > What to make: tap Add to planned batches, leave and come back. It should say already planned.',
      'Make > Plan batches: the planned batches show under Already planned in Odoo.',
      'Make > This week: the planned count on Make matches what you can see.',
    ],
  },
  {
    release: '0.1.100',
    changes: ['Product page: the Edit button at the top now switches to the full form (and back with Done); the extra Edit tab is gone. The Recipes tab lists every size that has no recipe, with Add recipe: it opens a copy of the first recipe for that size so only the amounts and jar change.'],
    test: ['Open a product with several sizes, tap Recipes: sizes with no recipe show Add recipe for ...', 'Tap one, change the amounts and jar, Save, and check the recipe is in Odoo.', 'Tap Edit at the top: the form shows and Done goes back.'],
  },
  {
    release: '0.1.99',
    changes: ['Management is rebuilt as a page of card rows: Products, People, Brand, Prices and seasons, Events and booths, Mileage, Alerts and shelf life, Odoo setup, Odoo connection. New Products list (search, All / Sold / Ingredients / Archived, Add product). Opening a product shows one page with tabs: Overview, Recipes, Stock, Batches and Edit (every field of the Odoo product form, with Discard and Save side by side). Cost shows to the owner only.'],
    test: ['More, Management: a page of rows. Tap each one and check Back returns to the list.', 'Management, Products: search a name, tap a filter, tap a product.', 'On the product page tap Overview, Recipes, Stock, Batches, Edit. Change a price on Edit, tap Save, and check it in Odoo.', 'Sign in as a helper and check Management and cost do not show.'],
  },
  {
    release: '0.1.98',
    changes: ['Recipe page now matches the approved layout: Cook a batch and Copy on top, one Recipe details card (tap Edit for all fields), every ingredient and by-product on one line with amount, unit list and a ⋮ menu. Add opens a panel from the bottom. Save stays at the bottom with a ⋯ menu.'],
    test: ['Open a recipe: details are one card; tap Edit to change Makes, Type, Reference.', 'Each ingredient is one line. Tap the unit for a list; tap ⋮ for Move up, Move down, Remove.', 'Tap + Add an ingredient: a panel slides up and the recipe stays behind it. Same for by-products.', 'Save is always at the bottom; ⋯ has Discard and Save as new version.'],
  },
  {
    release: '0.1.97',
    changes: ['Recipe page, second try: Makes, Unit, Type and Reference are now short rows. An opened ingredient shows amount, unit, ▲ ▼ and ✕ on one line.'],
    test: ['Recipes, open a recipe: Makes + unit, Type and Reference are one short row each.', 'Tap an ingredient: amount, unit, ▲ ▼ and ✕ are on one line.', 'Add an ingredient: its line opens and the amount box is waiting for a number.'],
  },
  {
    release: '0.1.96',
    changes: ['The recipe page is much shorter. Product, Makes, Unit, Reference and Type sit in one card. Each ingredient is one line; tap it to change the amount or unit, move it up or down, or remove it. Discard and Save are side by side.'],
    test: [
      'Recipes, open a recipe: the top is one card and each ingredient is one line.',
      'Tap an ingredient, change the amount, tap ▲ or ▼ to move it, then Save.',
      'Tap Remove on an ingredient and check it goes. Add an ingredient and check its line opens.',
    ],
  },
  {
    release: '0.1.95',
    changes: ['Faster loading. Home, the tab dots, What’s in stock and the Ingredient list now show what the phone saved last time right away, then update from Odoo behind it. Home counts are read all at once instead of one by one. Saved copies are wiped when you sign out or switch database.'],
    test: [
      'Open the app, go to Home, close the app and open it again: the counts and Also today show at once, then update.',
      'Buy, Ingredient list, and Make, What’s in stock: open them twice. The second time the list shows straight away.',
      'Sign out and sign in as someone else: nothing from the first person shows.',
    ],
  },
  {
    release: '0.1.94',
    changes: ['Copy a recipe to a new size now lists only that product’s own sizes, not every product.'],
    test: ['Recipes, open a recipe, Copy to a new size, tap New size. Only the other sizes of the same product show.'],
  },
  {
    release: '0.1.93',
    changes: ['Bought ingredients: tap an item to open its details right under it (how many, price, total, batch, unit, remove) instead of a different page. Tap it again to fold it.'],
    test: ['Buy, Bought ingredients: add an item and tap its row. The fields open under it. Change the price: the row total changes. Tap the row again: it folds. Remove takes it off the list.'],
  },
  {
    release: '0.1.92',
    changes: ['Bought ingredients is slimmer. From and Date share one card. What you bought shows as short receipt rows with a running total; tap a row to change how many, price, unit or batch, or to remove it. The item picker has slim rows, Ingredients / All products buttons, and lets you tick several items and add them together.'],
    test: ['Buy, Bought ingredients: pick a supplier, add two items at once, see two short rows and a total. Tap a row, change the price, tap Done: the row total changes. Check and save, then save: it receives into stock as before.'],
  },
  {
    release: '0.1.91',
    changes: ['On Sell, the red Late button is now Waiting for stock. It shows how many orders need product first, and opens Waiting for stock.'],
    test: ['Sell: the third button on top says Waiting for stock with the same count as the Waiting for stock row. Tap it: the orders needing product and What to make open.'],
  },
  {
    release: '0.1.90',
    changes: ['The packing step of an order that needs product says Needs product instead of Ready to pack.'],
    test: ['Open an order whose product has no stock: the tag at the top says Needs product and the Pack button is not offered.'],
  },
  {
    release: '0.1.89',
    changes: ['Orders that need product no longer say To pack. They move to Waiting for stock on the Sold board, which shows a red count. There you can add what is short to the planned batches on Make.'],
    test: ['Sell: an order with a product that has no stock should not be under To pack. Waiting for stock shows a count. Open it: the order says Needs product, and What to make has Add to planned batches. Tap it, then open Make, Plan batches: the batch is planned.'],
  },
  {
    release: '0.1.87',
    changes: ['Recipes: Copy to a new size. Pick the new jar, how much it makes and a scale for the ingredients, then check and save.'],
    test: ['Open a recipe, tap Copy to a new size, pick another size, scale 2, Next: amounts are doubled. Save recipe: a new recipe shows in the list and the old one is unchanged.'],
  },
  {
    release: '0.1.86',
    changes: ['Buy: the Shopping list row shows a red dot with how many things are on the list.'],
    test: ['Buy tab: the Shopping list dot matches the number of items on the Shopping list page.'],
  },
  {
    release: '0.1.85',
    changes: ['On Make, the OPEN heading above Batches, Recipes and Jars in stock now says YOUR KITCHEN.'],
    test: ['Make tab: the heading above Batches, Recipes and Jars in stock says Your kitchen.'],
  },
  {
    release: '0.1.84',
    changes: ['The Today tab and page are now called Home.'],
    test: ['Look at the bottom bar and the first page: they say Home, not Today.'],
  },
  {
    release: '0.1.83',
    changes: ['Red count dot on Expiring soon inside Stock, so the dot on Jars in stock leads you to it.'],
    test: ['Make, Jars in stock, Count, throw out, find a batch: Expiring soon shows the same red number as the dot on Jars in stock.'],
  },
  {
    release: '0.1.82',
    changes: ['Red count dots: on the Today, Buy, Make, Sell and More tabs, and on Running low, Batches, Jars in stock and Invoices. Zero shows nothing. New look everywhere: rounded header with a soft glow, bolder cards with shadows, colored icon tiles, and a floating bottom bar.'],
    test: ['Look at the bottom bar: tabs with work waiting show a red number. Open Buy, Make and Sell and check the rows (Running low, Batches, Invoices) show a dot. Check the header, cards and floating bottom bar look new.'],
  },
  {
    release: '0.1.81',
    changes: ['Sold board: the Next stop card on Ready and the cards on Done now list what is in the order (amount and product). The delivery charge is left out.'],
    test: ['Sell, Sold board: look at Ready and Done and check each order lists its products and amounts.'],
  },
  {
    release: '0.1.80',
    changes: ['The Sold board on the Sell page reads Odoo again each time you come back to it, so it no longer shows an order as To pack after you packed it.'],
    test: ['Sell: tap Pack it on an order and pack it, then go Back. The board should move it to Ready and match the Packed and To pack buttons at the top.'],
  },
  {
    release: '0.1.79',
    changes: ['Sell is one page: the Sold board (To pack, Ready, Done and its cards) sits right on the page under SOLD. Market, Quotes and open orders are under SELL. The Packed, To pack and Late buttons jump the board to that side.'],
    test: ['Sell: check the Sold board shows on the page with its three tabs. Tap Pack it on a card and Waiting for stock. Tap the Packed, To pack and Late buttons. Check Market is under SELL.'],
  },
  {
    release: '0.1.78',
    changes: ['The To pack list no longer shows the delivery charge (or any other service line) to tick off. Only products to pack are listed.'],
    test: ['Sell, Sold board, To pack: an order with a delivery charge should list only the products.'],
  },
  {
    release: '0.1.77',
    changes: ['Sold board, Done: each order is a slim card with the name, order number, date and Paid or Not paid. The payment buttons only open when you tap Record payment, so the card no longer flips from asking how they paid to Paid. Offline it shows no tag instead of guessing.'],
    test: ['Sell, Sold board, Done: check the slim cards and the Paid / Not paid words. Tap Record payment on an unpaid one and pick how they paid. Turn on airplane mode and check no tag is guessed.'],
  },
  {
    release: '0.1.76',
    changes: ['The How did it go? star rating is gone from the Sold board. Notes already saved on orders in Odoo are left alone.'],
    test: ['Sell, Sold board, Done: open a delivered order and check the star box is gone while Payment still shows.'],
  },
  {
    release: '0.1.75',
    changes: ['Sold board tabs are now To pack, Ready and Done. Ready holds packed orders waiting to go out, deliveries and pickups.'],
    test: ['Sell, Sold board: check the three tabs. Pack an order and see it move to Ready, then mark it delivered or picked up.'],
  },
  {
    release: '0.1.74',
    changes: ['Today header is tidier: a plain Today title, the business name as a small line under it (no more cut-off name), and a small round search button instead of the big white one.'],
    test: ['Open Today: check the title, the full business name under it, and that the round search button opens Search.'],
  },
  {
    release: '0.1.73',
    changes: ['Orders to pack on Today is the same number as To pack on Sell, and tapping it opens the Sold board on Pack.'],
    test: ['Compare Today, Orders to pack with Sell, To pack: they should match. Tap the Today tile and check it opens the Pack side of the Sold board.'],
  },
  {
    release: '0.1.72',
    changes: ['Website orders and the Sold board are one now. Orders due after today show on the Sold board under Upcoming, and the Sell buttons count them too. The Website orders row is gone from Sell; orders that wait for stock, with what to make, are a row at the bottom of the Sold board.'],
    test: ['Sell: the To pack number should match the Sold board. Open the Sold board, Pack: an order due later sits under Upcoming. Tap Waiting for stock at the bottom and check it opens.'],
  },
  {
    release: '0.1.71',
    changes: ['Start a batch is a short list of products now. Tap a product to open its sizes, then tap a size. A product with one size goes straight to how many.'],
    test: ['Make, Start a batch: open a product with several sizes, pick one and start or plan a batch. Then try a product with one size.'],
  },
  {
    release: '0.1.70',
    changes: ['Today numbers now update every time you open the Today tab, and when you pull the page down.'],
    test: ['Pack or add a website order, then open Today and check the tiles. Pull down on Today to refresh.'],
  },
  {
    release: '0.1.69',
    changes: ['Purchase history opens on All, grouped by day, and each bill lists what was bought (the first three items, then "+ more").', 'Tap a bill to see every line as before.'],
    test: ['Buy, Purchase history: check it shows All, day headings and items on each bill. Turn airplane mode on and open it again; the items should still show.'],
  },
  {
    release: '0.1.68',
    changes: ['Today has four quick buttons on top: I bought something, Start a batch, New order and Add task. The round + button no longer shows on Today.', 'Big tiles show Tasks, New website orders, Close to use-by date and Orders to pack. Only rows that are not zero are listed; the rest are named in one All clear line, with Show all.'],
    test: ['Today: tap each quick button and go Back. Tap each tile. Tap Show all and then Hide the empty ones.'],
  },
  {
    release: '0.1.67',
    changes: ['Recipes now use the same clean cards as the rest of the app: no dashed paper cards or serif titles on the recipe list or the recipe pages.'],
    test: ['Make, Recipes: check the list, then open a recipe, edit it and go Back.'],
  },
  {
    release: '0.1.66',
    changes: ['Buy is shorter: I bought something, then Plan, Your lists and Look back as labeled cards.', 'Purchase orders and Check in a delivery are no longer on the Buy page. Nothing is deleted in Odoo.'],
    test: ['Buy: open Running low, Shopping list, Ingredient list, Suppliers and Purchase history, and go Back from each. Check that I bought something still saves.'],
  },
  {
    release: '0.1.65',
    changes: ['Make is a kitchen home now: Start a batch, how many are planned, cooking and ready to finish, then Batches, Recipes and Jars in stock as their own pages.', 'Batches shows stage tabs and a card for each batch with a progress bar.', 'Recipes are one card per product with the sizes listed inside. Jars in stock shows each size as a chip, empty sizes faded.'],
    test: ['Make: check the counts, open Batches, Recipes and Jars in stock and go Back from each. Start a batch and find it under Batches.'],
  },
  {
    release: '0.1.64',
    changes: ['Market is one page now, with no Before, Selling and After buttons. A purple card on top shows the register and sales so far, then Get ready, Today and Close up.', 'Cash drawer and Price sheet are gone from Market; the Odoo Point of Sale handles both.'],
    test: ['Sell, Market: open the register from the top card, check sales show under Today, then try Check out, Check in, Day totals and Results.'],
  },
  {
    release: '0.1.63',
    changes: ['Sell is one page now: no Orders and Market buttons. Market is a row on that page.', 'Market now matches the design: Before, Selling and After bar with numbered step cards.', 'Delivery board is now called Sold board.', 'Sold board keeps Deliveries and Pickups in separate spaces, with no Pickup tag bubbles.'],
    test: ['Sell: open Market from its row and walk Before, Selling and After. Then Sold board: check Pack and Drive show Deliveries and Pickups apart.'],
  },
  {
    release: '0.1.62',
    changes: ['Delivery board now looks like the design: a flat Pack, Drive and Done bar instead of pill buttons, Pack cards with the name, a To pack or Late tag and the products to tick off, a Pickup tag on pickup stops, and no big Refresh and Back buttons at the bottom. Pack it opens the packing step for that order.'],
    test: ['Sell, Delivery board, Pack: see the products on each card, tick a few, tap Pack it and finish packing. Then check Drive and Done.'],
  },
  {
    release: '0.1.61',
    changes: ['Delivery board, Drive, now matches the design: a purple Next stop card on top with Navigate, Call and Delivered, then After that with slim numbered stops. Tap a stop to make it the next one, or use its arrows to move it.'],
    test: ['Sell, Delivery board, Drive: check the Next stop card, tap another stop to bring it up, move one with the arrows, then tap Delivered.'],
  },
  {
    release: '0.1.60',
    changes: ['New quote moved inside Quotes and open orders (a button at the top), so the Sell page has one fewer card.', 'New quote: pick the customer and tap Next: add products. It saves the quote and opens the product lines straight away, so you no longer reopen it to add products.'],
    test: ['Sell, Quotes and open orders, New quote: pick a customer, tap Next: add products, add a product line, then open the Send tab.'],
  },
  {
    release: '0.1.59',
    changes: [
      'Market redone: Before, Selling and After at the top. It opens on Selling while a register is open.',
      'Check out and Check in are real Odoo stock transfers to and from a Market place, batch by batch.',
      'Management, Odoo tab: a button that sets up market stock. It says exactly what it changes: turns on Storage Locations, adds the Market place, and makes the registers sell from Market. Nothing changes unless you tap it.',
      'Until that is set up, Check out and Check in stay the old note sheet.',
      'Delivery board, Drive: stops are tighter. One short address and phone line, Navigate and Call side by side, Delivered below, and the proof photo folds away until you tap it. Stop numbers show on every delivery.',
    ],
    test: [
      'Management, Odoo: tap Set up market stock in Odoo. In Odoo check Storage Locations is on, a Market place exists, and the register operation takes from Market.',
      'Market, Before, Check out: add a product, type an amount, Move to Market. In Odoo the transfer is done and the stock is in Market.',
      'Ring up a sale in the Point of Sale and close the register. Check the sale came off Market, not the pantry.',
      'Market, After, Check in: the count starts at what Odoo says is left. Move it back and check the pantry.',
    ],
  },
  {
    release: '0.1.58',
    changes: [
      'Delivery board redone: Pack, Drive and Done at the top. Drive shows the stops in order with small up and down arrows, and Sort by zip and Open in Maps side by side.',
      'The Packed, To pack and Late buttons on Sell open the board on that side.',
      'Invoices, Quotes and open orders and Website orders share one look: name, number and date, a colored tag and the amount. Invoices show counts on Owed, Paid and All, and overdue ones are red.',
      'New quote shows the customer first; addresses, price list, terms and dates are under More details (dates start as today and 30 days).',
      'Customers moved from Sell to More, with how many customers and who owes you.',
      'Wholesale order and Repeat orders are gone from Sell. Repeat the last order stays on a customer.',
    ],
    test: [
      'Sell, tap Packed: the board opens on Drive. Tap To pack: it opens on Pack.',
      'On Drive, move a stop with the arrows. Tap Delivered and pick how they paid.',
      'Open Invoices and check the counts, red Overdue tag and search.',
      'Start a New quote and open More details.',
      'More, tap Customers: find, add or change one.',
    ],
  },
  {
    release: '0.1.57',
    changes: [
      'Online shop now has just Specials and Delivery and pickup.',
      'Which products are on the shop is set on each product: open a product, then the Online tab. Published on the website and Sell when out of stock are the first two switches.',
      'Newsletter and Closed days are gone from the app. Nothing already saved in Odoo is changed. Website orders are under Sell.',
    ],
    test: [
      'More, Shop: only Specials and Delivery and pickup should be there.',
      'Make a product (or open one), Online tab: the first two switches are Published on the website and Sell when out of stock.',
      'Sell, Orders, Website orders: still opens.',
    ],
  },
  {
    release: '0.1.56',
    changes: [
      'Sell tab redesign: three colored buttons on top of Orders (green Packed, orange To pack, red Late) with counts read from Odoo. Tap one to open the delivery board.',
      'Customers has colored buttons too: Customers, Owe you (unpaid invoices) and Overdue.',
      'Orders are grouped under Today, Sell and Money as cards with tiles. Market is quiet cards with one Open register button, instead of big purple blocks.',
    ],
    test: [
      'Sell, Orders: check the three colored buttons. To pack should match the delivery board.',
      'Sell, Customers: Owe you and Overdue should match the unpaid invoices.',
      'Sell, Market: tap Open register, Day sheet, Price sheet.',
    ],
  },
  {
    release: '0.1.55',
    changes: [
      'The pages inside More now match the More page: each menu item is its own rounded card with a small tile, instead of bare text on the page. This covers Online shop and its pages, Money and reports and its pages, Management, Settings and Developer.',
      'Lists such as website orders show each order as a card with the amount on the right.',
    ],
    test: [
      'More, Shop: each item should be a card with a tile on the left.',
      'More, Money: the Reports and Money groups should have a small heading and card rows.',
      'Open a few pages from Shop and Money (website orders, specials, bills due) and check nothing looks cut off or cramped.',
    ],
  },
  {
    release: '0.1.54',
    changes: [
      'More page redesign: your business name and logo with your role at the top, quick buttons for Settings, Money and Shop, and an Owner only box for Management and Developer.',
      'Management is split into People, Setup and Odoo, and the repeated Money and Shop cards are gone.',
      'The bottom bar is words only. The long labels no longer break letter by letter.',
      'Money, This month: each product name has its own line with the amount under it, and the delivery charge is no longer listed as a product.',
      'More room at the bottom of every page so the plus button does not cover the last row.',
      'Settings, Look: choose Light, Dark or follow the phone.',
    ],
    test: [
      'More: check the header, the quick buttons and the Owner only box. Sign in as a helper: the owner items should be gone.',
      'More, Management: tap People, Setup and Odoo.',
      'Settings, Look: try Dark, then Light, then Phone setting.',
      'More, Money: This month should list each product on its own line, with no Delivery line.',
    ],
  },
  {
    release: '0.1.53',
    changes: ['A finished batch always shows What was made: how many were made and the yield against the plan. The cost lines show only when Odoo has a cost; otherwise it says Odoo has no cost for this batch yet. Before, the whole card was missing without a cost.'],
    test: ['Make, open a finished batch that has no cost in Odoo (for example 12 Classic Strawberry Jam): What was made should show the amount and yield.'],
  },
  {
    release: '0.1.52',
    changes: [
      'The delivery board keeps deliveries and pickups apart: a Deliveries / Pickups switch at the top, each with its count. Deliveries keep the route, stop numbers, address and proof photo. Pickups have no route, stops or address, only the customer, phone and the Picked up button.',
      'Stop numbers count only deliveries.',
      'The orders list says Delivery or Pickup on each order.',
    ],
    test: [
      'Sell, Orders, Delivery board: tap Deliveries and Pickups. A pickup order should not have a stop number or address.',
      'Sell, Orders: each order in the list says Delivery or Pickup.',
    ],
  },
  {
    release: '0.1.51',
    changes: ['Paying a purchase bill and paying on delivery now list your Odoo payment accounts (Bank, Cash and so on, as named in Odoo), the same list Bought ingredients uses. Before, they only knew Cash, Cash App and Venmo by name.'],
    test: ['Ingredients, Purchase orders, an order that is checked in, Lines tab: the Bill and payment card lists every account, including Bank.', 'Sell, Orders, Delivery board, Delivered: the Payment card lists the same accounts.'],
  },
  {
    release: '0.1.50',
    changes: [
      'The pack screen has one button, Pack. The Delivery / Pickup choice is gone: delivery or pickup is what the order says in Odoo, shown as "Delivery (set in Odoo): ...".',
      'Delivered or picked up is now its own step on the delivery board. Orders whose Odoo delivery method is a pickup show Picked up instead of Delivered.',
    ],
    test: [
      'Sell, Orders, open an order that is ready: there should be no Delivery / Pickup choice, and the button should say Pack.',
      'After packing, open the Delivery board: the order is under Packed. A pickup order has a Picked up button; a delivery order has Delivered.',
    ],
  },
  {
    release: '0.1.49',
    changes: ['A Take a photo of the bill button on a purchase order (after the delivery is in) and on every bill in Purchase history. The picture is kept on the bill in Odoo and waits on the phone without signal.'],
    test: ['Ingredients, Purchase orders, open an order, Lines tab, Bill and payment: tap Take a photo of the bill.', 'Ingredients, Purchase history, open a bill: the photo shows there too, and in Odoo on the bill.'],
  },
  {
    release: '0.1.48',
    changes: [
      'Purchase orders: the Lines tab now has the next step. Confirm order, then Check in the delivery, then Make the bill with Cash, Cash App or Venmo (or "not paid yet"). No more going to Odoo for the bill.',
      'A bill now shows how it was paid: date, Cash / Cash App / Venmo and the amount.',
      'Find a batch lists the newest batches right away, and narrows as you type.',
      'Orders Odoo is waiting on: each short line has Make a batch for this, which opens Start batch with the amount filled in. Website orders also has a What to make card that adds up everything short.',
    ],
    test: [
      'Ingredients, Purchase orders, open a quote, Lines tab: tap Confirm order. Then Check in the delivery. Then pick how you paid under Bill and payment.',
      'Open that bill in Purchase history: it should show how it was paid.',
      'Stock, Find a batch: the newest batches show before you type anything.',
      'Sell, Orders: a What to make card should list what is short. Tap one: Start batch opens with that amount.',
    ],
  },
  {
    release: '0.1.47',
    changes: [
      'Packing an order now reads the delivery method chosen at checkout: it shows "Chosen at checkout: Local delivery" and starts the Delivery / Pickup choice on what the order says. You can still change it.',
      'An order Odoo is waiting on says how short each line is, for example "Short by 2: need 3, 1 free. Finish a batch or count stock."',
      'A finished batch has Add a tasting for this batch and Shelf-life check for this batch, which open those logs with the batch filled in.',
    ],
    test: [
      'Sell, Orders, open a website order: it should say what was chosen at checkout, and Delivery or Pickup should start on that.',
      'Open an order that says Waiting for stock: each line says how short it is.',
      'Make, open a finished batch: tap Add a tasting for this batch. The product and batch should already be filled in.',
    ],
  },
  {
    release: '0.1.46',
    changes: [
      'Purchase orders: after you save a new order it opens straight on its lines, the Lines tab lists the lines, and a Confirm order button makes the delivery so Check in a delivery finds it. Check in says what to do when nothing is expected.',
      'Dates on every Odoo form (order date, expected arrival, batch dates and more) are a calendar with a No date button, not typed text.',
      'The Changes list no longer shows "Untaxed Amount: empty to empty"; empty changes are hidden and amounts show their numbers.',
      'Cottage-food rules: the owner can tap Change the rules, then Fill in the Texas rules, to start from the Texas state health department list (read 2026-11-27, with sources). Edit it and save. The app does not decide what is allowed.',
    ],
    test: [
      'Buy, Purchase orders, New order: pick a vendor, Save. It should open on the order lines. Add a line, then tap Confirm order. Then Check in a delivery should list it.',
      'Open any order or batch form: dates open a calendar.',
      'Safety and records, Cottage-food rules (owner): Change the rules, Fill in the Texas rules, read them, Save. Check the details against dshs.texas.gov.',
    ],
  },
  {
    release: '0.1.45',
    changes: [
      'Make, Jars in stock: sizes are grouped under each product with a total, use-by soon first, then the most in stock. Out-of-stock jars are hidden behind a Show out of stock button, anything a recipe uses as an ingredient is left out, and a Find a jar box shows on a long list.',
      'Tasting log and Shelf-life check fill themselves in: the day is today with a calendar, Who tasted it is you, Score is five stars, Look, Smell, Texture are one Good / Off choice that starts on Good, and Product or Batch number show names to tap. Saving keeps who and the day for the next entry.',
    ],
    test: [
      'Make, Jars in stock: the list should be grouped and sorted, with no ingredients and no zero jars. Tap Show out of stock to see them.',
      'Safety and records, Tasting log: Who tasted it is your name, tap a star score, tap a suggested batch or product, and save.',
      'Safety and records, Shelf-life check: the day is today, Look/Smell/Texture start on Good. Tap a batch number to pick it.',
    ],
  },
  {
    release: '0.1.44',
    changes: [
      'Finish batch now asks "How many were made?", starting at the planned amount, and saves it in Odoo.',
      'Fixed "You cannot set more than 1 lot": the batch number now replaces any lot on the batch, so a retry or second try keeps exactly one.',
      'Delivery and pickup methods open again. Odoo 19 has no zip code from/to fields, so the app only asks for fields Odoo has (and shows "Zip code starts with" if Odoo has it).',
    ],
    test: [
      'Make, a Cooking batch: Finish batch has a "How many were made?" box. Change it to a smaller number, finish, and check the batch page yield.',
      'Finish the Black Raspberry Jelly batch again: it should finish with no "more than 1 lot" message.',
      'More, Management, Online shop, Delivery and pickup methods: the list should open and a method should edit.',
    ],
  },
  {
    release: '0.1.43',
    changes: [
      'Pay on delivery: when you tap Move to Delivered, the app now makes the Odoo invoice for the order, and a Payment card asks how the customer paid: Cash, Cash App, Venmo, or Not paid yet.',
      'Cash, Cash App and Venmo mark the invoice paid in Odoo with the payment method of that name. Not paid yet leaves the invoice open under Money. Works without signal and is sent in order.',
    ],
    test: [
      'Sell, Orders, Delivery board: on a packed stop tap Move to Delivered. A Payment card should show.',
      'Tap Cash (or Cash App or Venmo). In Odoo the order should have a posted invoice that is Paid. If a method is missing, the card says to add it in Odoo, Accounting, Configuration, Journals.',
      'Try Not paid yet on another order: the invoice should be open under Money.',
    ],
  },
  {
    release: '0.1.42',
    changes: [
      'The use-by date on a batch is now a calendar, with +3 months, +6 months and +1 year buttons.',
      'It fills in by itself: first the product’s shelf life in Odoo, then the default shelf life the owner sets in More, Management, then six months. The batch page says which one it used.',
    ],
    test: [
      'Open a Cooking batch: the use-by date should be filled in, with a line saying where it came from.',
      'Tap the date: a calendar opens. Pick a day, or tap +3 months, +6 months or +1 year.',
      'More, Management, Shelf life: set a default in days and save. A product with no shelf life in Odoo should use it.',
    ],
  },
  {
    release: '0.1.41',
    changes: [
      'The Delivery board works again. Odoo 19 has no Mobile field on contacts, and the board (and the supplier call page) asked for it. They now ask only for fields Odoo has.',
      'Packing: a batch past its use-by date is used last, marked EXPIRED in the list, and a red warning shows above it.',
    ],
    test: [
      'Sell, Orders, Delivery board: the deliveries for today should show (no "Invalid field mobile" message).',
      'Open order S00002 to pack: batch 261126-13 should say EXPIRED, and the warning should show. Fix its date in Odoo, Inventory, Lots if it was a typing mistake.',
      'Buy, a supplier: the call and map buttons should work.',
    ],
  },
  {
    release: '0.1.40',
    changes: [
      'The batch page shows three steps (Planned, Cooking, Finish) with a tick on what is done. A started batch says "Ready to cook" and has a Start cooking button. A planned batch has a Confirm this batch button.',
      'If Finish batch is greyed out, the page now says why in plain words (for example "Batch number is empty").',
    ],
    test: [
      'Open a started batch: you should see the three steps and "Ready to cook". Fill in the batch number and use-by and Finish batch should turn on. If it stays grey, the line under it should say why. Tell me what it says.',
      'Open a planned (not yet confirmed) batch and tap Confirm this batch. It should become Ready to cook.',
      'On a Ready to cook batch tap Start cooking. It should move to Cooking (and show under Cooking on the Make tab). If it stays Ready to cook, tell me: I could not test this against your Odoo.',
    ],
  },
  {
    release: '0.1.39',
    changes: [
      'Make opens on Batches. Order is Batches, Recipes, Jars in stock. The bottom tabs are now Today, Buy, Make, Sell, More.',
      'Start a batch opens the new batch right away ("Batch started"). A second start of the same recipe within two minutes asks first. A new "Start now / Plan for later" switch replaces the second picker. Make lists refresh when you come back to them.',
      'Batch states show our word first with Odoo\'s in brackets, such as Planned (Odoo: Confirmed). Planned now includes Odoo\'s Confirmed; Cooking is In Progress.',
      'The batch shows Odoo\'s own ingredient amounts with units. The start screen says its numbers are from the recipe, and says "no cost set in Odoo yet" instead of 0.00.',
      'Wording: "Makes 20 packs of 6", "1 unit". A Cook a batch button is on the recipe and the product\'s Recipe tab.',
      'Jars in stock shows each finished product with how many are in stock, use-by soon first. Find a product and Food safety no longer repeat on every Make tab (Food safety is under Batches).',
      'The Developer connection check no longer asks for the old Packagings setting.',
    ],
    test: [
      'Make: it opens on Batches. Tap Start a batch, pick a recipe, tap Start. You should land on that batch, not the list. Go back, start the same recipe again, and it should ask first.',
      'Check a started batch: do the ingredient amounts match the Odoo order (for example the Pineapple one: Butter 12, Sugar 10)? Tell me if not, with the recipe name.',
      'Recipes tab: tap a recipe, then Cook a batch. Jars in stock: do the numbers match Odoo?',
      'Bottom tabs: Today, Buy, Make, Sell, More.',
    ],
  },
  {
    release: '0.1.38',
    changes: [
      'Developer, Connection check now lists every add-on the app uses, in groups (Core, Selling, Kitchen, Extras): Invoicing, Price lists, Discount codes, Delivery, Email Marketing, Events, Surveys, Storage places, Packagings, Discuss, Fleet. Each missing one says what to turn on in Odoo. It only reads.',
    ],
    test: [
      'Open More, Developer, Run the check. Tell me which add-ons show missing and whether that matches your Odoo.',
    ],
  },
  {
    release: '0.1.37',
    changes: [
      'Back now returns to the tab you came from. Open I bought something, a recipe, the delivery board or a market button, tap Back, and you are on the same tab again.',
      'No more doubles: each thing lives in one place. Buy and Sell lost their Everything-in rows. Search is on Today only, Customers and suppliers is in Sell only (Suppliers stays in Buy), Tasks is on Today only.',
      'Sell: Delivery board is a row at the top of Orders (no extra Delivery tab). Make, Batches: Plan batches and This week are rows there, and Finished is a stage.',
    ],
    test: [
      'Open pages from each tab and tap Back, on the screen and with the phone back gesture. You should always land on the tab you started from.',
      'Look through Make, Buy, Sell and More for anything that still shows up twice, and tell me where.',
    ],
  },
  {
    release: '0.1.36',
    changes: [
      'A recipe and its product are now one page. From a recipe, tap Product page for price, photos, stock and shop switches. A product with a recipe has a Recipe tab with its ingredients and Edit the recipe. Both have the cookbook look.',
      'Delivery board: stage buttons (To pack, Packed, Delivered) with counts. Each card moves along with one button: Pack it, then Move to Delivered.',
      'Make, Batches: stage buttons (Planned, Cooking, Ready to finish) with counts, so you see each stage on its own.',
    ],
    test: [
      'Open a recipe in Make, tap Product page, then open the Recipe tab there and tap Edit the recipe. You should land back on the recipe.',
      'Delivery board with a few orders: switch between the three stages and move a packed order to Delivered.',
      'Make, Batches: check the counts match what is in Odoo, and open a batch from each stage.',
    ],
  },
  {
    release: '0.1.35',
    changes: [
      'Buy tab: a big I bought something button, then Running low, Shopping list, Ingredient list, Purchase orders, Check in a delivery and Purchase history, each one tap away.',
      'Sell tab: Orders, Delivery, Customers and Market. Quotes, wholesale, repeat orders and the delivery board open directly.',
      'Market day is big buttons: Open register, Day sheet, Check out and in, Price sheet, Cash drawer, Day totals, Results.',
      'Money and reports (owner only) opens on this month: what sold, units out, and the best sellers as bars. These are Odoo’s own totals.',
    ],
    test: [
      'Buy tab: tap I bought something, then back, then each row. Each should open the right page.',
      'Sell tab, Delivery: open the delivery board. Sell tab, Market: tap each big button.',
      'More, Money and reports, as the owner: check This month matches your sales in Odoo.',
    ],
  },
  {
    release: '0.1.34',
    changes: [
      'Make tab: Recipes, Batches and Jars in stock sit at the top. Recipes is a recipe box; tap a recipe to open it.',
      'Recipe pages (and the recipe box) have a new cookbook look: warm paper and dashed cards. Other screens stay clean.',
      'Batches shows what is cooking, with Start a batch right there.',
    ],
    test: [
      'Make tab, Recipes: your recipes are listed. Tap one and check it opens straight on the recipe, with the paper look.',
      'Make tab, Batches: open a batch, and tap Start a batch.',
      'Sign in as an inventory person: Make shows Jars in stock but no recipe box.',
    ],
  },
  {
    release: '0.1.33',
    changes: [
      'New look for moving around: five tabs along the bottom (Today, Make, Buy, Sell, More). Every screen is in one of them.',
      'A + button on every tab: Start a batch, I bought something, New quote or order, A task. Each opens the same page as before, ready to fill in.',
      'Today keeps the to-do list and Tasks, with a Search button at the top. Money, Online shop, Management and Developer are in More (owner only).',
    ],
    test: [
      'Sign in as the owner: all five tabs show. Sign in as a baker: only Today, Make and More show, and More has no Management.',
      'Tap + and each choice. Start a batch should open the new batch page, I bought something the Bought ingredients page.',
      'Open a page from a tab and tap Back: you should land back on the tab you came from.',
    ],
  },
  {
    release: '0.1.32',
    changes: [
      'Contacts, History tab: Call and Open map for a supplier, plus a scorecard (orders, on time or late, last 5 deliveries, price changes).',
      'Shopping list: Make draft orders per supplier. One draft purchase order per usual supplier, once a day, never confirmed by the app. Items with no usual supplier are left out.',
      'Delivery board: Route card. Sort by zip, move stops up or down, and open the whole route in Maps. The app does not plan the route.',
      'Management: Mileage with Odoo’s free Fleet app (odometer readings, miles since the last one). It says so if Fleet is not installed.',
      'Scan a code: Find a product and Find a batch can scan a product barcode or a batch number with the camera.',
      'Find a batch: Share label text (product, batch, use-by, ingredients, allergens) as plain text to any app.',
    ],
    test: [
      'Open a supplier in Customers and suppliers, History tab: tap Call, Open map and Show scorecard.',
      'Plan a batch that is short of an ingredient, open Shopping list, tap Make draft orders per supplier, and check the drafts in Odoo Purchase.',
      'Delivery board with two or more stops: Sort by zip, move one, open the route in Maps.',
      'Install Fleet in Odoo, add a vehicle, then Management, Mileage, save a reading.',
      'Find a product, Scan a code on a jar with a barcode. Find a batch, scan a batch code.',
      'Find a batch, open one, Share label text, and send it to your label printer app. Tell me if it needs a picture or PDF instead.',
    ],
  },
  {
    release: '0.1.31',
    changes: [
      'Production: new This week page. Planned batches by day; tap one to move it to another day.',
      'Recipes: Save as new version (owner). Copies the recipe with a new reference like “Grape jelly v2”, notes why on the old one, and archives it. Batches already started keep what they had.',
      'Recipes: Recipe tests (owner). Make a small test batch, score taste, texture and set from 1 to 5, add notes, then Keep (opens the new-version step) or Drop.',
      'Management: new Events and booths (owner). Name, dates, place, who is in charge, a bring-list and results.',
    ],
    test: [
      'Production, This week: move a planned batch to another day and check the date in Odoo.',
      'Recipes, open a recipe, Save as new version with a reason. Check Odoo has the new copy, the old one archived, and the note on the old one.',
      'Recipes, Recipe tests: make one test, score it, tap Keep.',
      'Management, Events and booths: add a market, then fill the bring-list and results. Tell me if Odoo says the Events app is missing.',
    ],
  },
  {
    release: '0.1.30',
    changes: [
      'New Tasks page (Home, and a Today line). The owner gives out tasks with a due date, a person and an optional batch or order; each person ticks theirs Done. They are Odoo activities. A person with no Odoo login gets their task as the owner.',
      'Delivered now also makes a reminder to write a thank-you note by hand (once per order).',
      'Customer History tab: Special dates (birthday, order anniversary) as reminders to you only. Today shows how many fall this week.',
      'Every record page has a Changes tab: who changed what and when, from Odoo.',
      'Waiting to send: each item shows its database and steps, Odoo’s refusal in plain words, and only the owner can remove one.',
    ],
    test: [
      'Home, Tasks, New task: give yourself a task, tick it Done, and check it is gone from Odoo’s activities.',
      'Mark a delivery Delivered, then check Tasks and the customer in Odoo for the thank-you reminder.',
      'Open a customer, History tab, add a birthday a few days away, and check Today.',
      'Open any product or contact, Changes tab, and check the history reads well.',
      'Waiting to send as a non-owner: you should not see Remove.',
    ],
  },
  {
    release: '0.1.29',
    changes: [
      'Management: new Prices and seasons. Customer groups (a price list with its own rules, for example wholesale) and Seasons (a start and end day each year for a product).',
      'Recipes: new Gift boxes view. A gift box is a kit of products you pick, sold as one item.',
      'Today: lines for products in season now and products starting their season soon. Nothing is switched on the shop by itself.',
    ],
    test: [
      'Management, Prices and seasons, Customer groups: if it says to turn on Pricelists, do that in Odoo, then make a Wholesale group with one rule and check it in Odoo.',
      'Seasons: give a product a start and end day that includes today, and check Today shows it in season.',
      'Recipes, Gift boxes: make a box of two jellies and check it in Odoo as a kit.',
    ],
  },
  {
    release: '0.1.28',
    changes: [
      'Management: new Online shop (owner). New website orders (last 3 days), On the shop (switch a product on or off, and whether it sells when out of stock), Specials (discount codes: a percent off the order, with dates and a limit, switch off without deleting), Delivery and pickup (areas, price, pickup), Closed days (a warning on the Delivery board only) and Newsletter.',
      'Newsletter: pick who it goes to, write a subject and a few words, add new products with their Odoo prices, and save a draft. Nothing is sent until you open the draft and tap Send, and it first says how many people it goes to.',
      'Today: new line for website orders from the last 3 days.',
      'Delivery board: after Delivered, a How did it go? box (1 to 5 stars and a comment) saved as a note on the order.',
      'Customer History tab: Sent by (adds a Referred by tag in Odoo) and the list of people they sent with their order counts. No rewards are sent.',
      'Product screen, Online tab: more shop fields, including the page text, order on the shop page, and the search title, description and keywords.',
    ],
    test: [
      'Management, Online shop, On the shop: switch a jelly off and on and check Published on the website changes on the product in Odoo.',
      'Specials: make a 10 percent code HOLIDAY10 with dates. Check in Odoo, Sales, Discount programs, that it is there, then use the code on a test shop order. Tell me if Odoo refuses it.',
      'Delivery and pickup: add a Pickup method and a local Delivery method with a price and zip range. Check them in Odoo.',
      'Closed days: close tomorrow and check the Delivery board warns tomorrow.',
      'Newsletter: save a draft to a small test list, check it in Odoo Email Marketing, then send it to yourself only and check it arrives. It must never send without your tap.',
      'Mark one delivery Delivered and give it 4 stars. Check the note in the order’s chatter.',
      'Open a customer, History tab, mark who sent them, and check the tag in Odoo.',
    ],
  },
  {
    release: '0.1.27',
    changes: [
      'New area Quotes and orders (Sales). New quote: customer, addresses, dates, price list, payment terms, terms and notes, and lines. Prices, discounts, tax and totals are Odoo’s; leave Price blank to use Odoo’s price for that customer.',
      'New wholesale order: the same form with a case (a unit set on the product) per line and payment terms like Net 30. After you confirm it, Make the invoice sends it to Odoo as an invoice.',
      'Share a quote as text from the Send tab, or tap Email it from Odoo (Odoo’s own email). Nothing is sent unless you tap. A PDF comes in a later app build.',
      'Repeat orders: who usually orders, how many days between orders, who is due. Tap a customer, or use Repeat the last order on the customer’s History tab, to make a new quote like their last order. Nothing is sent to them.',
    ],
    test: [
      'Quotes and orders, New quote: pick a customer, save, then Edit the lines and add two products with quantities. Check the prices and total match what Odoo shows on the same quote.',
      'On the quote’s Send tab, tap Share as text and check the text reads right. Tap Confirm the order and check Odoo made a delivery.',
      'New wholesale order: pick a wholesale customer, payment terms Net 30, a line in cases. Confirm, then Make the invoice and check the invoice in Odoo.',
      'Repeat orders: check the usual gap and days since match their orders. Tap one and check a new draft quote appears in Quotes and open orders.',
      'Try Email it from Odoo on a quote sent to yourself. If Odoo refuses, tell me the message.',
    ],
  },
  {
    release: '0.1.26',
    changes: [
      'Market: a new Market day card. Market day sheet (what sold at the last three markets beside what is in stock, with a pack list to tick), Check out and check in (type what you took and what came back, shown beside what Odoo says sold), Price sheet (big list to share), Cash drawer (count bills and coins, compared with the opening and closing cash Odoo has), Day totals (type the Cash App and Venmo totals and see if they match Odoo), and Results (sales after closing, by way to pay, best sellers, what is left).',
      'What you type here is saved in Odoo’s Food app settings contact and also kept on the phone, so a count made with no signal is not lost. Nothing is written into the Point of Sale and stock is not changed.',
    ],
    test: [
      'Market, Results: pick yesterday’s or last market. Compare the sales total, ways to pay and best sellers with Odoo’s Point of Sale report.',
      'Market day sheet: check it shows the last markets’ quantities and today’s stock. Tick a few items.',
      'Check out and check in: add two jellies, type took 12 and came back 3. After the market, check Odoo’s sold number shows beside it.',
      'Price sheet: check the prices match Odoo, then Share the price list.',
      'Cash drawer: count some bills and coins at open and close and check the total and the line comparing with Odoo.',
      'Day totals: type your Cash App total and check it says Matches when equal to Odoo’s.',
      'Do one count with airplane mode on, turn signal on, and check it appears in the Food app settings contact in Odoo.',
    ],
  },
  {
    release: '0.1.25',
    changes: [
      'Management: Reports became Money and reports (owner only), now a menu. New: Bills due (unpaid bills, late ones marked), Cash in and out (by cash, Cash App, Venmo and bank), Sales tax as Odoo booked it by month, Month goal with a progress bar, Budget against spent by category, Add an expense, and Accountant packet.',
      'Add an expense: what, store, date, amount, category and how it was paid, with a receipt photo. It makes a bill in Odoo, posts it, marks it paid if you picked a way to pay, and keeps the receipt on it. It works without signal.',
      'Accountant packet: one spreadsheet file for a month (sales, tax, cash, invoices, purchase bills) to share to email or Drive.',
      'Share as a spreadsheet file now also on Sales, Profit, Invoices and Purchase history lists.',
    ],
    test: [
      'Money and reports, Bills due: compare with Odoo bills not yet paid. A bill past its due date should say LATE.',
      'Cash in and out: pick This month and compare with your payments in Odoo.',
      'Sales tax: compare a month with Odoo’s tax lines. Ask your accountant if unsure; it is information only.',
      'Month goal: type a goal, save, and check the bar matches this month’s sales from Reports, Sales.',
      'Budget: open a category, type a budget, save, and check spent and left.',
      'Add an expense: lids from a shop, a category, Paid with Cash, and a receipt photo. Check in Odoo a posted, paid vendor bill with the photo attached. Try it once with airplane mode on.',
      'Accountant packet: build last month and share it to your email. Open the file in a spreadsheet and check each section.',
      'Invoices, Share as a spreadsheet file: check the file opens.',
    ],
  },
  {
    release: '0.1.24',
    changes: [
      'Management: new Reports (owner only). Sales shows best and slowest sellers for today, 7 days, this month, last month or this year, counting website orders and market sales. Profit shows sold total, units and Odoo’s cost beside each product. Stock value shows what is on the shelves, as Odoo values it. Year compares each month with the same month last year. Break-even says how many units cover a cost you type.',
      'Every number is Odoo’s own. The app only adds up lists and counts units for the break-even; it works out no prices or taxes.',
    ],
    test: [
      'As owner, Management, Reports, Sales: check the best sellers match what you know sold this month. Try the other time buttons.',
      'Profit: check sold totals and cost each against Odoo (Sales, Reporting, and the product Cost).',
      'Stock value: compare the total with Odoo Inventory, Reporting, Stock valuation. If it says Odoo gives no value, tell me.',
      'Year: check a month you know the total for.',
      'Break-even: pick a jelly, type a market fee of 50, and check the count is 50 divided by (price minus cost), rounded up.',
      'Sign in as a helper and check Management and Reports are not offered.',
    ],
  },
  {
    release: '0.1.23',
    changes: [
      'New area Safety and records. Kitchen checks (fridge and freezer temperature, cleaning), Tasting log and Shelf-life check are Odoo Surveys. The owner taps once to make each survey in Odoo (the Surveys app must be on); after that anyone adds entries, with or without signal, and sees the latest ones.',
      'Safety and records: Cottage-food rules. The owner types their own rules; everyone reads and ticks them before selling. The app knows no law, it only shows what was typed.',
      'Safety and records: Nutrition notes per product, typed in and saved in Odoo. Never calculated.',
    ],
    test: [
      'Turn on the Surveys app in Odoo. As owner, open Safety and records, Kitchen checks, tap Make the Kitchen checks survey. Check in Odoo a survey with that name and its questions now exists.',
      'Add an entry (temperatures, Yes on cleaning). Check it shows under Latest entries and in Odoo under the survey Results.',
      'Add an entry with airplane mode on. Check it says saved on the phone, then appears after signal returns, once.',
      'Do the same for Tasting log and Shelf-life check.',
      'As owner, Cottage-food rules, Change the rules, type two lines and save. Open it as someone else and tick each rule.',
      'Nutrition notes: pick a jelly, type a few lines, save, close and reopen to see them again.',
    ],
  },
  {
    release: '0.1.22',
    changes: [
      'Photos: batches now have Batch photos (a timeline, newest first), delivery board orders have Delivery proof, and a batch number page has Photos. The picture is saved as an attachment on the record in Odoo, so you see it in Odoo too. With no signal it waits on the phone and goes later.',
      'Batch: new Allergens card. Tag an ingredient on its product screen with a tag that starts with Contains (for example Contains milk) and every batch using it shows the allergens together.',
      'Find a batch: now shows what the batch went into and a Who to tell if there is a recall list (customers who got it, directly or inside a finished batch), with a Share traceability sheet button that sends it as plain text.',
    ],
    test: [
      'Open a started batch, tap Take a batch photo, allow the camera if asked, take a picture. Check it shows under Batch photos, and in Odoo on the batch (chatter attachments).',
      'Take a photo with airplane mode on. Check it says it is saved on the phone. Turn signal on and check it appears.',
      'Delivery board: tap Take a proof photo on an order and check the picture is on the sales order in Odoo.',
      'Tag an ingredient Contains milk in Odoo (product Tags). Open a batch that uses it and check Allergens lists it.',
      'Stock, Find a batch: pick an ingredient batch number that went into a finished batch sold to a customer. Check the customer shows under Who to tell, then tap Share traceability sheet and check the text is right.',
    ],
  },
  {
    release: '0.1.21',
    changes: [
      'Management: new Stock alerts. The owner sets how many days ahead use-by alerts show (14 by default). It is saved in Odoo (in a contact called Food app settings, made the first time) so every phone uses the same number. Today and Expiring soon use it.',
      'Stock: new Waste and spoilage. Pick a product, the batch, how many, and a reason (Odoo’s scrap reasons). It comes off the stock in Odoo.',
      'Stock: Count stock now stops safely if stock moved since you counted (for example a count made with no signal), and says what changed so you can count again.',
      'Stock: new Places. What is in each storage place and moving stock between places. It needs Storage Locations switched on in Odoo Inventory settings; the app says so if it is off.',
      'Stock: new Unit helper. Type once that 1 cup of an ingredient is, say, 120 g, and it converts on screen. Odoo’s own unit is never changed.',
    ],
    test: [
      'Management, Stock alerts: change the days to 10 and Save. Check in Odoo the contact Food app settings has useByDays=10. Open Today and Expiring soon and check they use 10 days.',
      'Stock, Waste and spoilage: pick a product with a batch, enter 1, pick a reason, save. Check in Odoo a scrap was made and validated and the stock went down by 1.',
      'Stock, Count stock: count a product, save. Check Odoo stock matches. Then count with airplane mode on, change the same stock in Odoo, turn signal on, and check the waiting entry says stock changed and nothing was overwritten.',
      'Turn on Storage Locations in Odoo and make places Pantry and Freezer. Stock, Places: move a few of something from Pantry to Freezer and check the transfer in Odoo is done and the stock is in the new place.',
      'Stock, Unit helper: pick flour, set 1 cup = 120 g, save. Type 2 cups and check it shows 240 g. Close and reopen: the match is remembered.',
    ],
  },
  {
    release: '0.1.20',
    changes: [
      'Production: new Plan batches. Pick recipes and how many; it adds up what they need and shows what you have, what is on order, and what is short. Jars, lids and labels are marked as packaging. Save as planned batches (draft batches in Odoo) or start them all now.',
      'Ingredients: new Shopping list. What planned batches are short of, plus what is running low, grouped by each ingredient’s usual supplier, with ticks that stay on the phone.',
      'Start a batch: Half, Recipe and Double buttons. The owner also sees Odoo’s price and cost for the product.',
      'A finished batch shows its yield (made compared with the plan).',
      'New Batch checklist on a batch: tick each step; Odoo gets a note with who and when. Steps come from a survey called “Batch checklist” if you make one in Odoo Surveys (its questions are the steps); otherwise a default list.',
    ],
    test: [
      'Production, Plan batches. Add 2 recipes with amounts. Check what it needs, what you have, what is on order and what is short match Odoo. Save as planned batches and check draft batches in Odoo.',
      'Ingredients, Shopping list. Check the short items from planned batches and the running-low items are there under their supplier. Tick some, close the app, reopen: ticks stay.',
      'Start a batch, tap Double and Half and check the ingredients follow. As the owner check the price and cost line shows; as another role it is hidden.',
      'Open a batch that is started: the Batch checklist shows. Tick a step and check a note appears on the batch in Odoo. Tick one with airplane mode on and check it arrives once.',
      'Optional: in Odoo Surveys make a survey titled Batch checklist with a question per step, then reopen a batch and check those steps show.',
      'Open a finished batch and check the Yield line.',
    ],
  },
  {
    release: '0.1.19',
    changes: [
      'New Delivery board (button at the top of Website orders): today’s deliveries and pickups with the address (tap for the map), phone, the customer’s notes, and the step: To pack, Packed, Delivered. Tap Delivered once it is handed over; it is saved as a note on the order in Odoo.',
      'Contacts have a History tab: that customer’s invoices, and purchases from that supplier.',
      'Ingredients: a new “Prices paid over time” button on each ingredient shows each price paid, the store and date, with the cheapest marked.',
      'New Search everything on the home screen: products, customers, batch numbers, orders and batches in one box.',
      'Today now also shows Invoices not paid yet (Sales) and Deliveries and pickups due today (Shipping). The home screen puts your own role’s areas first.',
    ],
    test: [
      'Website orders, Delivery board. Check today’s orders show with address, phone and the customer’s notes. Tap the address and check the map opens.',
      'On a packed order tap Delivered. Check the order in Odoo has a note “Delivered”. Tap it with airplane mode on, then turn signal on and check one note arrives.',
      'Home, Customers and suppliers, open a customer, History tab: Invoices to this contact lists their invoices. Open a supplier and check Purchases from this contact.',
      'Ingredients, Ingredient list, open one, Prices paid over time. Check the prices match your bills and the cheapest is marked.',
      'Home, Search everything. Type part of a customer name, a product and a batch number. Tap a customer or product to open it.',
      'Sign in as Production, then Sales: check each sees their own area first on the home screen, and that Today shows the new counts.',
    ],
  },
  {
    release: '0.1.18',
    changes: [
      'New Invoices on the home screen (Sales and Owner): who owes you and who has paid, newest first. Tap one to see what was on it, and mark it paid with Cash, Cash App or Venmo.',
      'New Purchase history under Ingredients: every purchase and bill with date, store, total, paid or not. Tap one to see the lines.',
      'New ingredients added in the app now have Track Inventory switched on, so their stock is counted.',
    ],
    test: [
      'Home, Invoices. Not paid shows what customers owe. Paid and All switch the list. Search by a customer name or invoice number.',
      'Open an unpaid invoice. Check the lines and total match Odoo. Tap Paid with Cash and check in Odoo that the invoice shows Paid and a payment was made once.',
      'Turn on airplane mode, open Invoices (it shows the last list), open one and mark it paid. It says saved on the phone. Turn signal back on and check Odoo shows one payment.',
      'Ingredients, Purchase history. Check a purchase from Bought ingredients is there with the right store, date, total and lines. Mark an unpaid one paid.',
      'Ingredients, Ingredient list, Add an ingredient and save. In Odoo check its Track Inventory is on.',
    ],
  },
  {
    release: '0.1.17',
    changes: ['Fixes the pickers that said “Couldn’t read the list from Odoo” (an unexpected keyword argument): units for Packagings and Change the unit, and other pickers in the product and contact forms. Odoo 19 renamed that option.'],
    test: [
      'A product, Packagings tab, Add. Units such as Pack of 6 list. Pick one, Save, and check it in Odoo.',
      'Ingredients, Bought ingredients, add an ingredient, Change the unit. Units list and one can be picked.',
      'In a product, pick a category and a tax; in a contact, pick a country. The lists show with no error.',
    ],
  },
  {
    release: '0.1.16',
    changes: ['New Bought ingredients button at the top of Ingredients: pick who you bought from, add what you bought with the price paid, Save. Odoo makes the order, receives it into stock, and makes a vendor bill marked paid. Works with no signal. Purchase orders and Check in a delivery are under “Ordering ahead”. Variants have their own tab on a product. Packagings are picked from Odoo’s units on the product (Packagings tab).'],
    test: [
      'Ingredients, Bought ingredients. Pick a store, Add what you bought, pick an ingredient. Type a price each and check Total paid follows; type a total and check the price follows.',
      'Check and save. Pick how it was paid (or Not paid yet) and Save purchase. In Odoo check: the purchase order, the delivery received, the stock up, the ingredient’s cost changed (Average Cost), and the vendor bill posted and paid from the journal you picked.',
      'Try an ingredient with batch numbers: it asks for a batch number and use-by date. Check them on the batch in Odoo.',
      'Turn on airplane mode, do a purchase and Save. It says it is saved on the phone. Turn signal back on and check it all arrives in Odoo, once.',
      'A product: the Variants tab lists each variant with its stock. Tap one to change it. Batches only lists batches.',
      'A product, Packagings tab: pick units such as Pack of 6, Save, and check the Packagings on the product’s Sales tab in Odoo.',
    ],
  },
  {
    release: '0.1.15',
    changes: ['Find a product shows one row per product, with the total stock and how many variants. A product’s Batches tab lists its variants; tap one to see and change it (reference, barcode, price, weight, volume, archive), its batches and packagings. Packagings say so in plain words when this Odoo has no Packagings list. Descriptions that Odoo keeps as HTML now show as plain text. Color is a row of swatches. The log is shorter and clearer: it leaves out quick reads that worked, shows each screen opened and each message shown to you, marks failures as errors, and has a Problems only switch.'],
    test: [
      'Find a product, search “Apricot Freezer Jam”. There is one row with the total in stock and “8 variants”. Tap it: the batches show for all variants.',
      'Open and change this product, Batches tab. Each variant shows its own stock. Tap one, change its barcode, Save. Check the barcode in Odoo.',
      'In a variant, open Packagings. If this Odoo has no Packagings list you see a plain message, not an error. Tell me if Odoo shows packagings anywhere on the product form.',
      'Open a product, Point of Sale tab. The description has no tags. Edit it, Save, and check it in Odoo. Tap a color swatch and check the color in Odoo.',
      'Check the Notes on receipts, Notes on delivery orders and Quotation description on the Stock and Sales tabs for leftover tags.',
      'Developer, Log. Use the app for a minute. Check that screens opened and any red messages are listed, and that Problems only shows just the warnings and errors. Share the problems.',
    ],
  },
  {
    release: '0.1.14',
    changes: ['Buy, make, sell workflow. Check in a delivery now shows the price each and total paid per line, and saves them on the order. Orders that are confirmed but not finished can have their lines changed. Cost on a product is read-only when its category uses Average Cost. Finish batch asks how much of each ingredient was really used and shows the cost Odoo worked out. Market shows open registers with a Close register button. The Developer connection check lists each category’s costing.'],
    test: [
      'Ingredients, Check in a delivery, open one. Each line shows Price each and Total paid. Change the total and check the price follows. Check in, then open the purchase order in Odoo and see the new price on the line.',
      'In Odoo, check the ingredient’s cost moved to the average of old and new purchases.',
      'Ingredients, Purchase orders, open a confirmed order, Lines. You can change a price or amount.',
      'Open an ingredient or product whose category is on Average Cost. Cost shows as read-only with a note.',
      'Production, open a started batch. Under Finish this batch, each ingredient shows the recipe amount. Change one, then Finish batch. The batch page then shows what the batch cost and the cost each, from Odoo.',
      'Market. If a register is open it shows under Open registers with how long. Close register opens the Point of Sale; in it tap the menu, then Close Register. Check whether Odoo then takes stock off.',
      'Developer, Run the check. Each category shows its costing method. Raw Material should say Average Cost.',
    ],
  },
  {
    release: '0.1.13',
    changes: ['Recipe ingredient picker shows raw materials only (with a switch for all products) and has Add a new ingredient. Start batch shows what the recipe makes, each ingredient with its unit, recipe and batch amounts, and need versus have with units. Stock has a new What’s in stock list.'],
    test: [
      'Production, Recipes, open a recipe, tap Add an ingredient. Only raw materials show. Switch on Show all products and the finished products appear.',
      'In the same picker, tap Add a new ingredient, fill in the name, category and unit, Save. It is picked for the recipe.',
      'Production, Start a batch, pick Apricot Preserves (4 oz, Quilted). Check "The recipe makes…", the units on each ingredient, and Not enough in stock with units. Change the number of jars and check "Recipe:" shows next to each amount.',
      'Stock, What’s in stock. Check amounts and units, try All, Made and Ingredients, search, and tap a product to see its batches with use-by dates.',
      'On a purchase order’s lines, picking a product only lists products you can buy.',
    ],
  },
  {
    release: '0.1.12',
    changes: ['Back now goes back one screen, in the app and with the phone’s back gesture, instead of jumping to Home. The product pickers show each variant’s full name, and when you pick what a new recipe makes, products that already have a recipe come first.'],
    test: [
      'Ingredients, Purchase orders, open an order, tap Lines, Edit the order lines. Tap Back at the top: each tap goes up one step (lines, order, list, menu), then Home.',
      'Do the same with the phone’s back gesture.',
      'Try it in Stock (Find a batch), Production (a batch, All batch details), Recipes (a recipe) and Customers and suppliers (a contact).',
      'Production, Recipes, New recipe. The list shows full names like Apricot Freezer Jam (4 oz, Quilted), with products that already have a recipe first.',
    ],
  },
  {
    release: '0.1.11',
    changes: ['Edit the lines of a purchase order (quantity, unit, price, add, remove), the ingredients of one production batch, and a product’s packagings (like Pack of 6).'],
    test: [
      'Ingredients, Purchase orders, open a draft order, tap the Lines tab, then Edit the order lines. Change a quantity and a price, add a line (pick a product, its unit fills in), Save. Check the order in Odoo.',
      'Open an order that is already confirmed. The lines show but can’t change.',
      'Production, open a batch, tap All batch details, then the Ingredients tab and Change the ingredients of this batch. Change an amount, remove one and add one, Save. Check the batch in Odoo. The recipe itself does not change.',
      'Find a product, open it, tap the Packagings tab, then Edit packagings. Add Pack of 6 with quantity 6, Save. Check it in Odoo under the product’s Sales tab.',
    ],
  },
  {
    release: '0.1.10',
    changes: [
      'Product screen now has the fields of Odoo’s product form in tabs: Main, Stock, Online, Point of Sale and Batches. You can switch on Track Inventory, batch tracking and expiry for a product.',
      'Customers and suppliers: address, tax ID, tags, terms, price list and more. Batches: all dates and notes, and Add a batch. Purchase orders: a new list to see, add and change orders. Reorder rules and production batches: All settings screens. Ingredients: All product details.',
    ],
    test: [
      'Find a product, open Apricot Freezer Jam, tap Open and change this product. Compare each tab with Odoo (Main, Stock, Online, Point of Sale, Batches).',
      'On Stock, switch on Track Inventory, set Track by to Batch, switch on Has an expiration date and type Expires 120 days. Tap the one Save and check the product in Odoo.',
      'On Main, add a sales tax from the list and change the cost, then Save.',
      'Customers and suppliers: open one, check Address and Sales and buying tabs, change something, Save, check in Odoo.',
      'Stock, Find a batch: open a batch, tap All batch details, change a date, Save. Also tap Add a batch.',
      'Ingredients, Purchase orders: open one, change the vendor reference and expected arrival, Save. Tap New order too.',
      'Ingredients, Running low: tap All rule settings on a rule. Ingredient list, open an ingredient, tap All product details.',
      'Production, open a batch, tap All batch details.',
    ],
  },
  {
    release: '0.1.9',
    changes: ['Recipes: the recipe screen now holds what Odoo’s recipe form holds. Product and variant, how many it makes and its unit, a reference, Made here or Kit, a unit for every ingredient, ingredient order, and by-products. One Save for the whole recipe.'],
    test: [
      'Production, then Recipes. Open Apricot Preserves (8 oz, Ball). Check Makes, its unit, the reference and the type match Odoo.',
      'Each ingredient shows an Amount and a Unit. Change one amount and one unit.',
      'Use Move up and Move down on an ingredient, then tap Add an ingredient and pick one.',
      'Tap Add a by-product, pick a product, give an amount and a share of the cost.',
      'Tap the single Save button at the bottom. In Odoo, open the recipe: every change is there, in the same order.',
      'Tap New recipe, pick a product, fill it in and Save. It shows in Odoo.',
      'Turn on airplane mode, change a recipe, Save. It says saved on the phone. Turn signal back on and check Odoo.',
    ],
  },
  {
    release: '0.1.8',
    changes: ['Ingredients: a new Ingredient list to see, add and change ingredients, with their category, cost, purchase taxes and vendor prices.'],
    test: [
      'Open Ingredients, then Ingredient list. It starts on Raw Material and shows Black Rasberries, Butter, Lemon Juice, Liquid Pectin, Mason Jar and Sugar with what is on hand.',
      'Tap Category to look at other categories, or type in Search.',
      'Open Black Rasberries. Check the cost, the 8.25% Texas tax, and that "Stock is counted" says Yes.',
      'Change the cost and tap Save. In Odoo, the product shows the new cost.',
      'Under Vendors, open heb. Change the price and tap Save, then check it in Odoo, Purchase tab.',
      'Tap Add a vendor, pick one, type a price, Save. Then open it and tap Remove this vendor.',
      'Back on the list, tap Add an ingredient. Give a name, category, unit and cost, then Save. It shows in Odoo (turn on Track Inventory there if you count stock for it).',
    ],
  },
  {
    release: '0.1.7',
    changes: ['Add and change things in the app: recipes (amounts, ingredients, new recipes), products (name, price, shelf life), customers and suppliers, and a batch’s number or use-by date.'],
    test: [
      'Production, then Recipes: open a recipe, change an ingredient amount, tap Save. In Odoo the recipe shows the new amount.',
      'Add an ingredient to a recipe, then remove it again.',
      'Tap New recipe: pick the product, how many it makes, add ingredients, Save recipe. It shows in Odoo, Manufacturing, Bills of Materials.',
      'Find a product, then Add a product: give a name and price. It appears in Odoo (turn on Track Inventory in Odoo if you count stock for it).',
      'Open a product and tap Change name, price or shelf life. Check the new price in Odoo.',
      'Home, Customers and suppliers: add a contact and change one. Check them in Odoo, Contacts.',
      'Stock, Find a batch: open a batch and change its use-by date. Check it in Odoo, Inventory, Lots.',
      'Turn on Pretend offline, change an amount, turn it off: it goes to Odoo by itself.',
    ],
  },
  {
    release: '0.1.6',
    changes: ['Home: a Today card with what is waiting for you, and Find a product (price, photo and stock by batch).'],
    test: [
      'Open the home screen. Today shows counts for your roles: batches to finish, website orders to pack, batches close to their use-by date, ingredients running low, deliveries to check in.',
      'Tap a Today row. It opens that area.',
      'Tap Find a product and type part of a name. The price matches the product in Odoo.',
      'Tap a product: its photo and each batch with its use-by date and amount show.',
    ],
  },
  {
    release: '0.1.5',
    changes: ['Market: a button for each register that opens Odoo’s Point of Sale, and a list of the ways to pay that Odoo has.'],
    test: [
      'Open Market. Your registers from Odoo show as buttons, and Ways to pay lists Cash, Cash App and Venmo (set up in Odoo).',
      'Tap a register. Odoo’s Point of Sale opens in your browser. Sign in if it asks.',
      'Ring up a test sale paid with cash. In Odoo, the order shows in Point of Sale, and the batch stock goes down.',
    ],
  },
  {
    release: '0.1.4',
    changes: ['Ingredients: see what is running low, set the low and full levels, order from a supplier (or add a new one), and check a delivery in with batch numbers and use-by dates.'],
    test: [
      'Open Ingredients, then Set levels for a product (under Running low). Give a test ingredient a low and a full level, higher than what you have.',
      'Running low now lists it. Tap Order more, pick a supplier (or Add a new supplier), and tap Place order.',
      'In Odoo, Purchase shows the order, confirmed, with the price filled in by Odoo. Nothing is sent to the supplier.',
      'In Odoo, receive that order so a delivery is waiting. In the app, open Check in a delivery.',
      'Type how many arrived, plus the supplier’s batch number and use-by date for products that track batches. Tap Check in.',
      'In Odoo the delivery is Done and the batch shows in Inventory, Lots with its use-by date.',
    ],
  },
  {
    release: '0.1.3',
    changes: ['Stock: count stock by batch, an Expiring soon list where you can throw out a batch, and Find a batch to see where it came from and where it went.'],
    test: [
      'Open Stock, then Count stock. Search for a product and open it.',
      'Type a different number on one line and tap Save. In Odoo, Inventory shows that number on hand.',
      'Open Expiring soon. Batches close to their use-by date show, soonest first. Switch between 7, 14 and 30 days.',
      'Tap Throw out on a test batch and confirm. In Odoo the stock comes off and a scrap is recorded.',
      'Open Find a batch and type part of a batch number. Open it: you see what it was made from and which orders it went out on.',
      'Turn on Pretend offline and save a count: it waits, then goes to Odoo when you turn it off.',
    ],
  },
  {
    release: '0.1.2',
    changes: ['Website orders: see orders waiting to be packed, pack them taking the batch that expires first, and mark each as delivered or picked up.'],
    test: [
      'In the test Odoo, place a website order for a product that has batch numbers, and confirm it so a delivery is made.',
      'Open Website orders. The order shows under Waiting to be packed.',
      'Open it. Each line says which batch to take, the one with the earliest use-by date first.',
      'Choose Delivery or Pickup and tap the green button.',
      'In Odoo the delivery is Done, uses those batches, and has a note saying delivered or picked up.',
      'An order Odoo is still waiting on stock for shows "Waiting for stock" and can’t be handed over.',
    ],
  },
  {
    release: '0.1.1',
    changes: ['Production: start a batch from a recipe, see its ingredients, and finish it with a batch number and use-by date. Works without signal too.'],
    test: [
      'Open Production. Your recipes from Odoo show when you tap Start a batch.',
      'Pick a recipe and change the amount. The ingredient amounts change with it.',
      'Ask for more than the shelves hold: a "Not enough in stock" box names the short ingredient.',
      'Tap Start batch. In Odoo, Manufacturing shows the new order, confirmed.',
      'Open the batch in the app. It lists the ingredients.',
      'Finish it: the batch number is filled in and the use-by date comes from the product shelf life. Change them if you like, then tap Finish batch.',
      'In Odoo the order is Done, and Inventory, Lots shows the batch number with its use-by date.',
      'Turn on Pretend offline, start another batch, and turn it off: the batch appears in Odoo by itself.',
    ],
  },
  {
    release: '0.1.0',
    changes: [
      'First version: sign in to Odoo, roles, the company name, logo and colors, working without signal, beta updates, and the Developer screen.',
    ],
    test: [
      'Sign in to the test database (Developer screen, Switch database) with the test API key.',
      'The app shows the company name, logo and colors from Odoo.',
      'Mark the database as a test copy: the orange TEST DATABASE band shows on every screen.',
      'Connection check: every line is green, or says what to turn on in Odoo.',
      'Your roles show on Settings. Owner sees Management and Developer.',
      'In Management, give a staff member a role. It shows as a Tag on their Employee in Odoo.',
      'Sign in as that staff member: only their role areas show, and no Management.',
      'Turn on Pretend offline, then Send a test note: it waits in the queue.',
      'Turn Pretend offline off: the note sends by itself, and shows on your contact in Odoo.',
      'Close the app without signal and reopen it: you are still signed in, and the queue is still there.',
      'Turn on Beta updates, restart, and check the channel line says beta.',
    ],
  },
];

export const latestNote = (release: string): ReleaseNote | undefined => RELEASE_NOTES.find((n) => n.release === release) ?? RELEASE_NOTES[0];
