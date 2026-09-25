
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

const dbContent = fs.readFileSync('database.js', 'utf8');

// Extract all CREATE TABLE statements from database.js
const tableMatches = dbContent.match(/CREATE TABLE IF NOT EXISTS [\s\S]+?\);/g);

if(tableMatches) {
    const db = new sqlite3.Database('./hims.db');
    db.serialize(() => {
        tableMatches.forEach(stmt => {
            db.run(stmt, (err) => {
                if(err) console.error("Error creating table: ", err.message, stmt.substring(0, 50));
            });
        });
    });
    db.close(() => {
        console.log("Successfully created missing tables from database.js schema.");
    });
} else {
    console.log("No CREATE TABLE statements found.");
}
