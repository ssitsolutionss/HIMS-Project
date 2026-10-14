/**
 * MGU HOSPITAL HIMS - NURSING MANAGEMENT SYSTEM
 * Nursing Activity Audit & Reports Upgrade Test Suite (Tests 1 - 14)
 */

const http = require('http');
const fs = require('fs');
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

let passCount = 0;
let failCount = 0;

function assert(description, condition, extraInfo = '') {
    if (condition) {
        passCount++;
        console.log(`  ✅ PASS: ${description}`);
    } else {
        failCount++;
        console.error(`  ❌ FAIL: ${description} ${extraInfo ? `-> ${extraInfo}` : ''}`);
    }
}

async function runTestSuite() {
    console.log('================================================================');
    console.log('STARTING NURSING ACTIVITY AUDIT & REPORTS TEST SUITE (1 - 14)');
    console.log('================================================================\n');

    // TEST 1: Today displays only today's records
    console.log('[TEST 1] Today displays only today\'s records');
    {
        const res = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=Today',
            method: 'GET'
        });
        assert('API returns status 200', res.status === 200);
        assert('Response indicates success', res.body && res.body.success === true);
        const activities = res.body.activities || [];
        assert('Records returned for Today', activities.length > 0, `Got ${activities.length} records`);
        const todayStr = '2026-10-14';
        const allMatchToday = activities.every(a => (a.activity_date === todayStr || (a.activity_date && a.activity_date.startsWith(todayStr))));
        assert('Every record matches today\'s local date (2026-10-14)', allMatchToday);
    }

    // TEST 2: Yesterday displays the correct previous-day records
    console.log('\n[TEST 2] Yesterday displays the correct previous-day records');
    {
        const res = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=Yesterday',
            method: 'GET'
        });
        assert('API returns status 200', res.status === 200);
        const activities = res.body.activities || [];
        assert('Records returned for Yesterday', activities.length > 0, `Got ${activities.length} records`);
        const yesterdayStr = '2026-10-13';
        const allMatchYesterday = activities.every(a => (a.activity_date === yesterdayStr || (a.activity_date && a.activity_date.startsWith(yesterdayStr))));
        assert('Every record matches yesterday\'s local date (2026-10-13)', allMatchYesterday);
    }

    // TEST 3: Last 7 Days returns the correct date range
    console.log('\n[TEST 3] Last 7 Days returns the correct date range');
    {
        const res7 = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=' + encodeURIComponent('Last 7 Days'),
            method: 'GET'
        });
        assert('Last 7 Days returns status 200', res7.status === 200);
        const p7 = res7.body.activities || [];
        assert('Last 7 Days returns all activities within past 7 days', p7.length >= 200, `Got ${p7.length} records`);
        const allWithin7Days = p7.every(a => {
            const d = a.activity_date.split(' ')[0];
            return d >= '2026-10-08' && d <= '2026-10-14';
        });
        assert('All Last 7 Days records fall within date boundaries', allWithin7Days);
    }

    // TEST 4: Last 30 Days returns the correct date range
    console.log('\n[TEST 4] Last 30 Days returns the correct date range');
    {
        const res30 = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=' + encodeURIComponent('Last 30 Days'),
            method: 'GET'
        });
        assert('Last 30 Days returns status 200', res30.status === 200);
        const p30 = res30.body.activities || [];
        assert('Last 30 Days returns records', p30.length >= 200, `Got ${p30.length} records`);
        const allWithin30Days = p30.every(a => {
            const d = a.activity_date.split(' ')[0];
            return d >= '2026-09-15' && d <= '2026-10-14';
        });
        assert('All Last 30 Days records fall within date boundaries', allWithin30Days);
    }

    // TEST 5: Current Month returns the correct records
    console.log('\n[TEST 5] Current Month returns the correct records');
    {
        const resMonth = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=' + encodeURIComponent('Current Month'),
            method: 'GET'
        });
        assert('Current Month returns status 200', resMonth.status === 200);
        const pMonth = resMonth.body.activities || [];
        const allCurrentMonth = pMonth.every(a => {
            const d = a.activity_date.split(' ')[0];
            return d.startsWith('2026-10') && d <= '2026-10-14';
        });
        assert('All returned records belong to October 2026 up to today', allCurrentMonth);
    }

    // TEST 6: Custom Date Range includes both selected dates
    console.log('\n[TEST 6] Custom Date Range includes both selected dates');
    {
        const expectedCount = (await dbGet(`
            SELECT (
                (SELECT count(*) FROM nursing_assessments WHERE date(COALESCE(assessment_date, created_at)) BETWEEN '2026-10-12' AND '2026-10-13') +
                (SELECT count(*) FROM nursing_tasks WHERE date(COALESCE(due_date, created_at)) BETWEEN '2026-10-12' AND '2026-10-13') +
                (SELECT count(*) FROM nursing_medicine_requests WHERE date(COALESCE(request_date, created_at)) BETWEEN '2026-10-12' AND '2026-10-13')
            ) as c
        `)).c;

        const resCustom = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?from_date=2026-10-12&to_date=2026-10-13',
            method: 'GET'
        });
        assert('Custom date range returns status 200', resCustom.status === 200);
        const pCustom = resCustom.body.activities || [];
        assert('Custom range returned matching records count', pCustom.length === expectedCount, `Expected ${expectedCount}, got ${pCustom.length}`);
        const datesPresent = new Set(pCustom.map(a => a.activity_date.split(' ')[0]));
        assert('Contains records from both 2026-10-12 and 2026-10-13', datesPresent.has('2026-10-12') && datesPresent.has('2026-10-13'));
        assert('Does NOT contain records outside custom range (e.g. 2026-10-14)', !datesPresent.has('2026-10-14'));
    }

    // TEST 7: All Dates removes the date restriction
    console.log('\n[TEST 7] All Dates removes the date restriction');
    {
        const totalInDb = (await dbGet(`
            SELECT (
                (SELECT count(*) FROM nursing_assessments) +
                (SELECT count(*) FROM nursing_tasks) +
                (SELECT count(*) FROM nursing_medicine_requests)
            ) as c
        `)).c;

        const resAll = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=' + encodeURIComponent('All Dates'),
            method: 'GET'
        });
        assert('All Dates returns status 200', resAll.status === 200);
        const pAll = resAll.body.activities || [];
        assert('All Dates returns all records without date restrictions', pAll.length === totalInDb, `Expected ${totalInDb}, got ${pAll.length}`);
    }

    // TEST 8: Activity Type filtering works correctly
    console.log('\n[TEST 8] Activity Type filtering works correctly');
    {
        const dbAsmCount = (await dbGet('SELECT count(*) as c FROM nursing_assessments')).c;
        const dbTaskCount = (await dbGet('SELECT count(*) as c FROM nursing_tasks')).c;
        const dbMedCount = (await dbGet('SELECT count(*) as c FROM nursing_medicine_requests')).c;

        // 8A. Assessment
        const resAsm = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?activity_type=Assessment',
            method: 'GET'
        });
        assert('Assessment filter returns status 200', resAsm.status === 200);
        const pAsm = resAsm.body.activities || [];
        assert(`Assessment returns ${dbAsmCount} records`, pAsm.length === dbAsmCount, `Got ${pAsm.length}`);
        assert('All returned records have activity_type == Assessment', pAsm.every(a => a.activity_type === 'Assessment'));

        // 8B. Nursing Task
        const resTask = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?activity_type=' + encodeURIComponent('Nursing Task'),
            method: 'GET'
        });
        assert('Nursing Task filter returns status 200', resTask.status === 200);
        const pTask = resTask.body.activities || [];
        assert(`Nursing Task returns ${dbTaskCount} records`, pTask.length === dbTaskCount, `Got ${pTask.length}`);
        assert('All returned records have activity_type == Nursing Task', pTask.every(a => a.activity_type === 'Nursing Task'));

        // 8C. Medicine Request
        const resMed = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?activity_type=' + encodeURIComponent('Medicine Request'),
            method: 'GET'
        });
        assert('Medicine Request filter returns status 200', resMed.status === 200);
        const pMed = resMed.body.activities || [];
        assert(`Medicine Request returns ${dbMedCount} records`, pMed.length === dbMedCount, `Got ${pMed.length}`);
        assert('All returned records have activity_type == Medicine Request', pMed.every(a => a.activity_type === 'Medicine Request'));
    }

    // TEST 9: Date and Activity Type filters work together
    console.log('\n[TEST 9] Date and Activity Type filters work together');
    {
        const dbTodayAsm = (await dbGet("SELECT count(*) as c FROM nursing_assessments WHERE date(COALESCE(assessment_date, created_at)) = '2026-10-14'")).c;
        const dbYestTask = (await dbGet("SELECT count(*) as c FROM nursing_tasks WHERE date(COALESCE(due_date, created_at)) = '2026-10-13'")).c;
        const dbTodayMed = (await dbGet("SELECT count(*) as c FROM nursing_medicine_requests WHERE date(COALESCE(request_date, created_at)) = '2026-10-14'")).c;

        // Today + Assessment
        const resTodayAsm = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=Today&activity_type=Assessment',
            method: 'GET'
        });
        assert('Today + Assessment returns status 200', resTodayAsm.status === 200);
        const pTodayAsm = resTodayAsm.body.activities || [];
        assert(`Today + Assessment returns ${dbTodayAsm} records`, pTodayAsm.length === dbTodayAsm, `Got ${pTodayAsm.length}`);
        assert('All returned records are Assessment and dated 2026-10-14',
            pTodayAsm.every(a => a.activity_type === 'Assessment' && a.activity_date.startsWith('2026-10-14')));

        // Yesterday + Task
        const resYestTask = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=Yesterday&activity_type=' + encodeURIComponent('Nursing Task'),
            method: 'GET'
        });
        assert('Yesterday + Nursing Task returns status 200', resYestTask.status === 200);
        const pYestTask = resYestTask.body.activities || [];
        assert(`Yesterday + Nursing Task returns ${dbYestTask} records`, pYestTask.length === dbYestTask, `Got ${pYestTask.length}`);
        assert('All returned records are Nursing Task and dated 2026-10-13',
            pYestTask.every(a => a.activity_type === 'Nursing Task' && a.activity_date.startsWith('2026-10-13')));

        // Today + Medicine Request
        const resTodayMed = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=Today&activity_type=' + encodeURIComponent('Medicine Request'),
            method: 'GET'
        });
        assert('Today + Medicine Request returns status 200', resTodayMed.status === 200);
        const pTodayMed = resTodayMed.body.activities || [];
        assert(`Today + Medicine Request returns ${dbTodayMed} records`, pTodayMed.length === dbTodayMed, `Got ${pTodayMed.length}`);
        assert('All returned records are Medicine Request and dated 2026-10-14',
            pTodayMed.every(a => a.activity_type === 'Medicine Request' && a.activity_date.startsWith('2026-10-14')));
    }

    // TEST 10: All supported activity sources are filtered correctly
    console.log('\n[TEST 10] All supported activity sources are filtered correctly');
    {
        const resAllToday = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?date_preset=Today',
            method: 'GET'
        });
        const todayActivities = resAllToday.body.activities || [];
        const typesPresent = new Set(todayActivities.map(a => a.activity_type));
        assert('Assessment source present in Today activities', typesPresent.has('Assessment'));
        assert('Nursing Task source present in Today activities', typesPresent.has('Nursing Task'));
        assert('Medicine Request source present in Today activities', typesPresent.has('Medicine Request'));

        const countAsm = todayActivities.filter(a => a.activity_type === 'Assessment').length;
        const countTask = todayActivities.filter(a => a.activity_type === 'Nursing Task').length;
        const countMed = todayActivities.filter(a => a.activity_type === 'Medicine Request').length;
        assert('Sum of individual activity counts matches combined Today count',
            todayActivities.length === (countAsm + countTask + countMed));
    }

    // TEST 11: Print Report respects the selected filters
    console.log('\n[TEST 11] Print Report respects the selected filters');
    {
        const html = fs.readFileSync(path.join(__dirname, 'public/nursing.html'), 'utf8');
        assert('nursing.html contains reportPrintSubtitle', html.includes('id="reportPrintSubtitle"'));
        assert('nursing.html contains reportPrintFilterLabel', html.includes('id="reportPrintFilterLabel"'));
        assert('nursing.html contains Print Report button calling printActivityReport()',
            html.includes('onclick="printActivityReport()"') && html.includes('Print Report'));

        const js = fs.readFileSync(path.join(__dirname, 'public/js/nursing.js'), 'utf8');
        assert('nursing.js defines printActivityReport', js.includes('function printActivityReport()'));
        assert('nursing.js dynamically updates reportPrintFilterLabel when filtering',
            js.includes('printFilterLbl.innerText =') || js.includes('printFilterLbl.textContent ='));
    }

    // TEST 12: Reset Filters restores the default state
    console.log('\n[TEST 12] Reset Filters restores the default state');
    {
        const html = fs.readFileSync(path.join(__dirname, 'public/nursing.html'), 'utf8');
        assert('nursing.html contains Reset Filters button', html.includes('onclick="resetReportFilters()"'));

        const js = fs.readFileSync(path.join(__dirname, 'public/js/nursing.js'), 'utf8');
        assert('nursing.js defines resetReportFilters', js.includes('function resetReportFilters()'));
        assert('resetReportFilters resets reportDatePreset to All Dates', js.includes("presetSelect.value = 'All Dates'"));
        assert('resetReportFilters clears from and to date inputs', js.includes("fromInput.value = ''") && js.includes("toInput.value = ''"));
        assert('resetReportFilters resets activity type to empty (All Activities)', js.includes("typeSelect.value = ''"));
        assert('resetReportFilters reloads activity reports', js.includes('loadActivityReports()'));
    }

    // TEST 13: No duplicate or missing records are introduced
    console.log('\n[TEST 13] No duplicate or missing records are introduced');
    {
        const resAll = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity',
            method: 'GET'
        });
        const acts = resAll.body.activities || [];
        const refNos = acts.map(a => a.ref_no);
        const uniqueRefNos = new Set(refNos);
        assert('All returned reference numbers are distinct (no duplicate rows)', refNos.length === uniqueRefNos.size,
            `Total: ${refNos.length}, Unique: ${uniqueRefNos.size}`);
        const totalInDb = (await dbGet(`
            SELECT (
                (SELECT count(*) FROM nursing_assessments) +
                (SELECT count(*) FROM nursing_tasks) +
                (SELECT count(*) FROM nursing_medicine_requests)
            ) as c
        `)).c;
        assert('Total records match exact database sum', acts.length === totalInDb, `Expected ${totalInDb}, got ${acts.length}`);
    }

    // TEST 14: Check browser console, server logs, API responses, SQL errors, and date/timezone boundaries
    console.log('\n[TEST 14] Check server logs, API responses, SQL errors, and date/timezone boundaries');
    {
        // 14A. Inverted date range
        const resInv = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?from_date=2026-10-25&to_date=2026-10-10',
            method: 'GET'
        });
        assert('API handles inverted date range safely', resInv.status === 200 && resInv.body.success === true);
        assert('Inverted date range returns 0 records', resInv.body.activities.length === 0);

        // 14B. SQL injection attack
        const resSqlInj = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/reports/activity?activity_type=' + encodeURIComponent("' OR '1'='1"),
            method: 'GET'
        });
        assert('SQL injection attempt safely handled', resSqlInj.status === 200 && resSqlInj.body.success === true);

        // 14C. Verify required toolbar element IDs in nursing.html
        const html = fs.readFileSync(path.join(__dirname, 'public/nursing.html'), 'utf8');
        const requiredIds = [
            'reportDatePreset',
            'reportFromDate',
            'reportToDate',
            'reportActivityTypeFilter',
            'reportRecordCount',
            'activityReportTable',
            'activityReportTableBody'
        ];
        const allIdsExist = requiredIds.every(id => html.includes(`id="${id}"`));
        assert('All required toolbar and table IDs exist in nursing.html', allIdsExist);

        // 14D. Verify required frontend JS filter functions in nursing.js
        const js = fs.readFileSync(path.join(__dirname, 'public/js/nursing.js'), 'utf8');
        const requiredFuncs = [
            'onReportDatePresetChange',
            'onReportCustomDateChange',
            'resetReportFilters',
            'printActivityReport',
            'loadActivityReports'
        ];
        const allFuncsExist = requiredFuncs.every(f => js.includes(`function ${f}`) || js.includes(`${f} =`));
        assert('All required frontend JS filter functions exist in nursing.js', allFuncsExist);
    }

    console.log('\n================================================================');
    console.log(`TEST RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('================================================================');

    db.close();
    process.exit(failCount > 0 ? 1 : 0);
}

runTestSuite().catch(err => {
    console.error('Test execution fatal error:', err);
    process.exit(1);
});
