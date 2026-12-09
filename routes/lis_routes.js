const express = require('express');
const { requirePermission } = require('../middleware/auth_middleware');
const { getReqLocationId, isAllLocationMode } = require('../middleware/location_helper');

function initLisRoutes(app, getDb) {
    const router = express.Router();
    router.use(requirePermission(getDb, 'Laboratory'));

    router.get('/orders', async (req, res) => {
        try {
            const db = getDb();
            const requestedPage = Number.parseInt(req.query.page, 10);
            const requestedLimit = Number.parseInt(req.query.limit, 10);
            const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
            const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
            const offset = (page - 1) * limit;
            const search = String(req.query.search || '').trim();
            const status = String(req.query.status || '').trim();
            const fromDate = String(req.query.from_date || '').trim();
            const toDate = String(req.query.to_date || '').trim();
            const allLocations = isAllLocationMode(req);
            const where = [allLocations ? '1=1' : 'COALESCE(o.location_id, p.location_id) = ?'];
            const params = allLocations ? [] : [getReqLocationId(req)];

            if (search) {
                where.push('(o.order_number LIKE ? OR o.uhid LIKE ? OR o.opd_number LIKE ? OR o.ipd_number LIKE ? OR p.patient_name LIKE ?)');
                const pattern = `%${search}%`;
                params.push(pattern, pattern, pattern, pattern, pattern);
            }
            if (status && status !== 'All') {
                where.push('o.status = ?');
                params.push(status);
            }
            if (fromDate) {
                where.push('date(o.order_date) >= date(?)');
                params.push(fromDate);
            }
            if (toDate) {
                where.push('date(o.order_date) <= date(?)');
                params.push(toDate);
            }

            const whereSql = where.join(' AND ');
            const joins = `
                FROM doctor_test_orders o
                JOIN patients p ON p.uhid = o.uhid
                JOIN doctor_test_order_items i ON i.order_id = o.id AND i.billing_status = 'Billed'
                WHERE ${whereSql}
            `;
            const count = await db.get(`SELECT COUNT(DISTINCT o.id) AS total ${joins}`, params);
            const orders = await db.all(`
                SELECT o.id, o.order_number, o.encounter_type, o.opd_number, o.ipd_number, o.uhid,
                       o.patient_name, o.department_name, o.doctor_name, o.order_date, o.status,
                       COUNT(i.id) AS billed_tests,
                       GROUP_CONCAT(DISTINCT i.test_name) AS test_names,
                       GROUP_CONCAT(DISTINCT i.bill_number) AS bill_numbers
                ${joins}
                GROUP BY o.id
                ORDER BY o.order_date DESC, o.id DESC
                LIMIT ? OFFSET ?
            `, [...params, limit, offset]);

            res.json({
                success: true,
                orders,
                page,
                limit,
                total: count?.total || 0,
                totalPages: Math.ceil((count?.total || 0) / limit)
            });
        } catch (error) {
            console.error('LIS order list error:', error);
            res.status(500).json({ success: false, message: 'Unable to load laboratory orders.' });
        }
    });

    app.use('/api/lis', router);
}

module.exports = { initLisRoutes };