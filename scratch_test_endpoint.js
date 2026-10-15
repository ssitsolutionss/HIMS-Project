const http = require('http');

http.get('http://localhost:8080/api/doctor/patients/ipd', (res) => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
        console.log('Status code:', res.statusCode);
        console.log('Response:', data.substring(0, 300));
    });
}).on('error', err => {
    console.error('Request error:', err.message);
});
