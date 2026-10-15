const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

db.all("SELECT * FROM users", (err, users) => {
    if (err) console.error(err);
    else {
        console.log("All users in users table:", users);
    }
    db.close();
});
