const assert = require('assert');
const path = require('path');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

const BASE_URL = 'http://localhost:8080';
const DB_PATH = path.resolve(__dirname, '..', '..', 'hims.db');

async function api(method, urlPath, body) {
    const opts = {
        method,
        headers: { 'Content-Type': 'application/json' }
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(`${BASE_URL}${urlPath}`, opts);
    const data = await res.json();
    return { status: res.status, data };
}

async function waitForCompletion(timeoutMs = 120000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const { data } = await api('GET', '/api/opd/sim/status');
        if (!data.success) throw new Error('Status API failed: ' + JSON.stringify(data));
        if (data.run && data.run.status === 'Completed') return data;
        if (data.run && data.run.status === 'Stopped') throw new Error('Simulation unexpectedly stopped');
        await new Promise(r => setTimeout(r, 400));
    }
    throw new Error(`Simulation timed out after ${timeoutMs}ms`);
}

async function runTests() {
    const db = await open({ filename: DB_PATH, driver: sqlite3.Database });
    const results = [];
    const record = (name, ok, detail) => {
        results.push({ name, ok, detail });
        console.log(`${ok ? '✅ PASS' : '❌ FAIL'} | ${name} — ${detail}`);
    };

    try {
        // Ensure clean state before tests
        await api('POST', '/api/opd/sim/stop').catch(() => {});
        await api('POST', '/api/opd/sim/reset');

        // Baseline real counts (Phase 12 isolation check)
        const realPatientsBefore = (await db.get('SELECT COUNT(*) as c FROM patients WHERE COALESCE(is_simulated, 0) = 0')).c;
        const realVisitsBefore = (await db.get('SELECT COUNT(*) as c FROM opd_visits WHERE COALESCE(is_simulated, 0) = 0')).c;
        const realRisBefore = (await db.get('SELECT COUNT(*) as c FROM ris_reports')).c;
        const masterPoolCount = (await db.get('SELECT COUNT(*) as c FROM synthetic_patient_master')).c;
        assert(masterPoolCount >= 50000 && masterPoolCount <= 100000, `Master pool expected 50k-100k, got ${masterPoolCount}`);
        record('Master Synthetic Patient Dataset (50k-100k)', true, `${masterPoolCount} profiles (no UHID/OPD in master)`);

        // Test 5: Department-wise Investigation Config & Bootstrap
        const boot = await api('GET', '/api/opd/sim/bootstrap');
        assert(boot.data.success && boot.data.departments.length > 0 && boot.data.investigations.length > 0);
        const saveCfg = await api('PUT', '/api/opd/sim/config', {
            daily_target: 2200,
            enable_investigation_sim: 1
        });
        assert(saveCfg.data.success, 'Config save failed');
        record('Test 5: Department-wise Investigation Config', true, `${boot.data.dept_investigations.length} dept-investigation mappings loaded & saved`);

        // Test 1: 100 patient simulation
        const t1Start = Date.now();
        let startRes = await api('POST', '/api/opd/sim/start', { targetCount: 100, speedMultiplier: 50000, enableInvestigations: true });
        assert(startRes.data.success, startRes.data.message);
        let status100 = await waitForCompletion(60000);
        assert.strictEqual(status100.counters.total_opd, 100, 'Expected 100 OPDs');
        assert.strictEqual(status100.counters.failed_jobs, 0, 'Expected 0 failed jobs');
        record('Test 1: 100 Patient Simulation', true, `100 OPDs, ${status100.counters.total_bills} bills, ${status100.counters.lab_reports_generated} lab, ${status100.counters.radiology_reports_generated} rad in ${Date.now() - t1Start}ms`);
        await api('POST', '/api/opd/sim/reset');

        // Test 2: 500 patient simulation + Test 13: Pause & Resume
        const t2Start = Date.now();
        startRes = await api('POST', '/api/opd/sim/start', { targetCount: 500, speedMultiplier: 50000, enableInvestigations: true });
        assert(startRes.data.success);
        await new Promise(r => setTimeout(r, 800));
        const pauseRes = await api('POST', '/api/opd/sim/pause');
        assert(pauseRes.data.success, 'Pause failed');
        const pausedSnap = await api('GET', '/api/opd/sim/status');
        assert.strictEqual(pausedSnap.data.run.status, 'Paused');
        await new Promise(r => setTimeout(r, 600));
        const resumeRes = await api('POST', '/api/opd/sim/resume');
        assert(resumeRes.data.success, 'Resume failed');
        let status500 = await waitForCompletion(90000);
        assert.strictEqual(status500.counters.total_opd, 500);
        assert.strictEqual(status500.counters.failed_jobs, 0);
        record('Test 2 & 13: 500 Patient Simulation + Pause/Resume', true, `500 OPDs completed cleanly after Pause/Resume in ${Date.now() - t2Start}ms`);
        await api('POST', '/api/opd/sim/reset');

        // Test 3: 1,000 patient simulation
        const t3Start = Date.now();
        startRes = await api('POST', '/api/opd/sim/start', { targetCount: 1000, speedMultiplier: 50000, enableInvestigations: true });
        assert(startRes.data.success);
        let status1000 = await waitForCompletion(120000);
        assert.strictEqual(status1000.counters.total_opd, 1000);
        assert.strictEqual(status1000.counters.failed_jobs, 0);
        record('Test 3: 1,000 Patient Simulation', true, `1,000 OPDs, ${status1000.counters.total_bills} bills in ${Date.now() - t3Start}ms`);
        await api('POST', '/api/opd/sim/reset');

        // Test 4, 6, 7, 8, 9, 10, 11, 14, 15: 2,200 patient simulation
        const t4Start = Date.now();
        startRes = await api('POST', '/api/opd/sim/start', { targetCount: 2200, speedMultiplier: 50000, enableInvestigations: true });
        assert(startRes.data.success);
        const runId2200 = startRes.data.runId;
        let status2200 = await waitForCompletion(180000);
        const elapsed2200 = Date.now() - t4Start;

        assert.strictEqual(status2200.counters.total_opd, 2200, `Expected 2200 OPDs, got ${status2200.counters.total_opd}`);
        assert.strictEqual(status2200.counters.failed_jobs, 0);
        record('Test 4 & 15: 2,200 Patient Simulation & Performance', true, `2,200 OPDs completed in ${(elapsed2200 / 1000).toFixed(2)}s`);

        // Verify Cumulative Slot Distribution
        const slotMap = new Map(status2200.slots.map(s => [s.slot_code, s.registered]));
        const c1 = slotMap.get('09_11') || 0;
        const c2 = c1 + (slotMap.get('11_13') || 0);
        const c3 = c2 + (slotMap.get('13_14') || 0);
        const c4 = c3 + (slotMap.get('14_15') || 0);
        assert(c1 >= 600 && c1 <= 700, `Slot 1 cumulative expected 600-700, got ${c1}`);
        assert.strictEqual(c2, 1500, `Slot 2 cumulative expected 1500, got ${c2}`);
        assert.strictEqual(c3, 1800, `Slot 3 cumulative expected 1800, got ${c3}`);
        assert.strictEqual(c4, 2200, `Slot 4 cumulative expected 2200, got ${c4}`);
        record('Cumulative Time-Slot Targets (09:00-15:00)', true, `Cumulative: ${c1} -> ${c2} -> ${c3} -> ${c4}`);

        // Test 6: 340-370 Billing Patient Distribution
        const billPatients = status2200.counters.billing_patients;
        assert(billPatients >= 340 && billPatients <= 370, `Billing patients expected 340-370, got ${billPatients}`);
        record('Test 6: 340-370 Billing Patient Distribution', true, `${billPatients} billing patients (${((billPatients / 2200) * 100).toFixed(2)}%)`);

        // Test 7: Unique OPD Number Format (DDMMYY + Serial)
        const now = new Date();
        const prefix = `${String(now.getDate()).padStart(2, '0')}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getFullYear()).slice(-2)}`;
        const opdRows = await db.all(`SELECT opd_number FROM opd_visits WHERE simulation_run_id = ? AND is_simulated = 1`, [runId2200]);
        const uniqueOpds = new Set(opdRows.map(r => r.opd_number));
        assert.strictEqual(uniqueOpds.size, 2200, 'OPD numbers not unique');
        const allValidFmt = opdRows.every(r => r.opd_number.startsWith(prefix) && /^\d+$/.test(r.opd_number));
        assert(allValidFmt, `OPD number format mismatch for prefix ${prefix}`);
        record('Test 7: Unique OPD Number Generation (DDMMYY+Serial)', true, `2,200 unique OPD numbers starting with ${prefix} (e.g. ${opdRows[0].opd_number}..${opdRows[opdRows.length - 1].opd_number})`);

        // Test 8, 9, 10: Sample Collection, Receiving & Lab Report Timing / Ordering
        const labSamples = await db.all(`SELECT * FROM sim_lab_samples WHERE run_id = ?`, [runId2200]);
        const labReports = await db.all(`SELECT * FROM sim_lab_reports WHERE run_id = ?`, [runId2200]);
        assert(labSamples.length > 0 && labReports.length === labSamples.length, 'Every lab sample should have a generated report');
        for (const s of labSamples) {
            assert(s.collected_at && s.received_at, 'Missing collection/receiving timestamp');
            assert(new Date(s.received_at) >= new Date(s.collected_at), 'Sample received before collection!');
        }
        for (const rpt of labReports) {
            const smp = labSamples.find(s => s.id === rpt.sample_id);
            assert(new Date(rpt.generated_at) >= new Date(smp.received_at), 'Lab report generated before sample receiving!');
            assert(rpt.watermark.includes('SIMULATED'), 'Lab report missing SIMULATED watermark');
        }
        // Also verify scheduled due_at task offsets: LAB_REPORT due_at >= SAMPLE_COLLECT due_at + scaled(150m)
        const taskPairs = await db.all(`
            SELECT c.due_at as collect_due, r.due_at as receive_due, l.due_at as report_due
            FROM opd_sim_tasks c
            JOIN opd_sim_tasks r ON r.depends_on_task_id = c.id
            JOIN opd_sim_tasks l ON l.depends_on_task_id = r.id
            WHERE c.run_id = ? AND c.task_type LIKE 'SAMPLE_COLLECT_%'
            LIMIT 20
        `, [runId2200]);
        assert(taskPairs.length > 0);
        for (const tp of taskPairs) {
            assert(new Date(tp.receive_due) > new Date(tp.collect_due), 'Receive due_at must be after collect due_at');
            assert(new Date(tp.report_due) > new Date(tp.receive_due), 'Report due_at must be after receive due_at');
        }
        record('Test 8, 9, 10: Lab Timing & Sample Collection/Receiving/Report', true, `${labReports.length} lab reports generated strictly after collection & receiving with SIMULATED watermark`);

        // Test 11: Radiology Workflow & Isolation from clinical ris_reports
        const radOrders = await db.all(`SELECT * FROM sim_radiology_orders WHERE run_id = ?`, [runId2200]);
        const radReports = await db.all(`SELECT * FROM sim_radiology_reports WHERE run_id = ?`, [runId2200]);
        assert(radOrders.length > 0 && radReports.length === radOrders.length, 'Radiology orders should complete with simulated reports');
        assert(radReports.every(r => r.watermark.includes('SIMULATED')), 'Radiology report missing SIMULATED watermark');
        const risAfter = (await db.get('SELECT COUNT(*) as c FROM ris_reports')).c;
        assert.strictEqual(risAfter, realRisBefore, 'Clinical ris_reports table must NOT be contaminated!');
        record('Test 11: Radiology Workflow & Clinical Isolation', true, `${radReports.length} simulated radiology reports (${[...new Set(radReports.map(r => r.modality))].join(', ')}); clinical ris_reports untouched (${risAfter})`);

        // Test 14: Duplicate Prevention
        const dupOpds = await db.get(`SELECT COUNT(*) as c FROM (SELECT opd_number FROM opd_visits GROUP BY opd_number HAVING COUNT(*) > 1)`);
        const dupBills = await db.get(`SELECT COUNT(*) as c FROM (SELECT opd_number FROM investigation_bills WHERE is_simulated = 1 GROUP BY opd_number HAVING COUNT(*) > 1)`);
        const dupMasterSameDay = await db.get(`SELECT COUNT(*) as c FROM (SELECT master_patient_id FROM opd_sim_patients WHERE run_id = ? AND master_patient_id IS NOT NULL GROUP BY master_patient_id HAVING COUNT(*) > 1)`, [runId2200]);
        assert.strictEqual(dupOpds.c, 0);
        assert.strictEqual(dupBills.c, 0);
        assert.strictEqual(dupMasterSameDay.c, 0);
        record('Test 14: Duplicate Prevention', true, '0 duplicate OPDs, 0 duplicate bills, 0 duplicate master patients in same day');

        // Test 12: Server Restart Recovery Simulation (stalled Processing task -> Recovered)
        await db.run(`INSERT INTO opd_sim_runs (sim_date, status, target_count, speed_multiplier) VALUES (date('now'), 'Running', 1, 50000)`);
        const stalledRun = await db.get(`SELECT id FROM opd_sim_runs ORDER BY id DESC LIMIT 1`);
        const stalledTaskPat = await db.get(`SELECT id FROM opd_sim_patients WHERE run_id = ? LIMIT 1`, [runId2200]);
        await db.run(`INSERT INTO opd_sim_tasks (run_id, sim_patient_id, task_type, due_at, status) VALUES (?, ?, 'RESTART_TEST', datetime('now'), 'Processing')`, [stalledRun.id, stalledTaskPat.id]);
        const { createOpdSimulationEngine } = require('../../services/opd_sim_engine');
        const tempEngine = createOpdSimulationEngine({ getDb: () => db });
        await tempEngine.recoverStalledTasks();
        const recoveredTask = await db.get(`SELECT status FROM opd_sim_tasks WHERE run_id = ? AND task_type = 'RESTART_TEST'`, [stalledRun.id]);
        assert.strictEqual(recoveredTask.status, 'Pending', 'Stalled task should recover to Pending');
        await db.run(`UPDATE opd_sim_runs SET status = 'Stopped' WHERE id = ?`, [stalledRun.id]);
        record('Test 12: Server Restart Task Recovery', true, 'Stalled Processing task recovered to Pending safely');

        // Test 15b: Reset Simulation & Verify Real HIMS Modules & Data Intact
        const resetRes = await api('POST', '/api/opd/sim/reset');
        assert(resetRes.data.success, 'Reset failed');
        const realPatientsAfter = (await db.get('SELECT COUNT(*) as c FROM patients WHERE COALESCE(is_simulated, 0) = 0')).c;
        const realVisitsAfter = (await db.get('SELECT COUNT(*) as c FROM opd_visits WHERE COALESCE(is_simulated, 0) = 0')).c;
        assert.strictEqual(realPatientsAfter, realPatientsBefore, 'Real patients count changed after reset!');
        assert.strictEqual(realVisitsAfter, realVisitsBefore, 'Real OPD visits count changed after reset!');

        const deptApi = await api('GET', '/api/departments');
        const invMasterApi = await api('GET', '/api/billing/investigation-master');
        const bulkJobApi = await api('GET', '/api/opd/bulk_job/status');
        assert(deptApi.data.success && invMasterApi.data.success && bulkJobApi.data.success);

        // Verify auth-guarded /api/bulk_entry_summary with an existing logged-in session if available
        const activeSess = await db.get(`SELECT session_id FROM user_login_sessions WHERE logout_date IS NULL ORDER BY id DESC LIMIT 1`);
        if (activeSess && activeSess.session_id) {
            const sumRes = await fetch(`${BASE_URL}/api/bulk_entry_summary`, {
                headers: { Cookie: `hims_session=${activeSess.session_id}` }
            });
            const sumJson = await sumRes.json();
            assert(sumJson.success, 'Authenticated /api/bulk_entry_summary failed');
        }
        record('Data Isolation & Existing Modules Intact', true, `Real patients (${realPatientsAfter}) & visits (${realVisitsAfter}) preserved after Reset; core APIs healthy`);

        console.log(`\nALL ${results.length} TEST GROUPS PASSED SUCCESSFULLY!`);
    } finally {
        await db.close();
    }
}

runTests().catch(err => {
    console.error('❌ TEST SUITE FAILED:', err);
    process.exit(1);
});
