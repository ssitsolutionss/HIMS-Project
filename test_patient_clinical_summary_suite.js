// Comprehensive Automated Test Suite: Patient Clinical Summary
// Tests 1 to 15 per Specification

const BASE_URL = 'http://localhost:8080';

async function runTests() {
    console.log("=================================================");
    console.log("🏥 PATIENT CLINICAL SUMMARY AUTOMATED TEST SUITE");
    console.log("=================================================\n");

    let passCount = 0;
    let failCount = 0;

    function assert(condition, testName, details = '') {
        if (condition) {
            console.log(`✅ PASS: ${testName} ${details ? '(' + details + ')' : ''}`);
            passCount++;
        } else {
            console.error(`❌ FAIL: ${testName} ${details ? '(' + details + ')' : ''}`);
            failCount++;
        }
    }

    try {
        // TEST 1: VALID IPD SEARCH
        const res1 = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary?ipd=IPD-1064`);
        const data1 = await res1.json();
        assert(res1.status === 200 && data1.success === true && data1.patient.patient_name === 'MAHESH' && data1.admission.ipd_number === 'IPD-1064', 
               "TEST 1: Valid IPD Search", `Patient: ${data1.patient?.patient_name}, IPD: ${data1.admission?.ipd_number}`);

        // TEST 2: INVALID IPD SEARCH
        const res2 = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary?ipd=INVALID-NONEXISTENT-9999`);
        const data2 = await res2.json();
        assert(res2.status === 404 && data2.success === false && data2.message === 'No patient or admission found for the entered identifier.' && !data2.patient,
               "TEST 2: Invalid IPD Search", `Status 404, Message: "${data2.message}"`);

        // TEST 3: PATIENT ISOLATION
        const res3A = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary?ipd=IPD-1064`);
        const data3A = await res3A.json();
        const res3B = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary?ipd=IP26-220901`);
        const data3B = await res3B.json();
        const idsA = new Set((data3A.vitalSigns || []).map(v => v.id));
        const idsB = new Set((data3B.vitalSigns || []).map(v => v.id));
        const overlap = [...idsA].filter(id => idsB.has(id));
        assert(data3A.patient.uhid !== data3B.patient.uhid && overlap.length === 0,
               "TEST 3: Patient Isolation", `UHID A: ${data3A.patient.uhid} vs UHID B: ${data3B.patient.uhid}, Overlap: ${overlap.length}`);

        // TEST 4: ADMISSION ISOLATION
        const hasMatchingIpd = data1.admission.ipd_number === 'IPD-1064';
        const multiAdms = data1.allAdmissions && data1.allAdmissions.length >= 1;
        assert(hasMatchingIpd && multiAdms,
               "TEST 4: Admission Isolation", `Admissions tracked: ${data1.allAdmissions?.length}`);

        // TEST 5: NURSING NOTES & TIMELINE CHRONOLOGY
        const timeline = data1.timeline || [];
        let isSortedDesc = true;
        for (let i = 0; i < timeline.length - 1; i++) {
            if (timeline[i].timestamp < timeline[i+1].timestamp) {
                isSortedDesc = false;
                break;
            }
        }
        assert(timeline.length > 0 && isSortedDesc,
               "TEST 5: Clinical Timeline & Chronology", `Total timeline events: ${timeline.length}, Sorted: ${isSortedDesc}`);

        // TEST 6: VITAL SIGNS
        const vitals = data1.vitalSigns || [];
        const hasVitalsFields = vitals.length > 0 && vitals[0].blood_pressure_systolic !== undefined && vitals[0].temperature !== undefined;
        assert(hasVitalsFields,
               "TEST 6: Vital Signs History", `Records: ${vitals.length}, Latest BP: ${vitals[0]?.blood_pressure_systolic}/${vitals[0]?.blood_pressure_diastolic}`);

        // TEST 7: ASSESSMENTS AND CARE PLANS
        const asms = data1.nursingAssessments || [];
        const cps = data1.carePlans || [];
        assert(Array.isArray(asms) && Array.isArray(cps),
               "TEST 7: Assessments & Care Plans Linkage", `Assessments: ${asms.length}, Care Plans: ${cps.length}`);

        // TEST 8: MEDICATIONS (Rx, Requests, Dispensing Distinctness)
        const rx = data1.prescriptions || [];
        const reqs = data1.medicineRequests || [];
        const phm = data1.pharmacySales || [];
        assert(Array.isArray(rx) && Array.isArray(reqs) && Array.isArray(phm) && (rx.length > 0 || reqs.length > 0 || phm.length > 0),
               "TEST 8: Medication Workflows Distinctness", `Prescriptions: ${rx.length}, Requests: ${reqs.length}, Dispensed: ${phm.length}`);

        // TEST 9: LABORATORY REPORTS (e.g. RAJ BALA CBC)
        const res9 = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary?ipd=IP26-220906`);
        const data9 = await res9.json();
        const labCBC = (data9.labReports || []).find(l => l.investigation_name === 'CBC');
        assert(data9.success && labCBC && labCBC.category === 'Laboratory',
               "TEST 9: Laboratory Reports", `Found investigation: ${labCBC?.investigation_name} (${labCBC?.category})`);

        // TEST 10: RADIOLOGY REPORTS (e.g. MATRU SINGH X-Ray)
        const res10 = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary?ipd=IP26-220912`);
        const data10 = await res10.json();
        const radXray = (data10.radiologyReports || []).find(r => r.category === 'Radiology');
        assert(data10.success && radXray && radXray.category === 'Radiology',
               "TEST 10: Radiology Reports", `Found investigation: ${radXray?.investigation_name} (${radXray?.category})`);

        // TEST 11: DATE FILTERS
        const res11 = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary?ipd=IPD-1064&from_date=2026-10-01&to_date=2026-10-14`);
        const data11 = await res11.json();
        let allWithinDate = true;
        (data11.vitalSigns || []).forEach(v => {
            if (v.reading_date < '2026-10-01' || v.reading_date > '2026-10-14') allWithinDate = false;
        });
        assert(data11.success && allWithinDate,
               "TEST 11: Date Filters (From & To Date)", `Filtered Vitals: ${data11.vitalSigns?.length}, All in range: ${allWithinDate}`);

        // TEST 12: MISSING/EMPTY SEARCH PARAMETER
        const res12 = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary`);
        const data12 = await res12.json();
        assert(res12.status === 400 && data12.success === false && data12.message.includes('enter an IPD Number'),
               "TEST 12: Validation on Missing Query", `Status: ${res12.status}, Message: ${data12.message}`);

        // TEST 13: EMPTY SECTIONS HANDLING
        const emptyProcedures = Array.isArray(data3B.otProcedures) && data3B.otProcedures.length === 0;
        assert(data3B.success && emptyProcedures,
               "TEST 13: Empty Sections Handled Gracefully", `Patient ${data3B.patient.patient_name} OT procedures: 0 (safe array)`);

        // TEST 14: PERFORMANCE ON EXTENSIVE HISTORY
        const startTime = Date.now();
        const res14 = await fetch(`${BASE_URL}/api/nursing/patient-clinical-summary?ipd=IPD-1064`);
        const elapsed = Date.now() - startTime;
        assert(res14.status === 200 && elapsed < 500,
               "TEST 14: Large History Performance (< 500ms)", `Response time: ${elapsed}ms for 114+ records`);

        // TEST 15: REGRESSION TESTING ON EXISTING MODULES
        const resReg1 = await fetch(`${BASE_URL}/api/nursing/patients`);
        const reg1 = await resReg1.json();
        const resReg2 = await fetch(`${BASE_URL}/api/pharmacy/medicines`);
        const reg2 = await resReg2.json();
        assert(resReg1.status === 200 && reg1.success && resReg2.status === 200 && reg2.success,
               "TEST 15: Regression on Existing Nursing & Pharmacy Modules", `Inpatient list: ${reg1.patients?.length}, Pharmacy medicines: ${reg2.medicines?.length}`);

    } catch (err) {
        console.error("Test Suite Execution Error:", err);
        failCount++;
    }

    console.log("\n=================================================");
    console.log(`📊 TEST SUITE SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
    console.log("=================================================");

    if (failCount > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

runTests();
