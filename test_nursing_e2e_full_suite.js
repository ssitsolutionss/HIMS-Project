/**
 * MGU HOSPITAL HIMS - NURSING MANAGEMENT SYSTEM
 * Comprehensive End-to-End Test Suite (Workflows A - K)
 */

const http = require('http');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const BASE_URL = 'http://localhost:8080';
const db = new sqlite3.Database(path.join(__dirname, 'hims.db'));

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

function dbGet(query, params = []) {
    return new Promise((resolve, reject) => {
        db.get(query, params, (err, row) => err ? reject(err) : resolve(row));
    });
}

function dbAll(query, params = []) {
    return new Promise((resolve, reject) => {
        db.all(query, params, (err, rows) => err ? reject(err) : resolve(rows));
    });
}

function dbRun(query, params = []) {
    return new Promise((resolve, reject) => {
        db.run(query, params, function (err) {
            if (err) return reject(err);
            resolve(this);
        });
    });
}

let passCount = 0;
let failCount = 0;
const resultsLog = [];

function assert(description, condition, extraInfo = '') {
    if (condition) {
        passCount++;
        console.log(`  ✅ [PASS] ${description}`);
        resultsLog.push({ test: description, status: 'PASS', info: extraInfo });
    } else {
        failCount++;
        console.error(`  ❌ [FAIL] ${description} ${extraInfo ? '-> ' + extraInfo : ''}`);
        resultsLog.push({ test: description, status: 'FAIL', info: extraInfo });
    }
}

async function runE2ESuite() {
    console.log("================================================================================");
    console.log("   MGU HOSPITAL HIMS: NURSING MANAGEMENT SYSTEM END-TO-END VERIFICATION");
    console.log("================================================================================\n");

    const TEST_UHID = `UHID-E2E-${Date.now().toString().slice(-6)}`;
    const TEST_IPD_1 = `IPD-E2E-A-${Date.now().toString().slice(-6)}`;
    const TEST_IPD_2 = `IPD-E2E-B-${Date.now().toString().slice(-6)}`;

    try {
        // Setup isolated test patient and admission
        await dbRun(`
            INSERT INTO patients (uhid, patient_name, gender, age, age_unit, phone, patient_type, created_at)
            VALUES (?, 'E2E Testing Patient', 'Female', 32, 'Years', '9876543210', 'IPD', CURRENT_TIMESTAMP)
        `, [TEST_UHID]);

        await dbRun(`
            INSERT INTO ipd_admissions (ipd_number, uhid, department_id, ward, bed_number, admission_date, status)
            VALUES (?, ?, 1, 'General Ward', 'Bed-E2E-1', CURRENT_TIMESTAMP, 'Admitted')
        `, [TEST_IPD_1, TEST_UHID]);

        console.log(`Created Isolated Test Encounter: ${TEST_UHID} -> ${TEST_IPD_1}`);

        // =========================================================================
        // WORKFLOW A: Create a Vitals Monitoring task
        // =========================================================================
        console.log("\n🔹 WORKFLOW A: Create a Vitals Monitoring task");
        const todayDate = new Date().toLocaleDateString('en-CA');
        const createTskRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_1,
            uhid: TEST_UHID,
            task_type: 'Vitals Monitoring',
            task_description: 'Q4H Vitals Check - BP, Pulse, SpO2',
            priority: 'Normal',
            due_date: todayDate,
            due_time: '12:00',
            assigned_nurse: 'STAFF NURSE'
        });

        assert("Workflow A: Task creation API returns HTTP 200 with success: true",
            createTskRes.status === 200 && createTskRes.body.success === true);
        const taskAId = createTskRes.body.id;
        assert("Workflow A: Valid task ID returned", taskAId > 0);

        // Check database
        const taskARow = await dbGet('SELECT * FROM nursing_tasks WHERE id = ?', [taskAId]);
        assert("Workflow A [DB]: Task inserted with status 'Pending'", taskARow && taskARow.status === 'Pending');
        assert("Workflow A [DB]: Task ipd_number matches test encounter", taskARow && taskARow.ipd_number === TEST_IPD_1);
        assert("Workflow A [DB]: Task related_record_id is initially NULL", taskARow && taskARow.related_record_id === null);

        // =========================================================================
        // WORKFLOW B: Record valid vital signs
        // =========================================================================
        console.log("\n🔹 WORKFLOW B: Record valid vital signs");
        const vitalsBPayload = {
            ipd_number: TEST_IPD_1,
            uhid: TEST_UHID,
            task_id: taskAId,
            blood_pressure_systolic: 118,
            blood_pressure_diastolic: 78,
            pulse_rate: 76,
            temperature: 98.4,
            respiratory_rate: 16,
            spo2: 99,
            blood_sugar: 95,
            clinical_notes: 'Patient resting comfortably in bed. Vitals normal.'
        };

        const postVitalsBRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, vitalsBPayload);

        assert("Workflow B: Vitals submission API returns HTTP 200 with success: true",
            postVitalsBRes.status === 200 && postVitalsBRes.body.success === true);
        const vitalsBId = postVitalsBRes.body.id;
        assert("Workflow B: Valid vitals reading ID returned", vitalsBId > 0);

        // Check database for vitals
        const vitalsBRow = await dbGet('SELECT * FROM nursing_vital_signs WHERE id = ?', [vitalsBId]);
        assert("Workflow B [DB]: Vitals record exists in database with correct readings",
            vitalsBRow && vitalsBRow.blood_pressure_systolic === 118 && vitalsBRow.pulse_rate === 76);

        // =========================================================================
        // WORKFLOW C: Verify automatic completion of only the corresponding task
        // =========================================================================
        console.log("\n🔹 WORKFLOW C: Verify automatic task completion & isolation");
        assert("Workflow C: API response indicates task_completed: true",
            postVitalsBRes.body.task_completed === true);
        assert("Workflow C: API response contains completed_task with matching ID",
            postVitalsBRes.body.completed_task && postVitalsBRes.body.completed_task.id === taskAId);

        // Check DB for task A
        const taskACompletedRow = await dbGet('SELECT * FROM nursing_tasks WHERE id = ?', [taskAId]);
        assert("Workflow C [DB]: Task A status transitioned to 'Completed'",
            taskACompletedRow && taskACompletedRow.status === 'Completed');
        assert("Workflow C [DB]: Task A completed_at is populated",
            taskACompletedRow && taskACompletedRow.completed_at !== null);
        assert("Workflow C [DB]: Task A related_record_id links to vital signs record",
            taskACompletedRow && taskACompletedRow.related_record_id === vitalsBId);
        assert("Workflow C [DB]: Task A related_record_type is 'VITALS'",
            taskACompletedRow && taskACompletedRow.related_record_type === 'VITALS');

        // Isolation Check: Create two new tasks for the same patient (one vitals, one wound dressing)
        const taskC1Res = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_1, uhid: TEST_UHID,
            task_type: 'Vitals Monitoring', task_description: 'Evening Vitals Check',
            priority: 'Normal', due_date: todayDate, due_time: '18:00'
        });
        const taskC2Res = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_1, uhid: TEST_UHID,
            task_type: 'Wound Dressing', task_description: 'Surgical wound aseptic dressing',
            priority: 'High', due_date: todayDate, due_time: '16:00'
        });

        const taskC1Id = taskC1Res.body.id;
        const taskC2Id = taskC2Res.body.id;

        // Record vitals specifically for Task C1
        await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_1, uhid: TEST_UHID, task_id: taskC1Id,
            blood_pressure_systolic: 120, blood_pressure_diastolic: 80, pulse_rate: 74,
            temperature: 98.6, respiratory_rate: 18, spo2: 98
        });

        const rowC1 = await dbGet('SELECT status FROM nursing_tasks WHERE id = ?', [taskC1Id]);
        const rowC2 = await dbGet('SELECT status FROM nursing_tasks WHERE id = ?', [taskC2Id]);
        assert("Workflow C [DB]: Target Vitals Task C1 is 'Completed'", rowC1 && rowC1.status === 'Completed');
        assert("Workflow C [DB]: Non-target Task C2 remains 'Pending'", rowC2 && rowC2.status === 'Pending');

        // =========================================================================
        // WORKFLOW D: Simulate failed save and verify task remains pending
        // =========================================================================
        console.log("\n🔹 WORKFLOW D: Simulate failed save -> task remains pending");
        // Create a pending vitals task
        const taskDRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_1, uhid: TEST_UHID,
            task_type: 'Vitals Monitoring', task_description: 'Night Vitals',
            priority: 'Normal', due_date: todayDate, due_time: '22:00'
        });
        const taskDId = taskDRes.body.id;

        // Attempt vitals save with missing patient details (simulate failure)
        const failedSaveRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            task_id: taskDId,
            // Missing ipd_number & uhid -> should fail validation
            blood_pressure_systolic: 120
        });

        assert("Workflow D: Invalid vitals submission rejected with HTTP 400", failedSaveRes.status === 400);

        // Check DB: Task D must strictly remain Pending
        const taskDRow = await dbGet('SELECT * FROM nursing_tasks WHERE id = ?', [taskDId]);
        assert("Workflow D [DB]: Task D strictly remains 'Pending' after failed save",
            taskDRow && taskDRow.status === 'Pending');
        assert("Workflow D [DB]: Task D completed_at remains NULL",
            taskDRow && taskDRow.completed_at === null);

        // =========================================================================
        // WORKFLOW E: Test task creation, status filters, and date filters
        // =========================================================================
        console.log("\n🔹 WORKFLOW E: Test task creation, status filters, and date filters");
        // 1. Status Filter: Pending
        const pendingFilterRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${TEST_IPD_1}&status=Pending`, method: 'GET'
        });
        assert("Workflow E: Status filter 'Pending' returns HTTP 200", pendingFilterRes.status === 200);
        assert("Workflow E: Status filter 'Pending' contains only Pending tasks",
            pendingFilterRes.body.tasks.every(t => t.status === 'Pending') && pendingFilterRes.body.tasks.length >= 2);

        // 2. Status Filter: Completed
        const completedFilterRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${TEST_IPD_1}&status=Completed`, method: 'GET'
        });
        assert("Workflow E: Status filter 'Completed' contains only Completed tasks",
            completedFilterRes.body.tasks.every(t => t.status === 'Completed') && completedFilterRes.body.tasks.length >= 2);

        // 3. Date Presets: Today vs Yesterday
        const todayRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${TEST_IPD_1}&date_preset=Today`, method: 'GET'
        });
        assert("Workflow E: date_preset=Today returns 200 with tasks",
            todayRes.status === 200 && todayRes.body.tasks.length > 0);

        const allDatesRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${TEST_IPD_1}&date_preset=All%20Dates`, method: 'GET'
        });
        assert("Workflow E: date_preset=All Dates returns all encounter tasks",
            allDatesRes.status === 200 && allDatesRes.body.tasks.length >= 4);

        // =========================================================================
        // WORKFLOW F: Verify only currently admitted patients appear in Active Tasks
        // =========================================================================
        console.log("\n🔹 WORKFLOW F: Verify currently admitted patients in Active Tasks");
        const activeTasksRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks?scope=active&limit=100', method: 'GET'
        });
        assert("Workflow F: Active Tasks API returns HTTP 200", activeTasksRes.status === 200);
        assert("Workflow F [DB]: Every task in Active Tasks belongs to an 'Admitted' inpatient",
            activeTasksRes.body.tasks.every(t => t.admission_status === 'Admitted'));

        // =========================================================================
        // WORKFLOW G: Discharge test patient -> Verify disappearance from Active Tasks
        // =========================================================================
        console.log("\n🔹 WORKFLOW G: Discharge patient -> Verify disappearance from Active Tasks");
        // Discharge TEST_IPD_1
        await dbRun(`
            UPDATE ipd_admissions 
            SET status = 'Discharged', discharge_date = CURRENT_TIMESTAMP 
            WHERE ipd_number = ?
        `, [TEST_IPD_1]);

        // Verify DB update
        const dischAdmRow = await dbGet('SELECT status, discharge_date FROM ipd_admissions WHERE ipd_number = ?', [TEST_IPD_1]);
        assert("Workflow G [DB]: ipd_admissions status transitioned to 'Discharged'",
            dischAdmRow && dischAdmRow.status === 'Discharged');

        // Query Active Tasks view for TEST_IPD_1
        const postDischargeActiveRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${TEST_IPD_1}&scope=active`, method: 'GET'
        });
        assert("Workflow G: Discharged patient tasks DO NOT appear in Active Tasks view (0 tasks)",
            postDischargeActiveRes.status === 200 && postDischargeActiveRes.body.tasks.length === 0);

        // =========================================================================
        // WORKFLOW H: Verify that historical task records remain available
        // =========================================================================
        console.log("\n🔹 WORKFLOW H: Historical task records remain available");
        const historicalTasksRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${TEST_IPD_1}&scope=all`, method: 'GET'
        });
        assert("Workflow H: Historical view (scope=all) returns HTTP 200", historicalTasksRes.status === 200);
        assert("Workflow H: Discharged patient tasks are completely preserved in historical view",
            historicalTasksRes.body.tasks.length >= 4);
        assert("Workflow H [DB]: Historical tasks retain admission_status 'Discharged'",
            historicalTasksRes.body.tasks.every(t => t.admission_status === 'Discharged'));

        // Verify clinical vitals records remain preserved in DB
        const preservedVitals = await dbAll('SELECT * FROM nursing_vital_signs WHERE ipd_number = ?', [TEST_IPD_1]);
        assert("Workflow H [DB]: Vitals clinical records preserved after discharge", preservedVitals.length >= 2);

        // =========================================================================
        // WORKFLOW I: Re-admission encounter isolation
        // =========================================================================
        console.log("\n🔹 WORKFLOW I: Re-admission encounter isolation");
        // Create new admission encounter for the same patient (TEST_UHID)
        await dbRun(`
            INSERT INTO ipd_admissions (ipd_number, uhid, department_id, ward, bed_number, admission_date, status)
            VALUES (?, ?, 1, 'General Ward', 'Bed-E2E-2', CURRENT_TIMESTAMP, 'Admitted')
        `, [TEST_IPD_2, TEST_UHID]);

        // Query Active Tasks for the new encounter
        const readmitTasksRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${TEST_IPD_2}&scope=active`, method: 'GET'
        });
        assert("Workflow I: New admission encounter starts with 0 tasks (no bleed from old encounter)",
            readmitTasksRes.status === 200 && readmitTasksRes.body.tasks.length === 0);

        // Create a new task under the new encounter
        const newTaskNewEncounterRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_2, uhid: TEST_UHID,
            task_type: 'Vitals Monitoring', task_description: 'Re-admission Day 1 Vitals',
            priority: 'Normal', due_date: '2026-10-14'
        });
        assert("Workflow I: Task created cleanly for new re-admission encounter",
            newTaskNewEncounterRes.status === 200 && newTaskNewEncounterRes.body.success === true);

        // Check Active Tasks again for TEST_IPD_2
        const checkReadmitTask = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${TEST_IPD_2}&scope=active`, method: 'GET'
        });
        assert("Workflow I: Exactly 1 task associated with new encounter",
            checkReadmitTask.body.tasks.length === 1 && checkReadmitTask.body.tasks[0].ipd_number === TEST_IPD_2);

        // =========================================================================
        // WORKFLOW J: Medication and Procedure Task Completion Requirements
        // =========================================================================
        console.log("\n🔹 WORKFLOW J: Medication and procedure task completion requirements");
        const medTaskRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_2, uhid: TEST_UHID,
            task_type: 'Medication Administration', task_description: 'Inj Pantoprazole 40mg IV OD',
            priority: 'High', due_date: '2026-10-14'
        });
        const medTaskId = medTaskRes.body.id;

        // Save vitals - verify it DOES NOT complete medication task
        await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_2, uhid: TEST_UHID,
            blood_pressure_systolic: 120, blood_pressure_diastolic: 80, pulse_rate: 72,
            temperature: 98.6, respiratory_rate: 18, spo2: 98
        });

        const checkMedTaskDb = await dbGet('SELECT * FROM nursing_tasks WHERE id = ?', [medTaskId]);
        assert("Workflow J [DB]: Medication task is NOT completed by vitals save (remains Pending)",
            checkMedTaskDb && checkMedTaskDb.status === 'Pending');

        // Complete medication task via status endpoint
        const completeMedRes = await apiCall({
            host: 'localhost', port: 8080, path: `/api/nursing/tasks/${medTaskId}/status`, method: 'PUT',
            headers: { 'Content-Type': 'application/json' }
        }, {
            status: 'Completed',
            completion_notes: 'Medication administered by nurse via slow IV push',
            completed_by: 'NURSE MARY'
        });
        assert("Workflow J: Status update endpoint succeeds for Medication task", completeMedRes.status === 200);

        const checkMedDoneDb = await dbGet('SELECT * FROM nursing_tasks WHERE id = ?', [medTaskId]);
        assert("Workflow J [DB]: Medication task successfully transitioned to 'Completed'",
            checkMedDoneDb && checkMedDoneDb.status === 'Completed');
        assert("Workflow J [DB]: completed_by recorded as 'NURSE MARY'",
            checkMedDoneDb && checkMedDoneDb.completed_by === 'NURSE MARY');

        // =========================================================================
        // WORKFLOW K: Nursing Assessments, Care Plans, Medicine Requests, Shift Handover, Reports
        // =========================================================================
        console.log("\n🔹 WORKFLOW K: Nursing Sub-modules Regression Verification");

        // 1. Nursing Assessment
        const asmRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/assessments', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_2, uhid: TEST_UHID,
            assessment_type: 'Initial',
            chief_complaint: 'Follow-up observation post re-admission',
            pain_score: 2, pain_location: 'Abdomen', mobility_status: 'Independent',
            fall_risk_level: 'Low', status: 'Submitted', nurse_name: 'STAFF NURSE'
        });
        assert("Workflow K [Assessment]: API returns 200 with assessment_no",
            asmRes.status === 200 && asmRes.body.assessment_no !== undefined);
        const asmDb = await dbGet('SELECT * FROM nursing_assessments WHERE assessment_no = ?', [asmRes.body.assessment_no]);
        assert("Workflow K [Assessment DB]: Record saved in nursing_assessments", asmDb !== undefined);

        // 2. Nursing Care Plan
        const cpRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/care-plans', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_2, uhid: TEST_UHID,
            identified_need: 'Fluid Volume Maintenance',
            goal: 'Maintain hydration and normal electrolyte levels',
            planned_intervention: 'Monitor oral and IV fluid intake',
            frequency: 'Every 4 Hours', responsible_staff: 'STAFF NURSE',
            start_date: todayDate
        });
        assert("Workflow K [Care Plan]: API returns 200 with care_plan_no",
            cpRes.status === 200 && cpRes.body.care_plan_no !== undefined);
        const cpDb = await dbGet('SELECT * FROM nursing_care_plans WHERE care_plan_no = ?', [cpRes.body.care_plan_no]);
        assert("Workflow K [Care Plan DB]: Record saved in nursing_care_plans", cpDb !== undefined);

        // 3. Nursing Medicine Request
        // Find an active medicine in master
        const medSample = await dbGet('SELECT id, name FROM pharmacy_medicines WHERE status = "Active" LIMIT 1');
        const medReqRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: TEST_IPD_2, uhid: TEST_UHID,
            ward: 'General Ward', bed_number: 'Bed-E2E-2',
            priority: 'Routine', reason_notes: 'Re-admission treatment regimen',
            status: 'Submitted',
            items: [
                {
                    medicine_id: medSample.id,
                    medicine_name: medSample.name,
                    requested_quantity: 2,
                    dosage: '1 tab',
                    unit: 'Tablet',
                    instructions: 'Post meals'
                }
            ]
        });
        assert("Workflow K [Med Request]: API returns 200 with request_number",
            medReqRes.status === 200 && medReqRes.body.request_number !== undefined);
        const medReqDb = await dbGet('SELECT * FROM nursing_medicine_requests WHERE request_number = ?', [medReqRes.body.request_number]);
        assert("Workflow K [Med Request DB]: Record saved in nursing_medicine_requests", medReqDb !== undefined);

        // 4. Shift Handover
        const hoRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/handovers', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ward: 'General Ward',
            outgoing_shift: 'Morning', incoming_shift: 'Evening',
            patient_count: 10, critical_patients_count: 1,
            general_observations: 'Ward running smoothly. Patient in Bed-E2E-2 stable.',
            pending_tasks_summary: 'Evening vitals due at 18:00',
            pending_reviews_summary: 'Routine rounds completed',
            handed_over_by: 'NURSE JANE'
        });
        assert("Workflow K [Shift Handover]: API returns 200 with handover_number",
            hoRes.status === 200 && hoRes.body.handover_number !== undefined);
        const hoId = hoRes.body.id;
        const hoDb = await dbGet('SELECT * FROM nursing_shift_handovers WHERE id = ?', [hoId]);
        assert("Workflow K [Shift Handover DB]: Record saved in nursing_shift_handovers", hoDb !== undefined);

        // Acknowledge handover
        const ackRes = await apiCall({
            host: 'localhost', port: 8080, path: `/api/nursing/handovers/${hoId}/acknowledge`, method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, { received_by: 'NURSE SARAH' });
        assert("Workflow K [Shift Handover]: Acknowledge returns HTTP 200", ackRes.status === 200);
        const hoAckDb = await dbGet('SELECT status, received_by FROM nursing_shift_handovers WHERE id = ?', [hoId]);
        assert("Workflow K [Shift Handover DB]: Status is 'Acknowledged'", hoAckDb && hoAckDb.status === 'Acknowledged');

        // 5. Nursing Activity Report
        const reportRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/reports/activity', method: 'GET'
        });
        assert("Workflow K [Activity Report]: API returns 200 with activities array",
            reportRes.status === 200 && Array.isArray(reportRes.body.activities));
        assert("Workflow K [Activity Report]: Activity report includes recent assessment and tasks",
            reportRes.body.activities.some(a => a.ipd_number === TEST_IPD_2));

        // 6. Final Discharge of Test Encounter 2
        await dbRun(`
            UPDATE ipd_admissions 
            SET status = 'Discharged', discharge_date = CURRENT_TIMESTAMP 
            WHERE ipd_number = ?
        `, [TEST_IPD_2]);
        const finalDischCheck = await dbGet('SELECT status FROM ipd_admissions WHERE ipd_number = ?', [TEST_IPD_2]);
        assert("Workflow K [IPD Discharge DB]: Encounter 2 transitioned to 'Discharged'",
            finalDischCheck && finalDischCheck.status === 'Discharged');

        // =========================================================================
        // CLEANUP (Remove only test rows created for this test run)
        // =========================================================================
        console.log("\n🔹 CLEANUP: Purging isolated test entities");
        await dbRun('DELETE FROM nursing_vital_signs WHERE uhid = ?', [TEST_UHID]);
        await dbRun('DELETE FROM nursing_tasks WHERE uhid = ?', [TEST_UHID]);
        await dbRun('DELETE FROM nursing_assessments WHERE uhid = ?', [TEST_UHID]);
        await dbRun('DELETE FROM nursing_care_plans WHERE uhid = ?', [TEST_UHID]);
        await dbRun('DELETE FROM nursing_medicine_request_items WHERE request_id = ?', [medReqDb.id]);
        await dbRun('DELETE FROM nursing_medicine_requests WHERE id = ?', [medReqDb.id]);
        await dbRun('DELETE FROM nursing_shift_handovers WHERE id = ?', [hoId]);
        await dbRun('DELETE FROM ipd_admissions WHERE uhid = ?', [TEST_UHID]);
        await dbRun('DELETE FROM patients WHERE uhid = ?', [TEST_UHID]);

        const cleanupCheck = await dbGet('SELECT count(*) as c FROM patients WHERE uhid = ?', [TEST_UHID]);
        assert("Cleanup: Test patient and associated records cleanly removed", cleanupCheck.c === 0);

        console.log("\n================================================================================");
        console.log(`   END-TO-END SUITE COMPLETED: ${passCount} PASSED, ${failCount} FAILED`);
        console.log("================================================================================\n");

        db.close();
        if (failCount > 0) process.exit(1);
    } catch (e) {
        console.error("E2E Test Suite Fatal Error:", e);
        db.close();
        process.exit(1);
    }
}

runE2ESuite();
