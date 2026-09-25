
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./hims.db');

db.serialize(() => {
    try { db.run("ALTER TABLE lis_order_tests ADD COLUMN priority TEXT DEFAULT 'Routine'"); } catch(e){}
    try { db.run("ALTER TABLE lis_order_tests ADD COLUMN rate REAL DEFAULT 0"); } catch(e){}
    try { db.run("ALTER TABLE lis_order_tests ADD COLUMN discount REAL DEFAULT 0"); } catch(e){}
    try { db.run("ALTER TABLE lis_order_tests ADD COLUMN net_amount REAL DEFAULT 0"); } catch(e){}
});

db.close(() => console.log('Successfully altered SQLite DB'));
