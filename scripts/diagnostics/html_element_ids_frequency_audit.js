const fs = require('fs');

function checkIds(filename) {
    const html = fs.readFileSync(filename, 'utf8');
    const regex = /id=["']([^"']+)["']/g;
    const idCounts = {};
    let m;
    while ((m = regex.exec(html)) !== null) {
        idCounts[m[1]] = (idCounts[m[1]] || 0) + 1;
    }
    const duplicates = Object.entries(idCounts).filter(([id, cnt]) => cnt > 1);
    console.log(filename, 'Total unique IDs:', Object.keys(idCounts).length, 'Duplicates:', duplicates.length);
    if (duplicates.length > 0) {
        console.log('Duplicates in', filename, ':', duplicates.slice(0, 10));
    }
}

const dsPath = fs.existsSync('public/Doctor/discharge_summary.html') ? 'public/Doctor/discharge_summary.html' : 'public/discharge_summary.html';
checkIds(dsPath);
checkIds('public/ipd.html');
checkIds('public/doctor.html');
