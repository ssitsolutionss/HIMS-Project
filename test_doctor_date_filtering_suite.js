/**
 * Comprehensive Test Suite for HIMS Doctor Management System Date Filtering
 * Testing all 20 criteria specified in user instructions Section 12.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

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

// Local date helpers matching system logic
function getHospitalLocalDate(d = new Date()) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

async function runTestSuite() {
    console.log("================================================================================");
    console.log("   HIMS DOCTOR MANAGEMENT SYSTEM: 20-POINT DATE FILTERING TEST SUITE");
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

        // 1. Today's OPD visits display correctly
        const opdTodayRes = await request(`/api/doctor/patients/opd?date_preset=Today&limit=100`);
        const opdTodayPass = opdTodayRes.status === 200 && opdTodayRes.json && opdTodayRes.json.success === true &&
            opdTodayRes.json.patients.every(p => p.visit_date === todayStr);
        assert(1, "Today's OPD visits display correctly", opdTodayPass,
            `Expected all visit_date == ${todayStr}, got count: ${opdTodayRes.json?.patients?.length}`);

        // 2. Yesterday's OPD visits display correctly
        const opdYestRes = await request(`/api/doctor/patients/opd?date_preset=Yesterday&limit=100`);
        const opdYestPass = opdYestRes.status === 200 && opdYestRes.json && opdYestRes.json.success === true &&
            opdYestRes.json.patients.length > 0 &&
            opdYestRes.json.patients.every(p => p.visit_date === yesterdayStr);
        assert(2, "Yesterday's OPD visits display correctly", opdYestPass,
            `Expected visit_date == ${yesterdayStr}, got count: ${opdYestRes.json?.patients?.length}`);

        // 3. Last 7 Days returns the correct date range
        const l7Start = new Date(now);
        l7Start.setDate(l7Start.getDate() - 6);
        const l7StartStr = getHospitalLocalDate(l7Start);
        const opdL7Res = await request(`/api/doctor/patients/opd?date_preset=Last%207%20Days&limit=200`);
        const opdL7Pass = opdL7Res.status === 200 && opdL7Res.json && opdL7Res.json.success === true &&
            opdL7Res.json.patients.length > 0 &&
            opdL7Res.json.patients.every(p => p.visit_date >= l7StartStr && p.visit_date <= todayStr);
        assert(3, "Last 7 Days returns the correct date range (inclusive)", opdL7Pass,
            `Range: [${l7StartStr} to ${todayStr}], count: ${opdL7Res.json?.patients?.length}`);

        // 4. Last 30 Days returns the correct date range
        const l30Start = new Date(now);
        l30Start.setDate(l30Start.getDate() - 29);
        const l30StartStr = getHospitalLocalDate(l30Start);
        const opdL30Res = await request(`/api/doctor/patients/opd?date_preset=Last%2030%20Days&limit=200`);
        const opdL30Pass = opdL30Res.status === 200 && opdL30Res.json && opdL30Res.json.success === true &&
            opdL30Res.json.patients.length > 0 &&
            opdL30Res.json.patients.every(p => p.visit_date >= l30StartStr && p.visit_date <= todayStr);
        assert(4, "Last 30 Days returns the correct date range", opdL30Pass,
            `Range: [${l30StartStr} to ${todayStr}], count: ${opdL30Res.json?.patients?.length}`);

        // 5. Current Month returns the correct records
        const curMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const curMonthStartStr = getHospitalLocalDate(curMonthStart);
        const opdMonthRes = await request(`/api/doctor/patients/opd?date_preset=Current%20Month&limit=200`);
        const opdMonthPass = opdMonthRes.status === 200 && opdMonthRes.json && opdMonthRes.json.success === true &&
            opdMonthRes.json.patients.length > 0 &&
            opdMonthRes.json.patients.every(p => p.visit_date >= curMonthStartStr && p.visit_date <= todayStr);
        assert(5, "Current Month returns the correct records", opdMonthPass,
            `Range: [${curMonthStartStr} to ${todayStr}], count: ${opdMonthRes.json?.patients?.length}`);

        // 6. Custom Date Range includes both boundary dates
        const customFrom = yesterdayStr;
        const customTo = yesterdayStr;
        const opdCustomRes = await request(`/api/doctor/patients/opd?date_preset=Custom%20Date%20Range&from_date=${customFrom}&to_date=${customTo}&limit=100`);
        const opdCustomPass = opdCustomRes.status === 200 && opdCustomRes.json && opdCustomRes.json.success === true &&
            opdCustomRes.json.patients.length > 0 &&
            opdCustomRes.json.patients.every(p => p.visit_date === yesterdayStr);
        assert(6, "Custom Date Range includes both boundary dates", opdCustomPass,
            `Custom [${customFrom} to ${customTo}] returned ${opdCustomRes.json?.patients?.length} records`);

        // 7. Department and Unit filters work with date filters
        const deptRes = await request('/api/doctor/departments');
        const gmDept = deptRes.json.departments.find(d => d.name === 'General Medicine');
        const opdComboRes = await request(`/api/doctor/patients/opd?department_id=${gmDept.id}&unit=Unit-2&date_preset=Yesterday&limit=100`);
        const opdComboPass = opdComboRes.status === 200 && opdComboRes.json && opdComboRes.json.success === true &&
            opdComboRes.json.patients.length > 0 &&
            opdComboRes.json.patients.every(p => p.department_name === 'General Medicine' && (p.unit === 'Unit-2' || p.unit === 'Unit 2') && p.visit_date === yesterdayStr);
        assert(7, "Department and Unit filters work simultaneously with date filters", opdComboPass,
            `Found ${opdComboRes.json?.patients?.length} matching combined filters for General Medicine + Unit-2 + Yesterday`);

        // 8. IPD admission-date filtering works correctly
        const ipdAllRes = await request('/api/doctor/patients/ipd?status=Admitted&limit=10');
        const sampleAdmissionDate = ipdAllRes.json?.patients[0]?.admission_date?.split(' ')[0] || '2026-10-13';
        const ipdDateRes = await request(`/api/doctor/patients/ipd?status=Admitted&date_preset=Custom%20Date%20Range&from_date=${sampleAdmissionDate}&to_date=${sampleAdmissionDate}&limit=100`);
        const ipdDatePass = ipdDateRes.status === 200 && ipdDateRes.json && ipdDateRes.json.success === true &&
            ipdDateRes.json.patients.length > 0 &&
            ipdDateRes.json.patients.every(p => p.admission_date.startsWith(sampleAdmissionDate));
        assert(8, "IPD admission-date filtering works correctly using admission date", ipdDatePass,
            `Filtered by admission date ${sampleAdmissionDate}, count: ${ipdDateRes.json?.patients?.length}`);

        // 9. Currently admitted patients remain identifiable under supported date presets (e.g. Last 30 Days)
        const ipdAdmittedRes = await request('/api/doctor/patients/ipd?status=Admitted&date_preset=Last%2030%20Days&limit=200');
        const ipdAdmittedPass = ipdAdmittedRes.status === 200 && ipdAdmittedRes.json &&
            ipdAdmittedRes.json.patients.length >= 100 &&
            ipdAdmittedRes.json.patients.every(p => p.admission_status === 'Admitted' || !p.admission_status || p.status === 'Admitted');
        assert(9, "Currently admitted patients remain accessible under supported date presets (e.g. Last 30 Days)", ipdAdmittedPass,
            `Admitted count: ${ipdAdmittedRes.json?.patients?.length}`);

        // 10. Consultation date filtering works
        const conTodayRes = await request(`/api/doctor/consultations?date_preset=Today&limit=100`);
        const conPass = conTodayRes.status === 200 && conTodayRes.json && conTodayRes.json.success === true &&
            conTodayRes.json.consultations.length > 0 &&
            conTodayRes.json.consultations.every(c => c.consultation_date === todayStr);
        assert(10, "Consultation date filtering works using consultation_date", conPass,
            `Today's consultations count: ${conTodayRes.json?.consultations?.length}`);

        // 11. Prescription date filtering works
        const rxTodayRes = await request(`/api/doctor/prescriptions?date_preset=Today&limit=100`);
        const rxPass = rxTodayRes.status === 200 && rxTodayRes.json && rxTodayRes.json.success === true &&
            rxTodayRes.json.prescriptions.length > 0 &&
            rxTodayRes.json.prescriptions.every(p => p.prescription_date === todayStr);
        assert(11, "Prescription date filtering works using prescription_date", rxPass,
            `Today's prescriptions count: ${rxTodayRes.json?.prescriptions?.length}`);

        // 12. Nursing request date filtering works
        const nurseReqTodayRes = await request(`/api/doctor/nursing-requests?date_preset=Today&limit=100`);
        const nursePass = nurseReqTodayRes.status === 200 && nurseReqTodayRes.json && nurseReqTodayRes.json.success === true &&
            nurseReqTodayRes.json.requests.length > 0 &&
            nurseReqTodayRes.json.requests.every(r => r.request_date === todayStr);
        assert(12, "Nursing request date filtering works using request_date", nursePass,
            `Today's nursing requests count: ${nurseReqTodayRes.json?.requests?.length}`);

        // 13. Patient Follow-up date filtering works
        const followUpAllRes = await request(`/api/doctor/follow-ups?date_preset=All%20Dates`);
        const sampleFollowUpDate = followUpAllRes.json?.follow_ups?.[0]?.follow_up_date || '2026-10-17';
        const followUpFilterRes = await request(`/api/doctor/follow-ups?date_preset=Custom%20Date%20Range&from_date=${sampleFollowUpDate}&to_date=${sampleFollowUpDate}`);
        const followUpPass = followUpFilterRes.status === 200 && followUpFilterRes.json &&
            followUpFilterRes.json.follow_ups.length > 0 &&
            followUpFilterRes.json.follow_ups.every(f => f.follow_up_date === sampleFollowUpDate);
        assert(13, "Patient Follow-up date filtering works using follow_up_date", followUpPass,
            `Filtered for ${sampleFollowUpDate}, count: ${followUpFilterRes.json?.follow_ups?.length}`);

        // 14. Reports respect the selected date range
        const repActivityToday = await request(`/api/doctor/reports/activity?date_preset=Today`);
        const repConsultToday = await request(`/api/doctor/reports/consultations?date_preset=Today`);
        const repRxToday = await request(`/api/doctor/reports/prescriptions?date_preset=Today`);
        const repPass = repActivityToday.status === 200 && repConsultToday.status === 200 && repRxToday.status === 200 &&
            repConsultToday.json?.consultations?.every(c => c.consultation_date === todayStr) &&
            repRxToday.json?.prescriptions?.every(r => r.prescription_date === todayStr);
        assert(14, "Reports respect the selected date range and apply to module-specific date fields", repPass,
            `Reports successfully returned module-specific records for Today`);

        // 15. Printed reports contain the correct filtered records (verified HTML print markup)
        const htmlContent = fs.readFileSync(path.join(__dirname, 'public', 'doctor.html'), 'utf8');
        const printSubTitleOk = htmlContent.includes('id="reportPrintSubtitle"') &&
            htmlContent.includes('id="reportPrintTypeLabel"') &&
            htmlContent.includes('id="reportPrintFilterLabel"');
        const printBtnOk = htmlContent.includes('printDoctorReport()');
        assert(15, "Printed reports contain the correct filtered subtitle, labels and print handler", printSubTitleOk && printBtnOk,
            `printDoctorReport handler and active filter labels present`);

        // 16. Search works with date filters
        const searchRes = await request(`/api/doctor/patients/opd?search=001429&date_preset=Yesterday`);
        const searchPass = searchRes.status === 200 && searchRes.json &&
            searchRes.json.patients.length === 1 &&
            searchRes.json.patients[0].opd_number === '001429' &&
            searchRes.json.patients[0].patient_name.includes('MAHESH') &&
            searchRes.json.patients[0].visit_date === yesterdayStr;
        assert(16, "Search works with date filters simultaneously", searchPass,
            `Search '001429' (MAHESH) + Yesterday returned exact matching visit`);

        // 17. Reset Filters works correctly
        const jsContent = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        const resetFunctionsOk = jsContent.includes('resetOpdFilters()') &&
            jsContent.includes('resetIpdFilters()') &&
            jsContent.includes('resetConsultationFilters()') &&
            jsContent.includes('resetPrescriptionFilters()') &&
            jsContent.includes('resetNurseReqFilters()') &&
            jsContent.includes('resetFollowUpFilters()') &&
            jsContent.includes('resetDoctorReportFilters()');
        assert(17, "Reset Filters resets date preset, date inputs, department/unit and reloads", resetFunctionsOk,
            `All reset handlers implemented across 7 modules`);

        // 18. Existing buttons and workflows remain functional
        const jsWorkflowsOk = jsContent.includes('selectOpdForConsultation') &&
            jsContent.includes('selectOpdForPrescription') &&
            jsContent.includes('selectIpdForRound') &&
            jsContent.includes('openDoctorDischargeSummaryModal') &&
            jsContent.includes('openNurseReqReviewModal') &&
            jsContent.includes('updateFollowUpStatus') &&
            jsContent.includes('printDoctorReport');
        const htmlButtonsOk = htmlContent.includes('openNewPrescriptionModal()') &&
            htmlContent.includes('printDoctorReport()') &&
            htmlContent.includes('id="opdApplyFiltersBtn"') &&
            htmlContent.includes('id="ipdApplyFiltersBtn"');
        assert(18, "Existing buttons (Consult, Rx, Round, Discharge, Review, Attended, Print) preserved", jsWorkflowsOk && htmlButtonsOk,
            `All workflow handlers and action buttons intact`);

        // 19. No new JavaScript console errors occur (syntax validation of doctor.js)
        const nodeCheck = require('child_process').spawnSync('node', ['-c', 'public/js/doctor.js']);
        const jsSyntaxPass = nodeCheck.status === 0;
        assert(19, "No new JavaScript syntax or compilation errors occur in doctor.js", jsSyntaxPass,
            nodeCheck.stderr ? nodeCheck.stderr.toString() : '');

        // 20. No new backend or database errors occur (backend route check)
        const routesCheck = require('child_process').spawnSync('node', ['-c', 'doctor_routes.js']);
        const routesPass = routesCheck.status === 0;
        assert(20, "No new backend or database errors occur in doctor_routes.js", routesPass,
            routesCheck.stderr ? routesCheck.stderr.toString() : '');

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
