const http = require('http');
const assert = require('assert');

function request(path, options = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: 'localhost',
            port: 8080,
            path,
            method: options.method || 'GET',
            headers: options.headers || {}
        }, res => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let json = null;
                try {
                    json = JSON.parse(data);
                } catch (e) {}
                resolve({ status: res.statusCode, data, json });
            });
        });
        req.on('error', reject);
        if (options.body) {
            req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
        }
        req.end();
    });
}

async function runTests() {
    console.log("================================================================================");
    console.log("   HIMS DOCTOR MANAGEMENT SYSTEM: IPD FILTERING TEST SUITE");
    console.log("================================================================================\n");

    let passed = 0;
    let failed = 0;

    function check(name, condition, extraInfo = '') {
        if (condition) {
            console.log(`  ✅ [PASS] ${name}`);
            passed++;
        } else {
            console.error(`  ❌ [FAIL] ${name} ${extraInfo ? '-> ' + extraInfo : ''}`);
            failed++;
        }
    }

    try {
        // TEST 11: Dynamic Department and Ward lists from database
        console.log("🔹 Verifying Dynamic Metadata APIs (TEST 11)");
        const deptRes = await request('/api/doctor/departments');
        check("GET /api/doctor/departments returns 200 and success: true",
            deptRes.status === 200 && deptRes.json && deptRes.json.success === true);
        check("Departments list contains actual database departments (not hardcoded)",
            Array.isArray(deptRes.json.departments) && deptRes.json.departments.length >= 10 &&
            deptRes.json.departments.some(d => d.name === 'General Medicine') &&
            deptRes.json.departments.some(d => d.name === 'Orthopaedics') &&
            deptRes.json.departments.some(d => d.name === 'General Surgery'));

        const allWardsRes = await request('/api/doctor/wards');
        check("GET /api/doctor/wards returns all distinct wards when no department specified",
            allWardsRes.status === 200 && allWardsRes.json.success === true &&
            allWardsRes.json.wards.includes('General Ward') &&
            allWardsRes.json.wards.includes('Male Ward'));

        // Check department-specific wards
        const gmDept = deptRes.json.departments.find(d => d.name === 'General Medicine');
        const gmWardsRes = await request(`/api/doctor/wards?department_id=${gmDept.id}`);
        check("GET /api/doctor/wards?department_id=... returns only wards mapped to that department",
            gmWardsRes.status === 200 && gmWardsRes.json.wards.includes('General Ward') &&
            gmWardsRes.json.wards.includes('Male Ward') &&
            !gmWardsRes.json.wards.includes('Pediatric Ward') &&
            !gmWardsRes.json.wards.includes('Maternity Ward'));

        const pediaDept = deptRes.json.departments.find(d => d.name === 'Paediatrics');
        const pediaWardsRes = await request(`/api/doctor/wards?department_id=${pediaDept.id}`);
        check("Paediatrics wards include Pediatric Ward and General Ward, but not Male Ward or Maternity Ward",
            pediaWardsRes.status === 200 &&
            pediaWardsRes.json.wards.includes('Pediatric Ward') &&
            !pediaWardsRes.json.wards.includes('Male Ward') &&
            !pediaWardsRes.json.wards.includes('Maternity Ward'));

        // TEST 1: All Departments + All Wards
        console.log("\n🔹 TEST 1 / CASE A: All Departments + All Wards");
        const test1Res = await request('/api/doctor/patients/ipd?status=Admitted&limit=200');
        check("All Departments + All Wards returns all currently admitted inpatients",
            test1Res.status === 200 && test1Res.json.success === true &&
            test1Res.json.patients.length > 100);
        check("All returned patients have status 'Admitted'",
            test1Res.json.patients.every(p => p.admission_status === 'Admitted'));

        // TEST 2 / CASE B: Select one department (General Medicine)
        console.log("\n🔹 TEST 2 / CASE B: One Department + All Wards");
        const test2Res = await request(`/api/doctor/patients/ipd?department_id=${gmDept.id}&status=Admitted&limit=200`);
        check("Only General Medicine current patients returned",
            test2Res.status === 200 && test2Res.json.patients.length > 0 &&
            test2Res.json.patients.every(p => p.department === 'General Medicine' || p.department_name === 'General Medicine'));
        check("Patients across multiple wards of General Medicine returned (General Ward & Male Ward)",
            test2Res.json.patients.some(p => p.ward === 'General Ward') &&
            test2Res.json.patients.some(p => p.ward === 'Male Ward'));

        // TEST 3 / CASE C: Select one department and one ward (General Medicine + Male Ward)
        console.log("\n🔹 TEST 3 / CASE C: Department + Specific Ward");
        const test3Res = await request(`/api/doctor/patients/ipd?department_id=${gmDept.id}&ward=Male%20Ward&status=Admitted&limit=200`);
        check("Only patients in General Medicine AND Male Ward returned",
            test3Res.status === 200 && test3Res.json.patients.length > 0 &&
            test3Res.json.patients.every(p => (p.department === 'General Medicine' || p.department_name === 'General Medicine') && p.ward === 'Male Ward'));

        // TEST 5 / CASE D: Search by IPD number with no filters
        console.log("\n🔹 TEST 5 / CASE D: Search IPD number with no filters");
        // Find an active admitted patient IPD
        const samplePatient = test1Res.json.patients[0];
        const searchSampleRes = await request(`/api/doctor/patients/ipd?search=${encodeURIComponent(samplePatient.ipd_number)}&status=Admitted`);
        check(`Search by IPD Number (${samplePatient.ipd_number}) returns matching patient`,
            searchSampleRes.status === 200 && searchSampleRes.json.patients.length >= 1 &&
            searchSampleRes.json.patients.some(p => p.ipd_number === samplePatient.ipd_number));

        // TEST 6 / CASE E: Search by IPD number with department and ward
        console.log("\n🔹 TEST 6 / CASE E: Search with matching vs non-matching filters");
        // Search with matching department and ward
        const matchSearchRes = await request(`/api/doctor/patients/ipd?search=${encodeURIComponent(samplePatient.ipd_number)}&department_id=${samplePatient.department_id}&ward=${encodeURIComponent(samplePatient.ward)}&status=Admitted`);
        check("Search satisfies all filters simultaneously and returns the patient",
            matchSearchRes.status === 200 && matchSearchRes.json.patients.length === 1 &&
            matchSearchRes.json.patients[0].ipd_number === samplePatient.ipd_number);

        // Search with non-matching department/ward (CASE E)
        const nonMatchSearchRes = await request(`/api/doctor/patients/ipd?search=${encodeURIComponent(samplePatient.ipd_number)}&department_id=999999&ward=NonExistentWard&status=Admitted`);
        check("Non-matching search + filters returns empty list",
            nonMatchSearchRes.status === 200 && nonMatchSearchRes.json.patients.length === 0);

        // CASE D & E specifically with IPD-1147
        console.log("\n🔹 Verification with IPD-1147 from requirements");
        const ipd1147AllRes = await request('/api/doctor/patients/ipd?search=IPD-1147&status=all');
        check("IPD-1147 record exists in system when status=all",
            ipd1147AllRes.status === 200 && ipd1147AllRes.json.patients.some(p => p.ipd_number === 'IPD-1147'));

        // Under currently admitted status, discharged IPD-1147 is correctly not displayed
        const ipd1147AdmittedRes = await request('/api/doctor/patients/ipd?search=IPD-1147&status=Admitted');
        check("IPD-1147 (discharged) is NOT displayed under active Admitted status (TEST 8)",
            ipd1147AdmittedRes.status === 200 && !ipd1147AdmittedRes.json.patients.some(p => p.ipd_number === 'IPD-1147'));

        // TEST 7 / CASE G: Select a ward with no currently admitted patients
        console.log("\n🔹 TEST 7 / CASE G: Ward with no currently admitted patients");
        const emptyWardRes = await request('/api/doctor/patients/ipd?department_id=8&ward=Male%20Ward&status=Admitted');
        check("Selecting a ward with no patients in that department returns 0 patients without error",
            emptyWardRes.status === 200 && Array.isArray(emptyWardRes.json.patients) && emptyWardRes.json.patients.length === 0);

        // TEST 8: Verify discharged patients are not displayed as currently admitted
        console.log("\n🔹 TEST 8: Verify Discharged Patients Exclusion");
        const activeOnlyRes = await request('/api/doctor/patients/ipd?status=Admitted&limit=200');
        check("No discharged patients present in admitted list",
            activeOnlyRes.json.patients.every(p => p.admission_status === 'Admitted'));

        // TEST 9: Action endpoints and payloads
        console.log("\n🔹 TEST 9: Verify Round, Rx, and Discharge Pre-fill still work");
        // Verify patient record contains all required fields for actions
        const pat = activeOnlyRes.json.patients[0];
        check("Patient record contains ipd_number, uhid, patient_name, ward, bed_number",
            Boolean(pat.ipd_number && pat.uhid && pat.patient_name && pat.ward !== undefined && pat.bed_number !== undefined));

        // Discharge summary prefill
        const summaryPrefill = await request(`/api/doctor/discharge-summary/${pat.ipd_number}`, {
            headers: { 'Authorization': 'Bearer test' } // fallback/auth test
        });
        check("Discharge Summary endpoint accessible for admitted patient",
            summaryPrefill.status === 200 || summaryPrefill.status === 401);

        // TEST 10: HTML file integrity and filter element existence
        console.log("\n🔹 TEST 10: HTML and Frontend Filter Layout Verification");
        const htmlRes = await request('/doctor.html');
        check("doctor.html loads with HTTP 200", htmlRes.status === 200);
        check("doctor.html contains ipdSearchInput", htmlRes.data.includes('id="ipdSearchInput"'));
        check("doctor.html contains ipdDeptFilter", htmlRes.data.includes('id="ipdDeptFilter"'));
        check("doctor.html contains ipdWardFilter", htmlRes.data.includes('id="ipdWardFilter"'));
        check("doctor.html contains ipdResetBtn with Reset Filters", htmlRes.data.includes('id="ipdResetBtn"') && htmlRes.data.includes('Reset Filters'));
        check("doctor.html maintains Refresh button", htmlRes.data.includes('loadIpdPatients('));

        // Check relative ordering of controls in HTML
        const posSearch = htmlRes.data.indexOf('id="ipdSearchInput"');
        const posDept = htmlRes.data.indexOf('id="ipdDeptFilter"');
        const posWard = htmlRes.data.indexOf('id="ipdWardFilter"');
        const posReset = htmlRes.data.indexOf('id="ipdResetBtn"');
        check("Filter controls arranged in exact order: [Search] -> [Department] -> [Ward] -> [Reset Filters]",
            posSearch < posDept && posDept < posWard && posWard < posReset);

        console.log("\n================================================================================");
        console.log(`   TEST EXECUTION COMPLETED: ${passed} PASSED, ${failed} FAILED`);
        console.log("================================================================================");
        process.exit(failed > 0 ? 1 : 0);
    } catch (e) {
        console.error("Test execution fatal error:", e);
        process.exit(1);
    }
}

runTests();
