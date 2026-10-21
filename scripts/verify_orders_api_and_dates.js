const http = require('http');

function apiGet(path) {
    return new Promise((resolve, reject) => {
        const req = http.request({
            hostname: 'localhost',
            port: 8080,
            path: path,
            method: 'GET',
            headers: {
                'x-hims-username': 'admin',
                'Cookie': 'hims_username=admin'
            }
        }, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                try {
                    resolve(JSON.parse(body));
                } catch (e) {
                    reject(new Error(`Failed to parse response: ${body}`));
                }
            });
        });
        req.on('error', reject);
        req.end();
    });
}

async function runTests() {
    console.log('--- Starting Medicine Orders API Verification ---');
    let failures = 0;

    // 1. Today filter test (2026-10-19)
    try {
        const resToday = await apiGet('/api/pharmacy/orders?source=ALL&status=ALL&startDate=2026-10-19&endDate=2026-10-19');
        if (!resToday.success || !Array.isArray(resToday.orders)) {
            console.error('❌ Today filter failed: response unsuccessful', resToday);
            failures++;
        } else if (resToday.orders.length === 0) {
            console.error(`❌ Today filter failed: expected >= 1 orders, got 0`);
            failures++;
        } else {
            const allToday = resToday.orders.every(o => (o.order_date || o.created_at || '').startsWith('2026-10-19'));
            if (!allToday) {
                console.error('❌ Orders outside 2026-10-19 returned in today filter!');
                failures++;
            } else {
                console.log(`✅ Today filter passed: all ${resToday.orders.length} orders are strictly on 2026-10-19`);
            }
        }
    } catch (e) {
        console.error('❌ Error testing today filter:', e);
        failures++;
    }

    // 2. Yesterday filter test (2026-10-18)
    try {
        const resYest = await apiGet('/api/pharmacy/orders?source=ALL&status=ALL&startDate=2026-10-18&endDate=2026-10-18');
        if (!resYest.success || resYest.orders.length !== 0) {
            console.error(`❌ Yesterday filter failed: expected 0 orders, got ${resYest.orders.length}`);
            failures++;
        } else {
            console.log('✅ Yesterday filter passed: exactly 0 orders returned on 2026-10-18');
        }
    } catch (e) {
        console.error('❌ Error testing yesterday filter:', e);
        failures++;
    }

    // 3. Custom Date Range test (2026-10-13 to 2026-10-19)
    try {
        const resCustom = await apiGet('/api/pharmacy/orders?source=ALL&status=ALL&startDate=2026-10-13&endDate=2026-10-19');
        if (!resCustom.success || resCustom.orders.length < 50) {
            console.error(`❌ Custom range failed: expected >50 orders, got ${resCustom.orders.length}`);
            failures++;
        } else {
            const allInRange = resCustom.orders.every(o => {
                const d = (o.order_date || o.created_at || '').slice(0, 10);
                return d >= '2026-10-13' && d <= '2026-10-19';
            });
            if (!allInRange) {
                console.error('❌ Records outside custom range found!');
                failures++;
            } else {
                console.log(`✅ Custom range passed: ${resCustom.orders.length} orders all strictly within [2026-10-13, 2026-10-19]`);
            }
        }
    } catch (e) {
        console.error('❌ Error testing custom range filter:', e);
        failures++;
    }

    // 4. Tab consistency with Date Filter (Today 2026-10-19)
    try {
        // A. WARD_NURSE on today
        const resNurse = await apiGet('/api/pharmacy/orders?source=WARD_NURSE&status=ALL&startDate=2026-10-19&endDate=2026-10-19');
        if (resNurse.orders.length === 0 || !resNurse.orders.every(o => o.order_source === 'WARD_NURSE')) {
            console.error(`❌ WARD_NURSE tab on today failed: expected nurse orders, got ${resNurse.orders.length}`);
            failures++;
        } else {
            console.log(`✅ WARD_NURSE tab passed on today: ${resNurse.orders.length} nurse order(s)`);
        }

        // B. DOCTOR_RX on today
        const resDoctor = await apiGet('/api/pharmacy/orders?source=DOCTOR_RX&status=ALL&startDate=2026-10-19&endDate=2026-10-19');
        if (resDoctor.orders.length === 0 || !resDoctor.orders.every(o => o.order_source === 'DOCTOR_RX')) {
            console.error(`❌ DOCTOR_RX tab on today failed: expected doctor rx, got ${resDoctor.orders.length}`);
            failures++;
        } else {
            console.log(`✅ DOCTOR_RX tab passed on today: ${resDoctor.orders.length} doctor prescription(s)`);
        }

        // C. Pending Dispensing on today (Nurse Approved order)
        const resPendingDisp = await apiGet('/api/pharmacy/orders?source=ALL&status=Pending%20Dispensing&startDate=2026-10-19&endDate=2026-10-19');
        if (resPendingDisp.orders.length === 0 || !resPendingDisp.orders.every(o => o.display_status === 'Pending Dispensing')) {
            console.error(`❌ Pending Dispensing on today failed: expected matching orders, got ${resPendingDisp.orders.length}`);
            failures++;
        } else {
            console.log(`✅ Pending Dispensing tab passed on today: ${resPendingDisp.orders.length} order(s)`);
        }

        // D. Completed (Fully Dispensed) on today
        const resComp = await apiGet('/api/pharmacy/orders?source=ALL&status=Fully%20Dispensed&startDate=2026-10-19&endDate=2026-10-19');
        if (resComp.orders.length === 0 || !resComp.orders.every(o => o.display_status === 'Fully Dispensed')) {
            console.error(`❌ Fully Dispensed on today failed: expected matching orders, got ${resComp.orders.length}`);
            failures++;
        } else {
            console.log(`✅ Fully Dispensed tab passed on today: ${resComp.orders.length} order(s)`);
        }

        // E. Pending Approval on today (should be 0 because the only nurse order today is Approved)
        const resPendingApp = await apiGet('/api/pharmacy/orders?source=WARD_NURSE&status=Pending%20Approval&startDate=2026-10-19&endDate=2026-10-19');
        if (resPendingApp.orders.length !== 0) {
            console.error(`❌ Pending Approval on today failed: expected 0, got ${resPendingApp.orders.length}`);
            failures++;
        } else {
            console.log('✅ Pending Approval tab passed on today: exactly 0 orders');
        }

    } catch (e) {
        console.error('❌ Error testing tab filters:', e);
        failures++;
    }

    // 5. Multi-criteria filtering verification
    try {
        // Search by UHID or order number on today's orders
        const resToday = await apiGet('/api/pharmacy/orders?source=ALL&status=ALL&startDate=2026-10-19&endDate=2026-10-19');
        const firstOrder = resToday.orders[0];
        const resSearch = await apiGet(`/api/pharmacy/orders?source=ALL&status=ALL&startDate=2026-10-19&endDate=2026-10-19&search=${encodeURIComponent(firstOrder.order_number)}`);
        if (resSearch.orders.length !== 1 || resSearch.orders[0].order_number !== firstOrder.order_number) {
            console.error(`❌ Search by order number failed: expected 1 match, got ${resSearch.orders.length}`);
            failures++;
        } else {
            console.log(`✅ Search by order number passed: matched ${firstOrder.order_number}`);
        }
    } catch (e) {
        console.error('❌ Error testing search filter:', e);
        failures++;
    }

    console.log(`\nVerification finished with ${failures} failure(s).`);
    process.exit(failures > 0 ? 1 : 0);
}

runTests();
