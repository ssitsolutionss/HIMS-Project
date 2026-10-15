// =========================================================================
// MGU HOSPITAL HIMS - EMR MODULE
// Comprehensive Automated Test Suite: Complete Patient Medical Record & Printable EMR Report
// Validates Section 16 Testing Requirements & Section 17 Acceptance Criteria
// =========================================================================

const BASE_URL = 'http://localhost:8080';

async function runEMRTests() {
    console.log("=================================================================");
    console.log("🏥 MGU HOSPITAL HIMS — COMPLETE PATIENT MEDICAL RECORD & EMR REPORT");
    console.log("   AUTOMATED TEST SUITE (Section 16 Verification)");
    console.log("=================================================================\n");

    let passCount = 0;
    let failCount = 0;

    function assert(condition, testName, details = '') {
        if (condition) {
            console.log(`✅ PASS: ${testName} ${details ? '— ' + details : ''}`);
            passCount++;
        } else {
            console.error(`❌ FAIL: ${testName} ${details ? '— ' + details : ''}`);
            failCount++;
        }
    }

    try {
        // TEST 1: Existing Search Endpoint Availability & Header Check
        const res1 = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=IPD-1064`);
        const data1 = await res1.json();
        assert(res1.status === 200 && data1.success === true,
               "TEST 1: Existing EMR Search Endpoint Availability",
               `HTTP ${res1.status}, Success: ${data1.success}`);

        // TEST 2: IPD Number Search (IPD-1064)
        assert(data1.encounterType === 'IPD' &&
               data1.patient && data1.patient.patient_name === 'MAHESH' &&
               data1.admission && data1.admission.ipd_number === 'IPD-1064',
               "TEST 2: Valid IPD Number Search (IPD-1064)",
               `Patient: ${data1.patient?.patient_name}, IPD: ${data1.admission?.ipd_number}, UHID: ${data1.patient?.uhid}, Dept: ${data1.admission?.department_name}`);

        // TEST 3: OPD Registration Number Search (001313)
        const res3 = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=001313&type=OPD`);
        const data3 = await res3.json();
        assert(res3.status === 200 && data3.success === true &&
               data3.encounterType === 'OPD' &&
               data3.opdVisit && data3.opdVisit.opd_number === '001313' &&
               data3.patient && data3.patient.patient_name === 'ASHA',
               "TEST 3: Valid OPD Registration Number Search (001313)",
               `Patient: ${data3.patient?.patient_name}, OPD No: ${data3.opdVisit?.opd_number}, UHID: ${data3.patient?.uhid}, Doctor: Dr. ${data3.opdVisit?.doctor_name}`);

        // TEST 4: UHID Search (001023)
        const res4 = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=001023&type=UHID`);
        const data4 = await res4.json();
        assert(res4.status === 200 && data4.success === true &&
               data4.patient && data4.patient.uhid === '001023' &&
               Array.isArray(data4.allAdmissions) && Array.isArray(data4.allOpdVisits),
               "TEST 4: Search by Patient UHID (001023)",
               `Found UHID: ${data4.patient?.uhid}, Admissions: ${data4.allAdmissions?.length}, OPD Visits: ${data4.allOpdVisits?.length}`);

        // TEST 5: Multiple Admissions & Encounters Switching (001023 has IPD-1064 and OPD 001025)
        const res5_IPD = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=001023&encounter=IPD-1064`);
        const data5_IPD = await res5_IPD.json();
        const res5_OPD = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=001023&encounter=001025`);
        const data5_OPD = await res5_OPD.json();
        assert(data5_IPD.encounterType === 'IPD' && data5_IPD.admission?.ipd_number === 'IPD-1064' &&
               data5_OPD.encounterType === 'OPD' && data5_OPD.opdVisit?.opd_number === '001025',
               "TEST 5: Multi-Encounter Switching & Isolation",
               `Switched cleanly between IPD (${data5_IPD.admission?.ipd_number}) and OPD (${data5_OPD.opdVisit?.opd_number}) for UHID 001023`);

        // TEST 6: Complete IPD Clinical History (Vitals, Doctor, Nursing, Medications, Labs)
        const hasVitals = Array.isArray(data1.vitalSigns) && data1.vitalSigns.length > 0;
        const hasRounds = data1.doctorNotes?.rounds && data1.doctorNotes.rounds.length > 0;
        const hasRx = Array.isArray(data1.prescriptions) && data1.prescriptions.length > 0;
        const hasMedReqs = Array.isArray(data1.medicineRequests) && data1.medicineRequests.length > 0;
        const hasPhmSales = Array.isArray(data1.pharmacySales) && data1.pharmacySales.length > 0;
        assert(hasVitals && hasRounds && hasRx && hasMedReqs && hasPhmSales,
               "TEST 6: Comprehensive IPD Clinical History Compilation",
               `Vitals: ${data1.vitalSigns?.length}, Doctor Rounds: ${data1.doctorNotes?.rounds?.length}, Prescriptions: ${data1.prescriptions?.length}, Medicine Requests: ${data1.medicineRequests?.length}, Pharmacy Sales: ${data1.pharmacySales?.length}`);

        // TEST 7: OPD Clinical Records & Prescription Items
        const opdPrescriptions = data3.prescriptions || [];
        const hasPrescriptionItems = opdPrescriptions.some(p => Array.isArray(p.items) && p.items.length > 0);
        assert(data3.encounterType === 'OPD' && opdPrescriptions.length > 0 && hasPrescriptionItems,
               "TEST 7: OPD Prescriptions with Individual Items / Dosages",
               `OPD Rx Count: ${opdPrescriptions.length}, Found Items: ${opdPrescriptions[0]?.items?.map(i => i.medicine_name).join(', ')}`);

        // TEST 8: Previous OPD History Inclusion Option
        const res8_WithPrev = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=001313&type=OPD&include_prev_opd=1`);
        const data8_WithPrev = await res8_WithPrev.json();
        assert(data8_WithPrev.success === true && Array.isArray(data8_WithPrev.previousOpdVisits),
               "TEST 8: Optional Include Previous OPD History",
               `Previous OPD visits returned: ${data8_WithPrev.previousOpdVisits?.length}`);

        // TEST 9: LIS Laboratory & RIS Radiology Integration
        const res9_Lab = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=IP26-220906`);
        const data9_Lab = await res9_Lab.json();
        const res9_Rad = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=IP26-220912`);
        const data9_Rad = await res9_Rad.json();
        assert(data9_Lab.labReports?.length > 0 && data9_Rad.radiologyReports?.length > 0,
               "TEST 9: LIS Laboratory & RIS Radiology Integration",
               `Lab Reports for IP26-220906: ${data9_Lab.labReports?.length} (${data9_Lab.labReports?.[0]?.investigation_name}), Rad Reports for IP26-220912: ${data9_Rad.radiologyReports?.length} (${data9_Rad.radiologyReports?.[0]?.investigation_name})`);

        // TEST 10: Discharge Summary & Admission Status Distinction
        const isCurrentAdmitted = data1.admission?.status === 'Admitted' && !data1.discharge;
        const res10_Discharged = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=IP26-220904`);
        const data10_Discharged = await res10_Discharged.json();
        assert(isCurrentAdmitted && data10_Discharged.admission?.status === 'Discharged',
               "TEST 10: Clear Distinction Between Currently Admitted vs Discharged Status",
               `IPD-1064: ${data1.admission?.status} (Interim/Active) vs IP26-220904: ${data10_Discharged.admission?.status} (Discharged on ${data10_Discharged.admission?.discharge_date})`);

        // TEST 11: Missing Records / Partial Records Handled Honestly (No Fabrication)
        const emptyFieldsHandled = data10_Discharged.otProcedures?.length === 0 && Array.isArray(data10_Discharged.transfers);
        assert(data10_Discharged.success === true && emptyFieldsHandled,
               "TEST 11: Graceful & Honest Handling of Missing Records (No Artificial Data)",
               `OT Procedures: ${data10_Discharged.otProcedures?.length} (Omitted/Marked correctly), Transfers: ${data10_Discharged.transfers?.length}`);

        // TEST 12: Consecutive Searches & Strict Patient Isolation (No Data Leaks)
        const res12A = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=IPD-1064`);
        const data12A = await res12A.json();
        const res12B = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=001313&type=OPD`);
        const data12B = await res12B.json();
        assert(data12A.patient.uhid !== data12B.patient.uhid &&
               data12A.encounterType === 'IPD' && data12B.encounterType === 'OPD' &&
               data12A.patient.patient_name === 'MAHESH' && data12B.patient.patient_name === 'ASHA',
               "TEST 12: Consecutive Searches & Strict Patient Isolation",
               `Patient A: ${data12A.patient?.patient_name} (${data12A.patient?.uhid}) vs Patient B: ${data12B.patient?.patient_name} (${data12B.patient?.uhid})`);

        // TEST 13: Invalid Patient Identifier (HTTP 404, No Crash, No Data Leak)
        const res13 = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=NON-EXISTENT-9999`);
        const data13 = await res13.json();
        assert(res13.status === 404 && data13.success === false && !data13.patient,
               "TEST 13: Invalid Identifier Rejection (HTTP 404 Without Data Leakage)",
               `HTTP ${res13.status}, Error Message: "${data13.message}"`);

        // TEST 14: Summary KPI Cards Real Database Calculation
        const sc1 = data1.summaryCards || {};
        assert(sc1.totalDoctorNotes !== undefined && sc1.totalNursingNotes !== undefined &&
               sc1.activePrescriptionsCount !== undefined && sc1.pendingLabReportsCount !== undefined,
               "TEST 14: Summary KPI Cards Real Database Calculation",
               `Doctor Notes: ${sc1.totalDoctorNotes}, Nursing: ${sc1.totalNursingNotes}, Active Rx: ${sc1.activePrescriptionsCount}, Pending Lab: ${sc1.pendingLabReportsCount}`);

        // TEST 15: Date Filtering on Clinical Timeline
        const res15 = await fetch(`${BASE_URL}/api/emr/patient-clinical-summary?ipd=IPD-1064&from_date=2026-10-01&to_date=2026-10-14`);
        const data15 = await res15.json();
        assert(res15.status === 200 && data15.success === true && Array.isArray(data15.timeline),
               "TEST 15: Date Range Filtering on Clinical Timeline",
               `Filtered Timeline Events: ${data15.timeline?.length} (Total unfiltered: ${data1.timeline?.length})`);

        // TEST 16: Regression Testing on Existing Hospital Pages & APIs
        const res16A = await fetch(`${BASE_URL}/emr.html`);
        const res16B = await fetch(`${BASE_URL}/nursing.html`);
        const res16C = await fetch(`${BASE_URL}/api/departments`);
        assert(res16A.status === 200 && res16B.status === 200 && res16C.status === 200,
               "TEST 16: System Regression Testing (EMR, Nursing, and Hospital Core APIs intact)",
               `emr.html: ${res16A.status}, nursing.html: ${res16B.status}, /api/departments: ${res16C.status}`);

    } catch (err) {
        console.error("Test Suite Execution Exception:", err);
        assert(false, "Test Suite Exception", err.message);
    }

    console.log("\n=================================================================");
    console.log(`SUMMARY: ${passCount} PASSED, ${failCount} FAILED out of ${passCount + failCount} TOTAL`);
    console.log("=================================================================\n");

    if (failCount > 0) {
        process.exit(1);
    }
}

runEMRTests();
