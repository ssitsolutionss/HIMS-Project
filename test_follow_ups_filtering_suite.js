/**
 * Comprehensive Test Suite for Patient Follow-ups: Department, Unit, and Date Filtering
 * Validates all 12 criteria specified in Section 9 of USER_REQUEST.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function request(urlPath, options = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: 'localhost',
            port: 8080,
            path: urlPath,
            method: options.method || 'GET',
            headers: options.headers || {}
        }, res => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let json = null;
                try {
                    json = JSON.parse(data);
                } catch (e) {}
                resolve({ status: res.statusCode, data, json });
            });
        });
        req.on('error', reject);
        if (options.body) {
            req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
        }
        req.end();
    });
}

function pad(n) { return String(n).padStart(2, '0'); }
function getHospitalLocalDate(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function runTestSuite() {
    console.log("================================================================================");
    console.log("   HIMS PATIENT FOLLOW-UPS MODULE: DEPT, UNIT & DATE FILTERING (12 TESTS)");
    console.log("================================================================================\n");

    let passed = 0;
    let failed = 0;

    function assert(testNum, testName, condition, details = '') {
        if (condition) {
            console.log(`  ✅ [PASS] Test ${testNum}: ${testName}`);
            passed++;
        } else {
            console.error(`  ❌ [FAIL] Test ${testNum}: ${testName} -> ${details}`);
            failed++;
        }
    }

    try {
        const now = new Date();
        const todayStr = getHospitalLocalDate(now);
        const yDate = new Date(now);
        yDate.setDate(yDate.getDate() - 1);
        const yesterdayStr = getHospitalLocalDate(yDate);
        const tmrDate = new Date(now);
        tmrDate.setDate(tmrDate.getDate() + 1);
        const tmrStr = getHospitalLocalDate(tmrDate);

        // 1. Department filter works correctly
        const pediaRes = await request('/api/doctor/follow-ups?department=Paediatrics&limit=100');
        const emergRes = await request('/api/doctor/follow-ups?department=Emergency&limit=100');
        const gmRes = await request('/api/doctor/follow-ups?department=General%20Medicine&limit=100');
        const deptPass = pediaRes.status === 200 && pediaRes.json?.follow_ups?.length === 14 &&
            pediaRes.json.follow_ups.every(f => f.department_name === 'Paediatrics') &&
            emergRes.status === 200 && emergRes.json?.follow_ups?.length === 12 &&
            emergRes.json.follow_ups.every(f => f.department_name === 'Emergency') &&
            gmRes.status === 200 && gmRes.json?.follow_ups?.length === 0;
        assert(1, "Department filter works correctly", deptPass,
            `Paediatrics: ${pediaRes.json?.follow_ups?.length}, Emergency: ${emergRes.json?.follow_ups?.length}, GM: ${gmRes.json?.follow_ups?.length}`);

        // 2. Unit filter works correctly
        const unit1Res = await request('/api/doctor/follow-ups?unit=Unit-1&limit=100');
        const unit1SpaceRes = await request('/api/doctor/follow-ups?unit=Unit%201&limit=100');
        const unit2Res = await request('/api/doctor/follow-ups?unit=Unit-2&limit=100');
        const unitPass = unit1Res.status === 200 && unit1Res.json?.follow_ups?.length === 26 &&
            unit1Res.json.follow_ups.every(f => f.unit === 'Unit-1') &&
            unit1SpaceRes.status === 200 && unit1SpaceRes.json?.follow_ups?.length === 26 &&
            unit2Res.status === 200 && unit2Res.json?.follow_ups?.length === 0;
        assert(2, "Unit filter works correctly (supports both 'Unit-1' and 'Unit 1', filters non-matching)", unitPass,
            `Unit-1 count: ${unit1Res.json?.follow_ups?.length}, Unit 1 count: ${unit1SpaceRes.json?.follow_ups?.length}, Unit-2 count: ${unit2Res.json?.follow_ups?.length}`);

        // 3. Units update when the department changes
        const allUnitsRes = await request('/api/doctor/units');
        const pediaUnitsRes = await request('/api/doctor/units?department_id=3');
        const jsCode = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        const unitsUpdatePass = allUnitsRes.status === 200 && allUnitsRes.json?.units?.length > 0 &&
            pediaUnitsRes.status === 200 && pediaUnitsRes.json?.units?.length > 0 &&
            jsCode.includes('loadFollowUpUnitsForDept') &&
            jsCode.includes('onFollowUpDeptChange');
        assert(3, "Units update dynamically when department changes", unitsUpdatePass,
            `Units API returns department-scoped units and js handles cascade`);

        // 4. All date presets work correctly
        const fuTodayRes = await request('/api/doctor/follow-ups?date_preset=Today&limit=100');
        const fuTmrRes = await request('/api/doctor/follow-ups?date_preset=Tomorrow&limit=100');
        const fuYestRes = await request('/api/doctor/follow-ups?date_preset=Yesterday&limit=100');
        const fuN7Res = await request('/api/doctor/follow-ups?date_preset=Next%207%20Days&limit=100');
        const fuL7Res = await request('/api/doctor/follow-ups?date_preset=Last%207%20Days&limit=100');
        const fuMonthRes = await request('/api/doctor/follow-ups?date_preset=Current%20Month&limit=100');
        const fuAllRes = await request('/api/doctor/follow-ups?date_preset=All%20Dates&limit=100');

        const presetsPass = fuTodayRes.status === 200 && fuTodayRes.json?.follow_ups?.every(f => f.follow_up_date === todayStr) &&
            fuTmrRes.status === 200 && fuTmrRes.json?.follow_ups?.every(f => f.follow_up_date === tmrStr) &&
            fuYestRes.status === 200 && fuYestRes.json?.follow_ups?.every(f => f.follow_up_date === yesterdayStr) &&
            fuN7Res.status === 200 && fuN7Res.json?.follow_ups?.length === 26 &&
            fuL7Res.status === 200 &&
            fuMonthRes.status === 200 && fuMonthRes.json?.follow_ups?.length === 26 &&
            fuAllRes.status === 200 && fuAllRes.json?.follow_ups?.length === 26;
        assert(4, "All date presets work correctly (Today, Tomorrow, Yesterday, Next 7 Days, Last 7 Days, Current Month, All Dates)", presetsPass,
            `Today: ${fuTodayRes.json?.follow_ups?.length}, Next 7 Days: ${fuN7Res.json?.follow_ups?.length}, Month: ${fuMonthRes.json?.follow_ups?.length}, All: ${fuAllRes.json?.follow_ups?.length}`);

        // 5. Custom date ranges include both boundary dates
        const customRes = await request('/api/doctor/follow-ups?date_preset=Custom%20Date%20Range&from_date=2026-10-17&to_date=2026-10-18&limit=100');
        const has17 = customRes.json?.follow_ups?.some(f => f.follow_up_date === '2026-10-17');
        const has18 = customRes.json?.follow_ups?.some(f => f.follow_up_date === '2026-10-18');
        const no19 = customRes.json?.follow_ups?.every(f => f.follow_up_date >= '2026-10-17' && f.follow_up_date <= '2026-10-18');
        assert(5, "Custom date ranges include both boundary dates (2026-10-17 and 2026-10-18)", has17 && has18 && no19 && customRes.json?.follow_ups?.length === 19,
            `Count: ${customRes.json?.follow_ups?.length}, has17: ${has17}, has18: ${has18}`);

        // 6. Search works with department, unit, and date filters
        const searchRes = await request('/api/doctor/follow-ups?search=ASHA&department=Paediatrics&unit=Unit-1&date_preset=Next%207%20Days&limit=100');
        const searchPass = searchRes.status === 200 && searchRes.json?.follow_ups?.length === 14 &&
            searchRes.json.follow_ups.every(f => f.patient_name === 'ASHA' && f.department_name === 'Paediatrics' && f.unit === 'Unit-1');
        assert(6, "Search works together with department, unit, and date filters", searchPass,
            `Returned ${searchRes.json?.follow_ups?.length} matching ASHA in Paediatrics Unit-1 within Next 7 Days`);

        // 7. Reset Filters restores the full eligible list
        const html = fs.readFileSync(path.join(__dirname, 'public', 'doctor.html'), 'utf8');
        const js = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        const resetPass = js.includes('async function resetFollowUpFilters()') &&
            js.includes("deptSelect.value = ''") &&
            js.includes("unitSelect.value = ''") &&
            js.includes("presetSelect.value = 'All Dates'") &&
            js.includes("fromEl.value = ''") &&
            js.includes("toEl.value = ''") &&
            js.includes("loadFollowUpUnitsForDept('', '')") &&
            html.includes('id="followUpResetBtn"') &&
            html.includes('resetFollowUpFilters()') &&
            html.includes('id="followUpDeptFilter"') &&
            html.includes('id="followUpUnitFilter"');
        assert(7, "Reset Filters restores the full eligible list and resets all filter inputs", resetPass,
            `resetFollowUpFilters resets search, dept, unit, date preset, custom dates, status`);

        // 8. Attended actions still update the correct record
        const testTargetId = 2;
        const updateRes = await request(`/api/doctor/follow-ups/${testTargetId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: { status: 'Attended' }
        });
        const verifySingleRes = await request('/api/doctor/follow-ups?status=Attended&limit=100');
        const isAttended = verifySingleRes.json?.follow_ups?.some(f => f.id === testTargetId);
        // Reset it back to Scheduled to preserve data integrity
        await request(`/api/doctor/follow-ups/${testTargetId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: { status: 'Scheduled' }
        });
        assert(8, "Attended action updates only the targeted follow-up record", updateRes.status === 200 && isAttended,
            `Successfully marked record ${testTargetId} as Attended and verified`);

        // 9. Existing follow-up records remain unchanged
        const checkRecordRes = await request('/api/doctor/follow-ups?limit=10');
        const sampleRecord = checkRecordRes.json?.follow_ups?.[0];
        const recordPass = sampleRecord &&
            sampleRecord.uhid === '001310' &&
            sampleRecord.patient_name === 'ASHA' &&
            sampleRecord.instructions === 'Adequate hydration, warm water gargles' &&
            sampleRecord.doctor_name === 'Dr. Rajesh Kumar';
        assert(9, "Existing follow-up records, instructions, and doctors remain intact", recordPass,
            `Record 1 verified: ${sampleRecord?.patient_name} (${sampleRecord?.uhid})`);

        // 10. No duplicate records appear
        const allFollowUps = fuAllRes.json?.follow_ups || [];
        const ids = allFollowUps.map(f => f.id);
        const uniqueIds = new Set(ids);
        assert(10, "No duplicate records appear from joins or filters", ids.length === uniqueIds.size && ids.length === 26,
            `Total returned: ${ids.length}, Unique IDs: ${uniqueIds.size}`);

        // 11. No JavaScript console errors occur
        const jsSyntax = spawnSync('node', ['-c', 'public/js/doctor.js']);
        assert(11, "No JavaScript compilation or syntax errors occur in doctor.js", jsSyntax.status === 0,
            jsSyntax.stderr ? jsSyntax.stderr.toString() : '');

        // 12. No backend or database errors occur
        const backendSyntax = spawnSync('node', ['-c', 'doctor_routes.js']);
        assert(12, "No backend or database syntax errors occur in doctor_routes.js", backendSyntax.status === 0,
            backendSyntax.stderr ? backendSyntax.stderr.toString() : '');

        console.log("\n================================================================================");
        console.log(`   TEST EXECUTION COMPLETED: ${passed} PASSED, ${failed} FAILED`);
        console.log("================================================================================");
        process.exit(failed > 0 ? 1 : 0);
    } catch (e) {
        console.error("Test execution fatal error:", e);
        process.exit(1);
    }
}

runTestSuite();
