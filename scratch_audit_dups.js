const fs = require('fs');

const content = fs.readFileSync('public/ipd.html', 'utf8').split('\n');
['pdr_from_date', 'pdr_to_date', 'pdr_total_count', 'pdr_table'].forEach(id => {
  console.log('=== ID:', id);
  content.forEach((line, idx) => {
    if (line.includes(`id="${id}"`) || line.includes(`id='${id}'`)) {
      console.log(`Line ${idx + 1}: ${line.trim()}`);
    }
  });
});
