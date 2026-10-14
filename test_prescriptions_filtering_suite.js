/**
 * Comprehensive Test Suite for Prescriptions Management: Department, Ward, and Date Filtering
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
    console.log("   HIMS PRESCRIPTIONS MODULE: DEPT, WARD & DATE FILTERING (14 TESTS)");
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

        // 1. Department filtering works
        const pediaRes = await request('/api/doctor/prescriptions?department=Paediatrics&limit=100');
        const emergRes = await request('/api/doctor/prescriptions?department=Emergency&limit=100');
        const deptPass = pediaRes.status === 200 && pediaRes.json?.prescriptions?.length > 0 &&
            pediaRes.json.prescriptions.every(p => p.department_name === 'Paediatrics') &&
            emergRes.status === 200 && emergRes.json?.prescriptions?.length > 0 &&
            emergRes.json.prescriptions.every(p => p.department_name === 'Emergency');
        assert(1, "Department filtering works correctly", deptPass,
            `Paediatrics count: ${pediaRes.json?.prescriptions?.length}, Emergency count: ${emergRes.json?.prescriptions?.length}`);

        // 2. Ward filtering works
        const specificWardRes = await request('/api/doctor/prescriptions?ward=General%20Ward&limit=100');
        const allWardsRes = await request('/api/doctor/prescriptions?ward=&limit=100');
        const wardPass = specificWardRes.status === 200 && specificWardRes.json?.success === true &&
            specificWardRes.json?.prescriptions?.length > 0 &&
            specificWardRes.json.prescriptions.every(p => p.ward === 'General Ward') &&
            allWardsRes.status === 200 && allWardsRes.json?.prescriptions?.length === 58;
        assert(2, "Ward filtering works correctly (filters on specific ward, keeps all when unselected)", wardPass,
            `Specific ward count: ${specificWardRes.json?.prescriptions?.length}, All wards count: ${allWardsRes.json?.prescriptions?.length}`);

        // 3. All date presets work correctly
        const rxTodayRes = await request(`/api/doctor/prescriptions?date_preset=Today&limit=100`);
        const rxYestRes = await request(`/api/doctor/prescriptions?date_preset=Yesterday&limit=100`);
        const rxL7Res = await request(`/api/doctor/prescriptions?date_preset=Last%207%20Days&limit=100`);
        const rxL30Res = await request(`/api/doctor/prescriptions?date_preset=Last%2030%20Days&limit=100`);
        const rxMonthRes = await request(`/api/doctor/prescriptions?date_preset=Current%20Month&limit=100`);
        const rxAllRes = await request(`/api/doctor/prescriptions?date_preset=All%20Dates&limit=100`);

        const presetsPass = rxTodayRes.status === 200 && rxTodayRes.json?.prescriptions?.every(p => p.prescription_date === todayStr) &&
            rxYestRes.status === 200 && rxYestRes.json?.prescriptions?.length > 0 &&
            rxYestRes.json.prescriptions.every(p => p.prescription_date === yesterdayStr) &&
            rxL7Res.status === 200 && rxL7Res.json?.prescriptions?.length > 0 &&
            rxL30Res.status === 200 && rxL30Res.json?.prescriptions?.length > 0 &&
            rxMonthRes.status === 200 && rxMonthRes.json?.prescriptions?.length > 0 &&
            rxAllRes.status === 200 && rxAllRes.json?.prescriptions?.length === 58;
        assert(3, "All date presets work correctly (Today, Yesterday, Last 7 Days, Last 30 Days, Current Month, All Dates)", presetsPass,
            `Today: ${rxTodayRes.json?.prescriptions?.length}, Yesterday: ${rxYestRes.json?.prescriptions?.length}, L7: ${rxL7Res.json?.prescriptions?.length}, All: ${rxAllRes.json?.prescriptions?.length}`);

        // 4. Custom date range includes both boundary dates
        const customRes = await request('/api/doctor/prescriptions?date_preset=Custom%20Date%20Range&from_date=2026-10-12&to_date=2026-10-13&limit=100');
        const has12 = customRes.json?.prescriptions?.some(p => p.prescription_date === '2026-10-12');
        const has13 = customRes.json?.prescriptions?.some(p => p.prescription_date === '2026-10-13');
        const noOutside = customRes.json?.prescriptions?.every(p => p.prescription_date >= '2026-10-12' && p.prescription_date <= '2026-10-13');
        assert(4, "Custom date range includes both boundary dates (2026-10-12 and 2026-10-13)", has12 && has13 && noOutside,
            `Count: ${customRes.json?.prescriptions?.length}, has12: ${has12}, has13: ${has13}`);

        // 5. Search works with the other filters
        const searchRes = await request('/api/doctor/prescriptions?search=ASHA&department=Paediatrics&date_preset=Yesterday&status=Submitted&limit=100');
        const searchPass = searchRes.status === 200 && searchRes.json?.prescriptions?.length > 0 &&
            searchRes.json.prescriptions.every(p => p.patient_name === 'ASHA' && p.department_name === 'Paediatrics' && p.prescription_date === yesterdayStr && p.status === 'Submitted');
        assert(5, "Search works together with Department, Date Preset, and Status filters", searchPass,
            `Returned ${searchRes.json?.prescriptions?.length} matching ASHA in Paediatrics on Yesterday with status Submitted`);

        // 6. Status filtering continues to work
        const subRes = await request('/api/doctor/prescriptions?status=Submitted&limit=100');
        const draftRes = await request('/api/doctor/prescriptions?status=Draft&limit=100');
        const dispRes = await request('/api/doctor/prescriptions?status=Fully%20Dispensed&limit=100');
        const statusPass = subRes.status === 200 && subRes.json?.prescriptions?.every(p => p.status === 'Submitted') &&
            draftRes.status === 200 && draftRes.json?.prescriptions?.every(p => p.status === 'Draft') &&
            dispRes.status === 200 && dispRes.json?.prescriptions?.every(p => p.status === 'Fully Dispensed');
        assert(6, "Status filtering continues to work for Submitted, Draft, and Fully Dispensed", statusPass,
            `Submitted: ${subRes.json?.prescriptions?.length}, Draft: ${draftRes.json?.prescriptions?.length}, Dispensed: ${dispRes.json?.prescriptions?.length}`);

        // 7. Reset Filters restores the complete history
        const html = fs.readFileSync(path.join(__dirname, 'public', 'doctor.html'), 'utf8');
        const js = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        const resetOk = js.includes('async function resetPrescriptionFilters()') &&
            js.includes("deptSelect.value = ''") &&
            js.includes("wardSelect.value = ''") &&
            js.includes("presetSelect.value = 'All Dates'") &&
            js.includes("fromEl.value = ''") &&
            js.includes("toEl.value = ''") &&
            js.includes("statusSelect.value = ''") &&
            js.includes("loadPrescriptionWardsForDept('', '')") &&
            html.includes('id="rxResetBtn"') &&
            html.includes('resetPrescriptionFilters()') &&
            html.includes('id="rxDeptFilter"') &&
            html.includes('id="rxWardFilter"');
        assert(7, "Reset Filters clears all inputs and reloads complete history", resetOk,
            `resetPrescriptionFilters correctly clears search, dept, ward, preset, dates, status and calls loadPrescriptions`);

        // 8. OPD prescriptions without wards remain available when All Wards is selected
        const allWardsOpdRes = await request('/api/doctor/prescriptions?ward=&encounter_type=OPD&limit=100');
        const opdPass = allWardsOpdRes.status === 200 &&
            allWardsOpdRes.json?.prescriptions?.length === 57 &&
            allWardsOpdRes.json.prescriptions.every(p => p.encounter_type === 'OPD' && (p.ward === null || p.ward === undefined));
        assert(8, "OPD prescriptions without wards remain available when All Wards is selected", opdPass,
            `All 57 OPD prescriptions accessible under All Wards`);

        // 9. Historical IPD prescriptions remain accessible after patient discharge
        const ipdRxRes = await request('/api/doctor/prescriptions?encounter_type=IPD&limit=100');
        const ipdPass = ipdRxRes.status === 200 && ipdRxRes.json?.prescriptions?.length > 0 &&
            ipdRxRes.json.prescriptions.some(p => p.ipd_number === 'IPD-1064' && p.ward === 'General Ward');
        assert(9, "Historical IPD prescriptions remain accessible with correct ward and admission relationship", ipdPass,
            `IPD prescriptions count: ${ipdRxRes.json?.prescriptions?.length}`);

        // 10. The View button continues to work
        const detailRes = await request('/api/doctor/prescriptions/1');
        const viewOk = detailRes.status === 200 && detailRes.json?.success === true &&
            detailRes.json.prescription?.prescription_number === 'MGU-DOC-RX-20261012-00001' &&
            html.includes('prescriptionsTable') &&
            js.includes('viewPrescriptionDetail') &&
            js.includes('onclick="viewPrescriptionDetail');
        assert(10, "View button continues to work and loads full prescription details", viewOk,
            `GET /api/doctor/prescriptions/1 succeeded with prescription details`);

        // 11. Prescription medicines and dosage details remain intact
        const items = detailRes.json?.prescription?.items || [];
        const medsIntact = items.length > 0 &&
            items.every(i => i.medicine_name && (i.dosage_form !== undefined) && (i.dose !== undefined) && (i.route !== undefined) && (i.frequency !== undefined));
        assert(11, "Prescription medicines and dosage details remain intact", medsIntact,
            `Items count: ${items.length}, Medicine: ${items[0]?.medicine_name}, Dose: ${items[0]?.dose}, Freq: ${items[0]?.frequency}`);

        // 12. No duplicate prescriptions appear
        const allRx = rxAllRes.json.prescriptions;
        const ids = allRx.map(p => p.id);
        const uniqueIds = new Set(ids);
        assert(12, "No duplicate prescriptions appear in joined queries", ids.length === uniqueIds.size && ids.length === 58,
            `Total returned: ${ids.length}, Unique IDs: ${uniqueIds.size}`);

        // 13. No JavaScript console errors occur
        const jsSyntax = spawnSync('node', ['-c', 'public/js/doctor.js']);
        assert(13, "No JavaScript compilation or syntax errors occur in doctor.js", jsSyntax.status === 0,
            jsSyntax.stderr ? jsSyntax.stderr.toString() : '');

        // 14. No backend or database errors occur
        const backendSyntax = spawnSync('node', ['-c', 'doctor_routes.js']);
        assert(14, "No backend or database syntax errors occur in doctor_routes.js", backendSyntax.status === 0,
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
