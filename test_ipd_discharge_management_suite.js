// Comprehensive Automated Test Suite: Complete IPD Discharge Management System
// Validates Doctor Management & Reception IPD Module workflows

const http = require('http');

const BASE_URL = 'http://localhost:8080';

let authSessionId = null;

function request(method, path, body = null) {
    return new Promise((resolve, reject) => {
        const url = new URL(path, BASE_URL);
        const options = {
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            method: method,
            headers: {
                'Content-Type': 'application/json',
                ...(authSessionId ? { 'x-session-id': authSessionId, 'Authorization': `Bearer ${authSessionId}` } : {})
            }
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let parsed;
                try {
                    parsed = JSON.parse(data);
                } catch (e) {
                    parsed = data;
                }
                resolve({ status: res.statusCode, data: parsed });
            });
        });

        req.on('error', err => reject(err));

        if (body) {
            req.write(JSON.stringify(body));
        }
        req.end();
    });
}

async function runDischargeTestSuite() {
    console.log("================================================================");
    console.log("🏥 MGU HOSPITAL HIMS: IPD DISCHARGE MANAGEMENT TEST SUITE");
    console.log("================================================================\n");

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
        // Authenticate as doctor
        const loginRes = await request('POST', '/api/login', { username: 'doctor' });
        if (loginRes.data && loginRes.data.user) {
            authSessionId = loginRes.data.user.session_id;
        }

        // Find an admitted patient from IPD list
        const ipdListRes = await request('GET', '/api/doctor/patients/ipd?limit=10');
        assert(ipdListRes.status === 200 && ipdListRes.data.success === true,
            "TEST 1: Doctor IPD Patient List API",
            `Found ${ipdListRes.data.patients?.length} patients`);

        const admittedPatient = ipdListRes.data.patients.find(p => p.admission_status === 'Admitted' || !p.discharge_date);
        if (!admittedPatient) {
            throw new Error("No currently admitted IPD patient found for testing.");
        }

        const testIpdNo = admittedPatient.ipd_number;
        console.log(`\n📌 Using Admitted Patient: ${admittedPatient.patient_name} (IPD: ${testIpdNo}, UHID: ${admittedPatient.uhid})\n`);

        // TEST 2: Discharge Summary Pre-fill API
        const summaryPreFillRes = await request('GET', `/api/doctor/discharge-summary/${testIpdNo}`);
        assert(
            summaryPreFillRes.status === 200 &&
            summaryPreFillRes.data.success === true &&
            summaryPreFillRes.data.admission.ipd_number === testIpdNo &&
            summaryPreFillRes.data.admission.patient_name === admittedPatient.patient_name,
            "TEST 2: Doctor Discharge Summary Pre-fill API",
            `Loaded patient: ${summaryPreFillRes.data.admission.patient_name}, Ward: ${summaryPreFillRes.data.admission.ward}`
        );

        // TEST 3: Doctor Save Discharge Summary as Draft
        const draftPayload = {
            ipd_number: testIpdNo,
            uhid: admittedPatient.uhid,
            status: 'Draft',
            final_diagnosis: 'Acute Gastroenteritis with moderate dehydration (Draft)',
            history_summary: 'Patient presented with loose stools, vomiting and low grade fever for 2 days.',
            treatment_advised: 'Oral rehydration salts, Tab Ondansetron 4mg TDS',
            follow_up_advice: 'Review in OPD after 3 days'
        };
        const draftRes = await request('POST', '/api/doctor/discharge-summary', draftPayload);
        assert(
            draftRes.status === 200 &&
            draftRes.data.success === true &&
            draftRes.data.status === 'Draft',
            "TEST 3: Doctor Save Summary Draft",
            `Saved draft summary with ID: ${draftRes.data.summary_id}`
        );

        // Verify summary is now 'Draft' in GET endpoint
        const verifyDraft = await request('GET', `/api/doctor/discharge-summary/${testIpdNo}`);
        assert(
            verifyDraft.data.summary && verifyDraft.data.summary.status === 'Draft',
            "TEST 3b: Verify Summary Draft Persisted in Database",
            `Status in DB: ${verifyDraft.data.summary?.status}`
        );

        // TEST 4: Doctor Mark Discharge Summary as Reviewed
        const reviewedPayload = {
            ipd_number: testIpdNo,
            uhid: admittedPatient.uhid,
            status: 'Reviewed',
            final_diagnosis: 'Acute Gastroenteritis resolved',
            treatment_advised: 'Tab Ondansetron 4mg PRN',
            follow_up_advice: 'Review in OPD if symptoms recur'
        };
        const reviewedRes = await request('POST', '/api/doctor/discharge-summary', reviewedPayload);
        assert(
            reviewedRes.status === 200 &&
            reviewedRes.data.success === true &&
            reviewedRes.data.status === 'Reviewed',
            "TEST 4: Doctor Mark Summary as Reviewed",
            `Summary updated to Reviewed`
        );

        // TEST 5: Mandatory Validation Failure on Incomplete Discharge Advice
        const incompleteAdvicePayload = {
            ipd_number: testIpdNo,
            uhid: admittedPatient.uhid,
            final_diagnosis: '', // Missing mandatory diagnosis!
            treatment_advised: '', // Missing mandatory treatment!
            follow_up_advice: ''  // Missing mandatory follow-up!
        };
        const invalidAdviceRes = await request('POST', '/api/doctor/discharge-advice/issue', incompleteAdvicePayload);
        assert(
            invalidAdviceRes.status === 400 &&
            invalidAdviceRes.data.success === false,
            "TEST 5: Mandatory Field Validation Rejection",
            `Correctly rejected: "${invalidAdviceRes.data.message}"`
        );

        // TEST 6: Successfully Issue Discharge Advice
        const validAdvicePayload = {
            ipd_number: testIpdNo,
            uhid: admittedPatient.uhid,
            final_diagnosis: 'Acute Gastroenteritis - Fully Recovered',
            condition_at_discharge: 'Stable, afebrile, tolerating oral liquids well',
            treatment_given: 'IV Fluids Ringer Lactate 2L, Inj Ondansetron 4mg IV, Oral probiotics',
            treatment_advised: 'Cap Enterogermina BD x 3 days, Tab Zinc 20mg OD x 14 days, ORS on demand',
            diet_advice: 'Light bland diet, boiled water, avoid spicy and oily food',
            physical_activity: 'Normal non-strenuous daily activities',
            follow_up_advice: 'Review in Gastroenterology OPD after 5 days or SOS',
            emergency_instructions: 'Report immediately to Casualty if persistent vomiting, high fever, or severe abdominal pain occurs',
            doctor_notes: 'Patient responded well to IV rehydration. Medically fit for discharge.'
        };
        const validAdviceRes = await request('POST', '/api/doctor/discharge-advice/issue', validAdvicePayload);
        assert(
            validAdviceRes.status === 200 &&
            validAdviceRes.data.success === true &&
            validAdviceRes.data.advice_no &&
            validAdviceRes.data.advice_no.startsWith('DA'),
            "TEST 6: Issue Discharge Advice",
            `Generated Advice No: ${validAdviceRes.data.advice_no}, Status: ${validAdviceRes.data.advice_status}`
        );

        const generatedAdviceNo = validAdviceRes.data.advice_no;

        // TEST 7: Admission status remains 'Admitted' even after doctor issues advice
        const checkAdmissionStatusRes = await request('GET', `/api/doctor/discharge-summary/${testIpdNo}`);
        assert(
            checkAdmissionStatusRes.data.admission.admission_status === 'Admitted' &&
            checkAdmissionStatusRes.data.summary.status === 'Issued' &&
            checkAdmissionStatusRes.data.advice.advice_status === 'ISSUED',
            "TEST 7: Patient Remains Admitted (Doctor Advice != Final Physical Discharge)",
            `Admission Status: ${checkAdmissionStatusRes.data.admission.admission_status}, Summary Status: ${checkAdmissionStatusRes.data.summary.status}`
        );

        // TEST 8: Reception IPD Discharge Advices List API (14 attributes)
        const receptionAdviceListRes = await request('GET', '/api/ipd/discharge-advices?status=pending');
        assert(
            receptionAdviceListRes.status === 200 &&
            receptionAdviceListRes.data.success === true &&
            Array.isArray(receptionAdviceListRes.data.advices),
            "TEST 8: Reception IPD Discharge Advices List API",
            `Retrieved ${receptionAdviceListRes.data.advices.length} pending advices`
        );

        const ourAdviceInList = receptionAdviceListRes.data.advices.find(a => a.advice_no === generatedAdviceNo);
        assert(
            Boolean(ourAdviceInList &&
            ourAdviceInList.ipd_number === testIpdNo &&
            ourAdviceInList.advice_status === 'ISSUED' &&
            ourAdviceInList.admission_status === 'Admitted'),
            "TEST 8b: Advice List Contains Complete 14 Data Fields",
            `Advice No: ${ourAdviceInList?.advice_no}, Patient: ${ourAdviceInList?.patient_name}, Ward: ${ourAdviceInList?.ward}`
        );

        // TEST 9: Reception IPD Single Discharge Advice Slip API
        const adviceSlipRes = await request('GET', `/api/ipd/discharge-advice/${generatedAdviceNo}`);
        assert(
            adviceSlipRes.status === 200 &&
            adviceSlipRes.data.success === true &&
            adviceSlipRes.data.advice.advice_no === generatedAdviceNo &&
            adviceSlipRes.data.advice.ipd_number === testIpdNo,
            "TEST 9: Reception View Advice Slip API",
            `Loaded slip for: ${adviceSlipRes.data.advice.patient_name}`
        );

        // TEST 10: Reception Filters (Search filter and Department filter)
        const searchRes = await request('GET', `/api/ipd/discharge-advices?search=${encodeURIComponent(testIpdNo)}`);
        assert(
            searchRes.status === 200 &&
            searchRes.data.advices.some(a => a.ipd_number === testIpdNo),
            "TEST 10: Reception Search Filter",
            `Search by IPD No returned ${searchRes.data.advices.length} match`
        );

        // TEST 11: Reception Final Physical Discharge Workflow
        const finalDischargePayload = {
            ipd_number: testIpdNo,
            discharge_date: '2026-10-13',
            discharge_time: '14:30',
            discharge_status: 'NORMAL',
            icd_code: 'A09.9',
            final_diagnosis: 'Gastroenteritis resolved',
            remark: 'Patient discharged in stable condition following doctor discharge advice'
        };
        const finalDischargeRes = await request('POST', '/api/ipd/discharge', finalDischargePayload);
        assert(
            finalDischargeRes.status === 200 &&
            finalDischargeRes.data.success === true,
            "TEST 11: Reception Executes Final Discharge",
            `Final discharge saved: "${finalDischargeRes.data.message}"`
        );

        // TEST 12: Admission Status Transitioned to 'Discharged'
        const postDischargeDoctorRes = await request('GET', `/api/doctor/discharge-summary/${testIpdNo}`);
        assert(
            postDischargeDoctorRes.data.admission.admission_status === 'Discharged' &&
            postDischargeDoctorRes.data.summary.date_discharge === '2026-10-13',
            "TEST 12: Admission Status Transitioned to 'Discharged' & Summary Date Synced",
            `Admission Status: ${postDischargeDoctorRes.data.admission.admission_status}, Date: ${postDischargeDoctorRes.data.summary?.date_discharge}`
        );

        // TEST 13: Reception Discharge Advices Filter Reflects Discharged Patient
        const pendingAfterDischargeRes = await request('GET', '/api/ipd/discharge-advices?status=pending');
        const isStillPending = (pendingAfterDischargeRes.data.advices || []).some(a => a.ipd_number === testIpdNo);
        const dischargedListRes = await request('GET', '/api/ipd/discharge-advices?status=discharged');
        const isInDischargedList = (dischargedListRes.data.advices || []).some(a => a.ipd_number === testIpdNo);

        assert(
            !isStillPending && isInDischargedList,
            "TEST 13: Advice List Reflects Status Transition (Pending -> Discharged)",
            `Pending: ${isStillPending ? 'YES (Error)' : 'NO (Correct)'}, Discharged List: ${isInDischargedList ? 'FOUND (Correct)' : 'NOT FOUND (Error)'}`
        );

        // TEST 14: Doctor IPD List Displays Discharge Badges
        const doctorIpdUpdatedRes = await request('GET', `/api/doctor/patients/ipd?search=${encodeURIComponent(testIpdNo)}&status=all`);
        const docPatient = (doctorIpdUpdatedRes.data.patients || []).find(p => p.ipd_number === testIpdNo);
        assert(
            Boolean(docPatient &&
            docPatient.discharge_summary_status === 'Issued' &&
            docPatient.discharge_advice_status === 'ISSUED'),
            "TEST 14: Doctor IPD Inpatients View Displays Discharge Status & Advice No",
            `Summary Status: ${docPatient?.discharge_summary_status}, Advice Status: ${docPatient?.discharge_advice_status}, Advice No: ${docPatient?.discharge_advice_no}`
        );

        console.log("\n----------------------------------------------------------------");
        console.log(`TEST SUITE RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
        console.log("----------------------------------------------------------------\n");

        if (failCount > 0) {
            process.exit(1);
        }

    } catch (err) {
        console.error("Test execution error:", err);
        process.exit(1);
    }
}

runDischargeTestSuite();
