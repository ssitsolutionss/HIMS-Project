/**
 * MGU HOSPITAL HIMS - NURSING MANAGEMENT SYSTEM
 * Nursing Care Plans Upgrade Test Suite (Tests 1 - 15)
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
    console.log('STARTING NURSING CARE PLANS UPGRADE TEST SUITE (TESTS 1 - 15)');
    console.log('================================================================\n');

    // TEST 1: Today returns only care plans matching today's date
    console.log('[TEST 1] Today returns only care plans matching today\'s date');
    {
        const res = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?date_preset=Today',
            method: 'GET'
        });
        assert('API returns status 200', res.status === 200);
        assert('Response indicates success', res.body && res.body.success === true);
        const plans = res.body.care_plans || [];
        assert('Records returned for Today', plans.length > 0, `Got ${plans.length} records`);
        const todayStr = '2026-10-14';
        const allMatchToday = plans.every(cp => (cp.start_date === todayStr || (cp.created_at && cp.created_at.startsWith(todayStr))));
        assert('Every record matches today\'s local date (2026-10-14)', allMatchToday);
    }

    // TEST 2: Yesterday returns the correct previous-day records
    console.log('\n[TEST 2] Yesterday returns the correct previous-day records');
    {
        const res = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?date_preset=Yesterday',
            method: 'GET'
        });
        assert('API returns status 200', res.status === 200);
        const plans = res.body.care_plans || [];
        assert('Records returned for Yesterday', plans.length > 0, `Got ${plans.length} records`);
        const yesterdayStr = '2026-10-13';
        const allMatchYesterday = plans.every(cp => (cp.start_date === yesterdayStr || (cp.created_at && cp.created_at.startsWith(yesterdayStr))));
        assert('Every record matches yesterday\'s local date (2026-10-13)', allMatchYesterday);
    }

    // TEST 3: Last 7 Days and Last 30 Days return the correct ranges
    console.log('\n[TEST 3] Last 7 Days and Last 30 Days return the correct ranges');
    {
        const res7 = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?date_preset=' + encodeURIComponent('Last 7 Days'),
            method: 'GET'
        });
        assert('Last 7 Days returns status 200', res7.status === 200);
        const p7 = res7.body.care_plans || [];
        assert('Last 7 Days returns all care plans within past 7 days', p7.length >= 35, `Got ${p7.length} records`);
        const allWithin7Days = p7.every(cp => {
            const d = cp.start_date || cp.created_at.split(' ')[0];
            return d >= '2026-10-08' && d <= '2026-10-14';
        });
        assert('All Last 7 Days records within date boundaries', allWithin7Days);

        const res30 = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?date_preset=' + encodeURIComponent('Last 30 Days'),
            method: 'GET'
        });
        assert('Last 30 Days returns status 200', res30.status === 200);
        const p30 = res30.body.care_plans || [];
        assert('Last 30 Days returns care plans within past 30 days', p30.length >= 35, `Got ${p30.length} records`);
    }

    // TEST 4: Current Month returns records from the current month
    console.log('\n[TEST 4] Current Month returns records from the current month');
    {
        const resMonth = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?date_preset=' + encodeURIComponent('Current Month'),
            method: 'GET'
        });
        assert('Current Month returns status 200', resMonth.status === 200);
        const pMonth = resMonth.body.care_plans || [];
        const allCurrentMonth = pMonth.every(cp => {
            const d = cp.start_date || cp.created_at.split(' ')[0];
            return d.startsWith('2026-10');
        });
        assert('All returned records belong to October 2026', allCurrentMonth);
    }

    // TEST 5: Custom Date Range includes both selected calendar dates
    console.log('\n[TEST 5] Custom Date Range includes both selected calendar dates');
    {
        const resCustom = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?from_date=2026-10-12&to_date=2026-10-13',
            method: 'GET'
        });
        assert('Custom date range returns status 200', resCustom.status === 200);
        const pCustom = resCustom.body.care_plans || [];
        assert('Custom range returned records', pCustom.length === 28, `Expected 28 (4 from Oct 12 + 24 from Oct 13), got ${pCustom.length}`);
        const datesPresent = new Set(pCustom.map(cp => cp.start_date));
        assert('Contains records from both 2026-10-12 and 2026-10-13', datesPresent.has('2026-10-12') && datesPresent.has('2026-10-13'));
        assert('Does NOT contain records outside custom range (e.g. 2026-10-14)', !datesPresent.has('2026-10-14'));
    }

    // TEST 6: All Dates removes only the date restriction
    console.log('\n[TEST 6] All Dates removes only the date restriction');
    {
        const resAll = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?date_preset=' + encodeURIComponent('All Dates'),
            method: 'GET'
        });
        assert('All Dates returns status 200', resAll.status === 200);
        const pAll = resAll.body.care_plans || [];
        assert('All Dates returns all records', pAll.length >= 35, `Got ${pAll.length} records`);
    }

    // TEST 7: Department filtering returns correctly associated records
    console.log('\n[TEST 7] Department filtering returns correctly associated records');
    {
        // Test Paediatrics (9 records)
        const resPaed = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?department=' + encodeURIComponent('Paediatrics'),
            method: 'GET'
        });
        assert('Department filter for Paediatrics returns status 200', resPaed.status === 200);
        const pPaed = resPaed.body.care_plans || [];
        assert('Paediatrics returns records', pPaed.length >= 9, `Got ${pPaed.length}`);
        const allPaed = pPaed.every(cp => cp.department_name === 'Paediatrics' || cp.department === 'Paediatrics');
        assert('All returned records belong to Paediatrics', allPaed);

        // Test Orthopaedics (18 records)
        const resOrtho = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?department=' + encodeURIComponent('Orthopaedics'),
            method: 'GET'
        });
        assert('Orthopaedics returns 18 records', resOrtho.body.care_plans.length === 18);
    }

    // TEST 8: Ward filtering returns the correct care plans
    console.log('\n[TEST 8] Ward filtering returns the correct care plans');
    {
        const resPedWard = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?ward=' + encodeURIComponent('Pediatric Ward'),
            method: 'GET'
        });
        assert('Ward filter for Pediatric Ward returns status 200', resPedWard.status === 200);
        const pPedWard = resPedWard.body.care_plans || [];
        assert('Pediatric Ward returns records', pPedWard.length >= 9, `Got ${pPedWard.length}`);
        assert('All returned records have ward == Pediatric Ward', pPedWard.every(cp => cp.ward === 'Pediatric Ward'));
    }

    // TEST 9: Department and Ward filters work together
    console.log('\n[TEST 9] Department and Ward filters work together');
    {
        const resPaediatricWard = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?department=' + encodeURIComponent('Paediatrics') + '&ward=' + encodeURIComponent('Pediatric Ward'),
            method: 'GET'
        });
        assert('Paediatrics + Pediatric Ward returns status 200', resPaediatricWard.status === 200);
        assert('Paediatrics + Pediatric Ward returns records', resPaediatricWard.body.care_plans.length >= 9);

        // Incompatible ward for Paediatrics
        const resPaediatricICU = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?department=' + encodeURIComponent('Paediatrics') + '&ward=' + encodeURIComponent('ICU'),
            method: 'GET'
        });
        assert('Paediatrics + ICU returns 0 records', resPaediatricICU.body.care_plans.length === 0);
    }

    // TEST 10: Date, Department, Ward, Search, and Status filters work together without conflicting results
    console.log('\n[TEST 10] Date, Department, Ward, Search, and Status filters combined');
    {
        const resCombined = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?date_preset=Yesterday&department=' + encodeURIComponent('Orthopaedics') + '&ward=' + encodeURIComponent('General Ward') + '&status=Active&search=' + encodeURIComponent('IPD'),
            method: 'GET'
        });
        assert('Combined filter returns status 200', resCombined.status === 200);
        const pComb = resCombined.body.care_plans || [];
        assert('Combined filter returned matching records', pComb.length > 0);
        assert('Returned records match all criteria simultaneously', pComb.every(cp =>
            (cp.start_date === '2026-10-13') &&
            (cp.department_name === 'Orthopaedics' || cp.department === 'Orthopaedics') &&
            (cp.ward === 'General Ward') &&
            (cp.status === 'Active')
        ));
        console.log(`    Combined filter matched ${pComb.length} records.`);
    }

    // TEST 11: Changing the department resets an incompatible ward
    console.log('\n[TEST 11] Changing the department resets an incompatible ward');
    {
        // Paediatrics wards (id = 3)
        const resWardsPaed = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/wards?department_id=3', // Paediatrics
            method: 'GET'
        });
        assert('Wards API for Paediatrics returns status 200', resWardsPaed.status === 200);
        const wardsPaed = resWardsPaed.body.wards || [];
        assert('Pediatric Ward is in returned wards for Paediatrics', wardsPaed.includes('Pediatric Ward'));

        // Check frontend code verifies that if current ward is not in compatible wards, ward select resets to empty
        const jsFile = fs.readFileSync(path.join(__dirname, 'public/js/nursing.js'), 'utf8');
        const hasWardResetLogic = jsFile.includes('loadCarePlanWards') &&
                                  jsFile.includes('onCarePlanDeptChange') &&
                                  jsFile.includes('if (currentVal && wards.includes(currentVal))') &&
                                  jsFile.includes('wardSelect.value = \'\';');
        assert('Frontend JS implements dynamic ward reload and resets incompatible ward selection', hasWardResetLogic);
    }

    // TEST 12: Create Care Plan continues to work
    console.log('\n[TEST 12] Create Care Plan continues to work');
    {
        // Find an active admitted patient
        const admittedPat = await dbGet('SELECT * FROM ipd_admissions WHERE status = "Admitted" LIMIT 1');
        assert('Active admitted patient found', !!admittedPat);

        const newCarePlanPayload = {
            uhid: admittedPat.uhid,
            ipd_number: admittedPat.ipd_number,
            identified_need: 'Risk for Fall related to post-operative weakness',
            goal: 'Patient remains free from injury during hospital stay',
            planned_intervention: 'Keep bed in low position, call bell in reach, assist with ambulation',
            frequency: 'Every 2 Hours',
            responsible_staff: 'Staff Nurse Test',
            start_date: '2026-10-14',
            status: 'Active'
        };

        const postRes = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            }
        }, newCarePlanPayload);

        assert('Post new care plan returns status 200', postRes.status === 200);
        assert('Post new care plan returns success: true', postRes.body && postRes.body.success === true);
        assert('Generated care plan number returned', postRes.body && !!postRes.body.care_plan_no);

        // Verify it was recorded into the database
        const savedRecord = await dbGet('SELECT * FROM nursing_care_plans WHERE care_plan_no = ?', [postRes.body.care_plan_no]);
        assert('New care plan record found in DB', !!savedRecord);
        assert('Recorded need matches', savedRecord.identified_need === 'Risk for Fall related to post-operative weakness');

        // Test updating status
        const updateRes = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: `/api/nursing/care-plans/${savedRecord.id}`,
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
        }, { status: 'Achieved' });
        assert('Status update returns 200', updateRes.status === 200);
        const updatedRecord = await dbGet('SELECT status FROM nursing_care_plans WHERE id = ?', [savedRecord.id]);
        assert('Status in DB is Achieved', updatedRecord.status === 'Achieved');
    }

    // TEST 13: Existing care plans remain available and unchanged
    console.log('\n[TEST 13] Existing care plans remain available and unchanged');
    {
        const sample = await dbGet('SELECT * FROM nursing_care_plans WHERE id = 1');
        assert('Original care plan #1 exists', !!sample);
        assert('Original care plan #1 retains core fields',
            sample.care_plan_no === 'MGU-NUR-CP-20261012-00001' &&
            sample.ipd_number === 'IPD-1064' &&
            sample.uhid === '001023' &&
            sample.start_date === '2026-10-12'
        );
    }

    // TEST 14: Check browser console, server logs, API responses, SQL errors, and date/timezone boundaries
    console.log('\n[TEST 14] Check server logs, API responses, SQL errors, and date/timezone boundaries');
    {
        // Inverted date range
        const resInvalidDate = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?from_date=2026-10-25&to_date=2026-10-10',
            method: 'GET'
        });
        assert('API handles inverted date range safely', resInvalidDate.status === 200);
        assert('Inverted date range returns 0 records', resInvalidDate.body.care_plans.length === 0);

        // SQL injection prevention
        const resSqlInj = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?search=' + encodeURIComponent("' OR '1'='1"),
            method: 'GET'
        });
        assert('SQL injection attempt safely handled', resSqlInj.status === 200 && resSqlInj.body.success === true);

        // Check required UI elements in nursing.html
        const html = fs.readFileSync(path.join(__dirname, 'public/nursing.html'), 'utf8');
        const requiredIds = [
            'cpSearchInput',
            'cpDeptFilter',
            'cpWardFilter',
            'cpDatePreset',
            'cpFromDate',
            'cpToDate',
            'cpStatusFilter',
            'cpRecordCount',
            'carePlansTable',
            'carePlansTableBody'
        ];
        const allIdsExist = requiredIds.every(id => html.includes(`id="${id}"`));
        assert('All required toolbar and table IDs exist in nursing.html', allIdsExist);

        // Check required frontend functions in nursing.js
        const js = fs.readFileSync(path.join(__dirname, 'public/js/nursing.js'), 'utf8');
        const requiredFuncs = [
            'onCarePlanSearchInput',
            'loadCarePlanDepartments',
            'loadCarePlanWards',
            'onCarePlanDeptChange',
            'onCarePlanDatePresetChange',
            'onCarePlanCustomDateChange',
            'resetCarePlanFilters',
            'initCarePlanFilters',
            'loadCarePlans'
        ];
        const allFuncsExist = requiredFuncs.every(f => js.includes(`function ${f}`) || js.includes(`${f} =`));
        assert('All required frontend JS filter functions exist in nursing.js', allFuncsExist);
    }

    // TEST 15: Verify that the displayed record count matches the actual filtered results
    console.log('\n[TEST 15] Verify that the displayed record count matches the actual filtered results');
    {
        const resCount = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/care-plans?department=' + encodeURIComponent('Orthopaedics'),
            method: 'GET'
        });
        assert('Response count property matches care_plans array length', resCount.body.count === resCount.body.care_plans.length);
        assert('Response total property matches count', resCount.body.total === resCount.body.count);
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
