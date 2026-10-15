const http = require('http');

function postJson(url, payload) {
    return new Promise((resolve) => {
        const u = new URL(url);
        const data = JSON.stringify(payload);
        const req = http.request({
            hostname: u.hostname,
            port: u.port,
            path: u.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(data)
            }
        }, (res) => {
            let resData = '';
            res.on('data', chunk => resData += chunk);
            res.on('end', () => {
                try {
                    resolve({ status: res.statusCode, data: JSON.parse(resData) });
                } catch(e) {
                    resolve({ status: res.statusCode, raw: resData });
                }
            });
        });
        req.on('error', err => resolve({ error: err.message }));
        req.write(data);
        req.end();
    });
}

function getJson(url) {
    return new Promise((resolve) => {
        http.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve({ status: res.statusCode, data: JSON.parse(data) });
                } catch(e) {
                    resolve({ status: res.statusCode, raw: data });
                }
            });
        }).on('error', err => resolve({ error: err.message }));
    });
}

async function runLifecycleTest() {
    console.log("1. Save Draft Discharge Summary...");
    const draftPayload = {
        ipd_number: 'IP26-220901',
        uhid: '000013',
        reg_no: 'IP26-220901',
        patient_name: 'Test Female ObGyn',
        age: '25',
        gender: 'Female',
        department_name: 'Obstetrics & Gynaecology',
        diagnosis: 'Acute lower abdominal pain - under evaluation',
        status: 'Draft',
        doctor_id: 1,
        doctor_name: 'Dr. Rajesh Kumar'
    };
    const draftRes = await postJson('http://localhost:8080/api/doctor/discharge-summary', draftPayload);
    console.log("Draft response:", draftRes);

    console.log("\n2. Try issuing advice without mandatory fields (should fail validation)...");
    const invalidIssueRes = await postJson('http://localhost:8080/api/doctor/discharge-advice/issue', {
        ipd_number: 'IP26-220901',
        uhid: '000013',
        doctor_id: 1,
        doctor_name: 'Dr. Rajesh Kumar',
        department_name: 'Obstetrics & Gynaecology'
    });
    console.log("Invalid issue response (expected 400):", invalidIssueRes);

    console.log("\n3. Save Complete Summary & Issue Discharge Advice...");
    const completeSummary = {
        ...draftPayload,
        diagnosis: 'Resolved acute pelvic infection; Post-antibiotic stabilization',
        treatment_given: 'IV Ceftriaxone 1g BD x 3 days, IV Metronidazole 500mg TDS, IV Fluids',
        treatment_advised: 'Tab Cefixime 200mg BD x 5 days, Tab Metronidazole 400mg TDS x 5 days, Tab Paracetamol 650mg SOS',
        follow_up_details: 'Review in Gynae OPD after 7 days; plenty of fluids, rest for 3 days',
        emergency_notes: 'Seek immediate care in Emergency if fever > 101F, severe abdominal pain, or abnormal bleeding occurs.',
        status: 'Issued'
    };
    const issueRes = await postJson('http://localhost:8080/api/doctor/discharge-advice/issue', {
        ipd_number: 'IP26-220901',
        uhid: '000013',
        doctor_id: 1,
        doctor_name: 'Dr. Rajesh Kumar',
        department_name: 'Obstetrics & Gynaecology',
        advice_notes: 'Patient clinically stable and afebrile. Discharged on oral medications.',
        summary_data: completeSummary
    });
    console.log("Issue response:", issueRes);

    console.log("\n4. Verify IPD Discharge Advices List for Reception...");
    const advicesList = await getJson('http://localhost:8080/api/ipd/discharge-advices?status=pending');
    console.log("Advices count:", advicesList.data?.advices?.length);
    if (advicesList.data?.advices?.length > 0) {
        console.log("Pending advice row:", advicesList.data.advices[0]);
    }
}

runLifecycleTest();
