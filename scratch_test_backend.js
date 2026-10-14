const http = require('http');

function testUrl(url) {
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

async function runTests() {
    const ipdPatients = await testUrl('http://localhost:8080/api/doctor/patients/ipd');
    console.log("IPD Patients:", ipdPatients);

    const summary = await testUrl('http://localhost:8080/api/doctor/discharge-summary/IP26-220901');
    console.log("Summary:", summary);
}

runTests();
