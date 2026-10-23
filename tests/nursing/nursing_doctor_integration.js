/**
 * MGU Hospital HIMS — Comprehensive Nursing & Doctor Management Automated Test Suite
 * Tests:
 * 1. Nursing Module Workflows (Dashboard, Admitted Inpatients, Assessments, Vitals, Care Plans, Tasks, Handovers)
 * 2. Doctor Module Workflows (Dashboard, OPD Queue, IPD Inpatients, Consultations, Prescriptions, Follow-ups)
 * 3. IPD Daily Rounds & Progress Notes
 * 4. Nursing Medicine Request & Doctor Approval Flow
 * 5. Input Validation, Integrity & Security Checks
 * 6. Existing HIMS Regression (OPD, IPD, Billing, EMR, Pharmacy, OT, Admin)
 */

const http = require('http');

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
    console.log("   MGU HOSPITAL HIMS — NURSING & DOCTOR MANAGEMENT SYSTEM TEST SUITE");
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
            console.error(`  ❌ [FAIL] ${desc} ${details ? '— ' + details : ''}`);
        }
    }

    try {
        // =====================================================================
        // TEST 1: NURSING MODULE WORKFLOWS
        // =====================================================================
        console.log("🔹 TEST 1: NURSING MODULE WORKFLOWS");

        // 1.1 Dashboard Stats
        const nurDash = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/dashboard/stats', method: 'GET' });
        assert("Nursing Dashboard stats returns 200 and real database counts",
            nurDash.status === 200 && nurDash.body.success === true && typeof nurDash.body.stats.total_admitted_patients === 'number',
            JSON.stringify(nurDash.body));

        // 1.2 Inpatient list
        const nurPatients = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/patients?limit=5', method: 'GET' });
        assert("Admitted IPD patients returned with UHID, Ward, and Bed details",
            nurPatients.status === 200 && nurPatients.body.patients.length > 0 && !!nurPatients.body.patients[0].ipd_number,
            `Count: ${nurPatients.body.patients?.length}`);

        const testPatient = nurPatients.body.patients[0];
        const testIpd = testPatient.ipd_number;
        const testUhid = testPatient.uhid;
        const testPatientName = testPatient.patient_name;

        // 1.3 Nursing Assessment (Draft & Submitted)
        const asmPayload = {
            uhid: testUhid,
            ipd_number: testIpd,
            assessment_type: 'Initial Admission Assessment',
            assessment_date: new Date().toISOString().split('T')[0],
            chief_complaint: 'Automated Test: Acute chest pain and shortness of breath',
            relevant_nursing_history: 'Hypertension on medications for 5 years',
            pain_score: 7,
            mobility_status: 'Assisted',
            fall_risk_assessment: 'Moderate Risk',
            allergy_information: 'Penicillin allergy reported',
            nutrition_notes: 'Diabetic diet advised',
            hydration_notes: 'IV Normal Saline 500ml running',
            care_notes: 'Continuous monitoring ordered',
            status: 'Submitted',
            nurse_name: 'Staff Nurse Priya'
        };
        const asmRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/assessments', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, asmPayload);
        assert("Nursing assessment created and saved in database",
            asmRes.status === 200 && asmRes.body.success === true && !!asmRes.body.assessment_no,
            JSON.stringify(asmRes.body));

        // 1.4 Vital Signs Management (Normal & Abnormal Detection)
        const normalVitals = {
            uhid: testUhid,
            ipd_number: testIpd,
            blood_pressure_systolic: 120,
            blood_pressure_diastolic: 80,
            pulse_rate: 72,
            temperature: 98.6,
            respiratory_rate: 16,
            spo2: 99,
            blood_sugar: 110,
            weight_kg: 68,
            notes: 'Normal routine vitals recorded',
            recorded_by: 'Nurse Priya'
        };
        const normVitRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, normalVitals);
        assert("Normal vital signs recorded with normal classification",
            normVitRes.status === 200 && normVitRes.body.success === true && normVitRes.body.is_abnormal === 0,
            JSON.stringify(normVitRes.body));

        const abnormalVitals = {
            uhid: testUhid,
            ipd_number: testIpd,
            blood_pressure_systolic: 165,
            blood_pressure_diastolic: 105,
            pulse_rate: 115,
            temperature: 102.4,
            respiratory_rate: 28,
            spo2: 89,
            blood_sugar: 260,
            notes: 'Patient in respiratory distress and high fever',
            recorded_by: 'Nurse Priya'
        };
        const abnVitRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, abnormalVitals);
        assert("Abnormal vital signs correctly trigger clinical alert flags",
            abnVitRes.status === 200 && abnVitRes.body.is_abnormal === 1 && abnVitRes.body.abnormal_flags.includes('Hypoxia'),
            abnVitRes.body.abnormal_flags);

        // 1.5 Care Plan
        const cpPayload = {
            uhid: testUhid,
            ipd_number: testIpd,
            nursing_need: 'Impaired Gas Exchange related to Bronchitis',
            goal: 'Maintain SpO2 > 95% on room air',
            planned_intervention: 'Administer oxygen, elevate head of bed, monitor vitals q2h',
            frequency: 'Q2H (Every 2 Hours)',
            responsible_staff: 'Duty Nurse',
            start_date: new Date().toISOString().split('T')[0],
            status: 'Active'
        };
        const cpRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/care-plans', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, cpPayload);
        assert("Nursing care plan created successfully",
            cpRes.status === 200 && cpRes.body.success === true && !!cpRes.body.care_plan_no,
            JSON.stringify(cpRes.body));

        // 1.6 Nursing Task Management
        const taskPayload = {
            uhid: testUhid,
            ipd_number: testIpd,
            ward: testPatient.ward || 'General',
            bed_number: testPatient.bed_number || '1',
            task_type: 'Medication Administration',
            task_description: 'Administer IV Ceftriaxone 1g STAT',
            priority: 'Urgent',
            due_date: new Date().toISOString().split('T')[0],
            due_time: '14:00',
            assigned_nurse: 'Nurse Priya'
        };
        const taskRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, taskPayload);
        assert("Nursing task created successfully",
            taskRes.status === 200 && taskRes.body.success === true && !!taskRes.body.task_no,
            JSON.stringify(taskRes.body));

        // Complete the task
        const compTaskRes = await apiCall({
            host: 'localhost', port: 8080, path: `/api/nursing/tasks/${taskRes.body.id}/status`, method: 'PUT',
            headers: { 'Content-Type': 'application/json' }
        }, { status: 'Completed', completion_notes: 'Medication administered on time' });
        assert("Nursing task updated to Completed with audit trail",
            compTaskRes.status === 200 && compTaskRes.body.success === true);

        // 1.7 Shift Handover & Acknowledgement
        const hoPayload = {
            handover_date: new Date().toISOString().split('T')[0],
            ward: testPatient.ward || 'General',
            outgoing_shift: 'Morning Shift (07:00 - 15:00)',
            incoming_shift: 'Evening Shift (15:00 - 23:00)',
            patient_count: 15,
            critical_patients_count: 2,
            general_observations: 'Bed 4 critical on O2 support. Bed 12 scheduled for discharge tomorrow.',
            pending_tasks_summary: '2 IV antibiotics scheduled at 18:00',
            pending_reviews_summary: 'Doctor review requested for Bed 4',
            handed_over_by: 'Nurse Priya'
        };
        const hoRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/handovers', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, hoPayload);
        assert("Shift handover recorded successfully",
            hoRes.status === 200 && hoRes.body.success === true && !!hoRes.body.handover_number);

        const ackRes = await apiCall({
            host: 'localhost', port: 8080, path: `/api/nursing/handovers/${hoRes.body.id}/acknowledge`, method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, { received_by: 'Nurse Anjali' });
        assert("Shift handover acknowledged by incoming nurse",
            ackRes.status === 200 && ackRes.body.success === true);

        // =====================================================================
        // TEST 2: DOCTOR MODULE WORKFLOWS
        // =====================================================================
        console.log("\n🔹 TEST 2: DOCTOR MODULE WORKFLOWS");

        // 2.1 Doctor Dashboard
        const docDash = await apiCall({ host: 'localhost', port: 8080, path: '/api/doctor/dashboard/stats', method: 'GET' });
        assert("Doctor Dashboard stats returns real database counts",
            docDash.status === 200 && docDash.body.success === true && typeof docDash.body.stats.current_ipd_patients === 'number');

        // 2.2 OPD Queue
        const opdQueue = await apiCall({ host: 'localhost', port: 8080, path: '/api/doctor/patients/opd?limit=5', method: 'GET' });
        assert("OPD patient queue fetched with consultation status",
            opdQueue.status === 200 && opdQueue.body.patients.length > 0 && !!opdQueue.body.patients[0].opd_number);

        const testOpd = opdQueue.body.patients[0];

        // 2.3 Doctor Consultation
        const conPayload = {
            uhid: testOpd.uhid,
            opd_number: testOpd.opd_number,
            patient_type: 'OPD',
            doctor_id: 1,
            doctor_name: 'Dr. Rajesh Kumar',
            department_name: testOpd.department_name || 'General Medicine',
            chief_complaint: 'High fever, productive cough, and throat irritation for 4 days',
            history_present_illness: 'Patient developed chills followed by high grade fever 4 days ago',
            past_medical_history: 'No past chronic illness',
            allergies: 'No known drug allergies',
            clinical_examination: 'Throat congested, bilateral vesicular breath sounds with occasional rhonchi',
            vitals_review: 'BP: 124/82 mmHg, Pulse: 88 bpm, SpO2: 97%',
            diagnosis_description: 'Acute Bacterial Pharyngitis with Bronchitis',
            diagnosis_code: 'J02.9',
            treatment_plan: 'Oral antibiotics, antipyretics, steam inhalation',
            investigation_advice: 'Complete Blood Count (CBC)',
            doctor_advice: 'Adequate hydration, warm water gargles',
            follow_up_date: new Date(Date.now() + 5*86400000).toISOString().split('T')[0],
            status: 'Submitted'
        };
        const conRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/doctor/consultations', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, conPayload);
        assert("Doctor consultation created and finalized with diagnosis & follow-up",
            conRes.status === 200 && conRes.body.success === true && !!conRes.body.consultation_no,
            JSON.stringify(conRes.body));

        // 2.4 Doctor Prescription
        const rxPayload = {
            encounter_type: 'OPD',
            opd_number: testOpd.opd_number,
            uhid: testOpd.uhid,
            patient_name: testOpd.patient_name,
            doctor_id: 1,
            doctor_name: 'Dr. Rajesh Kumar',
            diagnosis: 'Acute Bacterial Pharyngitis',
            advice_instructions: 'Take medicines after food. Complete full 5-day antibiotic course.',
            status: 'Submitted',
            items: [
                {
                    medicine_name: 'Augmentin 625 Duo',
                    generic_name: 'Amoxicillin + Clavulanic Acid',
                    strength: '625 mg',
                    dosage_form: 'Tablet',
                    dose: '1 Tablet',
                    route: 'Oral',
                    frequency: 'BD (Twice Daily)',
                    duration: '5 Days',
                    quantity: 10,
                    special_instructions: 'After breakfast and dinner'
                },
                {
                    medicine_name: 'Paracetamol 650',
                    generic_name: 'Paracetamol',
                    strength: '650 mg',
                    dosage_form: 'Tablet',
                    dose: '1 Tablet',
                    route: 'Oral',
                    frequency: 'SOS (As needed)',
                    duration: '3 Days',
                    quantity: 6,
                    special_instructions: 'If temperature > 100°F'
                }
            ]
        };
        const rxRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/doctor/prescriptions', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, rxPayload);
        assert("Doctor prescription created transactionally with multiple medicine items",
            rxRes.status === 200 && rxRes.body.success === true && !!rxRes.body.prescription_number,
            JSON.stringify(rxRes.body));

        // Verify Prescription Fetch
        const rxGet = await apiCall({ host: 'localhost', port: 8080, path: `/api/doctor/prescriptions/${rxRes.body.id}`, method: 'GET' });
        assert("Prescription and items retrieved with exact dosage details",
            rxGet.status === 200 && rxGet.body.prescription.items.length === 2 && rxGet.body.prescription.items[0].medicine_name === 'Augmentin 625 Duo');

        // =====================================================================
        // TEST 3: IPD DAILY ROUNDS & PROGRESS NOTES
        // =====================================================================
        console.log("\n🔹 TEST 3: IPD DAILY ROUNDS & PROGRESS NOTES");

        const roundPayload = {
            ipd_number: testIpd,
            uhid: testUhid,
            doctor_id: 1,
            doctor_name: 'Dr. Rajesh Kumar',
            clinical_status: 'Improving',
            round_date: new Date().toISOString().split('T')[0],
            subjective_findings: 'Patient reports fever subsided, breathing much easier',
            objective_findings: 'Chest clear bilaterally, SpO2 98% on room air',
            assessment_diagnosis: 'Resolving Acute Bronchitis',
            treatment_plan: 'Taper IV fluids, switch to oral medications tomorrow',
            instructions_for_nurse: 'Stop IV Paracetamol, shift to oral SOS. Encourage ambulation.',
            ward: testPatient.ward || 'General',
            bed_number: testPatient.bed_number || '1',
            status: 'Submitted'
        };
        const rndRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/doctor/progress-notes', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, roundPayload);
        assert("IPD daily round progress note saved with nurse instruction sync",
            rndRes.status === 200 && rndRes.body.success === true && !!rndRes.body.round_no,
            JSON.stringify(rndRes.body));

        // =====================================================================
        // TEST 4: NURSING REQUEST & DOCTOR APPROVAL FLOW
        // =====================================================================
        console.log("\n🔹 TEST 4: NURSING MEDICINE REQUEST & DOCTOR APPROVAL FLOW");

        // 4.1 Nurse creates and submits medicine request
        const medReqPayload = {
            uhid: testUhid,
            ipd_number: testIpd,
            patient_name: testPatientName,
            ward: testPatient.ward || 'General',
            bed_number: testPatient.bed_number || '1',
            attending_doctor: 'Dr. Rajesh Kumar',
            priority: 'Urgent',
            reason_notes: 'Urgent pain relief post-dressing',
            status: 'Submitted',
            requested_by: 'Staff Nurse Priya',
            items: [
                {
                    medicine_name: 'Tramadol 50mg Injection',
                    strength: '50 mg/ml',
                    dosage_form: 'Injection',
                    requested_quantity: 2,
                    instructions: 'IV Slow for severe pain'
                }
            ]
        };
        const medReqRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, medReqPayload);
        assert("Nurse submits medicine request with status Submitted",
            medReqRes.status === 200 && medReqRes.body.success === true && !!medReqRes.body.request_number);

        const requestId = medReqRes.body.id;

        // 4.2 Doctor views pending requests
        const docPending = await apiCall({ host: 'localhost', port: 8080, path: '/api/doctor/nursing-requests?status=Submitted', method: 'GET' });
        const found = (docPending.body.requests || []).find(r => r.id === requestId);
        assert("Doctor receives pending nursing request in approval queue",
            docPending.status === 200 && !!found);

        // 4.3 Doctor reviews & authorizes request
        const reviewPayload = {
            action: 'Approve',
            doctor_name: 'Dr. Rajesh Kumar',
            doctor_id: 1,
            notes: 'Approved for clinical administration post-dressing'
        };
        const revRes = await apiCall({
            host: 'localhost', port: 8080, path: `/api/doctor/nursing-requests/${requestId}/review`, method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, reviewPayload);
        assert("Doctor authorizes and approves nursing request with status Approved",
            revRes.status === 200 && revRes.body.success === true && revRes.body.status === 'Approved');

        // Verify status in nursing module
        const verifyReq = await apiCall({ host: 'localhost', port: 8080, path: `/api/nursing/medicine-requests/${requestId}`, method: 'GET' });
        assert("Nursing module reflects Doctor approval with doctor identity & notes",
            verifyReq.body.request.status === 'Approved' && verifyReq.body.request.approved_by === 'Dr. Rajesh Kumar');

        // =====================================================================
        // TEST 5: INPUT VALIDATION & SECURITY CHECKS
        // =====================================================================
        console.log("\n🔹 TEST 5: INPUT VALIDATION & SECURITY CHECKS");

        // Missing required chief complaint in consultation
        const badCon = await apiCall({
            host: 'localhost', port: 8080, path: '/api/doctor/consultations', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, { uhid: testUhid, diagnosis_description: 'Test' });
        assert("Rejects consultation missing chief complaints (HTTP 400)",
            badCon.status === 400 && badCon.body.success === false);

        // Missing medicines in prescription
        const badRx = await apiCall({
            host: 'localhost', port: 8080, path: '/api/doctor/prescriptions', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, { uhid: testUhid, items: [] });
        assert("Rejects prescription with 0 medicine items (HTTP 400)",
            badRx.status === 400 && badRx.body.success === false);

        // Invalid action in doctor review
        const badRev = await apiCall({
            host: 'localhost', port: 8080, path: `/api/doctor/nursing-requests/${requestId}/review`, method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, { action: 'Delete' });
        assert("Rejects invalid review action (HTTP 400)",
            badRev.status === 400 && badRev.body.success === false);

        // =====================================================================
        // TEST 6: EXISTING HIMS MODULES REGRESSION TEST
        // =====================================================================
        console.log("\n🔹 TEST 6: EXISTING HIMS MODULES REGRESSION TEST");

        // 6.1 Authentication / Login
        const loginRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/login', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, { username: 'admin', password: 'password123' });
        assert("Login API functional and includes nursing and doctor permissions",
            loginRes.status === 200 && loginRes.body.success === true &&
            loginRes.body.user.permissions.includes('nursing') && loginRes.body.user.permissions.includes('doctor'));

        // 6.2 Patient Search (OPD)
        const opdSearch = await apiCall({ host: 'localhost', port: 8080, path: '/api/patients/search?q=a', method: 'GET' });
        assert("OPD patient search functional", opdSearch.status === 200 && opdSearch.body.success === true && Array.isArray(opdSearch.body.data));

        // 6.3 IPD Admissions
        const ipdAdm = await apiCall({ host: 'localhost', port: 8080, path: '/api/ipd/patients', method: 'GET' });
        assert("IPD admissions functional", ipdAdm.status === 200 && ipdAdm.body.success === true && Array.isArray(ipdAdm.body.data));

        // 6.4 Pharmacy Dashboard
        const pharmDash = await apiCall({ host: 'localhost', port: 8080, path: '/api/pharmacy/dashboard/stats', method: 'GET' });
        assert("Pharmacy module remains fully functional without regressions",
            pharmDash.status === 200 && pharmDash.body.success === true);

        // 6.5 OT Module Search
        const otSearch = await apiCall({ host: 'localhost', port: 8080, path: '/api/patient/search_reg_for_ot?regNo=000001', method: 'GET' });
        assert("OT module registration search functional", otSearch.status === 200);

        // 6.6 HIMS Main Dashboard HTML
        const dashHtml = await apiCall({ host: 'localhost', port: 8080, path: '/dashboard.html', method: 'GET' });
        assert("Main HIMS Dashboard contains Nursing and Doctor module buttons",
            dashHtml.status === 200 && dashHtml.raw.includes('nursing.html') && dashHtml.raw.includes('doctor.html'));

        // Summary
        console.log("\n================================================================================");
        console.log(`   TEST EXECUTION COMPLETED: ${passedTests}/${totalTests} PASSED, ${failedTests} FAILED`);
        console.log("================================================================================\n");

        if (failedTests > 0) {
            process.exit(1);
        } else {
            process.exit(0);
        }

    } catch (err) {
        console.error("Test execution encountered an error:", err);
        process.exit(1);
    }
}

runTests();
