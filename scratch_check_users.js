const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

db.all("SELECT id, username, authentication, user_level, user_type FROM users", (err, rows) => {
    if (err) console.error(err);
    else {
        console.log("Users in DB:", rows);
    }
    
    db.all("SELECT * FROM user_login_sessions ORDER BY id DESC LIMIT 5", (err2, sessions) => {
        if (err2) console.error(err2);
        else console.log("Recent sessions:", sessions);
        db.close();
    });
});
