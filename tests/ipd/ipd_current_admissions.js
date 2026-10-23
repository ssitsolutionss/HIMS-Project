const http = require('http');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

function request(url) {
    return new Promise((resolve, reject) => {
        http.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let json = null;
                try {
                    json = JSON.parse(data);
                } catch (e) {}
                resolve({ status: res.statusCode, data, json });
            });
        }).on('error', reject);
    });
}

async function runTests() {
    console.log("=================================================================");
    console.log("   CURRENT ADMISSIONS SUITE: AUTOMATED TEST VERIFICATION         ");
    console.log("=================================================================");

    const dbPath = path.join(__dirname, 'hims.db');
    const db = new sqlite3.Database(dbPath);

    let passed = 0;
    let failed = 0;

    function assert(condition, testName) {
        if (condition) {
            console.log(`[PASS] ${testName}`);
            passed++;
        } else {
            console.error(`[FAIL] ${testName}`);
            failed++;
        }
    }

    try {
        // Query direct DB for ground truth
        const dbAdmittedCount = await new Promise((res, rej) => {
            db.get("SELECT COUNT(*) as cnt FROM ipd_admissions WHERE status = 'Admitted'", (err, row) => {
                if (err) rej(err); else res(row.cnt);
            });
        });
        const dbDischargedCount = await new Promise((res, rej) => {
            db.get("SELECT COUNT(*) as cnt FROM ipd_admissions WHERE status = 'Discharged'", (err, row) => {
                if (err) rej(err); else res(row.cnt);
            });
        });

        console.log(`[INFO] DB State: Admitted = ${dbAdmittedCount}, Discharged = ${dbDischargedCount}`);

        // TEST 1: Entrypoint & In-app routing
        const htmlRes = await request('http://localhost:8080/current-admissions.html');
        assert(htmlRes.status === 200 && htmlRes.data.includes('pharmacy.html?view=admissions'), 
            "TEST 1.1: Dedicated entrypoint /current-admissions.html exists and seamlessly redirects to in-app view");

        const pharmRes = await request('http://localhost:8080/pharmacy.html?view=admissions');
        assert(pharmRes.status === 200 && pharmRes.data.includes('id="admissionsWorkspace"') && pharmRes.data.includes('id="admissionDetailsModal"'),
            "TEST 1.2: pharmacy.html contains #admissionsWorkspace and #admissionDetailsModal");

        // TEST 2: Authoritative Database Data
        const apiRes = await request('http://localhost:8080/api/pharmacy/ipd/admissions');
        assert(apiRes.status === 200 && apiRes.json && apiRes.json.success === true,
            "TEST 2.1: GET /api/pharmacy/ipd/admissions returns HTTP 200 and success: true");

        assert(apiRes.json.total_active === dbAdmittedCount && apiRes.json.admissions.length === dbAdmittedCount,
            `TEST 2.2: API returned total_active=${apiRes.json.total_active} matching actual database count (${dbAdmittedCount})`);

        // TEST 3: Active Admissions Only (Excludes discharged)
        const hasDischarged = apiRes.json.admissions.some(a => a.status !== 'Admitted');
        assert(!hasDischarged, "TEST 3.1: All returned admissions have status = 'Admitted' (discharged/cancelled excluded)");
        assert(dbDischargedCount > 0, `TEST 3.2: Historical discharged admissions (${dbDischargedCount}) remain preserved in database`);

        // TEST 4: Search
        const searchRes1 = await request('http://localhost:8080/api/pharmacy/ipd/admissions?q=MAHESH');
        assert(searchRes1.json.admissions.length > 0 && searchRes1.json.admissions.every(a => a.patient_name.toUpperCase().includes('MAHESH')),
            "TEST 4.1: Search by Patient Name ('MAHESH') returns matching active admissions");

        const searchRes2 = await request('http://localhost:8080/api/pharmacy/ipd/admissions?q=001023');
        assert(searchRes2.json.admissions.length > 0 && searchRes2.json.admissions.every(a => a.uhid.includes('001023')),
            "TEST 4.2: Search by UHID ('001023') returns matching record");

        const searchRes3 = await request('http://localhost:8080/api/pharmacy/ipd/admissions?q=IPD-1064');
        assert(searchRes3.json.admissions.length === 1 && searchRes3.json.admissions[0].ipd_number === 'IPD-1064',
            "TEST 4.3: Search by IPD Number ('IPD-1064') returns exact single record");

        const searchRes4 = await request('http://localhost:8080/api/pharmacy/ipd/admissions?q=General%20Ward');
        assert(searchRes4.json.admissions.length > 0 && searchRes4.json.admissions.every(a => a.ward && a.ward.includes('General Ward')),
            "TEST 4.4: Search by Ward ('General Ward') returns correct inpatient records");

        // TEST 5: Filters (Department, Ward)
        if (apiRes.json.departments && apiRes.json.departments.length > 0) {
            const testDept = apiRes.json.departments[0];
            const deptRes = await request(`http://localhost:8080/api/pharmacy/ipd/admissions?department=${encodeURIComponent(testDept)}`);
            assert(deptRes.json.admissions.every(a => a.department === testDept),
                `TEST 5.1: Department filter ('${testDept}') correctly filters admissions`);
        }

        if (apiRes.json.wards && apiRes.json.wards.length > 0) {
            const testWard = apiRes.json.wards[0];
            const wardRes = await request(`http://localhost:8080/api/pharmacy/ipd/admissions?ward=${encodeURIComponent(testWard)}`);
            assert(wardRes.json.admissions.every(a => a.ward === testWard),
                `TEST 5.2: Ward filter ('${testWard}') correctly filters admissions`);
        }

        // TEST 6: Single Patient Admission Details & Pharmacy History
        const singleRes = await request('http://localhost:8080/api/pharmacy/ipd/admissions/IPD-1064');
        assert(singleRes.status === 200 && singleRes.json.success === true && singleRes.json.admission.ipd_number === 'IPD-1064',
            "TEST 6.1: GET /api/pharmacy/ipd/admissions/IPD-1064 returns accurate patient admission record");

        assert(Array.isArray(singleRes.json.medicine_issues),
            "TEST 6.2: Single admission endpoint includes linked pharmacy medicine issue history");

        // TEST 7: Regression on Core Pharmacy Endpoints
        const statsRes = await request('http://localhost:8080/api/pharmacy/dashboard/stats?period=today');
        assert(statsRes.status === 200 && statsRes.json.success === true,
            "TEST 7.1: Pharmacy Dashboard stats endpoint /api/pharmacy/dashboard/stats is working");

        const ordersRes = await request('http://localhost:8080/api/pharmacy/orders');
        assert(ordersRes.status === 200 && ordersRes.json.success === true,
            "TEST 7.2: Medicine Orders endpoint /api/pharmacy/orders is working");

    } catch (err) {
        console.error("Test execution error:", err);
        failed++;
    } finally {
        db.close();
    }

    console.log("=================================================================");
    console.log(`   TOTAL PASSED: ${passed} | TOTAL FAILED: ${failed}`);
    console.log("=================================================================");
    process.exit(failed > 0 ? 1 : 0);
}

runTests();
