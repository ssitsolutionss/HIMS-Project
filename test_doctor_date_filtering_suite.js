/**
 * Comprehensive Validation Test Suite for Doctor Dashboard Date Filtering & Live Updates
 */

const http = require('http');
const sqlite3 = require('sqlite3').verbose();

function getHospitalLocalDate(d = new Date()) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function fetchJson(url) {
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        const options = {
            hostname: u.hostname,
            port: u.port,
            path: u.pathname + u.search,
            method: 'GET',
            headers: {
                'x-hims-username': 'admin'
            }
        };
        http.get(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                } catch (e) {
                    reject(new Error(`Failed to parse JSON: ${data}`));
                }
            });
        }).on('error', reject);
    });
}

function runDbQuery(sql, params = []) {
    const db = new sqlite3.Database('./hims.db');
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            db.close();
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

async function runTests() {
    console.log('====================================================');
    console.log('DOCTOR DASHBOARD DATE FILTERING & LIVE SUITE');
    console.log('====================================================\n');

    let passed = 0;
    let failed = 0;

    function assert(cond, desc) {
        if (cond) {
            console.log(`✅ PASS: ${desc}`);
            passed++;
        } else {
            console.error(`❌ FAIL: ${desc}`);
            failed++;
        }
    }

    try {
        const todayStr = getHospitalLocalDate(new Date());

        // Count actual active admitted patients in DB
        const activeCensusRows = await runDbQuery(`
            SELECT COUNT(DISTINCT ipd_number) as cnt 
            FROM ipd_admissions 
            WHERE status = 'Admitted'
              AND (discharge_date IS NULL OR discharge_date = '' OR discharge_date > datetime('now', 'localtime'))
              AND (admission_date <= datetime('now', 'localtime') OR admission_date IS NULL)
        `);
        const expectedCensus = activeCensusRows[0].cnt;

        // TEST 1: Default Today
        console.log(`--- TEST 1: Today Default Query (${todayStr}) ---`);
        const todayStats = await fetchJson('http://localhost:8080/api/doctor/dashboard/stats');
        assert(todayStats.success === true, 'Today stats endpoint returns success: true');
        assert(todayStats.date === todayStr, `Today date resolved to ${todayStr}`);
        assert(todayStats.is_today === true, 'is_today flag is true');
        assert(todayStats.stats.current_ipd_patients === expectedCensus, `Current IPD Patients returns active admitted hospital census (${expectedCensus})`);
        assert(todayStats.stats.today_opd_patients === 0, `Today's OPD Patients is 0 when no OPD records exist for ${todayStr}`);
        assert(todayStats.stats.my_opd_consultations === 0, `My Consultations is 0 for ${todayStr}`);
        assert(todayStats.stats.today_ipd_rounds === 0, `Today's IPD Rounds is 0 for ${todayStr}`);
        assert(todayStats.stats.draft_prescriptions === 0, `Draft Prescriptions is 0 for ${todayStr}`);
        assert(todayStats.stats.submitted_prescriptions === 0, `Submitted Prescriptions is 0 for ${todayStr}`);
        assert(todayStats.stats.completed_consultations === 0, `Completed Consultations is 0 for ${todayStr}`);
        assert(todayStats.stats.pending_patient_reviews === 0, `Pending Patient Reviews is 0 when no reviews requested for ${todayStr}`);
        assert(todayStats.stats.pending_nurse_requests === 0, `Pending Nurse Requests is 0 when no requests submitted for ${todayStr}`);

        // TEST 2: Today Charts
        console.log(`\n--- TEST 2: Today Charts Query (${todayStr}) ---`);
        const todayCharts = await fetchJson('http://localhost:8080/api/doctor/dashboard/charts');
        assert(todayCharts.success === true, 'Today charts returns success: true');
        assert(Array.isArray(todayCharts.charts.department_distribution), 'department_distribution is array');
        assert(todayCharts.charts.department_distribution.length === 0, `department_distribution is empty for ${todayStr} (Triggers Empty State)`);
        assert(todayCharts.charts.prescription_distribution.length === 0, `prescription_distribution is empty for ${todayStr} (Triggers Empty State)`);

        // TEST 3: Historical Date (2026-10-13) with records
        console.log('\n--- TEST 3: Historical Date Query (2026-10-13) ---');
        const histStats = await fetchJson('http://localhost:8080/api/doctor/dashboard/stats?date=2026-10-13');
        assert(histStats.success === true, 'Historical stats endpoint returns success: true');
        assert(histStats.date === '2026-10-13', 'Date matches requested historical date 2026-10-13');
        assert(histStats.is_today === false, 'is_today flag is false');
        assert(histStats.stats.today_opd_patients === 117, 'OPD Patients on 2026-10-13 matches DB (117)');
        assert(histStats.stats.my_opd_consultations === 14, 'Consultations on 2026-10-13 matches DB (14)');
        assert(histStats.stats.today_ipd_rounds === 13, 'IPD Rounds on 2026-10-13 matches DB (13)');
        assert(histStats.stats.draft_prescriptions === 6, 'Draft Prescriptions on 2026-10-13 matches DB (6)');
        assert(histStats.stats.submitted_prescriptions === 20, 'Submitted Prescriptions on 2026-10-13 matches DB (20)');
        assert(histStats.stats.completed_consultations === 14, 'Completed Consultations on 2026-10-13 matches DB (14)');
        assert(histStats.stats.pending_nurse_requests === 22, 'Pending Nurse Requests matches submitted requests on 2026-10-13 (22)');
        assert(histStats.stats.current_ipd_patients === expectedCensus, `Current IPD Patients consistently displays active hospital census (${expectedCensus})`);

        // TEST 4: Historical Charts (2026-10-13)
        console.log('\n--- TEST 4: Historical Charts (2026-10-13) ---');
        const histCharts = await fetchJson('http://localhost:8080/api/doctor/dashboard/charts?date=2026-10-13');
        assert(histCharts.success === true, 'Historical charts returns success: true');
        assert(histCharts.charts.department_distribution.length > 0, 'department_distribution has entries for 2026-10-13');
        const totalDeptPatients = histCharts.charts.department_distribution.reduce((acc, c) => acc + c.patient_count, 0);
        assert(totalDeptPatients === 14, `Department consultation total (${totalDeptPatients}) matches completed consultations (14)`);
        assert(histCharts.charts.prescription_distribution.length > 0, 'prescription_distribution has entries for 2026-10-13');

        // TEST 5: DD-MM-YYYY Date Format Compatibility (13-10-2026)
        console.log('\n--- TEST 5: DD-MM-YYYY Date Format Query (13-10-2026) ---');
        const ddmmyyyyStats = await fetchJson('http://localhost:8080/api/doctor/dashboard/stats?date=13-10-2026');
        assert(ddmmyyyyStats.success === true, 'DD-MM-YYYY stats endpoint returns success: true');
        assert(ddmmyyyyStats.date === '2026-10-13', 'Date 13-10-2026 resolved properly to 2026-10-13 without timezone shifting');
        assert(ddmmyyyyStats.stats.today_opd_patients === 117, 'OPD Patients on 13-10-2026 matches (117)');
        assert(ddmmyyyyStats.stats.current_ipd_patients === expectedCensus, `Current IPD Patients is active census (${expectedCensus})`);

        // TEST 6: Arbitrary Future/Past Empty Date (2026-10-01)
        console.log('\n--- TEST 6: Empty Past Date Query (2026-10-01) ---');
        const emptyPastStats = await fetchJson('http://localhost:8080/api/doctor/dashboard/stats?date=2026-10-01');
        assert(emptyPastStats.stats.today_opd_patients === 0, 'OPD Patients is 0 for 2026-10-01');
        assert(emptyPastStats.stats.my_opd_consultations === 0, 'Consultations is 0 for 2026-10-01');
        assert(emptyPastStats.stats.pending_consultations === 0, 'Pending Consultations is 0 for 2026-10-01');
        assert(emptyPastStats.stats.today_ipd_rounds === 0, 'IPD Rounds is 0 for 2026-10-01');
        assert(emptyPastStats.stats.draft_prescriptions === 0, 'Draft Prescriptions is 0 for 2026-10-01');
        assert(emptyPastStats.stats.submitted_prescriptions === 0, 'Submitted Prescriptions is 0 for 2026-10-01');
        assert(emptyPastStats.stats.pending_patient_reviews === 0, 'Pending Patient Reviews is 0 for 2026-10-01');
        assert(emptyPastStats.stats.pending_nurse_requests === 0, 'Pending Nurse Requests is 0 for 2026-10-01');
        assert(emptyPastStats.stats.completed_consultations === 0, 'Completed Consultations is 0 for 2026-10-01');
        assert(emptyPastStats.stats.current_ipd_patients === expectedCensus, `Current IPD Patients remains active hospital census (${expectedCensus})`);

        const emptyPastCharts = await fetchJson('http://localhost:8080/api/doctor/dashboard/charts?date=2026-10-01');
        assert(emptyPastCharts.charts.department_distribution.length === 0, 'Empty date charts trigger empty state (length 0)');
        assert(emptyPastCharts.charts.prescription_distribution.length === 0, 'Empty date prescription chart triggers empty state (length 0)');

        // TEST 7: Database Safety Check - Records Unaltered
        console.log('\n--- TEST 7: Database Integrity & Safety Verification ---');
        const opdTotal = await runDbQuery('SELECT COUNT(*) as c FROM opd_visits');
        assert(opdTotal[0].c === 1317, 'Total opd_visits records unaltered (1317)');

        const conTotal = await runDbQuery('SELECT COUNT(*) as c FROM doctor_consultations');
        assert(conTotal[0].c === 26, 'Total doctor_consultations records unaltered (26)');

        const rxTotal = await runDbQuery('SELECT COUNT(*) as c FROM doctor_prescriptions');
        assert(rxTotal[0].c === 58, 'Total doctor_prescriptions records unaltered (58)');

        const ipdTotal = await runDbQuery('SELECT COUNT(*) as c FROM ipd_admissions');
        assert(ipdTotal[0].c === 145, 'Total ipd_admissions records unaltered (145)');

        console.log('\n====================================================');
        console.log(`FINAL RESULT: ${passed} Passed, ${failed} Failed`);
        console.log('====================================================');
        if (failed > 0) process.exit(1);
    } catch (e) {
        console.error('Test Suite Exception:', e);
        process.exit(1);
    }
}

runTests();
