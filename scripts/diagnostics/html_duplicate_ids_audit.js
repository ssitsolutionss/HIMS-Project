const fs = require('fs');

function checkDuplicateIds(filename) {
  const content = fs.readFileSync(filename, 'utf8');
  const idRegex = /id=["']([^"']+)["']/gi;
  const ids = {};
  const duplicates = [];
  let match;
  while ((match = idRegex.exec(content)) !== null) {
    const id = match[1];
    if (ids[id]) {
      duplicates.push(id);
    } else {
      ids[id] = 1;
    }
  }
  return duplicates;
}

const dsPath = fs.existsSync('public/Doctor/discharge_summary.html') ? 'public/Doctor/discharge_summary.html' : 'public/discharge_summary.html';
['public/ipd.html', 'public/doctor.html', dsPath].forEach(f => {
  const dups = checkDuplicateIds(f);
  console.log(f, 'Duplicate IDs count:', dups.length, dups);
});
