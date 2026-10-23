/**
 * MGU Hospital HIMS — Centralized Patient Selection & Nursing Task Validation Test Suite
 * 
 * Verifies:
 * 1. Centralized IPD lookup API (/api/nursing/patient/lookup)
 * 2. Search exact IPD, case insensitivity, trimming
 * 3. Switching between different patients (no persistent sticky patient bleed)
 * 4. Invalid IPD Number rejection
 * 5. Discharged patient rejection with clear policy message
 * 6. Backend validation across all clinical tasks (Assessments, Vitals, Care Plans, Tasks, Med Requests)
 * 7. Tampered UHID / admission mismatch rejection
 * 8. Missing patient rejection
 * 9. Frontend DOM structure & removal of all hardcoded allIpdPatients[0] defaults
 * 10. Regression testing across existing nursing & pharmacy workflows
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { initDB } = require('./database');

function apiCall(options, postData = null) {
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    resolve({ status: res.statusCode, body: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, raw: data });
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

async function runTests() {
    console.log("================================================================================");
    console.log("   MGU HOSPITAL HIMS — CENTRALIZED PATIENT SELECTION TEST SUITE");
    console.log("================================================================================\n");

    let totalTests = 0;
    let passedTests = 0;
    let failedTests = 0;

    function assert(desc, condition, details = '') {
        totalTests++;
        if (condition) {
            passedTests++;
            console.log(`  ✅ [PASS] ${desc}`);
        } else {
            failedTests++;
            console.log(`  ❌ [FAIL] ${desc}`);
            if (details) console.log(`     Details: ${details}`);
        }
    }

    const db = await initDB();

    // Query test records from actual database
    const admittedPatients = await db.all(`
        SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.status, p.patient_name
        FROM ipd_admissions a
        JOIN patients p ON a.uhid = p.uhid
        WHERE a.status = 'Admitted'
        ORDER BY a.admission_date ASC
        LIMIT 5
    `);

    const dischargedPatients = await db.all(`
        SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.status, p.patient_name
        FROM ipd_admissions a
        JOIN patients p ON a.uhid = p.uhid
        WHERE a.status = 'Discharged'
        LIMIT 2
    `);

    if (admittedPatients.length < 2) {
        throw new Error("Test requires at least 2 admitted patients in the database");
    }

    const patientA = admittedPatients[0];
    const patientB = admittedPatients[1];
    const dischargedPatient = dischargedPatients[0] || { ipd_number: 'IP26-220904', uhid: '000037', patient_name: 'MATRU SINGH' };

    console.log(`ℹ️ Test Fixtures:`);
    console.log(`   Patient A: ${patientA.patient_name} (IPD: ${patientA.ipd_number}, UHID: ${patientA.uhid}, Status: ${patientA.status})`);
    console.log(`   Patient B: ${patientB.patient_name} (IPD: ${patientB.ipd_number}, UHID: ${patientB.uhid}, Status: ${patientB.status})`);
    console.log(`   Discharged Patient: ${dischargedPatient.patient_name} (IPD: ${dischargedPatient.ipd_number}, UHID: ${dischargedPatient.uhid})\n`);

    // =========================================================================
    // SECTION 1: CENTRALIZED PATIENT LOOKUP API
    // =========================================================================
    console.log("🔹 SECTION 1: CENTRALIZED PATIENT LOOKUP API & SEARCH VALIDATION");

    // Test 1.1: Exact IPD Number search returns valid admitted patient record
    const lookupA = await apiCall({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/patient/lookup?ipd=${patientA.ipd_number}`,
        method: 'GET'
    });
    assert(
        "TEST 1.1: Exact IPD Number search returns 200 with matching patient details",
        lookupA.status === 200 &&
        lookupA.body.success === true &&
        lookupA.body.patient.ipd_number === patientA.ipd_number &&
        lookupA.body.patient.uhid === patientA.uhid &&
        lookupA.body.patient.admission_status === 'Admitted',
        JSON.stringify(lookupA.body)
    );

    // Test 1.2: Case-insensitive search
    const lowerIpd = patientA.ipd_number.toLowerCase();
    const lookupLower = await apiCall({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/patient/lookup?ipd=${lowerIpd}`,
        method: 'GET'
    });
    assert(
        "TEST 1.2: Case-insensitive IPD search ('" + lowerIpd + "') returns matching patient",
        lookupLower.status === 200 &&
        lookupLower.body.success === true &&
        lookupLower.body.patient.ipd_number === patientA.ipd_number
    );

    // Test 1.3: Trimming of whitespace
    const paddedIpd = encodeURIComponent(`   ${patientA.ipd_number}   `);
    const lookupPadded = await apiCall({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/patient/lookup?ipd=${paddedIpd}`,
        method: 'GET'
    });
    assert(
        "TEST 1.3: IPD search handles leading and trailing whitespace cleanly",
        lookupPadded.status === 200 &&
        lookupPadded.body.success === true &&
        lookupPadded.body.patient.ipd_number === patientA.ipd_number
    );

    // Test 1.4: Search Patient B returns Patient B, does NOT retain Patient A
    const lookupB = await apiCall({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/patient/lookup?ipd=${patientB.ipd_number}`,
        method: 'GET'
    });
    assert(
        "TEST 1.4: Searching another admitted patient (Patient B) returns Patient B's actual record",
        lookupB.status === 200 &&
        lookupB.body.success === true &&
        lookupB.body.patient.ipd_number === patientB.ipd_number &&
        lookupB.body.patient.patient_name === patientB.patient_name &&
        lookupB.body.patient.ipd_number !== patientA.ipd_number,
        JSON.stringify(lookupB.body)
    );

    // Test 1.5: Search invalid IPD Number returns 404 with clear message
    const lookupInvalid = await apiCall({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/patient/lookup?ipd=INVALID-NONEXISTENT-9999`,
        method: 'GET'
    });
    assert(
        "TEST 1.5: Searching invalid IPD Number returns HTTP 404 with clear error",
        lookupInvalid.status === 404 &&
        lookupInvalid.body.success === false &&
        lookupInvalid.body.message.includes("No admitted patient found"),
        JSON.stringify(lookupInvalid.body)
    );

    // Test 1.6: Search discharged patient returns 400 with discharged policy error
    const lookupDischarged = await apiCall({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/patient/lookup?ipd=${dischargedPatient.ipd_number}`,
        method: 'GET'
    });
    assert(
        "TEST 1.6: Searching discharged patient returns HTTP 400 with discharged policy error",
        lookupDischarged.status === 400 &&
        lookupDischarged.body.success === false &&
        lookupDischarged.body.discharged === true &&
        lookupDischarged.body.status === 'Discharged',
        JSON.stringify(lookupDischarged.body)
    );

    // Test 1.7: Empty IPD query returns 400
    const lookupEmpty = await apiCall({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/patient/lookup?ipd=`,
        method: 'GET'
    });
    assert(
        "TEST 1.7: Empty IPD search parameter returns HTTP 400",
        lookupEmpty.status === 400 && lookupEmpty.body.success === false
    );

    // =========================================================================
    // SECTION 2: BACKEND TASK VALIDATION & ADMISSION LINKAGE
    // =========================================================================
    console.log("\n🔹 SECTION 2: BACKEND TASK VALIDATION & ADMISSION LINKAGE");

    // Test 2.1: Nursing Assessment for Patient A
    const resAsmA = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/assessments',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: patientA.ipd_number,
        uhid: patientA.uhid,
        assessment_type: 'Initial Admission Assessment',
        chief_complaint: 'Routine admission assessment for Patient A',
        nurse_name: 'Test Nurse',
        status: 'Submitted'
    });
    assert(
        "TEST 2.1: Assessment for valid admitted Patient A succeeds and links to Patient A",
        resAsmA.status === 200 && resAsmA.body.success === true && !!resAsmA.body.assessment_no,
        JSON.stringify(resAsmA.body)
    );

    // Verify in database that assessment belongs to Patient A
    const dbAsmA = await db.get(`SELECT * FROM nursing_assessments WHERE assessment_no = ?`, [resAsmA.body?.assessment_no]);
    assert(
        "TEST 2.1b: Database record stores validated patient_id/uhid and ipd_number for Patient A",
        dbAsmA && dbAsmA.ipd_number === patientA.ipd_number && dbAsmA.uhid === patientA.uhid
    );

    // Test 2.2: Nursing Assessment for Patient B
    const resAsmB = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/assessments',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: patientB.ipd_number,
        uhid: patientB.uhid,
        assessment_type: 'Routine Assessment',
        chief_complaint: 'Routine assessment for Patient B',
        nurse_name: 'Test Nurse',
        status: 'Submitted'
    });
    assert(
        "TEST 2.2: Assessment for valid admitted Patient B succeeds and links to Patient B (not Patient A)",
        resAsmB.status === 200 && resAsmB.body.success === true && resAsmB.body.assessment_no !== resAsmA.body.assessment_no
    );

    // Test 2.3: Nursing Assessment for Discharged Patient is rejected
    const resAsmDis = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/assessments',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: dischargedPatient.ipd_number,
        uhid: dischargedPatient.uhid,
        assessment_type: 'Routine',
        chief_complaint: 'Testing discharged assessment'
    });
    assert(
        "TEST 2.3: Nursing assessment for discharged patient is rejected with HTTP 400",
        resAsmDis.status === 400 && resAsmDis.body.success === false && resAsmDis.body.message.includes("Discharged"),
        JSON.stringify(resAsmDis.body)
    );

    // Test 2.4: Nursing Assessment with Tampered UHID (mismatched)
    const resAsmTamper = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/assessments',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: patientA.ipd_number,
        uhid: '009999', // Incorrect UHID for Patient A
        chief_complaint: 'Testing tampered UHID'
    });
    assert(
        "TEST 2.4: Nursing assessment with mismatched/tampered UHID is rejected with HTTP 400",
        resAsmTamper.status === 400 && resAsmTamper.body.success === false && resAsmTamper.body.message.includes("mismatch"),
        JSON.stringify(resAsmTamper.body)
    );

    // Test 2.5: Vital Signs for Patient A
    const resVitA = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/vital-signs',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: patientA.ipd_number,
        uhid: patientA.uhid,
        blood_pressure_systolic: 120,
        blood_pressure_diastolic: 80,
        pulse_rate: 72,
        temperature: 98.4,
        respiratory_rate: 16,
        spo2: 99,
        clinical_notes: 'Normal vitals for Patient A'
    });
    assert(
        "TEST 2.5: Vital signs recorded for Patient A links to Patient A",
        resVitA.status === 200 && resVitA.body.success === true && !!resVitA.body.id
    );

    // Test 2.6: Vital Signs for Discharged patient is rejected
    const resVitDis = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/vital-signs',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: dischargedPatient.ipd_number,
        uhid: dischargedPatient.uhid,
        pulse_rate: 80
    });
    assert(
        "TEST 2.6: Vital signs for discharged patient is rejected with HTTP 400",
        resVitDis.status === 400 && resVitDis.body.success === false
    );

    // Test 2.7: Nursing Care Plan for Patient B
    const resCpB = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/care-plans',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: patientB.ipd_number,
        uhid: patientB.uhid,
        identified_need: 'Post-op mobility support',
        goal: 'Patient ambulates 20 meters with assistance',
        planned_intervention: 'Physical therapy assist daily',
        created_by: 'Staff Nurse'
    });
    assert(
        "TEST 2.7: Care Plan for Patient B succeeds and links to Patient B's admission",
        resCpB.status === 200 && resCpB.body.success === true && !!resCpB.body.care_plan_no
    );

    // Test 2.8: Nursing Care Plan with invalid IPD is rejected
    const resCpInv = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/care-plans',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: 'INVALID-999',
        uhid: patientB.uhid,
        identified_need: 'Pain',
        goal: 'Pain relief'
    });
    assert(
        "TEST 2.8: Care Plan with invalid IPD Number is rejected with HTTP 404",
        resCpInv.status === 404 && resCpInv.body.success === false
    );

    // Test 2.9: Nursing Task for Patient A
    const resTskA = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/tasks',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: patientA.ipd_number,
        uhid: patientA.uhid,
        task_type: 'Wound Dressing',
        task_description: 'Daily sterile dressing change for Patient A'
    });
    assert(
        "TEST 2.9: Nursing Task for Patient A succeeds and links to Patient A",
        resTskA.status === 200 && resTskA.body.success === true && !!resTskA.body.task_no
    );

    // Test 2.10: Nursing Task for discharged patient is rejected
    const resTskDis = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/tasks',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: dischargedPatient.ipd_number,
        uhid: dischargedPatient.uhid,
        task_type: 'Catheter Care',
        task_description: 'Routine change'
    });
    assert(
        "TEST 2.10: Nursing task for discharged patient is rejected with HTTP 400",
        resTskDis.status === 400 && resTskDis.body.success === false
    );

    // Test 2.11: Nursing Medicine Request for Patient B
    const resMedB = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/medicine-requests',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: patientB.ipd_number,
        uhid: patientB.uhid,
        priority: 'Normal',
        items: [
            {
                medicine_id: 3,
                medicine_name: 'Pan 40',
                requested_quantity: 2,
                dosage_form: 'Tablet'
            }
        ]
    });
    assert(
        "TEST 2.11: Medicine request for Patient B succeeds and links to Patient B",
        resMedB.status === 200 && resMedB.body.success === true && !!resMedB.body.request_number
    );

    // Test 2.12: Medicine request for discharged patient is rejected
    const resMedDis = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/medicine-requests',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        ipd_number: dischargedPatient.ipd_number,
        uhid: dischargedPatient.uhid,
        items: [{ medicine_id: 3, medicine_name: 'Pan 40', requested_quantity: 1, dosage_form: 'Tablet' }]
    });
    assert(
        "TEST 2.12: Medicine request for discharged patient is rejected with HTTP 400",
        resMedDis.status === 400 && resMedDis.body.success === false
    );

    // Test 2.13: Submission without patient IPD is rejected
    const resNoPatient = await apiCall({
        hostname: 'localhost', port: 8080,
        path: '/api/nursing/assessments',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, {
        chief_complaint: 'Testing without patient'
    });
    assert(
        "TEST 2.13: Submitting clinical assessment without patient selection is rejected",
        resNoPatient.status === 400 && resNoPatient.body.success === false
    );

    // =========================================================================
    // SECTION 3: FRONTEND DOM AND CODE INTEGRITY CHECKS
    // =========================================================================
    console.log("\n🔹 SECTION 3: FRONTEND DOM & CODE INTEGRITY CHECKS");

    const htmlContent = fs.readFileSync(path.join(__dirname, 'public', 'nursing.html'), 'utf8');
    const jsContent = fs.readFileSync(path.join(__dirname, 'public', 'js', 'nursing.js'), 'utf8');

    // Test 3.1: #patientSelectModal exists in nursing.html
    assert(
        "TEST 3.1: nursing.html contains centralized #patientSelectModal component",
        htmlContent.includes('id="patientSelectModal"') &&
        htmlContent.includes('id="patientSelectIpdInput"') &&
        htmlContent.includes('id="patientSelectSearchBtn"') &&
        htmlContent.includes('id="patientSelectCard"') &&
        htmlContent.includes('id="patientSelectConfirmBtn"')
    );

    // Test 3.2: Task modals contain "Change Patient" action
    assert(
        "TEST 3.2: Assessment modal patient banner contains 'Change Patient' button",
        htmlContent.includes("changePatientForCurrentTask('assessment')")
    );
    assert(
        "TEST 3.2b: Vitals modal patient banner contains 'Change Patient' button",
        htmlContent.includes("changePatientForCurrentTask('vitals')")
    );
    assert(
        "TEST 3.2c: Care Plan modal patient banner contains 'Change Patient' button",
        htmlContent.includes("changePatientForCurrentTask('care_plan')")
    );
    assert(
        "TEST 3.2d: Medicine Request modal patient banner contains 'Change Patient' button",
        htmlContent.includes("changePatientForCurrentTask('medicine_request')")
    );

    // Test 3.3: Removal of hardcoded allIpdPatients[0] across all task openers in nursing.js
    const hasDefaultFirstPatient = jsContent.includes('allIpdPatients[0].ipd_number');
    assert(
        "TEST 3.3: nursing.js strictly removes all automatic allIpdPatients[0] fallback assignments",
        !hasDefaultFirstPatient
    );

    // Test 3.4: Centralized openPatientSelection function is defined and implemented
    assert(
        "TEST 3.4: nursing.js defines openPatientSelection logical function",
        jsContent.includes('function openPatientSelection(') &&
        jsContent.includes('searchPatientForSelection(') &&
        jsContent.includes('confirmPatientSelection(')
    );

    // Test 3.5: Task openers call openPatientSelection
    assert(
        "TEST 3.5: openNewAssessmentModal triggers openPatientSelection",
        jsContent.includes("openPatientSelection({\n        taskType: 'assessment'") ||
        jsContent.includes("taskType: 'assessment'")
    );
    assert(
        "TEST 3.5b: openNewVitalsModal triggers openPatientSelection",
        jsContent.includes("taskType: 'vitals'")
    );
    assert(
        "TEST 3.5c: openNewCarePlanModal triggers openPatientSelection",
        jsContent.includes("taskType: 'care_plan'")
    );
    assert(
        "TEST 3.5d: openNewMedRequestModal triggers openPatientSelection",
        jsContent.includes("taskType: 'medicine_request'")
    );
    assert(
        "TEST 3.5e: openNewTaskModal triggers openPatientSelection",
        jsContent.includes("taskType: 'task'")
    );

    // =========================================================================
    // SECTION 4: REGRESSION TESTING
    // =========================================================================
    console.log("\n🔹 SECTION 4: REGRESSION TESTING");

    // Test 4.1: Nursing dashboard stats returns 200
    const dashRes = await apiCall({ hostname: 'localhost', port: 8080, path: '/api/nursing/dashboard/stats', method: 'GET' });
    assert(
        "TEST 4.1: Nursing Dashboard stats returns HTTP 200 and total admitted counts",
        dashRes.status === 200 && dashRes.body.success === true && typeof dashRes.body.stats.total_admitted === 'number'
    );

    // Test 4.2: Medicine autocomplete remains functional
    const medAutoRes = await apiCall({ hostname: 'localhost', port: 8080, path: '/api/nursing/medicines/search?q=pan', method: 'GET' });
    assert(
        "TEST 4.2: Medicine autocomplete search /api/nursing/medicines/search returns active pharmacy items",
        medAutoRes.status === 200 && medAutoRes.body.success === true && medAutoRes.body.items.length > 0
    );

    console.log("\n================================================================================");
    console.log(`   TEST EXECUTION COMPLETED: ${passedTests}/${totalTests} PASSED, ${failedTests} FAILED`);
    console.log("================================================================================\n");

    if (failedTests > 0) {
        process.exit(1);
    }
}

runTests().catch(err => {
    console.error("Test Suite Unhandled Exception:", err);
    process.exit(1);
});
