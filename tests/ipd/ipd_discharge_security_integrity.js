/**
 * Comprehensive Automated Security, Database Integrity, and Workflow Test Suite
 * for Doctor Discharge Advice and IPD Discharge Management.
 */

const http = require('http');
const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

const PORT = 8080;
const HOST = '127.0.0.1';

// Helpers for HTTP Requests
function request(options, postData = null) {
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let parsed = null;
                try {
                    parsed = JSON.parse(data);
                } catch (e) {
                    parsed = data;
                }
                resolve({ statusCode: res.statusCode, headers: res.headers, body: parsed });
            });
        });
        req.on('error', reject);
        if (postData) {
            req.write(typeof postData === 'object' ? JSON.stringify(postData) : postData);
        }
        req.end();
    });
}

async function loginUser(username, password = 'password123') {
    const res = await request({
        hostname: HOST,
        port: PORT,
        path: '/api/login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }, { username, password });
    if (!res.body || !res.body.success || !res.body.user) {
        throw new Error(`Login failed for ${username}: ${JSON.stringify(res.body)}`);
    }
    return {
        user: res.body.user,
        sessionId: res.body.user.session_id,
        cookie: res.headers['set-cookie'] ? res.headers['set-cookie'][0].split(';')[0] : `hims_session=${res.body.user.session_id}`
    };
}

async function runTests() {
    console.log("================================================================================");
    console.log("HIMS DISCHARGE SECURITY, INTEGRITY & WORKFLOW VERIFICATION SUITE");
    console.log("================================================================================\n");

    const db = new sqlite3.Database('hims.db');
    const queryDb = (sql, params = []) => new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
    });
    const runDb = (sql, params = []) => new Promise((resolve, reject) => {
        db.run(sql, params, function(err) { err ? reject(err) : resolve(this); });
    });

    let passedCount = 0;
    let failedCount = 0;

    function assert(desc, condition, details = "") {
        if (condition) {
            console.log(`  [PASS] ${desc}`);
            passedCount++;
        } else {
            console.error(`  [FAIL] ${desc} ${details ? '--> ' + details : ''}`);
            failedCount++;
        }
    }

    try {
        // -------------------------------------------------------------------------
        // TEST GROUP 1: HTML & CLIENT DEMO DATA AUDIT
        // -------------------------------------------------------------------------
        const summaryHtmlPath = [
            path.join(__dirname, '..', '..', 'public', 'Doctor', 'discharge_summary.html'),
            path.join(__dirname, '..', '..', 'public', 'discharge_summary.html'),
            path.join(__dirname, 'public', 'discharge_summary.html')
        ].find(p => fs.existsSync(p)) || path.join(__dirname, '..', '..', 'public', 'Doctor', 'discharge_summary.html');
        const summaryHtml = fs.readFileSync(summaryHtmlPath, 'utf8');

        assert("Demo registration 'NH/9824/Nov-19' removed from discharge_summary.html",
            !summaryHtml.includes('NH/9824/Nov-19'));

        assert("Default demo IPD 'IP26-' removed from value attribute",
            !summaryHtml.includes('value="IP26-"'));

        assert("Safe print check prevents printing without loaded admission",
            summaryHtml.includes('safePrintSummary') && summaryHtml.includes('No valid patient admission record has been loaded'));

        assert("Session headers attached to discharge summary API calls",
            summaryHtml.includes('x-session-id') && summaryHtml.includes('Authorization'));

        // -------------------------------------------------------------------------
        // TEST GROUP 2: AUTHENTICATION & ACCESS CONTROL ENFORCEMENT
        // -------------------------------------------------------------------------
        console.log("\n--- TEST GROUP 2: AUTHENTICATION & ROLE-BASED ACCESS CONTROL ---");

        // 2.1 Unauthenticated requests rejected (401)
        const unauth1 = await request({
            hostname: HOST, port: PORT, path: '/api/doctor/discharge-summary/IPD-1157', method: 'GET'
        });
        assert("Reject unauthenticated GET /api/doctor/discharge-summary with 401", unauth1.statusCode === 401);

        const unauth2 = await request({
            hostname: HOST, port: PORT, path: '/api/doctor/discharge-advice/issue', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, { ipd_number: 'IPD-1157' });
        assert("Reject unauthenticated POST /api/doctor/discharge-advice/issue with 401", unauth2.statusCode === 401);

        const unauth3 = await request({
            hostname: HOST, port: PORT, path: '/api/ipd/discharge/search/IPD-1157', method: 'GET'
        });
        assert("Reject unauthenticated GET /api/ipd/discharge/search with 401", unauth3.statusCode === 401);

        const unauth4 = await request({
            hostname: HOST, port: PORT, path: '/api/ipd/discharge', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, { ipd_number: 'IPD-1157' });
        assert("Reject unauthenticated POST /api/ipd/discharge with 401", unauth4.statusCode === 401);

        const unauth5 = await request({
            hostname: HOST, port: PORT, path: '/api/ipd/discharge-advices', method: 'GET'
        });
        assert("Reject unauthenticated GET /api/ipd/discharge-advices with 401", unauth5.statusCode === 401);

        // 2.2 Authenticate as Doctor and Receptionist
        const doctorAuth = await loginUser('doctor');
        const receptionAuth = await loginUser('reception');
        assert("Doctor login creates active session in user_login_sessions", !!doctorAuth.sessionId);
        assert("Reception login creates active session in user_login_sessions", !!receptionAuth.sessionId);

        // 2.3 Doctor can access doctor discharge endpoints
        const docSummaryRes = await request({
            hostname: HOST, port: PORT,
            path: '/api/doctor/discharge-summary/IPD-TEST-AUDIT-01',
            method: 'GET',
            headers: { 'x-session-id': doctorAuth.sessionId }
        });
        // IPD-TEST-AUDIT-01 doesn't exist yet, should return 404 or 200 with empty, but NOT 401
        assert("Authenticated doctor permitted on GET /api/doctor/discharge-summary (not 401/403)",
            docSummaryRes.statusCode !== 401 && docSummaryRes.statusCode !== 403);

        // -------------------------------------------------------------------------
        // TEST GROUP 3: DATABASE INTEGRITY & MULTI-STATEMENT TRANSACTIONS
        // -------------------------------------------------------------------------
        console.log("\n--- TEST GROUP 3: DATABASE INTEGRITY, TRANSACTIONS & NUMBERING ---");

        // Set up clean test patient and admission
        const testUhid = 'UHID-SEC-01';
        const testIpdNo = 'IPD-SEC-2026';

        // Clean up previous test runs if any
        await runDb("DELETE FROM ipd_discharges WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM ipd_discharge_advices WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM ipd_discharge_summaries WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM ipd_admissions WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM patients WHERE uhid = ?", [testUhid]);

        // Insert patient & active admission
        await runDb(`
            INSERT INTO patients (uhid, patient_name, gender, age, age_unit, phone, address, city, state)
            VALUES (?, 'Aarav Sharma', 'Male', 38, 'Years', '9876543210', '123 MG Road', 'Bengaluru', 'Karnataka')
        `, [testUhid]);

        await runDb(`
            INSERT INTO ipd_admissions (ipd_number, uhid, department_id, doctor_id, ward, bed_number, status, admission_date)
            VALUES (?, ?, 1, 2, 'General Ward', 'B-101', 'Admitted', '2026-10-13 10:00:00')
        `, [testIpdNo, testUhid]);

        // 3.1 Doctor creates Discharge Summary (Draft/Reviewed)
        const summarySaveRes = await request({
            hostname: HOST, port: PORT,
            path: '/api/doctor/discharge-summary',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-session-id': doctorAuth.sessionId
            }
        }, {
            ipd_number: testIpdNo,
            uhid: testUhid,
            diagnosis: 'Acute Gastroenteritis with moderate dehydration',
            treatment_given: 'IV Fluids, Antiemetics, Antibiotics',
            treatment_advised: 'Oral rehydration salts, Tab Cipro 500mg BD x 5 days',
            follow_up_details: 'Review in OPD after 7 days',
            status: 'Reviewed'
        });
        assert("Doctor saves discharge summary in Reviewed status", summarySaveRes.body && summarySaveRes.body.success);

        // 3.2 Doctor Issues Discharge Advice (Wrapped in Atomic Transaction)
        const adviceIssueRes = await request({
            hostname: HOST, port: PORT,
            path: '/api/doctor/discharge-advice/issue',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-session-id': doctorAuth.sessionId
            }
        }, {
            ipd_number: testIpdNo,
            uhid: testUhid,
            advice_notes: 'Patient clinically stable and vitals normal. Advise discharge.'
        });
        assert("Doctor issues discharge advice with generated advice_no",
            adviceIssueRes.body && adviceIssueRes.body.success && !!adviceIssueRes.body.advice_no);

        const adviceNo = adviceIssueRes.body.advice_no;
        assert("Advice number formatted with standard DA prefix", adviceNo.startsWith('DA'));

        // Check audit log recorded authenticated username
        const auditRows = await queryDb(
            "SELECT username, action, entity_type, entity_id FROM doctor_audit_logs WHERE entity_id = ? ORDER BY id DESC LIMIT 1",
            [adviceNo]
        );
        assert("Doctor audit log records verified session username ('doctor'), not arbitrary header",
            auditRows.length > 0 && auditRows[0].username === 'doctor');

        // Check admission status is STILL 'Admitted'
        const admCheck1 = await queryDb("SELECT status FROM ipd_admissions WHERE ipd_number = ?", [testIpdNo]);
        assert("Admission status remains 'Admitted' after Doctor Advice (not prematurely discharged)",
            admCheck1[0].status === 'Admitted');

        // -------------------------------------------------------------------------
        // TEST GROUP 4: IPD MODULE REGISTRATION & SEARCH
        // -------------------------------------------------------------------------
        console.log("\n--- TEST GROUP 4: IPD MODULE ADVICE LIST & PATIENT SEARCH ---");

        // 4.1 Receptionist accesses discharge advice list
        const adviceListRes = await request({
            hostname: HOST, port: PORT,
            path: `/api/ipd/discharge-advices?search=${encodeURIComponent(testIpdNo)}&status=pending`,
            method: 'GET',
            headers: { 'x-session-id': receptionAuth.sessionId }
        });
        assert("Receptionist retrieves advice list with 200 OK", adviceListRes.statusCode === 200 && adviceListRes.body.success);
        const adviceFound = (adviceListRes.body.advices || []).find(a => a.ipd_number === testIpdNo);
        assert("Patient appears in pending discharge advice register", !!adviceFound);
        assert("Advice register includes all required patient details and advice_no",
            adviceFound && adviceFound.patient_name === 'Aarav Sharma' && adviceFound.advice_no === adviceNo);

        // 4.2 Receptionist searches patient in IPD discharge modal
        const searchRes = await request({
            hostname: HOST, port: PORT,
            path: `/api/ipd/discharge/search/${encodeURIComponent(testIpdNo)}`,
            method: 'GET',
            headers: { 'x-session-id': receptionAuth.sessionId }
        });
        assert("Receptionist searches patient by IPD number successfully",
            searchRes.statusCode === 200 && searchRes.body.success && searchRes.body.data.ipd_number === testIpdNo);
        assert("Search response includes doctor advice number and summary status",
            searchRes.body.data.advice_no === adviceNo && (searchRes.body.data.summary_status === 'Issued' || searchRes.body.data.summary_status === 'Reviewed'));

        // -------------------------------------------------------------------------
        // TEST GROUP 5: FINAL ADMINISTRATIVE DISCHARGE & UNIQUENESS
        // -------------------------------------------------------------------------
        console.log("\n--- TEST GROUP 5: FINAL DISCHARGE EXECUTION & DUPLICATE PREVENTION ---");

        // 5.1 Execute Final Discharge
        const finalDischargeRes = await request({
            hostname: HOST, port: PORT,
            path: '/api/ipd/discharge',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-session-id': receptionAuth.sessionId
            }
        }, {
            ipd_number: testIpdNo,
            discharge_date: '2026-10-13',
            discharge_time: '14:30',
            discharge_status: 'NORMAL',
            icd_code: 'A09',
            final_diagnosis: 'Acute Gastroenteritis',
            remark: 'Recovered completely'
        });
        assert("Final discharge executed successfully",
            finalDischargeRes.statusCode === 200 && finalDischargeRes.body.success);
        const dischargeNo = finalDischargeRes.body.discharge_no;
        assert("System generated unique final discharge number (DIS26-XXXXX)",
            !!dischargeNo && dischargeNo.startsWith('DIS'));

        // Verify distinction of numbers:
        assert("Distinct numbers maintained: IPD No != Advice No != Final Discharge No",
            testIpdNo !== adviceNo && adviceNo !== dischargeNo && testIpdNo !== dischargeNo);

        // Verify admission status changed to 'Discharged'
        const admCheck2 = await queryDb("SELECT status, discharge_date FROM ipd_admissions WHERE ipd_number = ?", [testIpdNo]);
        assert("Admission status updated to 'Discharged' after final discharge execution",
            admCheck2[0].status === 'Discharged');

        // 5.2 Attempt duplicate final discharge for same admission
        const dupDischargeRes = await request({
            hostname: HOST, port: PORT,
            path: '/api/ipd/discharge',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-session-id': receptionAuth.sessionId
            }
        }, {
            ipd_number: testIpdNo,
            discharge_date: '2026-10-13',
            discharge_time: '14:35',
            discharge_status: 'NORMAL',
            icd_code: 'A09',
            final_diagnosis: 'Acute Gastroenteritis',
            remark: 'Duplicate attempt'
        });
        assert("Duplicate discharge attempt rejected with HTTP 400 or 409",
            dupDischargeRes.statusCode === 400 || dupDischargeRes.statusCode === 409);

        // 5.3 Verify database-level uniqueness constraint
        let dbDupFailed = false;
        try {
            await runDb(`
                INSERT INTO ipd_discharges (discharge_no, ipd_number, uhid, discharge_date, discharge_time, discharge_status)
                VALUES ('DIS26-99999', ?, ?, '2026-10-13', '15:00', 'NORMAL')
            `, [testIpdNo, testUhid]);
        } catch (e) {
            dbDupFailed = e.message.includes('UNIQUE constraint failed');
        }
        assert("Database-level unique constraint idx_unique_active_ipd_discharge rejects duplicate active record",
            dbDupFailed);

        // -------------------------------------------------------------------------
        // TEST GROUP 6: DISCHARGE CANCELLATION & READMISSION COMPLIANCE
        // -------------------------------------------------------------------------
        console.log("\n--- TEST GROUP 6: DISCHARGE CANCELLATION & READMISSION COMPLIANCE ---");

        // 6.1 Cancel Discharge
        const adminAuth = await loginUser('admin');
        const cancelRes = await request({
            hostname: HOST, port: PORT,
            path: '/api/ipd/discharge/cancel',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-session-id': adminAuth.sessionId
            }
        }, {
            ipd_number: testIpdNo,
            cancellation_reason: 'Patient experienced sudden relapse before leaving ward.'
        });
        assert("Authorized admin cancels discharge successfully",
            cancelRes.statusCode === 200 && cancelRes.body.success);

        // Check admission status reverted to 'Admitted'
        const admCheck3 = await queryDb("SELECT status FROM ipd_admissions WHERE ipd_number = ?", [testIpdNo]);
        assert("Admission status restored to 'Admitted' upon cancellation",
            admCheck3[0].status === 'Admitted');

        // Check previous discharge record marked 'Cancelled'
        const disRec = await queryDb("SELECT discharge_status FROM ipd_discharges WHERE ipd_number = ? ORDER BY id DESC LIMIT 1", [testIpdNo]);
        assert("Previous discharge record marked 'Cancelled'",
            disRec[0].discharge_status === 'Cancelled');

        // 6.2 Partial unique index allows re-discharge after cancellation
        const reDischargeRes = await request({
            hostname: HOST, port: PORT,
            path: '/api/ipd/discharge',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-session-id': receptionAuth.sessionId
            }
        }, {
            ipd_number: testIpdNo,
            discharge_date: '2026-10-13',
            discharge_time: '18:00',
            discharge_status: 'NORMAL',
            icd_code: 'A09',
            final_diagnosis: 'Acute Gastroenteritis - Fully Resolved',
            remark: 'Re-discharged following relapse stabilization'
        });
        assert("Re-discharge succeeds after cancellation under partial unique index rule",
            reDischargeRes.statusCode === 200 && reDischargeRes.body.success,
            JSON.stringify(reDischargeRes.body));

        // Clean up test data
        await runDb("DELETE FROM ipd_discharge_cancellations WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM ipd_discharges WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM ipd_discharge_advices WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM ipd_discharge_summaries WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM ipd_admissions WHERE ipd_number = ?", [testIpdNo]);
        await runDb("DELETE FROM patients WHERE uhid = ?", [testUhid]);

        console.log("\n================================================================================");
        console.log(`TEST SUMMARY: ${passedCount} PASSED, ${failedCount} FAILED`);
        console.log("================================================================================");

        db.close();
        process.exit(failedCount === 0 ? 0 : 1);
    } catch (err) {
        console.error("Test Suite Fatal Error:", err);
        db.close();
        process.exit(1);
    }
}

runTests();
