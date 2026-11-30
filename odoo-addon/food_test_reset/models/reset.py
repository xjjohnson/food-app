"""Delete test data by area for the Food phone app.

Why SQL: Odoo refuses to delete done manufacturing orders, posted invoices,
done stock moves and lots that still have stock. For a test clean-up we need
those gone, so this removes rows directly, children before parents.

Safety, in order:
  1. Odoo administrators only.
  2. "Cleanup mode" must be switched on first with arm(<database name typed in
     full>). It lasts 15 minutes and works for ONE run.
  3. run() needs the database name typed again.
  4. Everything runs in one transaction. If anything is refused by the
     database, nothing is deleted.
Nothing here touches products, categories, attributes, units, recipes (bills of
materials), contacts, users, the website, taxes, journals or settings.
"""
import time

from odoo import api, models
from odoo.exceptions import AccessError, UserError

ARM_KEY = 'food_test_reset.armed'
LAST_KEY = 'food_test_reset.last_run'
ARM_SECONDS = 15 * 60

# Area id -> label, tables to empty (children first), and the Odoo models whose
# chatter, followers, activities and attachments go with them.
AREAS = [
    {
        'id': 'pos',
        'label': 'Point of Sale',
        'tables': ['pos_pack_operation_lot', 'pos_payment', 'pos_order_line', 'pos_order', 'pos_session'],
        'models': ['pos.order', 'pos.session', 'pos.payment'],
        'counts': [('Orders', 'pos_order'), ('Sessions', 'pos_session'), ('Payments', 'pos_payment')],
    },
    {
        'id': 'sales',
        'label': 'Sales',
        'tables': ['sale_order_line', 'sale_order'],
        'models': ['sale.order'],
        'counts': [('Sales orders', 'sale_order')],
    },
    {
        'id': 'purchases',
        'label': 'Purchases',
        'tables': ['purchase_order_line', 'purchase_order'],
        'models': ['purchase.order'],
        'counts': [('Purchase orders', 'purchase_order')],
    },
    {
        'id': 'accounting',
        'label': 'Invoices and payments',
        'tables': [
            'account_partial_reconcile', 'account_full_reconcile', 'account_payment',
            'account_bank_statement_line', 'account_bank_statement',
            'account_move_line', 'account_move',
        ],
        'models': ['account.move', 'account.payment', 'account.bank.statement'],
        'counts': [('Invoices, bills and entries', 'account_move'), ('Payments', 'account_payment')],
    },
    {
        'id': 'stock',
        'label': 'Batches and stock',
        'tables': [
            'stock_valuation_layer', 'mrp_workcenter_productivity', 'mrp_workorder', 'mrp_unbuild',
            'stock_scrap', 'stock_move_line', 'stock_move', 'stock_package_level', 'stock_picking',
            'mrp_production', 'stock_quant', 'stock_lot', 'stock_quant_package', 'procurement_group',
        ],
        'models': ['mrp.production', 'mrp.unbuild', 'stock.picking', 'stock.move', 'stock.lot', 'stock.scrap', 'stock.quant'],
        'counts': [
            ('Batches (MOs)', 'mrp_production'), ('Unbuilds', 'mrp_unbuild'), ('Transfers', 'stock_picking'),
            ('Stock moves', 'stock_move'), ('Stock on hand lines', 'stock_quant'), ('Lots', 'stock_lot'),
        ],
    },
]
# The order they are deleted in (not the order they are shown in).
RUN_ORDER = ['pos', 'sales', 'purchases', 'accounting', 'stock']
BY_ID = {a['id']: a for a in AREAS}


class FoodTestReset(models.AbstractModel):
    _name = 'food.test.reset'
    _description = 'Food app: clean up test data'

    # ------------------------------------------------------------ helpers
    def _require_admin(self):
        if not self.env.user.has_group('base.group_system'):
            raise AccessError('Only an Odoo administrator can clean up data.')

    def _table_exists(self, table):
        self.env.cr.execute('SELECT to_regclass(%s)', (table,))
        return self.env.cr.fetchone()[0] is not None

    def _count(self, table):
        if not self._table_exists(table):
            return None
        self.env.cr.execute('SELECT COUNT(*) FROM "%s"' % table)  # table names are fixed above
        return self.env.cr.fetchone()[0]

    def _armed_state(self):
        """(armed, seconds_left) for this administrator."""
        raw = self.env['ir.config_parameter'].sudo().get_param(ARM_KEY, '')
        try:
            until, uid = raw.split(':')
            left = int(float(until) - time.time())
            if int(uid) == self.env.uid and left > 0:
                return True, left
        except ValueError:
            pass
        return False, 0

    def _check_name(self, typed):
        if (typed or '').strip() != self.env.cr.dbname:
            raise UserError('The database name you typed does not match. Nothing was changed.')

    # ---------------------------------------------------------------- API
    @api.model
    def preview(self):
        """What is there, area by area, and whether cleanup mode is on."""
        self._require_admin()
        armed, left = self._armed_state()
        areas = []
        for a in AREAS:
            rows = []
            for label, table in a['counts']:
                n = self._count(table)
                if n is not None:
                    rows.append({'label': label, 'count': n})
            areas.append({'id': a['id'], 'label': a['label'], 'counts': rows})
        return {
            'database': self.env.cr.dbname,
            'armed': armed,
            'seconds_left': left,
            'last_run': self.env['ir.config_parameter'].sudo().get_param(LAST_KEY, ''),
            'areas': areas,
        }

    @api.model
    def arm(self, typed_db):
        """Switch cleanup mode on for 15 minutes (one run)."""
        self._require_admin()
        self._check_name(typed_db)
        until = time.time() + ARM_SECONDS
        self.env['ir.config_parameter'].sudo().set_param(ARM_KEY, '%s:%s' % (until, self.env.uid))
        return {'armed': True, 'seconds_left': ARM_SECONDS}

    @api.model
    def disarm(self):
        self._require_admin()
        self.env['ir.config_parameter'].sudo().set_param(ARM_KEY, '')
        return {'armed': False}

    @api.model
    def run(self, areas, typed_db):
        """Delete the chosen areas. Needs cleanup mode and the typed name."""
        self._require_admin()
        self._check_name(typed_db)
        armed, _left = self._armed_state()
        if not armed:
            raise UserError('Cleanup mode is off. Switch it on first.')
        chosen = [a for a in RUN_ORDER if a in (areas or [])]
        unknown = [a for a in (areas or []) if a not in BY_ID]
        if unknown:
            raise UserError('Unknown area: %s' % ', '.join(unknown))
        if not chosen:
            raise UserError('Pick at least one area.')
        # One run only: switch it off before deleting anything.
        self.env['ir.config_parameter'].sudo().set_param(ARM_KEY, '')
        cr = self.env.cr
        removed = {}
        for aid in chosen:
            area = BY_ID[aid]
            for table in area['tables']:
                if not self._table_exists(table):
                    continue
                cr.execute('SAVEPOINT food_reset_step')
                try:
                    cr.execute('DELETE FROM "%s"' % table)
                    removed[table] = cr.rowcount
                    cr.execute('RELEASE SAVEPOINT food_reset_step')
                except Exception as e:  # database refused: other data still needs this
                    cr.execute('ROLLBACK TO SAVEPOINT food_reset_step')
                    raise UserError(
                        'Odoo refused to clear "%s" for %s: something outside the chosen areas still uses it. '
                        'Nothing was deleted. Try again with more areas ticked (for example Everything). (%s)'
                        % (table, area['label'], str(e).splitlines()[0])
                    )
            models_ = area['models']
            cr.execute('DELETE FROM mail_message WHERE model = ANY(%s)', (models_,))
            cr.execute('DELETE FROM mail_followers WHERE res_model = ANY(%s)', (models_,))
            cr.execute('DELETE FROM mail_activity WHERE res_model = ANY(%s)', (models_,))
            cr.execute('DELETE FROM ir_attachment WHERE res_model = ANY(%s)', (models_,))
        self.env['ir.config_parameter'].sudo().set_param(
            LAST_KEY, '%s by user %s: %s' % (time.strftime('%Y-%m-%d %H:%M:%S'), self.env.uid, ', '.join(chosen))
        )
        self.env.invalidate_all()
        return {'done': chosen, 'removed': removed}
