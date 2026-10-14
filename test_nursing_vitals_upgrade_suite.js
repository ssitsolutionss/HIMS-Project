/**
 * MGU HOSPITAL HIMS - NURSING MANAGEMENT SYSTEM
 * Vital Signs Upgrade Test Suite (Tests 1 - 15)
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
    console.log('STARTING NURSING VITAL SIGNS UPGRADE TEST SUITE (TESTS 1 - 15)');
    console.log('================================================================\n');

    // TEST 1: Today displays only today's vital records
    console.log('[TEST 1] Today displays only today\'s vital records');
    {
        const res = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?date_preset=Today',
            method: 'GET'
        });
        assert('API returns status 200', res.status === 200);
        assert('Response indicates success', res.body && res.body.success === true);
        const vitals = res.body.vital_signs || [];
        assert('Records returned for Today', vitals.length > 0, `Got ${vitals.length} records`);
        const todayStr = '2026-10-14';
        const allMatchToday = vitals.every(v => (v.reading_date === todayStr || (v.created_at && v.created_at.startsWith(todayStr))));
        assert('Every record matches today\'s local date (2026-10-14)', allMatchToday);
    }

    // TEST 2: Yesterday displays the correct previous-day records
    console.log('\n[TEST 2] Yesterday displays the correct previous-day records');
    {
        const res = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?date_preset=Yesterday',
            method: 'GET'
        });
        assert('API returns status 200', res.status === 200);
        const vitals = res.body.vital_signs || [];
        assert('Records returned for Yesterday', vitals.length > 0, `Got ${vitals.length} records`);
        const yesterdayStr = '2026-10-13';
        const allMatchYesterday = vitals.every(v => (v.reading_date === yesterdayStr || (v.created_at && v.created_at.startsWith(yesterdayStr))));
        assert('Every record matches yesterday\'s local date (2026-10-13)', allMatchYesterday);
    }

    // TEST 3: Last 7 Days and Last 30 Days return correct date ranges
    console.log('\n[TEST 3] Last 7 Days and Last 30 Days return correct date ranges');
    {
        const res7 = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?date_preset=' + encodeURIComponent('Last 7 Days'),
            method: 'GET'
        });
        assert('Last 7 Days returns status 200', res7.status === 200);
        const v7 = res7.body.vital_signs || [];
        assert('Last 7 Days returns all vitals within past 7 days', v7.length >= 80, `Got ${v7.length} records`);
        const allWithin7Days = v7.every(v => {
            const d = v.reading_date || v.created_at.split(' ')[0];
            return d >= '2026-10-08' && d <= '2026-10-14';
        });
        assert('All Last 7 Days records within date boundaries', allWithin7Days);

        const res30 = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?date_preset=' + encodeURIComponent('Last 30 Days'),
            method: 'GET'
        });
        assert('Last 30 Days returns status 200', res30.status === 200);
        const v30 = res30.body.vital_signs || [];
        assert('Last 30 Days returns vitals within past 30 days', v30.length >= 80, `Got ${v30.length} records`);
    }

    // TEST 4: Current Month returns records from the current month only
    console.log('\n[TEST 4] Current Month returns records from the current month only');
    {
        const resMonth = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?date_preset=' + encodeURIComponent('Current Month'),
            method: 'GET'
        });
        assert('Current Month returns status 200', resMonth.status === 200);
        const vMonth = resMonth.body.vital_signs || [];
        const allCurrentMonth = vMonth.every(v => {
            const d = v.reading_date || v.created_at.split(' ')[0];
            return d.startsWith('2026-10');
        });
        assert('All returned records belong to October 2026', allCurrentMonth);
    }

    // TEST 5: Custom date range includes both selected calendar dates
    console.log('\n[TEST 5] Custom date range includes both selected calendar dates');
    {
        const resCustom = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?from_date=2026-10-12&to_date=2026-10-13',
            method: 'GET'
        });
        assert('Custom date range returns status 200', resCustom.status === 200);
        const vCustom = resCustom.body.vital_signs || [];
        assert('Custom range returned records', vCustom.length === 64, `Expected 64 (12 from Oct 12 + 52 from Oct 13), got ${vCustom.length}`);
        const datesPresent = new Set(vCustom.map(v => v.reading_date));
        assert('Contains records from both 2026-10-12 and 2026-10-13', datesPresent.has('2026-10-12') && datesPresent.has('2026-10-13'));
        assert('Does NOT contain records outside custom range (e.g. 2026-10-14)', !datesPresent.has('2026-10-14'));
    }

    // TEST 6: All Dates removes only the date restriction
    console.log('\n[TEST 6] All Dates removes only the date restriction');
    {
        const resAll = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?date_preset=' + encodeURIComponent('All Dates'),
            method: 'GET'
        });
        assert('All Dates returns status 200', resAll.status === 200);
        const vAll = resAll.body.vital_signs || [];
        assert('All Dates returns all records', vAll.length >= 80, `Got ${vAll.length} records`);
    }

    // TEST 7: Department filtering returns correctly associated records
    console.log('\n[TEST 7] Department filtering returns correctly associated records');
    {
        // Test Obstetrics & Gynaecology
        const resOG = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?department=' + encodeURIComponent('Obstetrics & Gynaecology'),
            method: 'GET'
        });
        assert('Department filter returns status 200', resOG.status === 200);
        const vOG = resOG.body.vital_signs || [];
        assert('Obstetrics & Gynaecology returns >= 9 records', vOG.length >= 9, `Got ${vOG.length}`);
        const allOG = vOG.every(v => v.department_name === 'Obstetrics & Gynaecology' || v.department === 'Obstetrics & Gynaecology');
        assert('All returned records belong to Obstetrics & Gynaecology', allOG);

        // Test Orthopaedics
        const resOrtho = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?department=' + encodeURIComponent('Orthopaedics'),
            method: 'GET'
        });
        assert('Orthopaedics returns 41 records', resOrtho.body.vital_signs.length === 41);
    }

    // TEST 8: Department + Ward filtering works together
    console.log('\n[TEST 8] Department + Ward filtering works together');
    {
        const resOGMaternity = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?department=' + encodeURIComponent('Obstetrics & Gynaecology') + '&ward=' + encodeURIComponent('Maternity Ward'),
            method: 'GET'
        });
        assert('Obs & Gynae + Maternity Ward returns status 200', resOGMaternity.status === 200);
        assert('Obs & Gynae + Maternity Ward returns >= 9 records', resOGMaternity.body.vital_signs.length >= 9);

        // Incompatible ward for Obs & Gynae
        const resOGICU = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?department=' + encodeURIComponent('Obstetrics & Gynaecology') + '&ward=' + encodeURIComponent('ICU'),
            method: 'GET'
        });
        assert('Obs & Gynae + ICU returns 0 records', resOGICU.body.vital_signs.length === 0);
    }

    // TEST 9: Changing the department resets an incompatible ward selection
    console.log('\n[TEST 9] Changing the department resets an incompatible ward selection');
    {
        // Check wards API endpoint when filtered by department
        const resWardsOG = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/wards?department_id=4', // Obs & Gynae
            method: 'GET'
        });
        assert('Wards API for Obs & Gynae returns status 200', resWardsOG.status === 200);
        const wardsOG = resWardsOG.body.wards || [];
        assert('Maternity Ward is in returned wards for Obs & Gynae', wardsOG.includes('Maternity Ward'));

        // Check frontend code verifies that if current ward is not in compatible wards, ward select resets to empty
        const jsFile = fs.readFileSync(path.join(__dirname, 'public/js/nursing.js'), 'utf8');
        const hasWardResetLogic = jsFile.includes('if (currentVal && wards.includes(currentVal))') &&
                                  jsFile.includes('wardSelect.value = \'\';') &&
                                  jsFile.includes('onVitalsDeptChange');
        assert('Frontend JS implements dynamic ward reload and resets incompatible ward selection', hasWardResetLogic);
    }

    // TEST 10: Date + Department + Ward + All Readings + Patient Search work together without conflicting results
    console.log('\n[TEST 10] Date + Department + Ward + All Readings + Patient Search combined');
    {
        // Combined query: Yesterday + Orthopaedics + General Ward + Abnormal Only + Search 'PUL' or similar
        const resCombined = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?date_preset=Yesterday&department=' + encodeURIComponent('Orthopaedics') + '&ward=' + encodeURIComponent('General Ward') + '&is_abnormal=1',
            method: 'GET'
        });
        assert('Combined filter returns status 200', resCombined.status === 200);
        const vComb = resCombined.body.vital_signs || [];
        assert('Returned records match all criteria', vComb.every(v =>
            (v.reading_date === '2026-10-13') &&
            (v.department_name === 'Orthopaedics' || v.department === 'Orthopaedics') &&
            (v.ward === 'General Ward') &&
            (v.is_abnormal === 1)
        ));
        console.log(`    Combined filter matched ${vComb.length} records.`);
    }

    // TEST 11: The filtered record count matches the returned records
    console.log('\n[TEST 11] The filtered record count matches the returned records');
    {
        const resCountTest = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?date_preset=Yesterday&is_abnormal=0',
            method: 'GET'
        });
        assert('Response count property matches vital_signs array length', resCountTest.body.count === resCountTest.body.vital_signs.length);
        assert('Response total property matches count', resCountTest.body.total === resCountTest.body.count);
    }

    // TEST 12: Existing vital records open and display correctly
    console.log('\n[TEST 12] Existing vital records open and display correctly');
    {
        const sample = await dbGet('SELECT * FROM nursing_vital_signs ORDER BY id ASC LIMIT 1');
        assert('Sample record retrieved from DB', !!sample);
        assert('Sample has vital sign fields intact',
            sample.blood_pressure_systolic !== undefined &&
            sample.pulse_rate !== undefined &&
            sample.temperature !== undefined &&
            sample.spo2 !== undefined &&
            sample.respiratory_rate !== undefined
        );
        const res = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: `/api/nursing/vital-signs?search=${sample.uhid}`,
            method: 'GET'
        });
        assert('Vitals API returns matching record by UHID search', res.body.vital_signs.some(v => v.id === sample.id));
    }

    // TEST 13: Record Vital Signs continues saving new records correctly
    console.log('\n[TEST 13] Record Vital Signs continues saving new records correctly');
    {
        // Find an active admitted patient
        const admittedPat = await dbGet('SELECT * FROM ipd_admissions WHERE status = "Admitted" LIMIT 1');
        assert('Active admitted patient found', !!admittedPat);

        const newVitalsPayload = {
            uhid: admittedPat.uhid,
            ipd_number: admittedPat.ipd_number,
            blood_pressure_systolic: 120,
            blood_pressure_diastolic: 80,
            pulse_rate: 72,
            temperature: 98.6,
            spo2: 99,
            respiratory_rate: 16,
            blood_sugar: 95,
            pain_score: 0,
            recorded_by: 'Staff Nurse Test',
            reading_date: '2026-10-14',
            reading_time: '11:45'
        };

        const postRes = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            }
        }, newVitalsPayload);

        assert('Post new vitals returns status 200 or 201', postRes.status === 200 || postRes.status === 201);
        assert('Post new vitals returns success: true', postRes.body && postRes.body.success === true);

        // Verify it was recorded into the database
        const savedRecord = await dbGet('SELECT * FROM nursing_vital_signs WHERE ipd_number = ? AND reading_time = "11:45" ORDER BY id DESC LIMIT 1', [admittedPat.ipd_number]);
        assert('New vital sign record found in DB', !!savedRecord);
        assert('Recorded blood pressure matches', savedRecord.blood_pressure_systolic === 120 && savedRecord.blood_pressure_diastolic === 80);
    }

    // TEST 14: Existing alert flags, vital values, and timestamps remain intact
    console.log('\n[TEST 14] Existing alert flags, vital values, and timestamps remain intact');
    {
        const abnormalRecords = await dbAll('SELECT * FROM nursing_vital_signs WHERE is_abnormal = 1 LIMIT 5');
        assert('Existing abnormal records exist', abnormalRecords.length > 0);
        for (const rec of abnormalRecords) {
            assert(`Record #${rec.id} has intact abnormal flag and alerts`, rec.is_abnormal === 1 && rec.abnormal_flags && rec.abnormal_flags.length > 0);
        }
    }

    // TEST 15: Check browser console, server logs, API responses, SQL errors, timezone boundaries, and missing-function errors
    console.log('\n[TEST 15] Check server logs, API responses, SQL errors, timezone boundaries, and missing-function errors');
    {
        // Test invalid date range (from > to)
        const resInvalidDate = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?from_date=2026-10-20&to_date=2026-10-10',
            method: 'GET'
        });
        assert('API handles inverted date range safely', resInvalidDate.status === 200);
        assert('Inverted date range returns 0 records', resInvalidDate.body.vital_signs.length === 0);

        // Test SQL injection safety
        const resSqlInj = await apiCall({
            hostname: 'localhost',
            port: 8080,
            path: '/api/nursing/vital-signs?search=' + encodeURIComponent("' OR '1'='1"),
            method: 'GET'
        });
        assert('SQL injection attempt safely handled', resSqlInj.status === 200 && resSqlInj.body.success === true);

        // Verify HTML element IDs exist in nursing.html
        const html = fs.readFileSync(path.join(__dirname, 'public/nursing.html'), 'utf8');
        const requiredIds = [
            'vitalsSearchInput',
            'vitalsDeptFilter',
            'vitalsWardFilter',
            'vitalsDatePreset',
            'vitalsFromDate',
            'vitalsToDate',
            'vitalsAlertFilter',
            'vitalsRecordCount',
            'vitalsTable',
            'vitalsTableBody'
        ];
        const allIdsExist = requiredIds.every(id => html.includes(`id="${id}"`));
        assert('All required toolbar and table IDs exist in nursing.html', allIdsExist);

        // Verify frontend functions exist in nursing.js
        const js = fs.readFileSync(path.join(__dirname, 'public/js/nursing.js'), 'utf8');
        const requiredFuncs = [
            'onVitalsSearchInput',
            'loadVitalsDepartments',
            'loadVitalsWards',
            'onVitalsDeptChange',
            'onVitalsDatePresetChange',
            'onVitalsCustomDateChange',
            'resetVitalsFilters',
            'initVitalsFilters',
            'loadVitals'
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
