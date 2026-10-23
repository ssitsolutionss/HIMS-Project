async function fetchPatientMLCReport() {
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date."); return; }
        const res = await fetch(`/api/reports/opd/mlc-report?from_date=${fromDate}&to_date=${toDate}`);
async function fetchPatientDeathReport() {
    const fromDate = document.getElementById('pdw_from_date').value;
    const toDate = document.getElementById('pdw_to_date').value;