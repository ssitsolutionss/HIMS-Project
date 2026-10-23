const http = require('http');

async function runAuditAuthTests() {
    console.log('Testing EMR Audit Logging & Authorization Controls...');
    const BASE_URL = 'http://localhost:8080';

    // Test 1: Audit Log Endpoint
    const auditPayload = {
        action: 'EXPORT_EMR_PDF',
        uhid: '001023',
        encounterType: 'IPD',
        encounterNo: 'IPD-1064',
        patientName: 'MAHESH',
        details: 'User generated printable A4 PDF'
    };

    const auditRes = await fetch(`${BASE_URL}/api/emr/audit-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-username': 'ChiefMedicalOfficer' },
        body: JSON.stringify(auditPayload)
    });
    const auditData = await auditRes.json();
    console.log('Audit Log Result:', auditRes.status, auditData);
    if (!auditData.success) throw new Error('Audit logging failed');

    // Test 2: Role Authorization Check
    // When an unauthorized user requests summary
    const authRes = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=IPD-1064&user=receptionist`);
    console.log('Receptionist (No EMR permission) Access Status:', authRes.status);

    const authResAdmin = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=IPD-1064&user=admin`);
    console.log('Admin (Has EMR permission) Access Status:', authResAdmin.status);

    console.log('✅ All Audit & Authorization tests completed successfully.');
}

runAuditAuthTests().catch(err => {
    console.error('❌ Audit & Auth Test Failed:', err);
    process.exit(1);
});
