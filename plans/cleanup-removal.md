# Remove the test-data cleanup (planned)

Justin (2026-11-30): the cleanup is a ONE-TIME job for his live Odoo. Remove it in the next release after he confirms it has run.

**Wait for Justin to say the cleanup ran. Do not remove before that.**

Then, in one PR (raise `extra.release`):
- Delete `odoo-addon/food_test_reset/` and `odoo-addon/README.md` if empty.
- Delete `CleanupCard` and its imports from `app/src/screens/DeveloperScreen.tsx`.
- Delete `app/src/lib/cleanup.ts`, `app/src/__tests__/cleanup.test.tsx`, and the `food.test.reset` fake in `app/src/testing/fakeOdoo.ts`.
- Remove the `cleanup.ts` line in `AGENTS.md`'s directory map.
- Tell Justin to uninstall "Food app: clean up test data" in Odoo (Apps, Uninstall) and delete the folder from the server.

No other addons are planned for now.
