/**
 * MGU HOSPITAL HIMS - NURSING MANAGEMENT SYSTEM
 * Department-Ward Filter Reordering & Dependent Filtering Test Suite
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:8080';

function apiCall(options, postData = null) {
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(body);
                    resolve({ status: res.statusCode, headers: res.headers, body: parsed, raw: body });
                } catch (e) {
                    resolve({ status: res.statusCode, headers: res.headers, body: null, raw: body });
                }
            });
        });
        req.on('error', reject);
        if (postData) {
            req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
        }
        req.end();
    });
}

let passCount = 0;
let failCount = 0;

function assert(description, condition, extraInfo = '') {
    if (condition) {
        passCount++;
        console.log(`  ✅ [PASS] ${description}`);
    } else {
        failCount++;
        console.error(`  ❌ [FAIL] ${description} ${extraInfo ? '-> ' + extraInfo : ''}`);
    }
}

async function runSuite() {
    console.log("================================================================================");
    console.log("   HIMS NURSING MANAGEMENT SYSTEM: FILTER REORDER & DEPENDENT WARDS SUITE");
    console.log("================================================================================\n");

    try {
        // =========================================================================
        // 1. HTML FILTER ORDER VERIFICATION (SECTION 1)
        // =========================================================================
        console.log("🔹 1. HTML FILTER ORDER & LAYOUT VERIFICATION");
        const htmlContent = fs.readFileSync(path.join(__dirname, 'public', 'nursing.html'), 'utf8');

        assert("nursing.html contains patientSearchInput", htmlContent.includes('id="patientSearchInput"'));
        assert("nursing.html contains patientDeptFilter", htmlContent.includes('id="patientDeptFilter"'));
        assert("nursing.html contains patientWardFilter", htmlContent.includes('id="patientWardFilter"'));

        const posSearch = htmlContent.indexOf('id="patientSearchInput"');
        const posDept = htmlContent.indexOf('id="patientDeptFilter"');
        const posWard = htmlContent.indexOf('id="patientWardFilter"');

        assert("Filter controls arranged in exact required order: Search -> Department -> Ward",
            posSearch < posDept && posDept < posWard,
            `Positions: Search=${posSearch}, Dept=${posDept}, Ward=${posWard}`
        );

        assert("patientDeptFilter triggers onNursingDeptChange", htmlContent.includes('onchange="onNursingDeptChange()"'));
        assert("patientWardFilter triggers onNursingWardChange", htmlContent.includes('onchange="onNursingWardChange()"'));

        // =========================================================================
        // 2. DYNAMIC DEPARTMENTS API VERIFICATION (SECTION 2)
        // =========================================================================
        console.log("\n🔹 2. DYNAMIC DEPARTMENTS FROM DATABASE");
        const deptRes = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/departments', method: 'GET' });
        assert("GET /api/nursing/departments returns 200 and success: true", deptRes.status === 200 && deptRes.body.success === true);
        const depts = deptRes.body.departments || [];
        assert("Departments count is greater than 5 and populated from DB", depts.length >= 10);
        const deptNames = depts.map(d => d.name);
        assert("Departments contain General Medicine", deptNames.includes('General Medicine'));
        assert("Departments contain Paediatrics", deptNames.includes('Paediatrics'));
        assert("Departments contain Obstetrics & Gynaecology", deptNames.includes('Obstetrics & Gynaecology'));

        // =========================================================================
        // 3. DYNAMIC & DEPENDENT WARDS API VERIFICATION (SECTION 3)
        // =========================================================================
        console.log("\n🔹 3. DYNAMIC & DEPENDENT WARDS API");
        const allWardsRes = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/wards', method: 'GET' });
        assert("GET /api/nursing/wards returns all available wards when no department specified",
            allWardsRes.status === 200 && allWardsRes.body.success === true && allWardsRes.body.wards.length >= 4);

        const genMedId = depts.find(d => d.name === 'General Medicine')?.id;
        const genMedWardsRes = await apiCall({ host: 'localhost', port: 8080, path: `/api/nursing/wards?department_id=${genMedId}`, method: 'GET' });
        assert("Selecting General Medicine returns only its wards (General Ward, Male Ward)",
            genMedWardsRes.status === 200 &&
            genMedWardsRes.body.wards.includes('General Ward') &&
            genMedWardsRes.body.wards.includes('Male Ward') &&
            !genMedWardsRes.body.wards.includes('Pediatric Ward') &&
            !genMedWardsRes.body.wards.includes('Maternity Ward')
        );

        const paedWardsRes = await apiCall({ host: 'localhost', port: 8080, path: `/api/nursing/wards?department=Paediatrics`, method: 'GET' });
        assert("Selecting Paediatrics by name returns only its wards (Pediatric Ward & General Ward)",
            paedWardsRes.status === 200 &&
            paedWardsRes.body.wards.includes('Pediatric Ward') &&
            paedWardsRes.body.wards.includes('General Ward') &&
            !paedWardsRes.body.wards.includes('Male Ward')
        );

        const obGynWardsRes = await apiCall({ host: 'localhost', port: 8080, path: `/api/nursing/wards?department=Obstetrics%20%26%20Gynaecology`, method: 'GET' });
        assert("Selecting Obstetrics & Gynaecology returns Maternity Ward and General Ward",
            obGynWardsRes.status === 200 &&
            obGynWardsRes.body.wards.includes('Maternity Ward') &&
            obGynWardsRes.body.wards.includes('General Ward') &&
            !obGynWardsRes.body.wards.includes('Pediatric Ward')
        );

        // =========================================================================
        // 4. TEST CASE A: All Departments + All Wards
        // =========================================================================
        console.log("\n🔹 4. TEST CASE A: All Departments + All Wards");
        const allPatientsRes = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/patients?limit=500', method: 'GET' });
        assert("All Departments + All Wards returns all currently admitted patients",
            allPatientsRes.status === 200 && allPatientsRes.body.success === true && allPatientsRes.body.patients.length > 50);
        const admittedPatients = allPatientsRes.body.patients;
        assert("Patients have department and attending_doctor aliases populated",
            admittedPatients.every(p => p.department !== undefined && p.attending_doctor !== undefined));

        // =========================================================================
        // 5. TEST CASE B: General Medicine + All Wards
        // =========================================================================
        console.log("\n🔹 5. TEST CASE B: General Medicine + All Wards");
        const genMedPatientsRes = await apiCall({ host: 'localhost', port: 8080, path: `/api/nursing/patients?department_id=${genMedId}`, method: 'GET' });
        assert("General Medicine + All Wards returns only General Medicine patients",
            genMedPatientsRes.status === 200 &&
            genMedPatientsRes.body.patients.length > 0 &&
            genMedPatientsRes.body.patients.every(p => p.department_name === 'General Medicine'));

        // =========================================================================
        // 6. TEST CASE C: General Medicine + Specific Ward (Male Ward vs Female Ward)
        // =========================================================================
        console.log("\n🔹 6. TEST CASE C: General Medicine + Male Ward & Female Ward");
        const genMedMaleWardRes = await apiCall({ host: 'localhost', port: 8080, path: `/api/nursing/patients?department_id=${genMedId}&ward=Male%20Ward`, method: 'GET' });
        assert("General Medicine + Male Ward returns patients assigned to both General Medicine AND Male Ward",
            genMedMaleWardRes.status === 200 &&
            genMedMaleWardRes.body.patients.length === 1 &&
            genMedMaleWardRes.body.patients[0].ward === 'Male Ward' &&
            genMedMaleWardRes.body.patients[0].department_name === 'General Medicine');

        const genMedFemaleWardRes = await apiCall({ host: 'localhost', port: 8080, path: `/api/nursing/patients?department_id=${genMedId}&ward=Female%20Ward`, method: 'GET' });
        assert("General Medicine + non-existent ward (Female Ward) returns 0 patients without error (clean empty state)",
            genMedFemaleWardRes.status === 200 &&
            genMedFemaleWardRes.body.patients.length === 0);

        // =========================================================================
        // 7. TEST CASE D & F: Department with No Configured Wards / Non-existent
        // =========================================================================
        console.log("\n🔹 7. TEST CASE D & F: Department with No Configured Wards & Empty State");
        const emptyWardRes = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/wards?department=NonExistentDept999', method: 'GET' });
        assert("Department with no configured wards returns empty wards array without error",
            emptyWardRes.status === 200 && Array.isArray(emptyWardRes.body.wards) && emptyWardRes.body.wards.length === 0);

        const emptyPatientsRes = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/patients?department=NonExistentDept999', method: 'GET' });
        assert("Patients API for department with no admissions returns empty array safely",
            emptyPatientsRes.status === 200 && emptyPatientsRes.body.patients.length === 0);

        // =========================================================================
        // 8. TEST CASE E: Search by IPD Number with Department and Ward Selected
        // =========================================================================
        console.log("\n🔹 8. TEST CASE E: Search + Department + Ward Multi-filtering");
        const targetPatient = genMedMaleWardRes.body.patients[0];
        const searchMatchingRes = await apiCall({
            host: 'localhost',
            port: 8080,
            path: `/api/nursing/patients?department_id=${genMedId}&ward=Male%20Ward&search=${targetPatient.ipd_number}`,
            method: 'GET'
        });
        assert("Search by IPD Number with matching Department and Ward returns the patient",
            searchMatchingRes.status === 200 &&
            searchMatchingRes.body.patients.length === 1 &&
            searchMatchingRes.body.patients[0].ipd_number === targetPatient.ipd_number);

        const searchNonMatchingRes = await apiCall({
            host: 'localhost',
            port: 8080,
            path: `/api/nursing/patients?department=Paediatrics&ward=Pediatric%20Ward&search=${targetPatient.ipd_number}`,
            method: 'GET'
        });
        assert("Search by IPD Number with non-matching Department and Ward returns empty (all filters work together)",
            searchNonMatchingRes.status === 200 && searchNonMatchingRes.body.patients.length === 0);

        // =========================================================================
        // 9. TEST CASE G & H: Existing Nursing Actions Integrity
        // =========================================================================
        console.log("\n🔹 9. TEST CASE G & H: Nursing Actions and Field Completeness");
        assert("Patient record contains ipd_number for selectPatientForAssessment", typeof targetPatient.ipd_number === 'string' && targetPatient.ipd_number.length > 0);
        assert("Patient record contains uhid", typeof targetPatient.uhid === 'string' && targetPatient.uhid.length > 0);
        assert("Patient record contains ward and bed_number", targetPatient.ward === 'Male Ward' && !!targetPatient.bed_number);
        assert("Patient record contains admission_status", targetPatient.admission_status === 'Admitted');

        // Check that javascript has proper function definitions for nursing actions
        const jsContent = fs.readFileSync(path.join(__dirname, 'public', 'js', 'nursing.js'), 'utf8');
        assert("nursing.js defines selectPatientForAssessment", jsContent.includes('function selectPatientForAssessment('));
        assert("nursing.js defines selectPatientForVitals", jsContent.includes('function selectPatientForVitals('));
        assert("nursing.js defines selectPatientForTask", jsContent.includes('function selectPatientForTask('));
        assert("nursing.js defines selectPatientForMedRequest", jsContent.includes('function selectPatientForMedRequest('));
        assert("nursing.js defines onNursingDeptChange", jsContent.includes('function onNursingDeptChange('));
        assert("nursing.js defines onNursingWardChange", jsContent.includes('function onNursingWardChange('));
        assert("nursing.js defines initNursingFilters", jsContent.includes('function initNursingFilters('));

        console.log("\n================================================================================");
        console.log(`   TEST EXECUTION COMPLETED: ${passCount} PASSED, ${failCount} FAILED`);
        console.log("================================================================================\n");

        if (failCount > 0) process.exit(1);
    } catch (e) {
        console.error("Test Suite Error:", e);
        process.exit(1);
    }
}

runSuite();
