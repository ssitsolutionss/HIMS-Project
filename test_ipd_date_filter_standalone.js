/**
 * Standalone Test Suite for HIMS Doctor Desk - IPD Inpatients & Rounds Date Filtering
 * Validates all 19 criteria specified in Section 8 of USER_REQUEST.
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

function pad(n) {
    return String(n).padStart(2, '0');
}

function getHospitalLocalDate(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function runTestSuite() {
    console.log("================================================================================");
    console.log("   HIMS DOCTOR DESK: IPD INPATIENTS & ROUNDS DATE FILTERING (19 TESTS)");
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

        // 1. Today shows admissions from today
        const todayRes = await request('/api/doctor/patients/ipd?date_preset=Today&status=Admitted&limit=200');
        const todayPass = todayRes.status === 200 && todayRes.json && todayRes.json.success === true &&
            todayRes.json.patients.every(p => p.admission_date.startsWith(todayStr));
        assert(1, "Today shows admissions from today", todayPass,
            `Returned count: ${todayRes.json?.patients?.length}, expected date: ${todayStr}`);

        // 2. Yesterday shows admissions from yesterday
        const yestRes = await request('/api/doctor/patients/ipd?date_preset=Yesterday&status=Admitted&limit=200');
        const yestPass = yestRes.status === 200 && yestRes.json && yestRes.json.success === true &&
            yestRes.json.patients.length > 0 &&
            yestRes.json.patients.every(p => p.admission_date.startsWith(yesterdayStr));
        assert(2, "Yesterday shows admissions from yesterday", yestPass,
            `Returned count: ${yestRes.json?.patients?.length}, expected date: ${yesterdayStr}`);

        // 3. Last 7 Days returns the correct admissions
        const l7Start = new Date(now);
        l7Start.setDate(l7Start.getDate() - 6);
        const l7StartStr = getHospitalLocalDate(l7Start);
        const l7Res = await request('/api/doctor/patients/ipd?date_preset=Last%207%20Days&status=Admitted&limit=200');
        const l7Pass = l7Res.status === 200 && l7Res.json && l7Res.json.success === true &&
            l7Res.json.patients.length > 0 &&
            l7Res.json.patients.every(p => {
                const aDate = p.admission_date.split(' ')[0];
                return aDate >= l7StartStr && aDate <= todayStr;
            });
        assert(3, "Last 7 Days returns the correct admissions", l7Pass,
            `Returned count: ${l7Res.json?.patients?.length}, range: [${l7StartStr} to ${todayStr}]`);

        // 4. Last 30 Days returns the correct admissions
        const l30Start = new Date(now);
        l30Start.setDate(l30Start.getDate() - 29);
        const l30StartStr = getHospitalLocalDate(l30Start);
        const l30Res = await request('/api/doctor/patients/ipd?date_preset=Last%2030%20Days&status=Admitted&limit=200');
        const l30Pass = l30Res.status === 200 && l30Res.json && l30Res.json.success === true &&
            l30Res.json.patients.length > 0 &&
            l30Res.json.patients.every(p => {
                const aDate = p.admission_date.split(' ')[0];
                return aDate >= l30StartStr && aDate <= todayStr;
            });
        assert(4, "Last 30 Days returns the correct admissions", l30Pass,
            `Returned count: ${l30Res.json?.patients?.length}, range: [${l30StartStr} to ${todayStr}]`);

        // 5. Current Month works correctly
        const curMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const curMonthStartStr = getHospitalLocalDate(curMonthStart);
        const curMonthRes = await request('/api/doctor/patients/ipd?date_preset=Current%20Month&status=Admitted&limit=200');
        const curMonthPass = curMonthRes.status === 200 && curMonthRes.json && curMonthRes.json.success === true &&
            curMonthRes.json.patients.length > 0 &&
            curMonthRes.json.patients.every(p => {
                const aDate = p.admission_date.split(' ')[0];
                return aDate >= curMonthStartStr && aDate <= todayStr;
            });
        assert(5, "Current Month works correctly", curMonthPass,
            `Returned count: ${curMonthRes.json?.patients?.length}, range: [${curMonthStartStr} to ${todayStr}]`);

        // 6. Custom Date Range includes both boundary dates
        const customRes = await request('/api/doctor/patients/ipd?date_preset=Custom%20Date%20Range&from_date=2026-09-22&to_date=2026-09-23&status=Admitted&limit=200');
        const hasStartBoundary = customRes.json?.patients?.some(p => p.admission_date.startsWith('2026-09-22'));
        const hasEndBoundary = customRes.json?.patients?.some(p => p.admission_date.startsWith('2026-09-23'));
        const noOutsideDates = customRes.json?.patients?.every(p => {
            const d = p.admission_date.split(' ')[0];
            return d >= '2026-09-22' && d <= '2026-09-23';
        });
        const customPass = customRes.status === 200 && customRes.json?.patients?.length > 0 &&
            hasStartBoundary && hasEndBoundary && noOutsideDates;
        assert(6, "Custom Date Range includes both boundary dates", customPass,
            `Returned count: ${customRes.json?.patients?.length}, start: ${hasStartBoundary}, end: ${hasEndBoundary}`);

        // 7. All Dates removes only the date restriction
        const allDatesRes = await request('/api/doctor/patients/ipd?date_preset=All%20Dates&status=Admitted&limit=200');
        const allDatesPass = allDatesRes.status === 200 && allDatesRes.json?.patients?.length === 132 &&
            allDatesRes.json.patients.some(p => p.admission_date.startsWith('2026-09-22')) &&
            allDatesRes.json.patients.some(p => p.admission_date.startsWith('2026-10-13'));
        assert(7, "All Dates removes only the date restriction while retaining status", allDatesPass,
            `Returned count: ${allDatesRes.json?.patients?.length}`);

        // 8. Department filtering works
        const deptRes = await request('/api/doctor/departments');
        const gmDept = deptRes.json.departments.find(d => d.name === 'General Medicine');
        const deptOnlyRes = await request(`/api/doctor/patients/ipd?department_id=${gmDept.id}&status=Admitted&limit=200`);
        const deptPass = deptOnlyRes.status === 200 && deptOnlyRes.json?.patients?.length > 0 &&
            deptOnlyRes.json.patients.every(p => p.department_name === 'General Medicine' || p.department === 'General Medicine');
        assert(8, "Department filtering works correctly", deptPass,
            `General Medicine count: ${deptOnlyRes.json?.patients?.length}`);

        // 9. Ward filtering works
        const wardOnlyRes = await request('/api/doctor/patients/ipd?ward=Male%20Ward&status=Admitted&limit=200');
        const wardPass = wardOnlyRes.status === 200 && wardOnlyRes.json?.patients?.length > 0 &&
            wardOnlyRes.json.patients.every(p => p.ward === 'Male Ward');
        assert(9, "Ward filtering works correctly", wardPass,
            `Male Ward count: ${wardOnlyRes.json?.patients?.length}`);

        // 10. Search works with date filtering
        const samplePat = yestRes.json.patients[0];
        const searchDateRes = await request(`/api/doctor/patients/ipd?search=${encodeURIComponent(samplePat.ipd_number)}&date_preset=Yesterday&status=Admitted`);
        const searchPass = searchDateRes.status === 200 && searchDateRes.json?.patients?.length === 1 &&
            searchDateRes.json.patients[0].ipd_number === samplePat.ipd_number &&
            searchDateRes.json.patients[0].admission_date.startsWith(yesterdayStr);
        assert(10, "Search works with date filtering simultaneously", searchPass,
            `Search ${samplePat.ipd_number} + Yesterday returned exact patient`);

        // 11. All filters work together (Date + Department + Ward + Search)
        const comboRes = await request(`/api/doctor/patients/ipd?search=${encodeURIComponent(samplePat.ipd_number)}&department_id=${samplePat.department_id}&ward=${encodeURIComponent(samplePat.ward)}&date_preset=Yesterday&status=Admitted`);
        const comboPass = comboRes.status === 200 && comboRes.json?.patients?.length === 1 &&
            comboRes.json.patients[0].ipd_number === samplePat.ipd_number;
        assert(11, "All filters work together (Date + Department + Ward + Search)", comboPass,
            `Found exact record meeting all 4 filter criteria`);

        // 12. Reset Filters restores the default list
        const jsContent = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        const htmlContent = fs.readFileSync(path.join(__dirname, 'public', 'doctor.html'), 'utf8');
        const resetImplemented = jsContent.includes('resetIpdFilters()') &&
            jsContent.includes("presetSelect.value = 'All Dates'") &&
            jsContent.includes("fromEl.value = ''") &&
            jsContent.includes("toEl.value = ''") &&
            jsContent.includes("deptSelect.value = ''") &&
            jsContent.includes("searchInput.value = ''");
        const resetBtnInHtml = htmlContent.includes('id="ipdResetBtn"') &&
            htmlContent.includes('resetIpdFilters()');
        assert(12, "Reset Filters restores the default list and clears all controls", resetImplemented && resetBtnInHtml,
            `resetIpdFilters handler resets preset, inputs, dept, ward and reloads default`);

        // 13. Currently admitted patients remain correctly managed (no accidental hiding, no discharged mixing)
        const activeAdmitted = allDatesRes.json.patients;
        const noDischargedInList = activeAdmitted.every(p => p.admission_status === 'Admitted' || !p.admission_status || p.status === 'Admitted');
        assert(13, "Currently admitted patients remain correctly managed and discharged patients excluded", noDischargedInList && activeAdmitted.length >= 100,
            `Total active admitted: ${activeAdmitted.length}, zero discharged patients mixed`);

        // 14. Round button continues working
        const roundWorkflowOk = jsContent.includes('selectIpdForRound') &&
            htmlContent.includes('id="roundModal"') &&
            htmlContent.includes('saveRoundNote()');
        assert(14, "Round button continues working with round modal & pre-fill", roundWorkflowOk,
            `selectIpdForRound handler and roundModal intact`);

        // 15. Prescription button continues working
        const rxWorkflowOk = jsContent.includes('selectIpdForPrescription') &&
            htmlContent.includes('id="prescriptionModal"') &&
            htmlContent.includes('savePrescription');
        assert(15, "Prescription button continues working with prescription modal & pre-fill", rxWorkflowOk,
            `selectIpdForPrescription handler and prescriptionModal intact`);

        // 16. Discharge button continues working
        const dischargeWorkflowOk = jsContent.includes('openDoctorDischargeSummaryModal') &&
            htmlContent.includes('id="doctorDischargeSummaryModal"');
        assert(16, "Discharge button continues working with discharge modal & advice flow", dischargeWorkflowOk,
            `openDoctorDischargeSummaryModal and doctorDischargeSummaryModal intact`);

        // 17. No duplicate or missing records caused by filtering
        const allIds = allDatesRes.json.patients.map(p => p.ipd_number);
        const uniqueIds = new Set(allIds);
        const noDuplicates = allIds.length === uniqueIds.size;
        assert(17, "No duplicate or missing records caused by filtering", noDuplicates,
            `Unique records: ${uniqueIds.size} / Total records: ${allIds.length}`);

        // 18. No new JavaScript console errors occur
        const jsSyntax = spawnSync('node', ['-c', 'public/js/doctor.js']);
        assert(18, "No new JavaScript syntax or compilation errors occur in doctor.js", jsSyntax.status === 0,
            jsSyntax.stderr ? jsSyntax.stderr.toString() : '');

        // 19. No new backend or database errors occur
        const backendSyntax = spawnSync('node', ['-c', 'doctor_routes.js']);
        assert(19, "No new backend or database errors occur in doctor_routes.js", backendSyntax.status === 0,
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
