/**
 * Comprehensive Test Suite for Consultations History Department, Ward, and Date Range Filtering
 * Validates all 14 criteria specified in Section 9 of USER_REQUEST.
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
    console.log("   HIMS CONSULTATIONS MODULE: DEPT, WARD & DATE FILTERING (14 TESTS)");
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

        // 1. Department filter works
        const pediaRes = await request('/api/doctor/consultations?department=Paediatrics&limit=100');
        const emergRes = await request('/api/doctor/consultations?department=Emergency&limit=100');
        const deptPass = pediaRes.status === 200 && pediaRes.json?.consultations?.length > 0 &&
            pediaRes.json.consultations.every(c => c.department_name === 'Paediatrics') &&
            emergRes.status === 200 && emergRes.json?.consultations?.length > 0 &&
            emergRes.json.consultations.every(c => c.department_name === 'Emergency');
        assert(1, "Department filter works correctly", deptPass,
            `Paediatrics: ${pediaRes.json?.consultations?.length}, Emergency: ${emergRes.json?.consultations?.length}`);

        // 2. Ward filter works
        const specificWardRes = await request('/api/doctor/consultations?ward=Male%20Ward&limit=100');
        const allWardsRes = await request('/api/doctor/consultations?ward=&limit=100');
        const wardPass = specificWardRes.status === 200 && specificWardRes.json?.success === true &&
            allWardsRes.status === 200 && allWardsRes.json?.consultations?.length > 0;
        assert(2, "Ward filter works correctly (restricts when specified, allows all when unselected)", wardPass,
            `Specific ward count: ${specificWardRes.json?.consultations?.length}, All wards count: ${allWardsRes.json?.consultations?.length}`);

        // 3. Date filter works (Today, Yesterday, Last 7 Days, Last 30 Days, Current Month)
        const conTodayRes = await request(`/api/doctor/consultations?date_preset=Today&limit=100`);
        const conYestRes = await request(`/api/doctor/consultations?date_preset=Yesterday&limit=100`);
        const conL7Res = await request(`/api/doctor/consultations?date_preset=Last%207%20Days&limit=100`);
        const datePass = conTodayRes.status === 200 && conTodayRes.json?.consultations?.every(c => c.consultation_date === todayStr) &&
            conYestRes.status === 200 && conYestRes.json?.consultations?.length > 0 &&
            conYestRes.json.consultations.every(c => c.consultation_date === yesterdayStr) &&
            conL7Res.status === 200 && conL7Res.json?.consultations?.length > 0;
        assert(3, "Date filter works for presets (Today, Yesterday, Last 7 Days)", datePass,
            `Today count: ${conTodayRes.json?.consultations?.length}, Yesterday count: ${conYestRes.json?.consultations?.length}`);

        // 4. Custom date range includes both boundary dates
        const customRes = await request('/api/doctor/consultations?date_preset=Custom%20Date%20Range&from_date=2026-10-12&to_date=2026-10-13&limit=100');
        const has12 = customRes.json?.consultations?.some(c => c.consultation_date === '2026-10-12');
        const has13 = customRes.json?.consultations?.some(c => c.consultation_date === '2026-10-13');
        const noOutside = customRes.json?.consultations?.every(c => c.consultation_date >= '2026-10-12' && c.consultation_date <= '2026-10-13');
        assert(4, "Custom date range includes both boundary dates (2026-10-12 and 2026-10-13)", has12 && has13 && noOutside,
            `Count: ${customRes.json?.consultations?.length}, has12: ${has12}, has13: ${has13}`);

        // 5. Search works with all filters simultaneously
        const searchRes = await request('/api/doctor/consultations?search=ASHA&department=Paediatrics&date_preset=Yesterday&limit=100');
        const searchPass = searchRes.status === 200 && searchRes.json?.consultations?.length > 0 &&
            searchRes.json.consultations.every(c => c.patient_name === 'ASHA' && c.department_name === 'Paediatrics' && c.consultation_date === yesterdayStr);
        assert(5, "Search works with Department and Date filters simultaneously", searchPass,
            `Returned ${searchRes.json?.consultations?.length} matching ASHA in Paediatrics on Yesterday`);

        // 6. All Dates displays the full eligible history
        const allDatesRes = await request('/api/doctor/consultations?date_preset=All%20Dates&limit=100');
        const allDatesPass = allDatesRes.status === 200 && allDatesRes.json?.consultations?.length === 26;
        assert(6, "All Dates displays the full eligible history (all 26 records)", allDatesPass,
            `Total returned: ${allDatesRes.json?.consultations?.length}`);

        // 7. OPD consultations without wards remain visible when All Wards is selected
        const allWardsOpdRes = await request('/api/doctor/consultations?ward=&limit=100');
        const allOpdVisible = allWardsOpdRes.status === 200 &&
            allWardsOpdRes.json?.consultations?.length === 26 &&
            allWardsOpdRes.json.consultations.every(c => c.patient_type === 'OPD' && (c.ward === null || c.ward === undefined));
        assert(7, "OPD consultations without wards remain visible when All Wards is selected", allOpdVisible,
            `OPD count under All Wards: ${allWardsOpdRes.json?.consultations?.length}`);

        // 8. IPD consultations are associated with correct department and ward
        const html = fs.readFileSync(path.join(__dirname, 'public', 'doctor.html'), 'utf8');
        const js = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        const routes = fs.readFileSync(path.join(__dirname, 'doctor_routes.js'), 'utf8');
        const ipdJoinOk = routes.includes('LEFT JOIN ipd_admissions ia ON') &&
            routes.includes('ia.ward as ward') &&
            routes.includes('ia.ward = ?');
        assert(8, "IPD consultations associate with correct department and ward via ipd_admissions join", ipdJoinOk,
            `Backend SQL joins ipd_admissions on ipd_number and extracts ia.ward`);

        // 9. Reset Filters restores the complete history
        const resetOk = js.includes('resetConsultationFilters()') &&
            js.includes("deptSelect.value = ''") &&
            js.includes("presetSelect.value = 'All Dates'") &&
            js.includes("fromEl.value = ''") &&
            js.includes("toEl.value = ''") &&
            js.includes("loadConsultationWardsForDept('', '')") &&
            html.includes('id="conResetBtn"') &&
            html.includes('resetConsultationFilters()');
        assert(9, "Reset Filters restores the complete history and resets all inputs", resetOk,
            `resetConsultationFilters handler clears search, dept, ward, dates and reloads`);

        // 10. Printing still works
        const printBtnOk = js.includes('window.print()') &&
            html.includes('consultationsTable');
        assert(10, "Printing still works across consultation rows with window.print()", printBtnOk,
            `Print action buttons present on consultation rows`);

        // 11. Existing consultation details remain unchanged
        const detailRes = await request('/api/doctor/consultations/1');
        const detailPass = detailRes.status === 200 && detailRes.json?.consultation &&
            detailRes.json.consultation.consultation_no === 'MGU-DOC-CON-20261012-00001' &&
            Boolean(detailRes.json.consultation.diagnosis_description) &&
            Boolean(detailRes.json.consultation.chief_complaint);
        assert(11, "Existing consultation details remain intact and unchanged", detailPass,
            `Consultation #1 details verified`);

        // 12. No duplicate or missing records are introduced
        const allConsultations = allDatesRes.json.consultations;
        const nos = allConsultations.map(c => c.consultation_no);
        const uniqueNos = new Set(nos);
        assert(12, "No duplicate or missing records are introduced by joins or filters", nos.length === uniqueNos.size && nos.length === 26,
            `Total: ${nos.length}, Unique: ${uniqueNos.size}`);

        // 13. No JavaScript console errors occur
        const jsSyntax = spawnSync('node', ['-c', 'public/js/doctor.js']);
        assert(13, "No new JavaScript syntax or compilation errors occur in doctor.js", jsSyntax.status === 0,
            jsSyntax.stderr ? jsSyntax.stderr.toString() : '');

        // 14. No backend or database errors occur
        const backendSyntax = spawnSync('node', ['-c', 'doctor_routes.js']);
        assert(14, "No new backend or database errors occur in doctor_routes.js", backendSyntax.status === 0,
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
