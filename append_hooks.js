const fs = require('fs');
const hookCode = 
const openWindowOpdReportHooks = window.openWindow;
window.openWindow = function(id, title) {
    if (openWindowOpdReportHooks) openWindowOpdReportHooks(id, title);
    
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-CA');
    
    const map = {
        'newOldWiseReportWindow': { f: 'nowr_from_date', t: 'nowr_to_date', tbody: 'nowr_tbody', c: 'nowr_total_count' },
        'maleFemaleWiseReportWindow': { f: 'mfwr_from_date', t: 'mfwr_to_date', tbody: 'mfwr_tbody', c: 'mfwr_total_count' },
        'areaWiseReportWindow': { f: 'awr_from_date', t: 'awr_to_date', tbody: 'awr_tbody', c: 'awr_total_count' },
        'timeWiseReportWindow': { f: 'twr_from_date', t: 'twr_to_date', tbody: 'twr_tbody', c: 'twr_total_count' },
        'mlcReportWindow': { f: 'mlcw_from_date', t: 'mlcw_to_date', tbody: 'mlcw_tbody', c: 'mlcw_total_count' },
        'patientDeathReportWindow': { f: 'pdw_from_date', t: 'pdw_to_date', tbody: 'pdw_tbody', c: 'pdw_total_count' }
    };
    
    if(map[id]) {
        if(document.getElementById(map[id].f)) document.getElementById(map[id].f).value = dateStr;
        if(document.getElementById(map[id].t)) document.getElementById(map[id].t).value = dateStr;
        if(document.getElementById(map[id].tbody)) document.getElementById(map[id].tbody).innerHTML = '';
        if(document.getElementById(map[id].c)) document.getElementById(map[id].c).innerText = '0';
        
        if(id === 'timeWiseReportWindow' && typeof loadDepartmentsForDropdown === 'function') {
            loadDepartmentsForDropdown('twr_department');
        }
    }
};
;
fs.appendFileSync('public/js/opd.js', hookCode);
console.log('Hook appended.');
