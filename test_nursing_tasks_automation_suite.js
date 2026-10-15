/**
 * MGU HOSPITAL HIMS - NURSING MANAGEMENT SYSTEM
 * Nursing Tasks Automation, Date Filtering & Admission Scope Test Suite
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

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
    console.log("   HIMS NURSING MANAGEMENT SYSTEM: TASKS AUTOMATION & DATE FILTERING SUITE");
    console.log("================================================================================\n");

    const db = new sqlite3.Database(path.join(__dirname, 'hims.db'));

    try {
        // Step 0: Find an authoritative currently admitted patient
        const admittedPatient = await new Promise((res, rej) => {
            db.get(`
                SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, p.patient_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                WHERE a.status = 'Admitted'
                ORDER BY a.admission_date DESC
                LIMIT 1
            `, (err, row) => err ? rej(err) : res(row));
        });

        console.log(`ℹ️ Test Admitted Patient: ${admittedPatient.patient_name} (${admittedPatient.uhid}, IPD: ${admittedPatient.ipd_number})`);

        // =========================================================================
        // TEST 1: Automatic Task Completion on Vital Signs Save
        // =========================================================================
        console.log("\n🔹 TEST 1: Automatic Task Completion on Vital Signs Save");
        const createTsk1 = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            task_type: 'Vitals Monitoring',
            task_description: 'Q4H Vitals Check BP and Pulse',
            assigned_nurse: 'STAFF NURSE',
            due_date: new Date().toISOString().split('T')[0],
            due_time: '14:00',
            priority: 'High'
        });

        assert("Task 1 created with status 'Pending'", createTsk1.status === 200 && createTsk1.body.success === true && createTsk1.body.id > 0);
        const task1Id = createTsk1.body.id;

        // Record Vital Signs for this patient
        const saveVit1 = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            blood_pressure_systolic: 122,
            blood_pressure_diastolic: 80,
            pulse_rate: 74,
            temperature: 98.4,
            respiratory_rate: 18,
            spo2: 98,
            recorded_by: 'Nurse Alice'
        });

        assert("Vital signs saved successfully", saveVit1.status === 200 && saveVit1.body.success === true);
        assert("API indicates task was automatically completed", saveVit1.body.task_completed === true && saveVit1.body.completed_task?.id === task1Id);

        // Verify in database
        const task1Row = await new Promise((res, rej) => {
            db.get('SELECT * FROM nursing_tasks WHERE id = ?', [task1Id], (err, row) => err ? rej(err) : res(row));
        });
        assert("Database reflects status 'Completed'", task1Row.status === 'Completed');
        assert("Task completion timestamp and completed_by recorded", !!task1Row.completed_at && task1Row.completed_by === 'Nurse Alice');
        assert("Task links related_record_id to vital signs record", task1Row.related_record_id === saveVit1.body.id && task1Row.related_record_type === 'VITALS');

        // =========================================================================
        // TEST 2: Multiple Tasks for Same Patient -> Only Target Task Completed
        // =========================================================================
        console.log("\n🔹 TEST 2: Multiple Tasks for Same Patient -> Target Task Isolation");
        const createTsk2A = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            task_type: 'Vitals Monitoring',
            task_description: 'Morning Vitals',
            assigned_nurse: 'STAFF NURSE',
            due_date: new Date().toISOString().split('T')[0],
            due_time: '08:00',
            priority: 'Normal'
        });

        const createTsk2B = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            task_type: 'Vitals Monitoring',
            task_description: 'Evening Vitals',
            assigned_nurse: 'STAFF NURSE',
            due_date: new Date().toISOString().split('T')[0],
            due_time: '20:00',
            priority: 'Normal'
        });

        const task2AId = createTsk2A.body.id;
        const task2BId = createTsk2B.body.id;

        // Record vital signs explicitly specifying task2BId
        const saveVit2 = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            task_id: task2BId,
            blood_pressure_systolic: 120,
            blood_pressure_diastolic: 78,
            pulse_rate: 70,
            temperature: 98.6,
            respiratory_rate: 16,
            spo2: 99,
            recorded_by: 'Nurse Bob'
        });

        assert("Vital signs for task 2B saved", saveVit2.status === 200 && saveVit2.body.success === true);
        assert("Specific task 2B marked completed", saveVit2.body.completed_task?.id === task2BId);

        const row2A = await new Promise((res, rej) => db.get('SELECT * FROM nursing_tasks WHERE id = ?', [task2AId], (err, r) => err ? rej(err) : res(r)));
        const row2B = await new Promise((res, rej) => db.get('SELECT * FROM nursing_tasks WHERE id = ?', [task2BId], (err, r) => err ? rej(err) : res(r)));

        assert("Task 2B is Completed in DB", row2B.status === 'Completed');
        assert("Task 2A REMAINS Pending (NOT accidentally completed)", row2A.status === 'Pending');

        // =========================================================================
        // TEST 3: Invalid Vital Signs -> Task NOT Completed
        // =========================================================================
        console.log("\n🔹 TEST 3: Invalid Vital Signs -> Task Not Completed");
        const saveVitInvalid = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: 'NON-EXISTENT-IPD-99999',
            uhid: 'NON-EXISTENT-UHID-99999',
            task_id: task2AId,
            blood_pressure_systolic: 120
        });

        assert("Invalid vital signs rejected with 400/404 error", saveVitInvalid.status >= 400);
        const row2AAfter = await new Promise((res, rej) => db.get('SELECT * FROM nursing_tasks WHERE id = ?', [task2AId], (err, r) => err ? rej(err) : res(r)));
        assert("Pending Task 2A remains Pending after failed vitals submission", row2AAfter.status === 'Pending');

        // =========================================================================
        // TEST 4: Date Filter Presets (Today, Yesterday, Last 7 Days, Custom Date Range)
        // =========================================================================
        console.log("\n🔹 TEST 4: Date Filter Presets & Ranges");
        // Create task with yesterday due_date
        const yDate = new Date();
        yDate.setDate(yDate.getDate() - 1);
        const yesterdayStr = `${yDate.getFullYear()}-${String(yDate.getMonth()+1).padStart(2,'0')}-${String(yDate.getDate()).padStart(2,'0')}`;

        const createYesterdayTask = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            task_type: 'Wound Dressing',
            task_description: 'Yesterday dressing check',
            assigned_nurse: 'STAFF NURSE',
            due_date: yesterdayStr,
            due_time: '10:00'
        });
        const yTaskId = createYesterdayTask.body.id;

        // Query Today
        const todayTasks = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/tasks?date_preset=Today', method: 'GET' });
        assert("date_preset=Today returns 200", todayTasks.status === 200);
        assert("Yesterday task is NOT in Today's tasks", !todayTasks.body.tasks.some(t => t.id === yTaskId));

        // Query Yesterday
        const yesterdayTasks = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/tasks?date_preset=Yesterday', method: 'GET' });
        assert("date_preset=Yesterday contains the yesterday task", yesterdayTasks.body.tasks.some(t => t.id === yTaskId));

        // Query Last 7 Days
        const last7Tasks = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/tasks?date_preset=Last%207%20Days', method: 'GET' });
        assert("date_preset=Last 7 Days contains both today and yesterday tasks",
            last7Tasks.body.tasks.some(t => t.id === yTaskId) && last7Tasks.body.tasks.some(t => t.id === task1Id));

        // Query Custom Date Range
        const customDateTasks = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?from_date=${yesterdayStr}&to_date=${yesterdayStr}`,
            method: 'GET'
        });
        assert("Custom date range [yesterday, yesterday] returns yesterday task", customDateTasks.body.tasks.some(t => t.id === yTaskId));

        // =========================================================================
        // TEST 5: Combined Filters (Date + Status + Task Type + Search)
        // =========================================================================
        console.log("\n🔹 TEST 5: Combined Multi-filtering");
        const multiFilterRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?date_preset=Last%207%20Days&status=Completed&task_type=Vitals%20Monitoring&search=${admittedPatient.ipd_number}`,
            method: 'GET'
        });
        assert("Combined filters work together and return matching completed vitals tasks",
            multiFilterRes.status === 200 &&
            multiFilterRes.body.tasks.length > 0 &&
            multiFilterRes.body.tasks.every(t => t.status === 'Completed' && t.task_type === 'Vitals Monitoring' && t.ipd_number === admittedPatient.ipd_number));

        // Non-matching search in combined filter
        const nonMatchRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?status=Completed&task_type=Vitals%20Monitoring&search=NONEXISTENT_QUERY_999`,
            method: 'GET'
        });
        assert("Non-matching search returns 0 tasks safely", nonMatchRes.body.tasks.length === 0);

        // =========================================================================
        // TEST 6: Active Tasks View Shows Only Currently Admitted Patients
        // =========================================================================
        console.log("\n🔹 TEST 6: Active Tasks View -> Currently Admitted Patients Only");
        const activeTasksRes = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/tasks?limit=200', method: 'GET' });
        assert("Default tasks view returns 200", activeTasksRes.status === 200);
        assert("Every task returned in active tasks belongs to an Admitted patient",
            activeTasksRes.body.tasks.every(t => t.admission_status === 'Admitted'));

        // =========================================================================
        // TEST 7: Discharge Patient -> Tasks Disappear from Active View (History Preserved)
        // =========================================================================
        console.log("\n🔹 TEST 7: Patient Discharge -> Removal from Active View & History Preservation");
        // Create an isolated test admission for discharge testing
        const testUhid = admittedPatient.uhid;
        const testIpd = `IPD-DISCH-TEST-${Date.now().toString().slice(-4)}`;

        await new Promise((res, rej) => {
            db.run(`
                INSERT INTO ipd_admissions (ipd_number, uhid, department_id, ward, bed_number, admission_date, status)
                VALUES (?, ?, ?, 'General Ward', 'Bed-Test-99', CURRENT_TIMESTAMP, 'Admitted')
            `, [testIpd, testUhid, admittedPatient.department_id || 1], err => err ? rej(err) : res());
        });

        // Create a task for this admission
        const dischTaskRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testIpd,
            uhid: testUhid,
            task_type: 'Catheter Care',
            task_description: 'Pre-discharge catheter removal',
            assigned_nurse: 'STAFF NURSE',
            due_date: new Date().toISOString().split('T')[0]
        });

        const dischTaskId = dischTaskRes.body.id;
        assert("Task created for test admission", dischTaskId > 0);

        // Verify it appears in active view while patient is Admitted
        const beforeDischargeTasks = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${testIpd}`,
            method: 'GET'
        });
        assert("Task appears in Active Tasks view while patient is Admitted", beforeDischargeTasks.body.tasks.length === 1);

        // Discharge the patient
        await new Promise((res, rej) => {
            db.run(`UPDATE ipd_admissions SET status = 'Discharged', discharge_date = CURRENT_TIMESTAMP WHERE ipd_number = ?`, [testIpd], err => err ? rej(err) : res());
        });

        // Query Active view again
        const afterDischargeActive = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${testIpd}`,
            method: 'GET'
        });
        assert("Discharged patient task DOES NOT appear in Active Tasks view", afterDischargeActive.body.tasks.length === 0);

        // Query Historical view (scope=all)
        const afterDischargeHistory = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${testIpd}&scope=all`,
            method: 'GET'
        });
        assert("Discharged patient task is fully preserved in Historical Tasks (scope=all)",
            afterDischargeHistory.body.tasks.length === 1 && afterDischargeHistory.body.tasks[0].id === dischTaskId);

        // =========================================================================
        // TEST 8: Re-Admission Encounters Isolation
        // =========================================================================
        console.log("\n🔹 TEST 8: Re-Admission Encounter Isolation");
        const readmitIpd = `IPD-READMIT-TEST-${Date.now().toString().slice(-4)}`;
        await new Promise((res, rej) => {
            db.run(`
                INSERT INTO ipd_admissions (ipd_number, uhid, department_id, ward, bed_number, admission_date, status)
                VALUES (?, ?, ?, 'General Ward', 'Bed-Test-100', CURRENT_TIMESTAMP, 'Admitted')
            `, [readmitIpd, testUhid, 1], err => err ? rej(err) : res());
        });

        // Query tasks for new admission
        const newEncounterTasks = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?ipd_number=${readmitIpd}`,
            method: 'GET'
        });
        assert("New admission starts with 0 tasks (old discharged tasks not incorrectly attached)", newEncounterTasks.body.tasks.length === 0);

        // Clean up test rows
        await new Promise(r => db.run('DELETE FROM nursing_tasks WHERE id = ?', [dischTaskId], r));
        await new Promise(r => db.run('DELETE FROM ipd_admissions WHERE ipd_number IN (?, ?)', [testIpd, readmitIpd], r));

        // =========================================================================
        // TEST 9: Medication and Procedure Tasks Not Completed by Vitals Save
        // =========================================================================
        console.log("\n🔹 TEST 9: Medication and Procedure Tasks Not Completed by Vitals");
        const medTaskRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            task_type: 'Medication Administration',
            task_description: 'IV Ceftriaxone 1g',
            assigned_nurse: 'STAFF NURSE',
            due_date: new Date().toISOString().split('T')[0]
        });
        const medTaskId = medTaskRes.body.id;

        // Save vital signs
        await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            blood_pressure_systolic: 120,
            blood_pressure_diastolic: 80,
            pulse_rate: 72,
            temperature: 98.6,
            respiratory_rate: 18,
            spo2: 98
        });

        const medTaskCheck = await new Promise((res, rej) => db.get('SELECT * FROM nursing_tasks WHERE id = ?', [medTaskId], (err, r) => err ? rej(err) : res(r)));
        assert("Medication task remains Pending after vitals recording (not prematurely completed)", medTaskCheck.status === 'Pending');

        // Test passing explicit task_id of non-vitals task to vitals API
        const explicitNonVitalRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/vital-signs', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            task_id: medTaskId, // Explicit non-vitals task ID
            blood_pressure_systolic: 120,
            blood_pressure_diastolic: 80,
            pulse_rate: 72,
            temperature: 98.6,
            respiratory_rate: 18,
            spo2: 98
        });
        const medTaskCheckAfterExplicit = await new Promise((res, rej) => db.get('SELECT * FROM nursing_tasks WHERE id = ?', [medTaskId], (err, r) => err ? rej(err) : res(r)));
        assert("Explicit non-vital task_id passed to vitals save is NOT completed (vitals type guard)",
            explicitNonVitalRes.body.task_completed === false && medTaskCheckAfterExplicit.status === 'Pending');

        // Clean up med task
        await new Promise(r => db.run('DELETE FROM nursing_tasks WHERE id = ?', [medTaskId], r));

        // =========================================================================
        // TEST 10: Task Completion Recorded Once (Idempotent Timestamps)
        // =========================================================================
        console.log("\n🔹 TEST 10: Task Completion Recorded Once & Completed Timestamp Idempotency");
        const singleCompTask = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/tasks', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: admittedPatient.ipd_number,
            uhid: admittedPatient.uhid,
            task_type: 'Patient Positioning',
            task_description: 'Position adjustment',
            assigned_nurse: 'STAFF NURSE',
            due_date: '2026-10-14'
        });
        const sCompId = singleCompTask.body.id;

        // First completion
        await apiCall({
            host: 'localhost', port: 8080, path: `/api/nursing/tasks/${sCompId}/status`, method: 'PUT',
            headers: { 'Content-Type': 'application/json' }
        }, { status: 'Completed', completion_notes: 'Initial completion note' });

        const firstCompRow = await new Promise((res, rej) => db.get('SELECT completed_at, completion_notes FROM nursing_tasks WHERE id = ?', [sCompId], (err, r) => err ? rej(err) : res(r)));
        const originalCompletedAt = firstCompRow.completed_at;

        // Wait a small moment, then try completing again
        await new Promise(r => setTimeout(r, 100));
        await apiCall({
            host: 'localhost', port: 8080, path: `/api/nursing/tasks/${sCompId}/status`, method: 'PUT',
            headers: { 'Content-Type': 'application/json' }
        }, { status: 'Completed', completion_notes: 'Second attempt note' });

        const secondCompRow = await new Promise((res, rej) => db.get('SELECT completed_at FROM nursing_tasks WHERE id = ?', [sCompId], (err, r) => err ? rej(err) : res(r)));
        assert("Original completed_at timestamp is preserved upon repeat completion calls", secondCompRow.completed_at === originalCompletedAt);

        // Clean up
        await new Promise(r => db.run('DELETE FROM nursing_tasks WHERE id = ?', [sCompId], r));

        // =========================================================================
        // TEST 11: Dashboard Stats Pending Tasks Matches Active Admitted Tasks Count
        // =========================================================================
        console.log("\n🔹 TEST 11: Dashboard Stats KPI Consistency with Active Tasks");
        const dashStats = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/dashboard/stats', method: 'GET' });
        const activeTasksList = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/tasks?status=Pending&scope=active&limit=500', method: 'GET' });
        
        assert("Dashboard stats returns success", dashStats.status === 200 && dashStats.body.success === true);
        assert("Dashboard pending tasks matches currently admitted active pending tasks count",
            dashStats.body.stats.pending_nursing_tasks === activeTasksList.body.tasks.length);

        // =========================================================================
        // TEST 12: Date Field Support (due_date vs created_at vs completed_at)
        // =========================================================================
        console.log("\n🔹 TEST 12: Date Field Support (due_date, created_at, completed_at)");
        const dateFieldRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/tasks?date_field=created_at&date_preset=All%20Dates&limit=10`,
            method: 'GET'
        });
        assert("date_field parameter is accepted and returns 200", dateFieldRes.status === 200 && dateFieldRes.body.success === true);

        // =========================================================================
        // TEST 13: HTML Filter Layout & Frontend Elements Verification
        // =========================================================================
        console.log("\n🔹 TEST 13: Frontend UI & Filter Toolbar Verification");
        const html = fs.readFileSync(path.join(__dirname, 'public', 'nursing.html'), 'utf8');
        assert("nursing.html contains taskDatePreset", html.includes('id="taskDatePreset"'));
        assert("nursing.html contains taskFromDate", html.includes('id="taskFromDate"'));
        assert("nursing.html contains taskToDate", html.includes('id="taskToDate"'));
        assert("nursing.html contains Due From: label", html.includes('Due From:'));
        assert("nursing.html contains Due To: label", html.includes('Due To:'));
        assert("nursing.html contains taskStatusFilter", html.includes('id="taskStatusFilter"'));
        assert("nursing.html contains taskTypeFilter", html.includes('id="taskTypeFilter"'));
        assert("nursing.html contains taskSearchInput", html.includes('id="taskSearchInput"'));
        assert("nursing.html contains taskScopeFilter", html.includes('id="taskScopeFilter"'));
        assert("nursing.html contains Apply Filters button", html.includes('Apply Filters'));
        assert("nursing.html contains Reset Filters button", html.includes('Reset Filters'));

        const js = fs.readFileSync(path.join(__dirname, 'public', 'js', 'nursing.js'), 'utf8');
        assert("nursing.js defines onTaskDatePresetChange", js.includes('function onTaskDatePresetChange('));
        assert("nursing.js defines onTaskCustomDateChange", js.includes('function onTaskCustomDateChange('));
        assert("nursing.js defines resetTaskFilters", js.includes('function resetTaskFilters('));
        assert("nursing.js defines loadTaskTypes", js.includes('function loadTaskTypes('));
        assert("nursing.js defines recordVitalsForTask", js.includes('function recordVitalsForTask('));
        assert("nursing.js defines getLocalDateString helper", js.includes('function getLocalDateString('));
        assert("nursing.js defines recordVitalsForTask", js.includes('function recordVitalsForTask('));

        console.log("\n================================================================================");
        console.log(`   TEST EXECUTION COMPLETED: ${passCount} PASSED, ${failCount} FAILED`);
        console.log("================================================================================\n");

        db.close();
        if (failCount > 0) process.exit(1);
    } catch (e) {
        console.error("Test Suite Error:", e);
        db.close();
        process.exit(1);
    }
}

runSuite();
