{
    'name': 'Food app: clean up test data',
    'version': '19.0.1.0.0',
    'summary': 'Lets the Food phone app delete test sales, payments, stock and batches, one area at a time.',
    'description': """
Used by the Food phone app (Developer screen, "Clean up test data").
Deletes transactional test data (sales, point of sale, purchases, invoices and
payments, batches and stock). Never touches products, categories, attributes,
units, recipes, contacts, users, the website or settings.
Only Odoo administrators can use it, and only after "cleanup mode" is switched
on by typing the database name. Cleanup mode works once and ends by itself.
""",
    'author': 'Food app',
    'license': 'LGPL-3',
    'category': 'Technical',
    'depends': ['base'],
    'data': [],
    'installable': True,
    'application': False,
}
