
function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}

const DEPARTMENT_UNIT_MAP = {
    'General Medicine': 8,
    'Dermatology': 1,
    'Psychiatry': 1,
    'Paediatrics': 5,
    'General Surgery': 8,
    'Orthopaedics': 4,
    'Orthopedics': 4,
    'Ophthalmology': 1,
    'ENT': 1,
    'Obstetrics & Gynaecology': 5,
    'Dentistry': 1,
    'Respiratory Medicine': 1,
    'Cardiology': 1,
    'Neurology': 1,
    'Emergency': 1,
    'Emergency Medicine': 1
};

function getDepartmentUnitOptions(deptName) {
    let maxUnits = DEPARTMENT_UNIT_MAP[deptName] || 1;
    let unitOptions = '<option value="">Select Unit</option>';
    for (let i = 1; i <= maxUnits; i++) {
        unitOptions += `<option value="Unit-${i}">${deptName} Unit-${i}</option>`;
    }
    return unitOptions;
}
