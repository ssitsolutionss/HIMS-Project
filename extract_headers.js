const fs = require('fs');
const html = fs.readFileSync('public/opd.html', 'utf8');
const tables = [
    'stat_table', 'pdr_table', 'dwr_table', 'nowr_table', 'mfwr_table', 
    'awr_table', 'twr_table', 'mlcw_table', 'pdw_table'
];
tables.forEach(table => {
    const idx = html.indexOf('id="' + table + '"');
    if (idx === -1) return;
    const endThead = html.indexOf('</thead>', idx);
    const thead = html.substring(idx, endThead);
    const ths = [...thead.matchAll(/<th[^>]*>(.*?)<\/th>/g)].map(m => m[1]);
    console.log(table + ':', ths.join(', '));
});
