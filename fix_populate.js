const fs = require('fs');
let js = fs.readFileSync('public/js/opd.js', 'utf8');

const targetStr = \sync function populateBulkSummaryTables(departments) {
    const today = new Date().toISOString().split('T')[0];
    const tbodyLeft = document.getElementById('bulkSummaryBodyLeft');
    
    tbodyLeft.innerHTML = '';
    
    for (const dept of departments) {
        // Fetch specific units for this department
        let units = ['Unit-1'];
        try {
            const unitRes = await fetch(\\\/api/departments/\\\/units\\\);
            const unitData = await unitRes.json();
            if (unitData.success && unitData.data.length > 0) {
                units = unitData.data;
            }
        } catch(e) {}
        
        let unitOptions = units.map(u => \\\<option value="\\\">\\\</option>\\\).join('');

        tbodyLeft.innerHTML += \\\
            <tr data-dept-id="\\\" data-dept-name="\\\">
                <td style="padding: 2px 5px; border: 1px solid #ccc;">\\\</td>
                <td style="padding: 2px 5px; text-align: center; border: 1px solid #ccc;">
                    <select class="b-unit" style="width: 100%;">\\\</select>
                </td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-new-m" min="0" value="0" style="width: 50px; text-align: center;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-new-f" min="0" value="0" style="width: 50px; text-align: center;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-rev-m" min="0" value="0" style="width: 50px; text-align: center;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-rev-f" min="0" value="0" style="width: 50px; text-align: center;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="date" class="b-date-from" value="\\\" style="width: 100%; border: none;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="date" class="b-date-to" value="\\\" style="width: 100%; border: none;"></td>
            </tr>
        \\\;
    }
}\;

const newStr = \sync function populateBulkSummaryTables(departments) {
    const today = new Date().toISOString().split('T')[0];
    const tbodyLeft = document.getElementById('bulkSummaryBodyLeft');
    
    tbodyLeft.innerHTML = '';
    
    // Department-wise Unit Mapping based on rules
    const deptUnitMapping = {
        'General Medicine': 8,
        'Dermatology': 1,
        'Psychiatry': 1,
        'Paediatrics': 5,
        'General Surgery': 7,
        'Orthopedics': 4,
        'Ophthalmology': 1,
        'ENT': 1,
        'Obstetrics & Gynaecology': 5,
        'Dentistry': 1,
        'Respiratory Medicine': 1
    };
    
    for (const dept of departments) {
        let maxUnits = deptUnitMapping[dept.name] || 1; // Default to 1 if unknown
        let units = [];
        for (let i = 1; i <= maxUnits; i++) {
            units.push('Unit-' + i);
        }
        
        let unitOptions = units.map(u => \\\<option value="\\\">\\\</option>\\\).join('');

        tbodyLeft.innerHTML += \\\
            <tr data-dept-id="\\\" data-dept-name="\\\">
                <td style="padding: 2px 5px; border: 1px solid #ccc;">\\\</td>
                <td style="padding: 2px 5px; text-align: center; border: 1px solid #ccc;">
                    <select class="b-unit" style="width: 100%;">\\\</select>
                </td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-new-m" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-new-f" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-rev-m" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-rev-f" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="date" class="b-date-from" value="\\\" style="width: 100%; border: none; box-sizing: border-box;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="date" class="b-date-to" value="\\\" style="width: 100%; border: none; box-sizing: border-box;"></td>
            </tr>
        \\\;
    }
}\;

if(js.includes(targetStr)) {
    js = js.replace(targetStr, newStr);
    fs.writeFileSync('public/js/opd.js', js);
    console.log('Successfully updated populateBulkSummaryTables in opd.js');
} else {
    console.log('Target string not found in opd.js');
}
