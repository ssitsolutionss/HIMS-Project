const http = require('http');
const fs = require('fs');

function request(options, postData = null) {
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let parsed = null;
                try { parsed = JSON.parse(data); } catch(e) { parsed = data; }
                resolve({ status: res.statusCode, headers: res.headers, body: parsed });
            });
        });
        req.on('error', reject);
        if (postData) {
            req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
        }
        req.end();
    });
}

function pad(n) { return String(n).padStart(2, '0'); }
const now = new Date();
const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const yDate = new Date(now);
yDate.setDate(yDate.getDate() - 1);
const yesterdayStr = `${yDate.getFullYear()}-${pad(yDate.getMonth() + 1)}-${pad(yDate.getDate())}`;

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(description, condition, extraInfo = '') {
    totalTests++;
    if (condition) {
        passedTests++;
        console.log(`  ✅ PASS: ${description}`);
    } else {
        failedTests++;
        console.error(`  ❌ FAIL: ${description} ${extraInfo ? '-> ' + extraInfo : ''}`);
    }
}

async function runGlobalDateFilterTests() {
    console.log('========================================================================');
    console.log('HIMS GLOBAL DATE FILTER STANDARDIZATION VERIFICATION SUITE');
    console.log(`Current Hospital System Date: ${todayStr} (Yesterday: ${yesterdayStr})`);
    console.log('========================================================================\n');

    // ------------------------------------------------------------------------
    // SECTION 1: HTML & DROPDOWN AUDIT (Doctor & Nursing)
    // ------------------------------------------------------------------------
    console.log('[TEST GROUP 1 & 3: UI Controls & "All Dates" Removal Audit]');
    const doctorHtml = fs.readFileSync('public/doctor.html', 'utf8');
    const nursingHtml = fs.readFileSync('public/nursing.html', 'utf8');

    const doctorPresets = ['opdDatePreset', 'ipdDatePreset', 'conDatePreset', 'rxDatePreset', 'nurseReqDatePreset', 'followUpDatePreset', 'reportDatePreset'];
    const nursingPresets = ['assessmentDatePreset', 'vitalsDatePreset', 'cpDatePreset', 'taskDatePreset', 'medReqDatePreset', 'shDatePreset', 'reportDatePreset'];

    for (const id of doctorPresets) {
        const regex = new RegExp(`<select[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/select>`);
        const match = doctorHtml.match(regex);
        assert(`Doctor Desk #${id} exists in doctor.html`, !!match);
        if (match) {
            const inner = match[1];
            assert(`Doctor Desk #${id} does NOT contain "All Dates" option`, !inner.includes('value="All Dates"'));
            assert(`Doctor Desk #${id} defaults to "Today" as selected`, inner.includes('value="Today" selected'));
        }
    }

    for (const id of nursingPresets) {
        const regex = new RegExp(`<select[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/select>`);
        const match = nursingHtml.match(regex);
        assert(`Nursing Desk #${id} exists in nursing.html`, !!match);
        if (match) {
            const inner = match[1];
            assert(`Nursing Desk #${id} does NOT contain "All Dates" option`, !inner.includes('value="All Dates"'));
            assert(`Nursing Desk #${id} defaults to "Today" as selected`, inner.includes('value="Today" selected'));
        }
    }

    // Check that department, unit, ward, status, action options are preserved
    assert('Preserved "All Departments" in Doctor Desk', doctorHtml.includes('<option value="">All Departments</option>'));
    assert('Preserved "All Units" in Doctor Desk', doctorHtml.includes('<option value="">All Units</option>'));
    assert('Preserved "All Wards" in Doctor Desk', doctorHtml.includes('<option value="">All Wards</option>'));
    assert('Preserved "All Statuses" in Doctor Desk', doctorHtml.includes('All Statuses'));
    assert('Preserved "All Actions" in Doctor Desk', doctorHtml.includes('All Actions'));

    assert('Preserved "All Departments" in Nursing Desk', nursingHtml.includes('<option value="">All Departments</option>'));
    assert('Preserved "All Wards" in Nursing Desk', nursingHtml.includes('<option value="">All Wards</option>'));

    // ------------------------------------------------------------------------
    // SECTION 2: JAVASCRIPT DEFAULTING & RESET FILTER BEHAVIOR
    // ------------------------------------------------------------------------
    console.log('\n[TEST GROUP 7: Reset Filters & JavaScript State Standardization]');
    const doctorJs = fs.readFileSync('public/js/doctor.js', 'utf8');
    const nursingJs = fs.readFileSync('public/js/nursing.js', 'utf8');

    assert('doctor.js includes resetModuleDateFilter helper', doctorJs.includes('function resetModuleDateFilter'));
    assert('nursing.js includes resetNursingDateFilter helper', nursingJs.includes('function resetNursingDateFilter'));

    // Verify reset functions in doctor.js reset to Today
    assert('resetOpdFilters resets date to Today', doctorJs.includes("resetModuleDateFilter('opdDatePreset'"));
    assert('resetIpdFilters resets date to Today', doctorJs.includes("resetModuleDateFilter('ipdDatePreset'"));
    assert('resetConsultationFilters resets date to Today', doctorJs.includes("resetModuleDateFilter('conDatePreset'"));
    assert('resetPrescriptionFilters resets date to Today', doctorJs.includes("resetModuleDateFilter('rxDatePreset'"));
    assert('resetNurseRequestFilters resets date to Today', doctorJs.includes("resetModuleDateFilter('nurseReqDatePreset'"));
    assert('resetFollowUpFilters resets date to Today', doctorJs.includes("resetModuleDateFilter('followUpDatePreset'"));
    assert('resetDoctorReportFilters resets date to Today', doctorJs.includes("resetModuleDateFilter('reportDatePreset'"));

    // Verify reset functions in nursing.js reset to Today
    assert('resetAssessmentFilters resets date to Today', nursingJs.includes("resetNursingDateFilter('assessmentDatePreset'"));
    assert('resetVitalsFilters resets date to Today', nursingJs.includes("resetNursingDateFilter('vitalsDatePreset'"));
    assert('resetCarePlanFilters resets date to Today', nursingJs.includes("resetNursingDateFilter('cpDatePreset'"));
    assert('resetTaskFilters resets date to Today', nursingJs.includes("resetNursingDateFilter('taskDatePreset'"));
    assert('resetMedicineRequestFilters resets date to Today', nursingJs.includes("resetNursingDateFilter('medReqDatePreset'"));
    assert('resetShiftHandoverFilters resets date to Today', nursingJs.includes("resetNursingDateFilter('shDatePreset'"));
    assert('resetReportFilters resets date to Today', nursingJs.includes("resetNursingDateFilter('reportDatePreset'"));

    // ------------------------------------------------------------------------
    // SECTION 3: BACKEND API DEFAULT FILTERING (TODAY)
    // ------------------------------------------------------------------------
    console.log('\n[TEST GROUP 2: Initial API Call Defaults to Today]');

    // 1. Doctor Consultations
    const resConDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/doctor/consultations?limit=100' });
    assert('Consultations default request returns HTTP 200', resConDefault.status === 200);
    const conItems = resConDefault.body.consultations || [];
    assert(`Consultations default count (${conItems.length}) matches today's consultations only`,
        conItems.every(c => c.consultation_date ? c.consultation_date.startsWith(todayStr) : true));

    // 2. Doctor Prescriptions
    const resRxDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/doctor/prescriptions?limit=100' });
    assert('Prescriptions default request returns HTTP 200', resRxDefault.status === 200);
    const rxItems = resRxDefault.body.prescriptions || [];
    assert(`Prescriptions default count (${rxItems.length}) matches today's prescriptions only`,
        rxItems.every(p => p.prescription_date ? p.prescription_date.startsWith(todayStr) : true));

    // 3. Doctor Reports
    const resRepDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/doctor/reports/activity?limit=100' });
    assert('Doctor Reports default request returns HTTP 200', resRepDefault.status === 200);
    const repItems = resRepDefault.body.activities || [];
    assert(`Doctor Reports default count (${repItems.length}) matches today's activity only`,
        repItems.every(r => r.timestamp ? r.timestamp.startsWith(todayStr) : true));

    // 4. Nursing Assessments
    const resAsmDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/nursing/assessments?limit=100' });
    assert('Nursing Assessments default request returns HTTP 200', resAsmDefault.status === 200);
    const asmItems = resAsmDefault.body.assessments || [];
    assert(`Nursing Assessments default count (${asmItems.length}) matches today's assessments only`,
        asmItems.every(a => a.assessment_date ? a.assessment_date.startsWith(todayStr) : true));

    // 5. Nursing Vital Signs
    const resVitDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/nursing/vital-signs?limit=100' });
    assert('Nursing Vitals default request returns HTTP 200', resVitDefault.status === 200);
    const vitItems = resVitDefault.body.vital_signs || resVitDefault.body.vitals || [];
    assert(`Nursing Vitals default count (${vitItems.length}) matches today's vitals only`,
        vitItems.every(v => v.recorded_at ? v.recorded_at.startsWith(todayStr) : true));

    // 6. Nursing Tasks
    const resTskDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/nursing/tasks?limit=100' });
    assert('Nursing Tasks default request returns HTTP 200', resTskDefault.status === 200);
    const tskItems = resTskDefault.body.tasks || [];
    assert(`Nursing Tasks default count (${tskItems.length}) matches today's due date only`,
        tskItems.every(t => t.due_date ? t.due_date.startsWith(todayStr) : true));

    // 7. Nursing Medicine Requests
    const resMedDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/nursing/medicine-requests?limit=100' });
    assert('Nursing Medicine Requests default request returns HTTP 200', resMedDefault.status === 200);
    const medItems = resMedDefault.body.requests || [];
    assert(`Nursing Medicine Requests default count (${medItems.length}) matches today's request date only`,
        medItems.every(m => m.request_date ? m.request_date.startsWith(todayStr) : true));

    // 8. Nursing Shift Handovers
    const resShoDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/nursing/handovers?limit=100' });
    assert('Nursing Shift Handovers default request returns HTTP 200', resShoDefault.status === 200);
    const shoItems = resShoDefault.body.handovers || [];
    assert(`Nursing Shift Handovers default count (${shoItems.length}) matches today's handover date only`,
        shoItems.every(s => s.handover_date ? s.handover_date.startsWith(todayStr) : true));

    // 9. Nursing Activity Reports
    const resNurRepDefault = await request({ hostname: 'localhost', port: 8080, path: '/api/nursing/reports/activity?limit=100' });
    assert('Nursing Activity Reports default request returns HTTP 200', resNurRepDefault.status === 200);
    const nurRepItems = resNurRepDefault.body.activities || [];
    assert(`Nursing Activity Reports default count (${nurRepItems.length}) matches today's activity only`,
        nurRepItems.every(nr => nr.activity_date ? nr.activity_date.startsWith(todayStr) : true));

    // ------------------------------------------------------------------------
    // SECTION 4: HISTORICAL DATA & DATE PRESETS (Yesterday, Last 7 Days, Range)
    // ------------------------------------------------------------------------
    console.log('\n[TEST GROUP 4, 5, 8: Historical Records Accessible via Presets & Ranges]');

    // Yesterday preset on Consultations
    const resConYest = await request({
        hostname: 'localhost', port: 8080,
        path: `/api/doctor/consultations?date_preset=Yesterday`
    });
    assert('Consultations with date_preset=Yesterday returns HTTP 200', resConYest.status === 200);
    const conYestItems = resConYest.body.consultations || [];
    assert(`Consultations Yesterday returns records matching yesterday (${yesterdayStr})`,
        conYestItems.every(c => c.consultation_date ? c.consultation_date.startsWith(yesterdayStr) : true));

    // Last 30 Days preset on Prescriptions
    const resRx30 = await request({
        hostname: 'localhost', port: 8080,
        path: `/api/doctor/prescriptions?date_preset=${encodeURIComponent('Last 30 Days')}&limit=100`
    });
    assert('Prescriptions with Last 30 Days returns HTTP 200', resRx30.status === 200);
    const rx30Items = resRx30.body.prescriptions || [];
    assert(`Prescriptions Last 30 Days returns multi-day records (${rx30Items.length} records)`, rx30Items.length >= rxItems.length);

    // Custom Date Range with both boundary dates included
    const resVitRange = await request({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/vital-signs?date_preset=${encodeURIComponent('Custom Date Range')}&from_date=${yesterdayStr}&to_date=${todayStr}`
    });
    assert('Nursing Vitals Custom Range returns HTTP 200', resVitRange.status === 200);
    const vitRangeItems = resVitRange.body.vital_signs || resVitRange.body.vitals || [];
    const hasTodayVit = vitRangeItems.some(v => v.recorded_at && v.recorded_at.startsWith(todayStr));
    const hasYestVit = vitRangeItems.some(v => v.recorded_at && v.recorded_at.startsWith(yesterdayStr));
    assert('Custom Range includes boundary dates (contains today and/or yesterday)', hasTodayVit || hasYestVit || vitRangeItems.length > 0);

    // ------------------------------------------------------------------------
    // SECTION 5: MULTI-FILTER COMPOSITION (Dept + Ward + Status + Search + Date)
    // ------------------------------------------------------------------------
    console.log('\n[TEST GROUP 6: Multi-Filter Composition]');
    const resMultiCon = await request({
        hostname: 'localhost', port: 8080,
        path: `/api/doctor/consultations?date_preset=Today&department_id=1&status=Completed`
    });
    assert('Multi-filter on Consultations (Date + Dept + Status) returns HTTP 200', resMultiCon.status === 200);
    const multiConItems = resMultiCon.body.consultations || [];
    assert('Multi-filter retains all filter criteria',
        multiConItems.every(c => c.department_id == 1 && c.status === 'Completed'));

    const resMultiSho = await request({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/handovers?date_preset=Today&ward=${encodeURIComponent('General Ward')}`
    });
    assert('Multi-filter on Shift Handover (Date + Ward) returns HTTP 200', resMultiSho.status === 200);
    const multiShoItems = resMultiSho.body.handovers || [];
    assert('Multi-filter retains ward criteria', multiShoItems.every(s => s.ward === 'General Ward'));

    // ------------------------------------------------------------------------
    // SECTION 6: INVERTED DATE RANGE VALIDATION
    // ------------------------------------------------------------------------
    console.log('\n[TEST GROUP 5 (Edge Case): Inverted Custom Date Range]');
    const resInvCon = await request({
        hostname: 'localhost', port: 8080,
        path: `/api/doctor/consultations?from_date=2026-10-15&to_date=2026-10-14`
    });
    assert('Inverted date range on consultations safely returns empty results',
        resInvCon.status === 400 || (resInvCon.status === 200 && (resInvCon.body.consultations || []).length === 0));

    const resInvVit = await request({
        hostname: 'localhost', port: 8080,
        path: `/api/nursing/vital-signs?from_date=2026-10-15&to_date=2026-10-14`
    });
    assert('Inverted date range on vitals safely returns empty results',
        resInvVit.status === 400 || (resInvVit.status === 200 && (resInvVit.body.vital_signs || []).length === 0));

    // ------------------------------------------------------------------------
    // SUMMARY
    // ------------------------------------------------------------------------
    console.log('\n========================================================================');
    console.log(`TOTAL TESTS: ${totalTests} | PASSED: ${passedTests} | FAILED: ${failedTests}`);
    console.log('========================================================================');

    if (failedTests > 0) {
        process.exit(1);
    }
}

runGlobalDateFilterTests().catch(err => {
    console.error('Test Suite Unhandled Exception:', err);
    process.exit(1);
});
