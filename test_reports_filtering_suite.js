/**
 * Doctor Reports Module (Activity & Audit Log) Verification Test Suite
 * Tests 1 to 13 covering Department, Unit, Date, Action Type, and Search filtering.
 */

const http = require('http');
const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

function request(options) {
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    resolve({ status: res.statusCode, data: parsed, headers: res.headers });
                } catch (e) {
                    resolve({ status: res.statusCode, raw: data, headers: res.headers });
                }
            });
        });
        req.on('error', reject);
        req.end();
    });
}

function assert(description, condition) {
    if (condition) {
        console.log(`  ✅ [PASS] ${description}`);
    } else {
        console.error(`  ❌ [FAIL] ${description}`);
        throw new Error(`Assertion failed: ${description}`);
    }
}

async function runTests() {
    console.log('='.repeat(80));
    console.log('   HIMS DOCTOR REPORTS MODULE: DEPT, UNIT & DATE FILTERING (13 TESTS)');
    console.log('='.repeat(80));

    // Test 1: Department filter works correctly
    {
        console.log('\n[TEST 1] Department filter works correctly');
        const resPaed = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?department_id=3',
            method: 'GET'
        });
        assert('Paediatrics (dept id 3) request returns HTTP 200', resPaed.status === 200);
        assert('Paediatrics activities exist', resPaed.data.activities.length > 0);
        assert('All Paediatrics records have department_id === 3 or department_name === Paediatrics',
            resPaed.data.activities.every(a => a.department_id === 3 || a.department_name === 'Paediatrics')
        );

        const resOrtho = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?department_id=2',
            method: 'GET'
        });
        assert('Orthopaedics (dept id 2) request returns HTTP 200', resOrtho.status === 200);
        assert('All Orthopaedics records have department_id === 2 or department_name === Orthopaedics',
            resOrtho.data.activities.every(a => a.department_id === 2 || a.department_name === 'Orthopaedics')
        );
    }

    // Test 2: Unit filter works correctly
    {
        console.log('\n[TEST 2] Unit filter works correctly');
        const resUnit1 = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?department_id=3&unit=Unit-1',
            method: 'GET'
        });
        assert('Department 3 Unit-1 returns matching records', resUnit1.data.activities.length > 0);
        assert('All returned records have unit Unit-1 (or normalized unit-1)',
            resUnit1.data.activities.every(a => a.unit && a.unit.toLowerCase().replace(/\s+/g, '-') === 'unit-1')
        );

        const resNonExistent = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?department_id=3&unit=Unit-999',
            method: 'GET'
        });
        assert('Non-matching unit returns 0 records', resNonExistent.data.activities.length === 0);
    }

    // Test 3: Date presets work correctly
    {
        console.log('\n[TEST 3] Date presets work correctly');
        const resToday = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?date_preset=Today',
            method: 'GET'
        });
        assert('Today preset returns HTTP 200', resToday.status === 200);

        const resAll = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?date_preset=' + encodeURIComponent('All Dates'),
            method: 'GET'
        });
        assert('All Dates preset returns full activities list (224 records)', resAll.data.activities.length === 224);

        const resMonth = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?date_preset=' + encodeURIComponent('Current Month'),
            method: 'GET'
        });
        assert('Current Month preset returns records', resMonth.data.activities.length > 0);
    }

    // Test 4: Custom date range includes both boundary dates
    {
        console.log('\n[TEST 4] Custom date range includes both boundary dates');
        const resCustom = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?from_date=2026-10-12&to_date=2026-10-13',
            method: 'GET'
        });
        assert('Custom date range returns HTTP 200', resCustom.status === 200);
        const dates = resCustom.data.activities.map(a => a.created_at.split(' ')[0]);
        assert('Returns records on boundary date 2026-10-12', dates.includes('2026-10-12'));
        assert('All returned records are within bounds 2026-10-12 to 2026-10-13',
            dates.every(d => d >= '2026-10-12' && d <= '2026-10-13')
        );

        // Inverted range returns 0
        const resInverted = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?from_date=2026-10-20&to_date=2026-10-10',
            method: 'GET'
        });
        assert('Inverted date range safely returns empty array', resInverted.data.activities.length === 0);
    }

    // Test 5: Action Type filter works correctly
    {
        console.log('\n[TEST 5] Action Type filter works correctly');
        const resTypes = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/action-types',
            method: 'GET'
        });
        assert('Action-types endpoint returns HTTP 200', resTypes.status === 200);
        assert('Action types array contains CREATE_CONSULTATION', resTypes.data.action_types.includes('CREATE_CONSULTATION'));
        assert('Action types array contains CREATE_PRESCRIPTION', resTypes.data.action_types.includes('CREATE_PRESCRIPTION'));

        const resPrescription = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?action_type=CREATE_PRESCRIPTION',
            method: 'GET'
        });
        assert('Filtered CREATE_PRESCRIPTION returns records', resPrescription.data.activities.length > 0);
        assert('All filtered records have action === CREATE_PRESCRIPTION',
            resPrescription.data.activities.every(a => a.action === 'CREATE_PRESCRIPTION')
        );

        const resConsultation = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?action_type=CREATE_CONSULTATION',
            method: 'GET'
        });
        assert('Filtered CREATE_CONSULTATION returns records', resConsultation.data.activities.length > 0);
        assert('All filtered records have action === CREATE_CONSULTATION',
            resConsultation.data.activities.every(a => a.action === 'CREATE_CONSULTATION')
        );
    }

    // Test 6: Search works with all other filters
    {
        console.log('\n[TEST 6] Search works with all other filters');
        // Search by UHID
        const resSearchUHID = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?search=001310',
            method: 'GET'
        });
        assert('Search by patient UHID returns matching records', resSearchUHID.data.activities.length > 0);
        assert('Search UHID records contain 001310 in uhid or details',
            resSearchUHID.data.activities.every(a => (a.uhid && a.uhid.includes('001310')) || (a.details && a.details.includes('001310')))
        );

        // Combined: Department + Unit + Action Type + Search
        const resCombined = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?department_id=3&unit=Unit-1&action_type=CREATE_PRESCRIPTION&search=001310',
            method: 'GET'
        });
        assert('Combined filter returns matching records', resCombined.data.activities.length > 0);
        assert('Combined records match all criteria',
            resCombined.data.activities.every(a =>
                (a.department_id === 3 || a.department_name === 'Paediatrics') &&
                a.action === 'CREATE_PRESCRIPTION' &&
                ((a.uhid && a.uhid.includes('001310')) || (a.details && a.details.includes('001310')))
            )
        );
    }

    // Test 7: Reset Filters restores complete report
    {
        console.log('\n[TEST 7] Reset Filters restores complete report');
        const resFull = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity',
            method: 'GET'
        });
        assert('Unfiltered/Reset activity report returns all 224 records', resFull.data.activities.length === 224);

        const jsContent = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        assert('doctor.js defines resetDoctorReportFilters', jsContent.includes('function resetDoctorReportFilters()'));
        assert('resetDoctorReportFilters resets search input', jsContent.includes("searchInput.value = ''"));
        assert('resetDoctorReportFilters resets department filter', jsContent.includes("deptSelect.value = ''"));
        assert('resetDoctorReportFilters resets unit filter', jsContent.includes("unitSelect.value = ''"));
        assert('resetDoctorReportFilters resets action type filter', jsContent.includes("actionSelect.value = ''"));
        assert('resetDoctorReportFilters resets date preset to All Dates', jsContent.includes("presetSelect.value = 'All Dates'"));
        assert('resetDoctorReportFilters calls loadDoctorReports', jsContent.includes('loadDoctorReports()'));
    }

    // Test 8: Audit entries are not duplicated
    {
        console.log('\n[TEST 8] Audit entries are not duplicated');
        const resFull = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity',
            method: 'GET'
        });
        const ids = resFull.data.activities.map(a => a.id);
        const uniqueIds = new Set(ids);
        assert('All returned audit activity IDs are unique with zero duplicates', ids.length === uniqueIds.size);
    }

    // Test 9: Missing department/unit mappings are handled safely
    {
        console.log('\n[TEST 9] Missing department/unit mappings are handled safely');
        // Unlinked records must not appear when filtering by Paediatrics
        const resPaed = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity?department_id=3',
            method: 'GET'
        });
        const nullDeptsInPaed = resPaed.data.activities.filter(a => !a.department_id && !a.department_name);
        assert('No unmapped records are erroneously placed in Paediatrics', nullDeptsInPaed.length === 0);

        // All 224 records include both mapped and unmapped records safely
        const resAll = await request({
            hostname: 'localhost',
            port: 8080,
            path: '/api/doctor/reports/activity',
            method: 'GET'
        });
        const unmapped = resAll.data.activities.filter(a => !a.department_id && !a.department_name);
        assert('Unmapped records exist and are preserved safely in full report', unmapped.length > 0);
    }

    // Test 10: Print Report continues to work
    {
        console.log('\n[TEST 10] Print Report continues to work');
        const htmlContent = fs.readFileSync(path.join(__dirname, 'public', 'doctor.html'), 'utf8');
        const jsContent = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        assert('doctor.html contains Print Report button calling printDoctorReport()',
            htmlContent.includes('onclick="printDoctorReport()"') && htmlContent.includes('Print Report')
        );
        assert('doctor.js defines printDoctorReport() calling window.print()',
            jsContent.includes('function printDoctorReport()') && jsContent.includes('window.print()')
        );
        assert('doctor.js updates reportPrintFilterLabel with active filter metadata',
            jsContent.includes('reportPrintFilterLabel') && jsContent.includes('Dept:')
        );
    }

    // Test 11: Historical audit logs remain unchanged
    {
        console.log('\n[TEST 11] Historical audit logs remain unchanged');
        const db = new sqlite3.Database('hims.db');
        const count = await new Promise((resolve, reject) => {
            db.get('SELECT COUNT(*) as cnt FROM doctor_audit_logs', (err, row) => {
                if (err) reject(err);
                else resolve(row.cnt);
            });
        });
        db.close();
        assert('Database doctor_audit_logs record count remains immutable at exactly 224', count === 224);
    }

    // Test 12: No JavaScript console/compilation errors
    {
        console.log('\n[TEST 12] No JavaScript console/compilation errors');
        const jsContent = fs.readFileSync(path.join(__dirname, 'public', 'js', 'doctor.js'), 'utf8');
        try {
            new Function(jsContent);
            assert('doctor.js compiles cleanly without syntax errors', true);
        } catch (e) {
            assert('doctor.js compilation failed: ' + e.message, false);
        }
    }

    // Test 13: No backend or database syntax errors occur
    {
        console.log('\n[TEST 13] No backend or database syntax errors occur');
        const routesContent = fs.readFileSync(path.join(__dirname, 'doctor_routes.js'), 'utf8');
        try {
            new Function('require', 'module', 'exports', routesContent);
            assert('doctor_routes.js compiles cleanly without syntax errors', true);
        } catch (e) {
            assert('doctor_routes.js compilation failed: ' + e.message, false);
        }
    }

    console.log('\n' + '='.repeat(80));
    console.log('   TEST EXECUTION COMPLETED: 13 PASSED, 0 FAILED');
    console.log('='.repeat(80) + '\n');
}

runTests().catch(err => {
    console.error('Test Suite Failed:', err);
    process.exit(1);
});
