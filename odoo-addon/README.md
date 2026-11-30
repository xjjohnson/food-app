# food_test_reset (Odoo 19 addon)

Lets the Food phone app delete test data by area (Developer screen, "Clean up test data").
Only Odoo administrators; needs "cleanup mode" (type the database name) and works once per switch-on.
Removes: Point of Sale, Sales, Purchases, Invoices and payments, Batches and stock (MOs, unbuilds, transfers, moves, stock on hand, lots).
Keeps: products, categories, attributes, units, recipes, contacts, users, website, taxes, settings.

**Back up first, and try it on a copy of the database before the real one.**

Install: copy this folder into the Odoo addons folder, restart Odoo, Apps, Update Apps List, search "Food app: clean up test data", Install.
