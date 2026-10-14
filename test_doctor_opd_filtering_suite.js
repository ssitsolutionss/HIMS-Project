const http = require('http');

function request(path, options = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: 'localhost',
            port: 8080,
            path,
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

async function runTests() {
    console.log("================================================================================");
    console.log("   HIMS DOCTOR MANAGEMENT SYSTEM: OPD UNIT FILTERING TEST SUITE");
    console.log("================================================================================\n");

    let passed = 0;
    let failed = 0;

    function check(name, condition, extraInfo = '') {
        if (condition) {
            console.log(`  ✅ [PASS] ${name}`);
            passed++;
        } else {
            console.error(`  ❌ [FAIL] ${name} ${extraInfo ? '-> ' + extraInfo : ''}`);
            failed++;
        }
    }

    try {
        // TEST 11: Verify unit names and departments are fetched from database
        console.log("🔹 TEST 11: Dynamic Department & Unit Metadata Verification");
        const deptRes = await request('/api/doctor/departments');
        check("GET /api/doctor/departments returns 200 and success",
            deptRes.status === 200 && deptRes.json && deptRes.json.success === true);
        check("Departments list contains actual database departments (not hardcoded)",
            Array.isArray(deptRes.json.departments) && deptRes.json.departments.length >= 10);

        const allUnitsRes = await request('/api/doctor/units');
        check("GET /api/doctor/units returns distinct units from database when no department specified",
            allUnitsRes.status === 200 && allUnitsRes.json.success === true &&
            allUnitsRes.json.units.includes('Unit-1') && allUnitsRes.json.units.includes('Unit-2'));

        // Check department-specific units
        const gmDept = deptRes.json.departments.find(d => d.name === 'General Medicine');
        const gmUnitsRes = await request(`/api/doctor/units?department_id=${gmDept.id}`);
        check("GET /api/doctor/units?department_id=... returns only units for General Medicine (Unit-1, Unit-2)",
            gmUnitsRes.status === 200 &&
            gmUnitsRes.json.units.includes('Unit-1') &&
            gmUnitsRes.json.units.includes('Unit-2') &&
            !gmUnitsRes.json.units.includes('Unit-3') &&
            !gmUnitsRes.json.units.includes('Unit-4'));

        const orthoDept = deptRes.json.departments.find(d => d.name === 'Orthopaedics');
        const orthoUnitsRes = await request(`/api/doctor/units?department_id=${orthoDept.id}`);
        check("Orthopaedics units include Unit-1, Unit-2, Unit-3",
            orthoUnitsRes.status === 200 &&
            orthoUnitsRes.json.units.includes('Unit-1') &&
            orthoUnitsRes.json.units.includes('Unit-2') &&
            orthoUnitsRes.json.units.includes('Unit-3') &&
            !orthoUnitsRes.json.units.includes('Unit-4'));

        const pediaDept = deptRes.json.departments.find(d => d.name === 'Paediatrics');
        const pediaUnitsRes = await request(`/api/doctor/units?department_id=${pediaDept.id}`);
        check("Paediatrics units include Unit-1, Unit-2, Unit-3, Unit-4",
            pediaUnitsRes.status === 200 &&
            pediaUnitsRes.json.units.includes('Unit-1') &&
            pediaUnitsRes.json.units.includes('Unit-2') &&
            pediaUnitsRes.json.units.includes('Unit-3') &&
            pediaUnitsRes.json.units.includes('Unit-4'));

        // TEST 1 / EXAMPLE 1: All Departments + All Units
        console.log("\n🔹 TEST 1 / EXAMPLE 1: All Departments + All Units");
        const test1Pending = await request('/api/doctor/patients/opd?consultation_status=Pending&limit=100');
        check("All Departments + All Units + Pending status returns pending OPD patients",
            test1Pending.status === 200 && test1Pending.json.success === true &&
            test1Pending.json.patients.length > 0 &&
            test1Pending.json.patients.every(p => p.consultation_status === 'Pending'));

        const test1AllStatus = await request('/api/doctor/patients/opd?limit=100');
        check("All Departments + All Units + All Statuses returns all OPD patients",
            test1AllStatus.status === 200 && test1AllStatus.json.patients.length > 0);

        // TEST 2 / EXAMPLE 2: Select General Medicine
        console.log("\n🔹 TEST 2 / EXAMPLE 2: One Department + All Units");
        const test2Res = await request(`/api/doctor/patients/opd?department_id=${gmDept.id}&limit=100`);
        check("Only General Medicine patients returned across units",
            test2Res.status === 200 && test2Res.json.patients.length > 0 &&
            test2Res.json.patients.every(p => p.department_name === 'General Medicine'));
        check("Patients across multiple units of General Medicine returned (Unit-1 and Unit-2)",
            test2Res.json.patients.some(p => p.unit === 'Unit-1') &&
            test2Res.json.patients.some(p => p.unit === 'Unit-2'));

        // TEST 3 / EXAMPLE 3: Select General Medicine + Unit 2
        console.log("\n🔹 TEST 3 / EXAMPLE 3: General Medicine + Unit 2 (both 'Unit-2' and 'Unit 2')");
        const test3ResHyphen = await request(`/api/doctor/patients/opd?department_id=${gmDept.id}&unit=Unit-2&limit=100`);
        check("General Medicine + Unit-2 returns only patients in General Medicine AND Unit-2",
            test3ResHyphen.status === 200 && test3ResHyphen.json.patients.length > 0 &&
            test3ResHyphen.json.patients.every(p => p.department_name === 'General Medicine' && (p.unit === 'Unit-2' || p.unit === 'Unit 2')));

        const test3ResSpace = await request(`/api/doctor/patients/opd?department_id=${gmDept.id}&unit=Unit%202&limit=100`);
        check("General Medicine + 'Unit 2' (with space) returns identical matching patients",
            test3ResSpace.status === 200 && test3ResSpace.json.patients.length === test3ResHyphen.json.patients.length);

        // EXAMPLE 4: Orthopaedics + Unit 3
        console.log("\n🔹 EXAMPLE 4: Orthopaedics + Unit 3");
        const orthoUnit3Res = await request(`/api/doctor/patients/opd?department_id=${orthoDept.id}&unit=Unit-3&limit=100`);
        check("Orthopaedics + Unit 3 returns patients matching Orthopaedics and Unit-3",
            orthoUnit3Res.status === 200 && orthoUnit3Res.json.patients.length > 0 &&
            orthoUnit3Res.json.patients.every(p => p.department_name === 'Orthopaedics' && p.unit === 'Unit-3'));

        // TEST 5 / EXAMPLE 5: Search 001429
        console.log("\n🔹 TEST 5 & EXAMPLE 5: Search 001429 with matching and non-matching filters");
        // Non-matching (EXAMPLE 5): Search 001429 + General Medicine + Unit 2
        const ex5NonMatch = await request(`/api/doctor/patients/opd?search=001429&department_id=${gmDept.id}&unit=Unit-2`);
        check("EXAMPLE 5: Search 001429 + General Medicine + Unit 2 returns 0 results (empty-state)",
            ex5NonMatch.status === 200 && ex5NonMatch.json.patients.length === 0);

        // Matching: Search 001429 without department/unit filters or with matching Emergency + Unit-1
        const ex5Match = await request(`/api/doctor/patients/opd?search=001429`);
        check("Search 001429 with no filters returns the matching patient MAHESH (OPD 001429)",
            ex5Match.status === 200 && ex5Match.json.patients.length === 1 &&
            ex5Match.json.patients[0].opd_number === '001429');

        const emergDept = deptRes.json.departments.find(d => d.name === 'Emergency');
        const ex5MatchFilter = await request(`/api/doctor/patients/opd?search=001429&department_id=${emergDept.id}&unit=Unit-1`);
        check("Search 001429 with matching department & unit satisfies all filters simultaneously",
            ex5MatchFilter.status === 200 && ex5MatchFilter.json.patients.length === 1 &&
            ex5MatchFilter.json.patients[0].opd_number === '001429');

        // TEST 7: Department without configured units
        console.log("\n🔹 TEST 7: Department with no configured units / Non-existent department");
        const emptyUnitsRes = await request('/api/doctor/units?department_id=999999');
        check("Department with no units returns empty array without errors",
            emptyUnitsRes.status === 200 && Array.isArray(emptyUnitsRes.json.units) && emptyUnitsRes.json.units.length === 0);

        // TEST 8: Change consultation status
        console.log("\n🔹 TEST 8: Change Consultation Status Filter");
        const completedRes = await request('/api/doctor/patients/opd?consultation_status=Completed&limit=50');
        check("Status filter 'Completed' returns only completed consultations",
            completedRes.status === 200 && completedRes.json.patients.every(p => p.consultation_status === 'Completed'));

        const pendingRes = await request('/api/doctor/patients/opd?consultation_status=Pending&limit=50');
        check("Status filter 'Pending' returns only pending consultations",
            pendingRes.status === 200 && pendingRes.json.patients.every(p => p.consultation_status === 'Pending'));

        // TEST 9: Preserve Consult and Rx workflow data fields
        console.log("\n🔹 TEST 9: Action Fields (Consult & Rx) in Patient Records");
        const sampleOpd = test1Pending.json.patients[0];
        check("Patient record contains opd_number, uhid, patient_name, department_name, and unit for Consult/Rx actions",
            Boolean(sampleOpd.opd_number && sampleOpd.uhid && sampleOpd.patient_name && sampleOpd.department_name && sampleOpd.unit));

        // TEST 10: HTML file integrity and filter element existence
        console.log("\n🔹 TEST 10: HTML Filter Layout Verification");
        const htmlRes = await request('/doctor.html');
        check("doctor.html loads with HTTP 200", htmlRes.status === 200);
        check("doctor.html contains opdSearchInput", htmlRes.data.includes('id="opdSearchInput"'));
        check("doctor.html contains opdDeptFilter", htmlRes.data.includes('id="opdDeptFilter"'));
        check("doctor.html contains opdUnitFilter", htmlRes.data.includes('id="opdUnitFilter"'));
        check("doctor.html contains opdStatusFilter", htmlRes.data.includes('id="opdStatusFilter"'));
        check("doctor.html contains opdResetBtn with Reset Filters", htmlRes.data.includes('id="opdResetBtn"') && htmlRes.data.includes('Reset Filters'));

        // Ordering of OPD controls in HTML: [Search] -> [Department] -> [Unit] -> [Consultation Status] -> [Reset Filters]
        const posSearch = htmlRes.data.indexOf('id="opdSearchInput"');
        const posDept = htmlRes.data.indexOf('id="opdDeptFilter"');
        const posUnit = htmlRes.data.indexOf('id="opdUnitFilter"');
        const posStatus = htmlRes.data.indexOf('id="opdStatusFilter"');
        const posReset = htmlRes.data.indexOf('id="opdResetBtn"');
        check("Filter controls arranged in exact order: [Search] -> [Department] -> [Unit] -> [Status] -> [Reset Filters]",
            posSearch < posDept && posDept < posUnit && posUnit < posStatus && posStatus < posReset);

        console.log("\n================================================================================");
        console.log(`   TEST EXECUTION COMPLETED: ${passed} PASSED, ${failed} FAILED`);
        console.log("================================================================================");
        process.exit(failed > 0 ? 1 : 0);
    } catch (e) {
        console.error("Test execution fatal error:", e);
        process.exit(1);
    }
}

runTests();
