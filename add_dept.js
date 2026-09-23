const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');
db.run("INSERT INTO departments (name) VALUES ('General Surgery');", function(err) {
    if (err) console.error(err);
    else console.log("Added General Surgery with id", this.lastID);
});
