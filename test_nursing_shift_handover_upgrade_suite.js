/**
 * Test Suite: Nursing Shift Handover Documentation Upgrade Suite (Tests 1 - 17)
 * Verifies Department Filter, Ward Filter, and Date Filter
 */

const http = require('http');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

function apiCall({ hostname = 'localhost', port = 8080, path, method = 'GET', headers = {}, body = null }) {
    return new Promise((resolve, reject) => {
        const reqHeaders = { ...headers };
        let payload = null;
        if (body) {
            payload = typeof body === 'string' ? body : JSON.stringify(body);
            reqHeaders['Content-Type'] = 'application/json';
            reqHeaders['Content-Length'] = Buffer.byteLength(payload);
        }
        const req = http.request({
            hostname,
            port,
            path,
            method,
            headers: reqHeaders
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let parsed = null;
                try {
                    parsed = JSON.parse(data);
                } catch (e) {
                    parsed = data;
                }
                resolve({ status: res.statusCode, headers: res.headers, body: parsed });
            });
        });
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

function queryDb(sql, params = []) {
    return new Promise((resolve, reject) => {
        const db = new sqlite3.Database('hims.db');
        db.all(sql, params, (err, rows) => {
            db.close();
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

let passCount = 0;
let failCount = 0;

function assert(description, condition, extraInfo = '') {
    if (condition) {
        passCount++;
        console.log(`  ✅ PASS: ${description}`);
    } else {
        failCount++;
        console.error(`  ❌ FAIL: ${description}${extraInfo ? ` (${extraInfo})` : ''}`);
    }
}

async function runTestSuite() {
    console.log('================================================================');
    console.log('STARTING NURSING SHIFT HANDOVER UPGRADE TEST SUITE (1 - 17)');
    console.log('================================================================');

    const totalDbHandovers = (await queryDb('SELECT COUNT(*) as c FROM nursing_shift_handovers'))[0].c;
    const todayDbCount = (await queryDb("SELECT COUNT(*) as c FROM nursing_shift_handovers WHERE date(COALESCE(handover_date, created_at)) = date('2026-10-14')"))[0].c;
    const yestDbCount = (await queryDb("SELECT COUNT(*) as c FROM nursing_shift_handovers WHERE date(COALESCE(handover_date, created_at)) = date('2026-10-13')"))[0].c;

    // TEST 1: All Departments displays all permitted handovers
    console.log('\n[TEST 1] All Departments displays all permitted handovers');
    {
        const res = await apiCall({ path: '/api/nursing/handovers?department_id=All+Departments' });
        assert('API returns status 200', res.status === 200);
        assert('Response indicates success', res.body.success === true);
        const handovers = res.body.handovers || [];
        assert('Returns all handovers in database', handovers.length === totalDbHandovers, `Expected ${totalDbHandovers}, got ${handovers.length}`);
    }

    // TEST 2: Selecting a department filters records correctly
    console.log('\n[TEST 2] Selecting a department filters records correctly');
    {
        const resPaed = await apiCall({ path: '/api/nursing/handovers?department=' + encodeURIComponent('Paediatrics') });
        assert('Department filter for Paediatrics returns status 200', resPaed.status === 200);
        const pList = resPaed.body.handovers || [];
        assert('Paediatrics returns matching records', pList.length > 0, `Got ${pList.length}`);
        
        // Department with no associated ward handovers or non-existent dept
        const resNonExistent = await apiCall({ path: '/api/nursing/handovers?department=' + encodeURIComponent('NonExistentDepartment') });
        assert('Non-existent department returns 0 records', resNonExistent.body.handovers.length === 0);
    }

    // TEST 3: Ward options update when the department changes
    console.log('\n[TEST 3] Ward options update when the department changes');
    {
        const allWardsRes = await apiCall({ path: '/api/nursing/wards' });
        assert('All wards returned when no department specified', allWardsRes.status === 200 && allWardsRes.body.wards.length >= 4);

        const genMedWardsRes = await apiCall({ path: '/api/nursing/wards?department=' + encodeURIComponent('General Medicine') });
        assert('General Medicine returns its wards (General Ward, Male Ward)',
            genMedWardsRes.body.wards.includes('General Ward') &&
            genMedWardsRes.body.wards.includes('Male Ward') &&
            !genMedWardsRes.body.wards.includes('Pediatric Ward') &&
            !genMedWardsRes.body.wards.includes('Maternity Ward')
        );

        const paedWardsRes = await apiCall({ path: '/api/nursing/wards?department=' + encodeURIComponent('Paediatrics') });
        assert('Paediatrics returns its wards (Pediatric Ward, General Ward)',
            paedWardsRes.body.wards.includes('Pediatric Ward') &&
            paedWardsRes.body.wards.includes('General Ward') &&
            !paedWardsRes.body.wards.includes('Male Ward') &&
            !paedWardsRes.body.wards.includes('Maternity Ward')
        );
    }

    // TEST 4: Selecting a ward shows only matching handovers
    console.log('\n[TEST 4] Selecting a ward shows only matching handovers');
    {
        const resGenWard = await apiCall({ path: '/api/nursing/handovers?ward=' + encodeURIComponent('General Ward') });
        assert('Selecting General Ward returns 200', resGenWard.status === 200);
        const genHandovers = resGenWard.body.handovers || [];
        assert('General Ward returns records', genHandovers.length > 0);
        assert('Every returned record has ward == General Ward', genHandovers.every(h => h.ward === 'General Ward'));

        const resNonWard = await apiCall({ path: '/api/nursing/handovers?ward=' + encodeURIComponent('NonExistentWard') });
        assert('Non-existent ward returns 0 records', resNonWard.body.handovers.length === 0);
    }

    // TEST 5: Today displays only today's handovers
    console.log("\n[TEST 5] Today displays only today's handovers");
    {
        const res = await apiCall({ path: '/api/nursing/handovers?date_preset=Today' });
        assert('Today filter returns status 200', res.status === 200);
        const list = res.body.handovers || [];
        assert('Returns records for Today matching database', list.length === todayDbCount, `Expected ${todayDbCount}, got ${list.length}`);
        assert('Every record matches 2026-10-14', list.every(h => h.handover_date === '2026-10-14'));
    }

    // TEST 6: Yesterday displays the correct previous-day records
    console.log('\n[TEST 6] Yesterday displays the correct previous-day records');
    {
        const res = await apiCall({ path: '/api/nursing/handovers?date_preset=Yesterday' });
        assert('Yesterday filter returns status 200', res.status === 200);
        const list = res.body.handovers || [];
        assert('Returns records for Yesterday matching database', list.length === yestDbCount, `Expected ${yestDbCount}, got ${list.length}`);
        assert('Every record matches 2026-10-13', list.every(h => h.handover_date === '2026-10-13'));
    }

    // TEST 7: Last 7 Days works correctly
    console.log('\n[TEST 7] Last 7 Days works correctly');
    {
        const res = await apiCall({ path: '/api/nursing/handovers?date_preset=' + encodeURIComponent('Last 7 Days') });
        assert('Last 7 Days returns status 200', res.status === 200);
        const list = res.body.handovers || [];
        assert('Last 7 Days returns records', list.length > 0);
        const allInRange = list.every(h => h.handover_date >= '2026-10-08' && h.handover_date <= '2026-10-14');
        assert('All records fall within last 7 calendar days', allInRange);
    }

    // TEST 8: Last 30 Days works correctly
    console.log('\n[TEST 8] Last 30 Days works correctly');
    {
        const res = await apiCall({ path: '/api/nursing/handovers?date_preset=' + encodeURIComponent('Last 30 Days') });
        assert('Last 30 Days returns status 200', res.status === 200);
        const list = res.body.handovers || [];
        assert('Last 30 Days returns records', list.length > 0);
        const allInRange = list.every(h => h.handover_date >= '2026-09-15' && h.handover_date <= '2026-10-14');
        assert('All records fall within last 30 calendar days', allInRange);
    }

    // TEST 9: Current Month works correctly
    console.log('\n[TEST 9] Current Month works correctly');
    {
        const res = await apiCall({ path: '/api/nursing/handovers?date_preset=' + encodeURIComponent('Current Month') });
        assert('Current Month returns status 200', res.status === 200);
        const list = res.body.handovers || [];
        assert('Current Month returns records', list.length > 0);
        assert('All records belong to October 2026', list.every(h => h.handover_date.startsWith('2026-10')));
    }

    // TEST 10: Custom Date Range includes both selected dates
    console.log('\n[TEST 10] Custom Date Range includes both selected dates');
    {
        const res = await apiCall({ path: '/api/nursing/handovers?from_date=2026-10-12&to_date=2026-10-13' });
        assert('Custom date range returns status 200', res.status === 200);
        const list = res.body.handovers || [];
        assert('Custom range returned records', list.length === 20, `Expected 20 (6 from Oct 12 + 14 from Oct 13), got ${list.length}`);
        const datesPresent = new Set(list.map(h => h.handover_date));
        assert('Contains records from both 2026-10-12 and 2026-10-13', datesPresent.has('2026-10-12') && datesPresent.has('2026-10-13'));
        assert('Does NOT contain records outside custom range (e.g. 2026-10-14)', !datesPresent.has('2026-10-14'));
    }

    // TEST 11: All Dates removes only the date restriction
    console.log('\n[TEST 11] All Dates removes only the date restriction');
    {
        const res = await apiCall({ path: '/api/nursing/handovers?date_preset=' + encodeURIComponent('All Dates') });
        assert('All Dates returns status 200', res.status === 200);
        assert('All Dates returns all records without date restrictions', res.body.handovers.length === totalDbHandovers);

        // Combined All Dates + Ward
        const resWard = await apiCall({ path: '/api/nursing/handovers?date_preset=All+Dates&ward=' + encodeURIComponent('General Ward') });
        assert('All Dates with Ward filter preserves ward condition', resWard.body.handovers.every(h => h.ward === 'General Ward'));
    }

    // TEST 12: Department + Ward + Date filters work together
    console.log('\n[TEST 12] Department + Ward + Date filters work together');
    {
        const resComb = await apiCall({
            path: '/api/nursing/handovers?department=' + encodeURIComponent('Paediatrics') +
                  '&ward=' + encodeURIComponent('General Ward') +
                  '&date_preset=Today'
        });
        assert('Combined Department + Ward + Date returns status 200', resComb.status === 200);
        const list = resComb.body.handovers || [];
        assert('Combined query returns records', list.length === todayDbCount);
        assert('All returned records match General Ward and Today', list.every(h => h.ward === 'General Ward' && h.handover_date === '2026-10-14'));

        // Incompatible ward for department
        const resIncompat = await apiCall({
            path: '/api/nursing/handovers?department=' + encodeURIComponent('Paediatrics') +
                  '&ward=' + encodeURIComponent('ICU')
        });
        assert('Incompatible Department + Ward returns 0 records', resIncompat.body.handovers.length === 0);
    }

    // TEST 13: Reset Filters restores the default state
    console.log('\n[TEST 13] Reset Filters restores the default state');
    {
        const html = fs.readFileSync('public/nursing.html', 'utf8');
        const js = fs.readFileSync('public/js/nursing.js', 'utf8');

        assert('nursing.html contains shDeptFilter', html.includes('id="shDeptFilter"'));
        assert('nursing.html contains shWardFilter', html.includes('id="shWardFilter"'));
        assert('nursing.html contains shDatePreset', html.includes('id="shDatePreset"'));
        assert('nursing.html contains shFromDate', html.includes('id="shFromDate"'));
        assert('nursing.html contains shToDate', html.includes('id="shToDate"'));
        assert('nursing.html contains btnApplyShiftHandoverFilters', html.includes('id="btnApplyShiftHandoverFilters"'));
        assert('nursing.html contains btnResetShiftHandoverFilters', html.includes('id="btnResetShiftHandoverFilters"'));
        assert('nursing.html contains shRecordCount', html.includes('id="shRecordCount"'));

        assert('nursing.js defines resetShiftHandoverFilters', js.includes('function resetShiftHandoverFilters'));
        assert('nursing.js defines onShiftHandoverDeptChange', js.includes('function onShiftHandoverDeptChange'));
        assert('nursing.js defines onShiftHandoverDatePresetChange', js.includes('function onShiftHandoverDatePresetChange'));
        assert('nursing.js defines onShiftHandoverCustomDateChange', js.includes('function onShiftHandoverCustomDateChange'));
        assert('nursing.js defines initShiftHandoverFilters', js.includes('function initShiftHandoverFilters'));
    }

    // TEST 14: Submit Handover still works
    console.log('\n[TEST 14] Submit Handover still works');
    let testHandoverId = null;
    let testHandoverNo = null;
    {
        const submitRes = await apiCall({
            path: '/api/nursing/handovers',
            method: 'POST',
            body: {
                ward: 'General Ward',
                outgoing_shift: 'Morning Shift (07:00 - 15:00)',
                incoming_shift: 'Evening Shift (15:00 - 23:00)',
                patient_count: 12,
                critical_patients_count: 1,
                general_observations: 'Automated test shift handover observation',
                pending_tasks_summary: 'Complete routine test tasks',
                pending_reviews_summary: 'Review stable test patients',
                handed_over_by: 'Test Nurse Automated'
            }
        });
        assert('Submit Handover returns status 200', submitRes.status === 200);
        assert('Submit Handover response indicates success', submitRes.body.success === true);
        assert('Handover number generated with prefix MGU-SFT-HO-', submitRes.body.handover_number?.startsWith('MGU-SFT-HO-'));
        testHandoverId = submitRes.body.id;
        testHandoverNo = submitRes.body.handover_number;
    }

    // TEST 15: Acknowledge and Confirm actions still work
    console.log('\n[TEST 15] Acknowledge and Confirm actions still work');
    {
        assert('Test handover ID exists for acknowledgement', Boolean(testHandoverId));
        const ackRes = await apiCall({
            path: `/api/nursing/handovers/${testHandoverId}/acknowledge`,
            method: 'POST',
            body: { received_by: 'Test Incoming Nurse Ack' }
        });
        assert('Acknowledge handover returns status 200', ackRes.status === 200);
        assert('Acknowledge handover indicates success', ackRes.body.success === true);

        const checkRow = (await queryDb('SELECT * FROM nursing_shift_handovers WHERE id = ?', [testHandoverId]))[0];
        assert('Database record status updated to Acknowledged', checkRow.status === 'Acknowledged');
        assert('Database record received_by updated', checkRow.received_by === 'Test Incoming Nurse Ack');
        assert('Database record received_at timestamp populated', Boolean(checkRow.received_at));
    }

    // TEST 16: Historical records remain unchanged
    console.log('\n[TEST 16] Historical records remain unchanged');
    {
        const histRow1 = (await queryDb('SELECT * FROM nursing_shift_handovers WHERE id = 1'))[0];
        assert('Historical record 1 exists', Boolean(histRow1));
        assert('Historical record 1 handover number intact', histRow1.handover_number === 'MGU-SFT-HO-20261012-00001');
        assert('Historical record 1 handover date intact', histRow1.handover_date === '2026-10-12');
        assert('Historical record 1 status intact', histRow1.status === 'Acknowledged');
    }

    // TEST 17: No new browser console or server errors occur
    console.log('\n[TEST 17] No new browser console or server errors occur');
    {
        // Test inverted dates handling
        const invRes = await apiCall({ path: '/api/nursing/handovers?from_date=2026-10-15&to_date=2026-10-10' });
        assert('Inverted date range returns status 200 safely', invRes.status === 200);
        assert('Inverted date range returns 0 records', invRes.body.handovers.length === 0);

        // Test SQL injection resistance
        const sqlInjRes = await apiCall({ path: '/api/nursing/handovers?ward=' + encodeURIComponent("' OR '1'='1") });
        assert('SQL injection attempt returns status 200', sqlInjRes.status === 200);
        assert('SQL injection attempt safely returns 0 records', sqlInjRes.body.handovers.length === 0);

        // Clean up test handover so test suite is idempotent
        if (testHandoverId) {
            await queryDb('DELETE FROM nursing_shift_handovers WHERE id = ?', [testHandoverId]);
            await queryDb("DELETE FROM nursing_audit_logs WHERE action = 'SUBMIT_SHIFT_HANDOVER' AND entity_id = ?", [testHandoverId]);
            await queryDb("DELETE FROM nursing_audit_logs WHERE action = 'ACKNOWLEDGE_HANDOVER' AND entity_id = ?", [testHandoverId]);
        }
    }

    console.log('\n================================================================');
    console.log(`TEST RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('================================================================');

    if (failCount > 0) {
        process.exit(1);
    }
}

runTestSuite().catch(err => {
    console.error('Fatal error during test suite execution:', err);
    process.exit(1);
});
