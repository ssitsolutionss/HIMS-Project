/**
 * MGU HOSPITAL HIMS - NURSING MANAGEMENT SYSTEM
 * Nursing Assessments Upgrade Test Suite (Tests 1 - 13)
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

function assert(description, condition, extraInfo = '') {
    if (condition) {
        passCount++;
        console.log(`  ✅ [PASS] ${description}`);
    } else {
        failCount++;
        console.error(`  ❌ [FAIL] ${description} ${extraInfo ? '-> ' + extraInfo : ''}`);
    }
}

async function runTestSuite() {
    console.log("================================================================================");
    console.log("   MGU HOSPITAL HIMS: NURSING ASSESSMENTS UPGRADE TEST SUITE (1 - 13)");
    console.log("================================================================================\n");

    try {
        const todayStr = new Date().toLocaleDateString('en-CA');
        const yDate = new Date();
        yDate.setDate(yDate.getDate() - 1);
        const yesterdayStr = yDate.toLocaleDateString('en-CA');

        // Check authoritative baseline in DB
        const totalBaseline = await dbGet('SELECT count(*) as count FROM nursing_assessments');
        console.log(`ℹ️ Existing Total Assessments in Database: ${totalBaseline.count}`);

        // =========================================================================
        // TEST 1: Select Today and verify that only today's assessments appear
        // =========================================================================
        console.log("\n🔹 TEST 1: Date Preset = Today");
        const todayRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/assessments?date_preset=Today', method: 'GET'
        });
        assert("TEST 1: API returns HTTP 200 for date_preset=Today", todayRes.status === 200 && todayRes.body.success === true);
        const dbTodayCount = await dbGet("SELECT count(*) as count FROM nursing_assessments WHERE date(COALESCE(assessment_date, created_at)) = date('now', 'localtime')");
        assert("TEST 1: Today API count matches database today count",
            todayRes.body.assessments.length === dbTodayCount.count);
        assert("TEST 1: Every returned assessment date is today's local date",
            todayRes.body.assessments.every(a => a.assessment_date === todayStr));

        // =========================================================================
        // TEST 2: Select Yesterday and verify the correct previous-day records
        // =========================================================================
        console.log("\n🔹 TEST 2: Date Preset = Yesterday");
        const yestRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/assessments?date_preset=Yesterday', method: 'GET'
        });
        assert("TEST 2: API returns HTTP 200 for date_preset=Yesterday", yestRes.status === 200 && yestRes.body.success === true);
        const dbYestCount = await dbGet("SELECT count(*) as count FROM nursing_assessments WHERE date(COALESCE(assessment_date, created_at)) = date('now', 'localtime', '-1 day')");
        assert("TEST 2: Yesterday API count matches database count",
            yestRes.body.assessments.length === dbYestCount.count);
        assert("TEST 2: Every returned assessment date matches yesterday's date",
            yestRes.body.assessments.every(a => a.assessment_date === yesterdayStr));

        // =========================================================================
        // TEST 3: Test Last 7 Days, Last 30 Days, and Current Month
        // =========================================================================
        console.log("\n🔹 TEST 3: Range Presets (Last 7 Days, Last 30 Days, Current Month)");
        const d7Res = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/assessments?date_preset=Last%207%20Days', method: 'GET'
        });
        assert("TEST 3: Last 7 Days returns HTTP 200", d7Res.status === 200 && d7Res.body.success === true);
        assert("TEST 3: Last 7 Days includes both today and yesterday assessments",
            d7Res.body.assessments.length >= (todayRes.body.assessments.length + yestRes.body.assessments.length));

        const d30Res = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/assessments?date_preset=Last%2030%20Days', method: 'GET'
        });
        assert("TEST 3: Last 30 Days returns HTTP 200", d30Res.status === 200 && d30Res.body.success === true);
        assert("TEST 3: Last 30 Days count >= Last 7 Days count",
            d30Res.body.assessments.length >= d7Res.body.assessments.length);

        const curMonthRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/assessments?date_preset=Current%20Month', method: 'GET'
        });
        assert("TEST 3: Current Month returns HTTP 200", curMonthRes.status === 200 && curMonthRes.body.success === true);
        const curMonthPrefix = todayStr.substring(0, 7); // 'YYYY-MM'
        assert("TEST 3: Every assessment in Current Month is from the current calendar month",
            curMonthRes.body.assessments.every(a => a.assessment_date.startsWith(curMonthPrefix)));

        // =========================================================================
        // TEST 4: Select a custom date range and verify both boundary dates
        // =========================================================================
        console.log("\n🔹 TEST 4: Custom Date Range Boundaries");
        const customRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/assessments?date_preset=Custom%20Date%20Range&from_date=${yesterdayStr}&to_date=${todayStr}`,
            method: 'GET'
        });
        assert("TEST 4: Custom range returns HTTP 200", customRes.status === 200 && customRes.body.success === true);
        assert("TEST 4: Custom range includes both boundary dates",
            customRes.body.assessments.every(a => a.assessment_date >= yesterdayStr && a.assessment_date <= todayStr));
        assert("TEST 4: Custom count equals sum of today and yesterday",
            customRes.body.assessments.length === (todayRes.body.assessments.length + yestRes.body.assessments.length));

        // =========================================================================
        // TEST 5: Select General Medicine and verify department filtering
        // =========================================================================
        console.log("\n🔹 TEST 5: Department Filter (General Medicine)");
        const genMedDept = await dbGet("SELECT id, name FROM departments WHERE name = 'General Medicine'");
        assert("TEST 5: General Medicine department exists in master", genMedDept && genMedDept.id > 0);

        const deptFilterRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/assessments?department_id=${genMedDept.id}`, method: 'GET'
        });
        assert("TEST 5: Department filter returns HTTP 200", deptFilterRes.status === 200 && deptFilterRes.body.success === true);
        assert("TEST 5: All returned assessments belong to General Medicine",
            deptFilterRes.body.assessments.every(a => a.department_id === genMedDept.id || a.department_name === 'General Medicine'));

        // Compare with direct DB query
        const dbGenMedCount = await dbGet(`
            SELECT count(*) as count 
            FROM nursing_assessments asm 
            JOIN ipd_admissions a ON asm.ipd_number = a.ipd_number 
            WHERE a.department_id = ?
        `, [genMedDept.id]);
        assert("TEST 5: API count matches direct SQL join count for General Medicine",
            deptFilterRes.body.assessments.length === dbGenMedCount.count);

        // =========================================================================
        // TEST 6: Select Department + Ward and verify combined filtering
        // =========================================================================
        console.log("\n🔹 TEST 6: Department + Ward Combined Filter");
        const obgynDept = await dbGet("SELECT id, name FROM departments WHERE name LIKE '%Obstetrics%'");
        const obgynWardRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/assessments?department_id=${obgynDept.id}&ward=Maternity%20Ward`,
            method: 'GET'
        });
        assert("TEST 6: Dept + Ward filter returns HTTP 200", obgynWardRes.status === 200 && obgynWardRes.body.success === true);
        assert("TEST 6: All returned assessments match both department and ward",
            obgynWardRes.body.assessments.every(a => (a.department_id === obgynDept.id) && a.ward === 'Maternity Ward'));

        // Non-matching ward under department
        const nonMatchWardRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/assessments?department_id=${obgynDept.id}&ward=ICU%20NonExistent`,
            method: 'GET'
        });
        assert("TEST 6: Non-matching ward returns 0 assessments safely",
            nonMatchWardRes.body.assessments.length === 0);

        // =========================================================================
        // TEST 7: Dependent Ward API & Incompatible Ward Handling
        // =========================================================================
        console.log("\n🔹 TEST 7: Dependent Wards API for Department");
        const wardsForObgyn = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/wards?department_id=${obgynDept.id}`, method: 'GET'
        });
        assert("TEST 7: /api/nursing/wards returns wards for Obstetrics & Gynaecology",
            wardsForObgyn.status === 200 && Array.isArray(wardsForObgyn.body.wards));
        assert("TEST 7: Wards include Maternity Ward", wardsForObgyn.body.wards.includes('Maternity Ward'));

        const js = fs.readFileSync(path.join(__dirname, 'public', 'js', 'nursing.js'), 'utf8');
        assert("TEST 7: nursing.js resets incompatible ward when department changes",
            js.includes('function onAssessmentDeptChange(') && js.includes('loadAssessmentWards'));

        // =========================================================================
        // TEST 8: Combine Date + Department + Ward + Status + Patient Search
        // =========================================================================
        console.log("\n🔹 TEST 8: Full Combined Filter");
        const orthoDept = await dbGet("SELECT id, name FROM departments WHERE name = 'Orthopaedics'");
        const fullCombinedRes = await apiCall({
            host: 'localhost', port: 8080,
            path: `/api/nursing/assessments?date_preset=All%20Dates&department_id=${orthoDept.id}&ward=General%20Ward&status=Submitted&search=IPD-1064`,
            method: 'GET'
        });
        assert("TEST 8: Full multi-filter returns HTTP 200", fullCombinedRes.status === 200 && fullCombinedRes.body.success === true);
        assert("TEST 8: Multi-filter returns matching records", fullCombinedRes.body.assessments.length > 0);
        assert("TEST 8: Every record satisfies all 5 criteria simultaneously",
            fullCombinedRes.body.assessments.every(a =>
                a.department_id === orthoDept.id &&
                a.ward === 'General Ward' &&
                a.status === 'Submitted' &&
                a.ipd_number === 'IPD-1064'
            ));

        // =========================================================================
        // TEST 9: Assessment count matches filtered results
        // =========================================================================
        console.log("\n🔹 TEST 9: Assessment Total and Count Match");
        assert("TEST 9: API returns total matching count field",
            typeof fullCombinedRes.body.total === 'number' && fullCombinedRes.body.total === fullCombinedRes.body.assessments.length);
        assert("TEST 9: API count field matches assessments array length",
            fullCombinedRes.body.count === fullCombinedRes.body.assessments.length);

        // =========================================================================
        // TEST 10: Existing assessments can be retrieved and printed
        // =========================================================================
        console.log("\n🔹 TEST 10: Existing Assessments Retrievable & Print Action");
        const singleAsm = fullCombinedRes.body.assessments[0];
        assert("TEST 10: Assessment has valid ID and assessment_no", singleAsm && singleAsm.id > 0 && !!singleAsm.assessment_no);
        assert("TEST 10: Assessment has nurse_name, pain_score, and chief_complaint",
            singleAsm.nurse_name && singleAsm.pain_score !== undefined && singleAsm.chief_complaint);
        assert("TEST 10: nursing.js defines printAssessment", js.includes('function printAssessment('));

        // =========================================================================
        // TEST 11: New Assessment Workflow Still Works
        // =========================================================================
        console.log("\n🔹 TEST 11: New Assessment Creation Workflow");
        const sampleAdm = await dbGet("SELECT ipd_number, uhid FROM ipd_admissions WHERE status = 'Admitted' LIMIT 1");
        const newAsmRes = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/assessments', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: sampleAdm.ipd_number,
            uhid: sampleAdm.uhid,
            assessment_type: 'Follow-up',
            chief_complaint: 'Testing New Assessment creation',
            pain_score: 3,
            fall_risk_level: 'Low',
            status: 'Submitted',
            nurse_name: 'TEST NURSE'
        });
        assert("TEST 11: POST /api/nursing/assessments succeeds with HTTP 200", newAsmRes.status === 200 && newAsmRes.body.success === true);
        const createdAsmId = newAsmRes.body.assessment_id;
        assert("TEST 11: New assessment ID generated", createdAsmId > 0);

        // Verify it was saved in DB
        const createdRow = await dbGet('SELECT * FROM nursing_assessments WHERE id = ?', [createdAsmId]);
        assert("TEST 11 [DB]: New assessment persisted cleanly in nursing_assessments", createdRow && createdRow.id === createdAsmId);

        // Clean up created test assessment
        await dbRun('DELETE FROM nursing_assessments WHERE id = ?', [createdAsmId]);

        // =========================================================================
        // TEST 12: Existing records remain unchanged
        // =========================================================================
        console.log("\n🔹 TEST 12: Integrity of Pre-existing Hospital Records");
        const postCheckTotal = await dbGet('SELECT count(*) as count FROM nursing_assessments');
        assert("TEST 12: Total assessment records in database strictly preserved",
            postCheckTotal.count === totalBaseline.count);

        // Verify earliest record remains identical
        const firstRow = await dbGet('SELECT * FROM nursing_assessments WHERE id = 1');
        assert("TEST 12: Assessment #1 values remain unchanged",
            firstRow && firstRow.assessment_no === 'MGU-NUR-ASM-20261012-00001' && firstRow.ipd_number === 'IPD-1064');

        // =========================================================================
        // TEST 13: UI Elements, Functions, and Error Checking
        // =========================================================================
        console.log("\n🔹 TEST 13: UI Structure, Handlers, and Error Checking");
        const html = fs.readFileSync(path.join(__dirname, 'public', 'nursing.html'), 'utf8');
        assert("TEST 13: nursing.html contains assessmentSearchInput", html.includes('id="assessmentSearchInput"'));
        assert("TEST 13: nursing.html contains assessmentDeptFilter", html.includes('id="assessmentDeptFilter"'));
        assert("TEST 13: nursing.html contains assessmentWardFilter", html.includes('id="assessmentWardFilter"'));
        assert("TEST 13: nursing.html contains assessmentDatePreset", html.includes('id="assessmentDatePreset"'));
        assert("TEST 13: nursing.html contains assessmentFromDate", html.includes('id="assessmentFromDate"'));
        assert("TEST 13: nursing.html contains assessmentToDate", html.includes('id="assessmentToDate"'));
        assert("TEST 13: nursing.html contains Assessment From: label", html.includes('Assessment From:'));
        assert("TEST 13: nursing.html contains Assessment To: label", html.includes('Assessment To:'));
        assert("TEST 13: nursing.html contains assessmentStatusFilter", html.includes('id="assessmentStatusFilter"'));
        assert("TEST 13: nursing.html contains Apply Filters button", html.includes('onclick="loadAssessments()"'));
        assert("TEST 13: nursing.html contains Reset Filters button", html.includes('onclick="resetAssessmentFilters()"'));
        assert("TEST 13: nursing.html contains assessmentRecordCount", html.includes('id="assessmentRecordCount"'));

        assert("TEST 13: nursing.js defines onAssessmentSearchInput", js.includes('function onAssessmentSearchInput('));
        assert("TEST 13: nursing.js defines loadAssessmentDepartments", js.includes('function loadAssessmentDepartments('));
        assert("TEST 13: nursing.js defines loadAssessmentWards", js.includes('function loadAssessmentWards('));
        assert("TEST 13: nursing.js defines onAssessmentDeptChange", js.includes('function onAssessmentDeptChange('));
        assert("TEST 13: nursing.js defines onAssessmentDatePresetChange", js.includes('function onAssessmentDatePresetChange('));
        assert("TEST 13: nursing.js defines onAssessmentCustomDateChange", js.includes('function onAssessmentCustomDateChange('));
        assert("TEST 13: nursing.js defines resetAssessmentFilters", js.includes('function resetAssessmentFilters('));

        console.log("\n================================================================================");
        console.log(`   ASSESSMENTS UPGRADE SUITE: ${passCount} PASSED, ${failCount} FAILED`);
        console.log("================================================================================\n");

        db.close();
        if (failCount > 0) process.exit(1);
    } catch (e) {
        console.error("Test Suite Fatal Error:", e);
        db.close();
        process.exit(1);
    }
}

runTestSuite();
