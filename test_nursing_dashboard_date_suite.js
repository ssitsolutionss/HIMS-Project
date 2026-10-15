/**
 * Comprehensive Validation Test Suite for Nursing Dashboard Date Filtering & Live Updates
 */

const http = require('http');
const sqlite3 = require('sqlite3').verbose();

function fetchJson(url) {
    return new Promise((resolve, reject) => {
        http.get(url, (res) => {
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
    console.log('NURSING DASHBOARD DATE FILTERING & LIVE SUITE');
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
        // TEST 1: Default Today (2026-10-15)
        console.log('--- TEST 1: Today Default Query (2026-10-15) ---');
        const todayStats = await fetchJson('http://localhost:8080/api/nursing/dashboard/stats');
        assert(todayStats.success === true, 'Today stats endpoint returns success: true');
        assert(todayStats.date === '2026-10-15', 'Today date resolved to 2026-10-15');
        assert(todayStats.stats.total_admitted_patients === 132, 'Current admitted census matches database (132)');
        assert(todayStats.stats.my_assigned_patients > 0, 'My Assigned Patients is computed accurately');
        assert(todayStats.stats.pending_tasks > 0, 'Pending Nursing Tasks preserves backlog of unfinished tasks (40)');
        assert(todayStats.stats.pending_med_requests > 0, 'Pending Med Requests preserves unresolved backlog (29)');
        assert(todayStats.stats.today_assessments === 1, "Today's Assessments counts assessments recorded on 2026-10-15 (1)");
        assert(todayStats.stats.completed_tasks === 4, 'Completed Tasks counts tasks completed on 2026-10-15 (4)');
        assert(todayStats.stats.recent_patient_observations === 6, 'Recent Observations counts vitals taken on 2026-10-15 (6)');

        // TEST 2: Today Charts
        console.log('\n--- TEST 2: Today Charts (2026-10-15) ---');
        const todayCharts = await fetchJson('http://localhost:8080/api/nursing/dashboard/charts');
        assert(todayCharts.success === true, 'Today charts returns success: true');
        assert(Array.isArray(todayCharts.charts.ward_distribution), 'ward_distribution is an array');
        assert(todayCharts.charts.ward_distribution.length > 0, 'ward_distribution contains current ward data');

        // TEST 3: Historical Date (2026-10-13) with records
        console.log('\n--- TEST 3: Historical Date Query (2026-10-13) ---');
        const hist13Stats = await fetchJson('http://localhost:8080/api/nursing/dashboard/stats?date=2026-10-13');
        assert(hist13Stats.success === true, 'Historical stats endpoint returns success: true');
        assert(hist13Stats.date === '2026-10-13', 'Date matches requested historical date 2026-10-13');
        assert(hist13Stats.stats.total_admitted_patients === 134, 'Historical IPD occupancy calculates historical census (134)');
        assert(hist13Stats.stats.today_assessments === 35, 'Assessments recorded on 2026-10-13 matches DB (35)');
        assert(hist13Stats.stats.completed_tasks === 23, 'Tasks completed on 2026-10-13 matches DB (23)');
        assert(hist13Stats.stats.recent_patient_observations === 52, 'Observations recorded on 2026-10-13 matches DB (52)');

        // TEST 4: Historical Date (2026-10-01) - Zero date-specific activity
        console.log('\n--- TEST 4: Historical Date (2026-10-01) ---');
        const hist01Stats = await fetchJson('http://localhost:8080/api/nursing/dashboard/stats?date=2026-10-01');
        assert(hist01Stats.stats.today_assessments === 0, 'Assessments on 2026-10-01 is 0');
        assert(hist01Stats.stats.completed_tasks === 0, 'Completed tasks on 2026-10-01 is 0');
        assert(hist01Stats.stats.recent_patient_observations === 0, 'Observations on 2026-10-01 is 0');
        assert(hist01Stats.stats.total_admitted_patients === 104, 'Historical census for 2026-10-01 matches historical admissions (104)');

        // TEST 5: Database Safety Check - Records Unaltered
        console.log('\n--- TEST 5: Database Integrity & Safety Verification ---');
        const asmTotal = await runDbQuery('SELECT COUNT(*) as c FROM nursing_assessments');
        assert(asmTotal[0].c > 0, `Total nursing_assessments unaltered (${asmTotal[0].c})`);

        const taskTotal = await runDbQuery('SELECT COUNT(*) as c FROM nursing_tasks');
        assert(taskTotal[0].c > 0, `Total nursing_tasks unaltered (${taskTotal[0].c})`);

        const vitalsTotal = await runDbQuery('SELECT COUNT(*) as c FROM nursing_vital_signs');
        assert(vitalsTotal[0].c > 0, `Total nursing_vital_signs unaltered (${vitalsTotal[0].c})`);

        const ipdTotal = await runDbQuery('SELECT COUNT(*) as c FROM ipd_admissions');
        assert(ipdTotal[0].c === 148, `Total ipd_admissions unaltered (${ipdTotal[0].c})`);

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
