/**
 * MGU HOSPITAL HIMS - PHARMACY MANAGEMENT SYSTEM API ROUTES
 * Full-stack Express router with complete transaction safety, FEFO batching,
 * inventory ledger, supplier ledger, billing, OPD/IPD integration, and reports.
 */

const express = require('express');
const { requirePermission } = require('../middleware/auth_middleware');
const { getReqLocationId, isAllLocationMode, resolveWriteLocationId, sqlLocWhere, buildReportLocationFilter, isSameLocationRecord } = require('../middleware/location_helper');

function initPharmacyRoutes(app, getDb) {
    const router = express.Router();

    // Module-level and action-level permission enforcement
    router.use(requirePermission(getDb, 'Pharmacy'));
    router.use((req, res, next) => {
        if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
            return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission in Pharmacy." });
        }
        if (['PUT', 'PATCH'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
            return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission in Pharmacy." });
        }
        next();
    });

    // Helper to get active db
    const db = () => {
        const d = getDb();
        if (!d) throw new Error("Database not initialized");
        return d;
    };

    // Helper: Audit Logger
    async function logAudit(username, action, entityType, entityId, refNo, details) {
        try {
            await db().run(`
                INSERT INTO pharmacy_audit_logs (user_id, username, action, entity_type, entity_id, reference_no, details)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [username || 'PHARMACIST', username || 'PHARMACIST', action, entityType, String(entityId || ''), refNo || '', typeof details === 'object' ? JSON.stringify(details) : String(details || '')]);
        } catch (e) {
            console.error("Audit log error:", e.message);
        }
    }

    // Concurrency Transaction Mutex: ensures SQLite transactions never collide on shared connection
    let txLock = Promise.resolve();

    async function withTransaction(fn) {
        const prevLock = txLock;
        let release;
        txLock = new Promise(resolve => { release = resolve; });
        await prevLock;
        try {
            await db().run('BEGIN TRANSACTION');
            const result = await fn();
            await db().run('COMMIT');
            return result;
        } catch (err) {
            try { await db().run('ROLLBACK'); } catch (rbErr) {}
            throw err;
        } finally {
            release();
        }
    }

    // Helper: Concurrency-Safe Sequence & Number Generators
    async function generateReceiptNumber(type = 'PATIENT_SALE') {
        const d = db();
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const dateStr = `${yyyy}${mm}${dd}`;

        let prefix = 'MGU-PH-RCP-';
        if (type === 'SUPPLIER_PAYMENT') {
            prefix = 'MGU-PH-PAY-';
        } else if (type === 'REFUND') {
            prefix = 'MGU-PH-REF-';
        } else if (type === 'PATIENT_DUES') {
            prefix = 'MGU-PH-RCP-';
        }

        const seqKey = `RCP_${type}_${dateStr}`;
        let attempts = 0;
        while (attempts < 50) {
            attempts++;
            let seqVal = 1;
            try {
                const res = await d.get(`
                    INSERT INTO pharmacy_sequences (sequence_key, current_value)
                    VALUES (?, 1)
                    ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
                    RETURNING current_value
                `, [seqKey]);
                if (res && res.current_value) {
                    seqVal = res.current_value;
                }
            } catch (seqErr) {
                const row = await d.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
                seqVal = row ? row.current_value + 1 : 1;
                await d.run(`
                    INSERT INTO pharmacy_sequences (sequence_key, current_value)
                    VALUES (?, ?)
                    ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
                `, [seqKey, seqVal, seqVal]);
            }

            const candidate = `${prefix}${dateStr}-${String(seqVal).padStart(6, '0')}`;
            const existing = await d.get('SELECT id FROM pharmacy_payments WHERE receipt_number = ?', [candidate]);
            if (!existing) {
                return candidate;
            }
        }

        const entropy = String(Date.now()).slice(-6);
        return `${prefix}${dateStr}-${entropy}`;
    }

    // Helper: Number Generator with Atomic Settings Upsert
    async function getNextNumber(prefixKey, nextNumKey, defaultPrefix) {
        const d = db();
        let prefix = defaultPrefix;
        let nextNum = 1001;
        try {
            const pRes = await d.get('SELECT value FROM pharmacy_settings WHERE key = ?', [prefixKey]);
            if (pRes && pRes.value) prefix = pRes.value;

            const nRes = await d.get('SELECT value FROM pharmacy_settings WHERE key = ?', [nextNumKey]);
            if (nRes && nRes.value) {
                nextNum = parseInt(nRes.value, 10);
            }

            await d.run(`
                INSERT INTO pharmacy_settings (key, value)
                VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE SET value = ?
            `, [nextNumKey, String(nextNum + 1), String(nextNum + 1)]);
        } catch (e) {
            nextNum = Date.now() % 100000;
        }
        return `${prefix}${nextNum}`;
    }

    async function getNextInvoiceNumber() {
        const d = db();
        let attempts = 0;
        while (attempts < 20) {
            attempts++;
            const invNo = await getNextNumber('invoice_prefix', 'invoice_next_number', 'PH-INV-');
            const exists = await d.get('SELECT id FROM pharmacy_sales WHERE invoice_number = ?', [invNo]);
            if (!exists) return invNo;
        }
        return `PH-INV-${Date.now() % 1000000}`;
    }

    // Helper: Format Date
    function getTodayStr() {
        return new Date().toISOString().split('T')[0];
    }

    // =========================================================================
    // 1. DASHBOARD & ANALYTICS APIS
    // =========================================================================

    router.get('/dashboard/stats', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const { filter, startDate, endDate } = req.query;

            let dateCondition = "date(sale_date) = date('now', 'localtime')";
            let purchaseDateCond = "date(purchase_date) = date('now', 'localtime')";
            let payDateCond = "date(payment_date) = date('now', 'localtime')";
            let returnDateCond = "date(return_date) = date('now', 'localtime')";

            const isValidDateStr = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.trim())) ? s.trim() : null;
            const validStart = isValidDateStr(startDate);
            const validEnd = isValidDateStr(endDate);

            if (validStart && validEnd) {
                dateCondition = `date(sale_date) BETWEEN '${validStart}' AND '${validEnd}'`;
                purchaseDateCond = `date(purchase_date) BETWEEN '${validStart}' AND '${validEnd}'`;
                payDateCond = `date(payment_date) BETWEEN '${validStart}' AND '${validEnd}'`;
                returnDateCond = `date(return_date) BETWEEN '${validStart}' AND '${validEnd}'`;
            } else if (validStart) {
                dateCondition = `date(sale_date) >= '${validStart}'`;
                purchaseDateCond = `date(purchase_date) >= '${validStart}'`;
                payDateCond = `date(payment_date) >= '${validStart}'`;
                returnDateCond = `date(return_date) >= '${validStart}'`;
            } else if (validEnd) {
                dateCondition = `date(sale_date) <= '${validEnd}'`;
                purchaseDateCond = `date(purchase_date) <= '${validEnd}'`;
                payDateCond = `date(payment_date) <= '${validEnd}'`;
                returnDateCond = `date(return_date) <= '${validEnd}'`;
            } else if (filter === 'yesterday') {
                dateCondition = "date(sale_date) = date('now', 'localtime', '-1 day')";
                purchaseDateCond = "date(purchase_date) = date('now', 'localtime', '-1 day')";
                payDateCond = "date(payment_date) = date('now', 'localtime', '-1 day')";
                returnDateCond = "date(return_date) = date('now', 'localtime', '-1 day')";
            } else if (filter === '7days') {
                dateCondition = "date(sale_date) >= date('now', 'localtime', '-6 days')";
                purchaseDateCond = "date(purchase_date) >= date('now', 'localtime', '-6 days')";
                payDateCond = "date(payment_date) >= date('now', 'localtime', '-6 days')";
                returnDateCond = "date(return_date) >= date('now', 'localtime', '-6 days')";
            } else if (filter === '30days') {
                dateCondition = "date(sale_date) >= date('now', 'localtime', '-29 days')";
                purchaseDateCond = "date(purchase_date) >= date('now', 'localtime', '-29 days')";
                payDateCond = "date(payment_date) >= date('now', 'localtime', '-29 days')";
                returnDateCond = "date(return_date) >= date('now', 'localtime', '-29 days')";
            } else if (filter === 'this_month') {
                dateCondition = "strftime('%Y-%m', sale_date) = strftime('%Y-%m', 'now', 'localtime')";
                purchaseDateCond = "strftime('%Y-%m', purchase_date) = strftime('%Y-%m', 'now', 'localtime')";
                payDateCond = "strftime('%Y-%m', payment_date) = strftime('%Y-%m', 'now', 'localtime')";
                returnDateCond = "strftime('%Y-%m', return_date) = strftime('%Y-%m', 'now', 'localtime')";
            } else if (filter === 'last_month') {
                dateCondition = "strftime('%Y-%m', sale_date) = strftime('%Y-%m', 'now', 'localtime', '-1 month')";
                purchaseDateCond = "strftime('%Y-%m', purchase_date) = strftime('%Y-%m', 'now', 'localtime', '-1 month')";
                payDateCond = "strftime('%Y-%m', payment_date) = strftime('%Y-%m', 'now', 'localtime', '-1 month')";
                returnDateCond = "strftime('%Y-%m', return_date) = strftime('%Y-%m', 'now', 'localtime', '-1 month')";
            }

            // 1. Total Medicines
            const totalMedsRes = await d.get("SELECT COUNT(*) as count FROM pharmacy_medicines WHERE status = 'Active'");
            const totalMedicines = totalMedsRes ? totalMedsRes.count : 0;

            // 2. Total Stock Value
            const stockValRes = await d.get(`
                SELECT SUM(current_stock * purchase_rate_per_unit) as val 
                FROM pharmacy_batches 
                WHERE current_stock > 0 AND status = 'Active'
            `);
            const totalStockValue = stockValRes && stockValRes.val ? Math.round(stockValRes.val * 100) / 100 : 0;

            // 3. Purchases in period
            const purchRes = await d.get(`
                SELECT SUM(net_amount) as total 
                FROM pharmacy_purchases 
                WHERE status = 'Posted' AND ${purchaseDateCond}
            `);
            const periodPurchases = purchRes && purchRes.total ? Math.round(purchRes.total * 100) / 100 : 0;

            const locPlain = sqlLocWhere(req);
            // 4. Sales in period
            const salesRes = await d.get(`
                SELECT SUM(net_amount) as total 
                FROM pharmacy_sales 
                WHERE status = 'Completed' ${locPlain.clause} AND ${dateCondition}
            `, locPlain.params);
            const periodSales = salesRes && salesRes.total ? Math.round(salesRes.total * 100) / 100 : 0;

            // 5. Collections in period
            const payRes = await d.get(`
                SELECT SUM(amount) as total 
                FROM pharmacy_payments 
                WHERE party_type = 'PATIENT' ${locPlain.clause} AND ${payDateCond}
            `, locPlain.params);
            const periodCollections = payRes && payRes.total ? Math.round(payRes.total * 100) / 100 : 0;

            // 6. Returns in period
            const retRes = await d.get(`
                SELECT SUM(refund_amount) as total 
                FROM pharmacy_sales_returns 
                WHERE 1=1 ${locPlain.clause} AND ${returnDateCond}
            `, locPlain.params);
            const periodReturns = retRes && retRes.total ? Math.round(retRes.total * 100) / 100 : 0;

            // 7. Low Stock Medicines (Total current stock across batches <= min_stock)
            const lowStockRes = await d.get(`
                SELECT COUNT(*) as count FROM (
                    SELECT m.id, m.min_stock, COALESCE(SUM(b.current_stock), 0) as tot_stock
                    FROM pharmacy_medicines m
                    LEFT JOIN pharmacy_batches b ON m.id = b.medicine_id AND b.status = 'Active'
                    WHERE m.status = 'Active'
                    GROUP BY m.id
                    HAVING tot_stock <= m.min_stock
                )
            `);
            const lowStockCount = lowStockRes ? lowStockRes.count : 0;

            // 8. Expiring Medicines (next 90 days)
            const expiringRes = await d.get(`
                SELECT COUNT(DISTINCT medicine_id) as count 
                FROM pharmacy_batches 
                WHERE current_stock > 0 
                  AND status = 'Active'
                  AND date(expiry_date) >= date('now', 'localtime') 
                  AND date(expiry_date) <= date('now', 'localtime', '+90 days')
            `);
            const expiringCount = expiringRes ? expiringRes.count : 0;

            // 9. Expired Medicines
            const expiredRes = await d.get(`
                SELECT COUNT(DISTINCT medicine_id) as count 
                FROM pharmacy_batches 
                WHERE current_stock > 0 
                  AND date(expiry_date) < date('now', 'localtime')
            `);
            const expiredCount = expiredRes ? expiredRes.count : 0;

            // 10. Pending Supplier Payments
            const supDueRes = await d.get("SELECT SUM(current_balance) as due FROM pharmacy_suppliers WHERE current_balance > 0");
            const pendingSupplierPayments = supDueRes && supDueRes.due ? Math.round(supDueRes.due * 100) / 100 : 0;

            // 11. Patient Outstanding
            const patDueRes = await d.get(`SELECT SUM(balance_amount) as due FROM pharmacy_sales WHERE balance_amount > 0 AND status = 'Completed' ${locPlain.clause}`, locPlain.params);
            const patientOutstanding = patDueRes && patDueRes.due ? Math.round(patDueRes.due * 100) / 100 : 0;

            // 12. OPD Issues
            const opdRes = await d.get(`
                SELECT COUNT(*) as count 
                FROM pharmacy_sales 
                WHERE patient_type = 'OPD' AND status = 'Completed' ${locPlain.clause} AND ${dateCondition}
            `, locPlain.params);
            const opdIssues = opdRes ? opdRes.count : 0;

            // 13. IPD Issues
            const ipdRes = await d.get(`
                SELECT COUNT(*) as count 
                FROM pharmacy_sales 
                WHERE patient_type = 'IPD' AND status = 'Completed' ${locPlain.clause} AND ${dateCondition}
            `, locPlain.params);
            const ipdIssues = ipdRes ? ipdRes.count : 0;

            res.json({
                success: true,
                stats: {
                    totalMedicines,
                    totalStockValue,
                    periodPurchases,
                    periodSales,
                    periodCollections,
                    periodReturns,
                    lowStockCount,
                    expiringCount,
                    expiredCount,
                    pendingSupplierPayments,
                    patientOutstanding,
                    opdIssues,
                    ipdIssues
                }
            });
        } catch (e) {
            console.error("Dashboard stats error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/dashboard/charts', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const { filter, startDate, endDate } = req.query;

            let dailyWhere = "date(sale_date) >= date('now', 'localtime', '-6 days')";
            let monthlySalesWhere = "date(sale_date) >= date('now', 'localtime', '-6 months')";
            let monthlyPurchWhere = "date(purchase_date) >= date('now', 'localtime', '-6 months')";

            const isValidDateStr = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.trim())) ? s.trim() : null;
            const validStart = isValidDateStr(startDate);
            const validEnd = isValidDateStr(endDate);

            if (validStart && validEnd) {
                dailyWhere = `date(sale_date) BETWEEN '${validStart}' AND '${validEnd}'`;
                const startMonth = validStart.substring(0, 7);
                const endMonth = validEnd.substring(0, 7);
                monthlySalesWhere = `strftime('%Y-%m', sale_date) BETWEEN '${startMonth}' AND '${endMonth}'`;
                monthlyPurchWhere = `strftime('%Y-%m', purchase_date) BETWEEN '${startMonth}' AND '${endMonth}'`;
            } else if (validStart) {
                dailyWhere = `date(sale_date) >= '${validStart}'`;
                const startMonth = validStart.substring(0, 7);
                monthlySalesWhere = `strftime('%Y-%m', sale_date) >= '${startMonth}'`;
                monthlyPurchWhere = `strftime('%Y-%m', purchase_date) >= '${startMonth}'`;
            } else if (validEnd) {
                dailyWhere = `date(sale_date) <= '${validEnd}'`;
                const endMonth = validEnd.substring(0, 7);
                monthlySalesWhere = `strftime('%Y-%m', sale_date) <= '${endMonth}'`;
                monthlyPurchWhere = `strftime('%Y-%m', purchase_date) <= '${endMonth}'`;
            } else if (filter === 'today') {
                dailyWhere = "date(sale_date) = date('now', 'localtime')";
            } else if (filter === 'yesterday') {
                dailyWhere = "date(sale_date) = date('now', 'localtime', '-1 day')";
            } else if (filter === '7days') {
                dailyWhere = "date(sale_date) >= date('now', 'localtime', '-6 days')";
            } else if (filter === '30days') {
                dailyWhere = "date(sale_date) >= date('now', 'localtime', '-29 days')";
            } else if (filter === 'this_month') {
                dailyWhere = "strftime('%Y-%m', sale_date) = strftime('%Y-%m', 'now', 'localtime')";
            } else if (filter === 'last_month') {
                dailyWhere = "strftime('%Y-%m', sale_date) = strftime('%Y-%m', 'now', 'localtime', '-1 month')";
            }

            const locPlain = sqlLocWhere(req);
            const locS = sqlLocWhere(req, 's');
            // 1. Daily Pharmacy Sales
            const dailySales = await d.all(`
                SELECT date(sale_date) as date, COALESCE(SUM(net_amount), 0) as amount
                FROM pharmacy_sales
                WHERE status = 'Completed' ${locPlain.clause} AND ${dailyWhere}
                GROUP BY date(sale_date)
                ORDER BY date(sale_date) ASC
            `, locPlain.params);

            // 2. Monthly Pharmacy Sales
            const monthlySales = await d.all(`
                SELECT strftime('%Y-%m', sale_date) as month, COALESCE(SUM(net_amount), 0) as amount
                FROM pharmacy_sales
                WHERE status = 'Completed' ${locPlain.clause} AND ${monthlySalesWhere}
                GROUP BY strftime('%Y-%m', sale_date)
                ORDER BY month ASC
            `, locPlain.params);

            // 3. Purchase vs Sales
            const monthlyPurchases = await d.all(`
                SELECT strftime('%Y-%m', purchase_date) as month, COALESCE(SUM(net_amount), 0) as amount
                FROM pharmacy_purchases
                WHERE status = 'Posted' AND ${monthlyPurchWhere}
                GROUP BY strftime('%Y-%m', purchase_date)
                ORDER BY month ASC
            `);

            // 4. Medicine Category-wise Stock
            const categoryStock = await d.all(`
                SELECT m.category_name, SUM(b.current_stock) as total_units, SUM(b.current_stock * b.purchase_rate_per_unit) as valuation
                FROM pharmacy_medicines m
                JOIN pharmacy_batches b ON m.id = b.medicine_id
                WHERE b.current_stock > 0 AND m.status = 'Active'
                GROUP BY m.category_name
                ORDER BY valuation DESC
            `);

            // 5. Fast-moving Medicines (Top 5 by quantity sold)
            const fastMoving = await d.all(`
                SELECT i.medicine_name, SUM(i.quantity) as total_qty, SUM(i.line_total) as total_revenue
                FROM pharmacy_sale_items i
                JOIN pharmacy_sales s ON i.sale_id = s.id
                WHERE s.status = 'Completed' ${locS.clause}
                GROUP BY i.medicine_id
                ORDER BY total_qty DESC
                LIMIT 5
            `, locS.params);

            // 6. Slow-moving Medicines (With stock but lowest sales)
            const slowMoving = await d.all(`
                SELECT m.name, SUM(b.current_stock) as available_stock, COALESCE(sold.qty, 0) as sold_qty
                FROM pharmacy_medicines m
                JOIN pharmacy_batches b ON m.id = b.medicine_id
                LEFT JOIN (
                    SELECT medicine_id, SUM(quantity) as qty 
                    FROM pharmacy_sale_items 
                    GROUP BY medicine_id
                ) sold ON m.id = sold.medicine_id
                WHERE b.current_stock > 0
                GROUP BY m.id
                ORDER BY sold_qty ASC, available_stock DESC
                LIMIT 5
            `);

            // 7. Expiry Risk Analysis
            const expiryRisk = await d.all(`
                SELECT 
                    CASE 
                        WHEN date(expiry_date) < date('now', 'localtime') THEN 'Expired'
                        WHEN date(expiry_date) <= date('now', 'localtime', '+30 days') THEN '< 30 Days'
                        WHEN date(expiry_date) <= date('now', 'localtime', '+60 days') THEN '30-60 Days'
                        WHEN date(expiry_date) <= date('now', 'localtime', '+90 days') THEN '60-90 Days'
                        ELSE '> 90 Days'
                    END as risk_bucket,
                    COUNT(DISTINCT medicine_id) as medicine_count,
                    SUM(current_stock) as units,
                    SUM(current_stock * purchase_rate_per_unit) as stock_value
                FROM pharmacy_batches
                WHERE current_stock > 0
                GROUP BY risk_bucket
            `);

            // 8. Payment Mode Distribution
            const paymentModes = await d.all(`
                SELECT payment_mode, COUNT(*) as count, SUM(amount) as total_amount
                FROM pharmacy_payments
                WHERE party_type = 'PATIENT' ${locPlain.clause}
                GROUP BY payment_mode
            `, locPlain.params);

            // 9. Department-wise Medicine Consumption
            const deptConsumption = await d.all(`
                SELECT COALESCE(department_name, 'Direct / Counter') as dept, COUNT(*) as invoices, SUM(net_amount) as total_amount
                FROM pharmacy_sales
                WHERE status = 'Completed' ${locPlain.clause}
                GROUP BY dept
                ORDER BY total_amount DESC
                LIMIT 6
            `, locPlain.params);

            // 10. OPD versus IPD Issues
            const opdIpdComparison = await d.all(`
                SELECT patient_type, COUNT(*) as count, SUM(net_amount) as total_amount
                FROM pharmacy_sales
                WHERE status = 'Completed' ${locPlain.clause}
                GROUP BY patient_type
            `, locPlain.params);

            res.json({
                success: true,
                charts: {
                    dailySales,
                    monthlySales,
                    monthlyPurchases,
                    categoryStock,
                    fastMoving,
                    slowMoving,
                    expiryRisk,
                    paymentModes,
                    deptConsumption,
                    opdIpdComparison
                }
            });
        } catch (e) {
            console.error("Dashboard charts error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 2. MEDICINE MASTER APIS
    // =========================================================================

    router.get('/medicines', async (req, res) => {
        try {
            const d = db();
            const { search, category, manufacturer, status, stockFilter, page = 1, limit = 50 } = req.query;

            let query = `
                SELECT m.*, 
                       COALESCE(SUM(b.current_stock), 0) as total_stock,
                       COUNT(b.id) as batch_count,
                       MIN(CASE WHEN b.current_stock > 0 AND date(b.expiry_date) >= date('now', 'localtime') THEN b.expiry_date END) as nearest_expiry,
                       MIN(CASE WHEN b.current_stock > 0 THEN b.sale_rate_per_unit END) as active_sale_rate,
                       MIN(CASE WHEN b.current_stock > 0 THEN b.mrp_per_unit END) as active_mrp
                FROM pharmacy_medicines m
                LEFT JOIN pharmacy_batches b ON m.id = b.medicine_id AND b.status = 'Active'
                WHERE 1=1
            `;
            const params = [];

            if (search) {
                query += ` AND (m.name LIKE ? OR m.medicine_code LIKE ? OR m.barcode LIKE ? OR m.generic_name LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
            }
            if (category) {
                query += ` AND m.category_name = ?`;
                params.push(category);
            }
            if (manufacturer) {
                query += ` AND m.manufacturer_name = ?`;
                params.push(manufacturer);
            }
            if (status) {
                query += ` AND m.status = ?`;
                params.push(status);
            }

            query += ` GROUP BY m.id`;

            if (stockFilter === 'in_stock') {
                query += ` HAVING total_stock > 0`;
            } else if (stockFilter === 'out_stock') {
                query += ` HAVING total_stock = 0`;
            } else if (stockFilter === 'low_stock') {
                query += ` HAVING total_stock <= m.min_stock`;
            }

            query += ` ORDER BY m.name ASC`;

            const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
            query += ` LIMIT ${parseInt(limit, 10)} OFFSET ${offset}`;

            const rows = await d.all(query, params);

            // Total count for pagination
            const countRow = await d.get('SELECT COUNT(*) as count FROM pharmacy_medicines');
            const total = countRow ? countRow.count : rows.length;

            res.json({
                success: true,
                medicines: rows,
                pagination: {
                    total,
                    page: parseInt(page, 10),
                    limit: parseInt(limit, 10),
                    pages: Math.ceil(total / parseInt(limit, 10))
                }
            });
        } catch (e) {
            console.error("Fetch medicines error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Autocomplete Medicine Search with Authoritative Pharmacy Stock Availability
    router.get('/medicines/search', async (req, res) => {
        try {
            const d = db();
            const q = (req.query.q || '').trim();
            const limit = Math.min(parseInt(req.query.limit, 10) || 25, 50);

            let query = `
                SELECT 
                    m.id as medicine_id,
                    m.medicine_code,
                    m.name,
                    m.generic_name,
                    m.category_name,
                    m.manufacturer_name as brand_name,
                    m.strength,
                    m.dosage_form,
                    COALESCE(m.issue_unit, 'Tablet') as stock_unit,
                    COALESCE(SUM(
                        CASE 
                            WHEN b.status = 'Active' 
                                 AND date(b.expiry_date) >= date('now', 'localtime') 
                            THEN MAX(0, b.current_stock - COALESCE(b.reserved_stock, 0))
                            ELSE 0 
                        END
                    ), 0) as available_stock,
                    COUNT(CASE 
                        WHEN b.status = 'Active' 
                             AND date(b.expiry_date) >= date('now', 'localtime') 
                             AND b.current_stock > 0 
                        THEN b.id 
                    END) as active_batch_count,
                    MIN(CASE 
                        WHEN b.status = 'Active' 
                             AND date(b.expiry_date) >= date('now', 'localtime') 
                             AND b.current_stock > 0 
                        THEN b.expiry_date 
                    END) as nearest_expiry
                FROM pharmacy_medicines m
                LEFT JOIN pharmacy_batches b ON m.id = b.medicine_id
                WHERE m.status = 'Active'
            `;
            const params = [];

            if (q) {
                const pattern = `%${q.toLowerCase()}%`;
                const prefix = `${q.toLowerCase()}%`;
                query += `
                    AND (
                        LOWER(m.name) LIKE ? 
                        OR LOWER(m.generic_name) LIKE ? 
                        OR LOWER(m.medicine_code) LIKE ? 
                        OR LOWER(m.manufacturer_name) LIKE ? 
                        OR LOWER(m.strength) LIKE ? 
                        OR LOWER(m.dosage_form) LIKE ?
                    )
                    GROUP BY m.id
                    ORDER BY 
                        CASE 
                            WHEN LOWER(m.name) LIKE ? THEN 1
                            WHEN LOWER(m.name) LIKE ? THEN 2
                            WHEN LOWER(m.generic_name) LIKE ? THEN 3
                            ELSE 4
                        END,
                        m.name ASC
                    LIMIT ?
                `;
                params.push(pattern, pattern, pattern, pattern, pattern, pattern, prefix, pattern, prefix, limit);
            } else {
                query += `
                    GROUP BY m.id
                    ORDER BY m.name ASC
                    LIMIT ?
                `;
                params.push(limit);
            }

            const rows = await d.all(query, params);

            const items = rows.map(r => ({
                medicineId: r.medicine_id,
                medicine_id: r.medicine_id,
                medicineCode: r.medicine_code,
                medicine_code: r.medicine_code,
                name: r.name,
                brandName: r.brand_name || '',
                brand_name: r.brand_name || '',
                genericName: r.generic_name || '',
                generic_name: r.generic_name || '',
                strength: r.strength || '',
                dosageForm: r.dosage_form || 'Tablet',
                dosage_form: r.dosage_form || 'Tablet',
                availableStock: r.available_stock,
                available_stock: r.available_stock,
                stockUnit: r.stock_unit,
                stock_unit: r.stock_unit,
                status: r.available_stock > 0 ? 'Available' : 'Out of Stock',
                activeBatchCount: r.active_batch_count,
                nearestExpiry: r.nearest_expiry || null
            }));

            res.json({
                success: true,
                items,
                total: items.length
            });
        } catch (e) {
            console.error("Medicine search error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/medicines/:id', async (req, res, next) => {
        if (req.params.id === 'search' || req.params.id === 'search-for-billing') return next();
        try {
            const d = db();
            const med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [req.params.id]);
            if (!med) return res.status(404).json({ success: false, message: 'Medicine not found' });

            const batches = await d.all(`
                SELECT * FROM pharmacy_batches 
                WHERE medicine_id = ? 
                ORDER BY date(expiry_date) ASC
            `, [med.id]);

            res.json({ success: true, medicine: med, batches });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/medicines', async (req, res) => {
        try {
            const d = db();
            const body = req.body;

            if (!body.name) return res.status(400).json({ success: false, message: 'Medicine Name is required' });

            // Generate unique code if not provided
            let code = body.medicine_code;
            if (!code) {
                const countRes = await d.get('SELECT MAX(id) as max_id FROM pharmacy_medicines');
                const nextId = (countRes && countRes.max_id ? countRes.max_id : 0) + 1;
                code = 'MED' + String(nextId).padStart(4, '0');
            }

            // Check duplicate code
            const dupCode = await d.get('SELECT id FROM pharmacy_medicines WHERE medicine_code = ?', [code]);
            if (dupCode) return res.status(400).json({ success: false, message: `Medicine code ${code} already exists.` });

            // Check duplicate barcode
            if (body.barcode) {
                const dupBar = await d.get('SELECT id FROM pharmacy_medicines WHERE barcode = ?', [body.barcode]);
                if (dupBar) return res.status(400).json({ success: false, message: `Barcode ${body.barcode} already exists.` });
            }

            const result = await d.run(`
                INSERT INTO pharmacy_medicines 
                (medicine_code, barcode, name, generic_id, generic_name, composition, category_id, category_name,
                 manufacturer_id, manufacturer_name, strength, dosage_form, pack_size, purchase_unit, issue_unit,
                 conversion_factor, hsn_code, gst_rate, min_stock, max_stock, reorder_level, rack_number,
                 storage_instructions, prescription_required, status, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                code, body.barcode || null, body.name, body.generic_id || null, body.generic_name || null,
                body.composition || null, body.category_id || null, body.category_name || null,
                body.manufacturer_id || null, body.manufacturer_name || null, body.strength || null,
                body.dosage_form || 'Tablet', parseInt(body.pack_size, 10) || 10, body.purchase_unit || 'Strip',
                body.issue_unit || 'Tablet', parseInt(body.conversion_factor, 10) || 10, body.hsn_code || '3004',
                parseFloat(body.gst_rate) || 12.0, parseInt(body.min_stock, 10) || 50, parseInt(body.max_stock, 10) || 1000,
                parseInt(body.reorder_level, 10) || 100, body.rack_number || null, body.storage_instructions || null,
                body.prescription_required ? 1 : 0, body.status || 'Active', body.username || 'PHARMACIST'
            ]);

            await logAudit(body.username, 'CREATE_MEDICINE', 'MEDICINE', result.lastID, code, `Created medicine ${body.name}`);

            res.json({ success: true, message: 'Medicine added successfully', id: result.lastID, medicine_code: code });
        } catch (e) {
            console.error("Add medicine error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/medicines/:id', async (req, res) => {
        try {
            const d = db();
            const id = req.params.id;
            const body = req.body;

            const existing = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [id]);
            if (!existing) return res.status(404).json({ success: false, message: 'Medicine not found' });

            // Check duplicate barcode if updated
            if (body.barcode && body.barcode !== existing.barcode) {
                const dupBar = await d.get('SELECT id FROM pharmacy_medicines WHERE barcode = ? AND id != ?', [body.barcode, id]);
                if (dupBar) return res.status(400).json({ success: false, message: `Barcode ${body.barcode} already in use.` });
            }

            await d.run(`
                UPDATE pharmacy_medicines SET
                    barcode = ?, name = ?, generic_name = ?, composition = ?, category_name = ?,
                    manufacturer_name = ?, strength = ?, dosage_form = ?, pack_size = ?, purchase_unit = ?,
                    issue_unit = ?, conversion_factor = ?, hsn_code = ?, gst_rate = ?, min_stock = ?,
                    max_stock = ?, reorder_level = ?, rack_number = ?, storage_instructions = ?,
                    prescription_required = ?, status = ?, updated_at = datetime('now')
                WHERE id = ?
            `, [
                body.barcode || existing.barcode, body.name || existing.name, body.generic_name || existing.generic_name,
                body.composition || existing.composition, body.category_name || existing.category_name,
                body.manufacturer_name || existing.manufacturer_name, body.strength || existing.strength,
                body.dosage_form || existing.dosage_form, parseInt(body.pack_size, 10) || existing.pack_size,
                body.purchase_unit || existing.purchase_unit, body.issue_unit || existing.issue_unit,
                parseInt(body.conversion_factor, 10) || existing.conversion_factor, body.hsn_code || existing.hsn_code,
                parseFloat(body.gst_rate) || existing.gst_rate, parseInt(body.min_stock, 10) || existing.min_stock,
                parseInt(body.max_stock, 10) || existing.max_stock, parseInt(body.reorder_level, 10) || existing.reorder_level,
                body.rack_number || existing.rack_number, body.storage_instructions || existing.storage_instructions,
                body.prescription_required !== undefined ? (body.prescription_required ? 1 : 0) : existing.prescription_required,
                body.status || existing.status, id
            ]);

            await logAudit(body.username, 'UPDATE_MEDICINE', 'MEDICINE', id, existing.medicine_code, `Updated medicine ${body.name || existing.name}`);

            res.json({ success: true, message: 'Medicine updated successfully' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Masters list endpoints
    router.get('/categories', async (req, res) => {
        try {
            const list = await db().all('SELECT * FROM pharmacy_categories ORDER BY name ASC');
            res.json({ success: true, categories: list });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });
    router.post('/categories', async (req, res) => {
        try {
            const { name, description } = req.body;
            if (!name) return res.status(400).json({ success: false, message: 'Name is required' });
            await db().run('INSERT OR IGNORE INTO pharmacy_categories (name, description) VALUES (?, ?)', [name, description]);
            res.json({ success: true, message: 'Category added' });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    router.get('/manufacturers', async (req, res) => {
        try {
            const list = await db().all('SELECT * FROM pharmacy_manufacturers ORDER BY name ASC');
            res.json({ success: true, manufacturers: list });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });
    router.post('/manufacturers', async (req, res) => {
        try {
            const { name, contact_person, phone, email, address } = req.body;
            if (!name) return res.status(400).json({ success: false, message: 'Name is required' });
            await db().run('INSERT OR IGNORE INTO pharmacy_manufacturers (name, contact_person, phone, email, address) VALUES (?, ?, ?, ?, ?)', [name, contact_person, phone, email, address]);
            res.json({ success: true, message: 'Manufacturer added' });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    router.get('/units', async (req, res) => {
        try {
            const list = await db().all('SELECT * FROM pharmacy_units ORDER BY name ASC');
            res.json({ success: true, units: list });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    router.get('/generics', async (req, res) => {
        try {
            const list = await db().all('SELECT * FROM pharmacy_generics ORDER BY generic_name ASC');
            res.json({ success: true, generics: list });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });
    router.post('/generics', async (req, res) => {
        try {
            const { generic_name, therapeutic_class, side_effects, precautions } = req.body;
            if (!generic_name) return res.status(400).json({ success: false, message: 'Generic Name is required' });
            await db().run('INSERT OR IGNORE INTO pharmacy_generics (generic_name, therapeutic_class, side_effects, precautions) VALUES (?, ?, ?, ?)', [generic_name, therapeutic_class, side_effects, precautions]);
            res.json({ success: true, message: 'Generic salt added' });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    // =========================================================================
    // 3. SUPPLIER MANAGEMENT APIS
    // =========================================================================

    router.get('/suppliers', async (req, res) => {
        try {
            const d = db();
            const { search } = req.query;
            let query = `
                SELECT s.*,
                       COALESCE(purch.tot_purchases, 0) as total_purchases,
                       COALESCE(paid.tot_paid, 0) as total_paid
                FROM pharmacy_suppliers s
                LEFT JOIN (
                    SELECT supplier_id, SUM(net_amount) as tot_purchases 
                    FROM pharmacy_purchases WHERE status = 'Posted' GROUP BY supplier_id
                ) purch ON s.id = purch.supplier_id
                LEFT JOIN (
                    SELECT party_id, SUM(amount) as tot_paid 
                    FROM pharmacy_payments WHERE party_type = 'SUPPLIER' GROUP BY party_id
                ) paid ON s.id = CAST(paid.party_id AS INTEGER)
                WHERE 1=1
            `;
            const params = [];
            if (search) {
                query += ` AND (s.name LIKE ? OR s.supplier_code LIKE ? OR s.contact_person LIKE ? OR s.mobile LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
            }
            query += ` ORDER BY s.name ASC`;
            const rows = await d.all(query, params);
            res.json({ success: true, suppliers: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/suppliers/:id', async (req, res) => {
        try {
            const d = db();
            const sup = await d.get('SELECT * FROM pharmacy_suppliers WHERE id = ?', [req.params.id]);
            if (!sup) return res.status(404).json({ success: false, message: 'Supplier not found' });
            res.json({ success: true, supplier: sup });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    router.post('/suppliers', async (req, res) => {
        try {
            const d = db();
            const body = req.body;
            if (!body.name) return res.status(400).json({ success: false, message: 'Supplier name required' });

            let code = body.supplier_code;
            if (!code) {
                const countRes = await d.get('SELECT MAX(id) as max_id FROM pharmacy_suppliers');
                const nextId = (countRes && countRes.max_id ? countRes.max_id : 0) + 1;
                code = 'SUP' + String(nextId).padStart(3, '0');
            }

            const dup = await d.get('SELECT id FROM pharmacy_suppliers WHERE supplier_code = ?', [code]);
            if (dup) return res.status(400).json({ success: false, message: 'Supplier code already exists' });

            const opBal = parseFloat(body.opening_balance) || 0;
            const resSup = await d.run(`
                INSERT INTO pharmacy_suppliers 
                (supplier_code, name, contact_person, mobile, email, address, city, state, pincode,
                 gstin, dl_number, opening_balance, current_balance, payment_terms, bank_name, account_number, ifsc_code)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                code, body.name, body.contact_person || null, body.mobile || null, body.email || null,
                body.address || null, body.city || null, body.state || 'MADHYA PRADESH', body.pincode || null,
                body.gstin || null, body.dl_number || null, opBal, opBal, body.payment_terms || 'Net 30',
                body.bank_name || null, body.account_number || null, body.ifsc_code || null
            ]);

            // Opening balance ledger entry
            if (opBal > 0) {
                await d.run(`
                    INSERT INTO pharmacy_supplier_ledger 
                    (supplier_id, entry_date, transaction_type, reference_no, description, credit_amount, balance)
                    VALUES (?, date('now', 'localtime'), 'OPENING_BAL', 'INIT-BAL', 'Opening Balance', ?, ?)
                `, [resSup.lastID, opBal, opBal]);
            }

            await logAudit(body.username, 'CREATE_SUPPLIER', 'SUPPLIER', resSup.lastID, code, `Created supplier ${body.name}`);

            res.json({ success: true, message: 'Supplier added successfully', id: resSup.lastID, supplier_code: code });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/suppliers/:id', async (req, res) => {
        try {
            const d = db();
            const id = req.params.id;
            const body = req.body;

            const existing = await d.get('SELECT * FROM pharmacy_suppliers WHERE id = ?', [id]);
            if (!existing) return res.status(404).json({ success: false, message: 'Supplier not found' });

            await d.run(`
                UPDATE pharmacy_suppliers SET
                    name = ?, contact_person = ?, mobile = ?, email = ?, address = ?, city = ?, state = ?,
                    pincode = ?, gstin = ?, dl_number = ?, payment_terms = ?, bank_name = ?,
                    account_number = ?, ifsc_code = ?, status = ?, updated_at = datetime('now')
                WHERE id = ?
            `, [
                body.name || existing.name, body.contact_person || existing.contact_person,
                body.mobile || existing.mobile, body.email || existing.email, body.address || existing.address,
                body.city || existing.city, body.state || existing.state, body.pincode || existing.pincode,
                body.gstin || existing.gstin, body.dl_number || existing.dl_number,
                body.payment_terms || existing.payment_terms, body.bank_name || existing.bank_name,
                body.account_number || existing.account_number, body.ifsc_code || existing.ifsc_code,
                body.status || existing.status, id
            ]);

            await logAudit(body.username, 'UPDATE_SUPPLIER', 'SUPPLIER', id, existing.supplier_code, `Updated supplier ${body.name || existing.name}`);

            res.json({ success: true, message: 'Supplier updated successfully' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/suppliers/:id/ledger', async (req, res) => {
        try {
            const d = db();
            const id = req.params.id;
            const { startDate, endDate } = req.query;

            const sup = await d.get('SELECT * FROM pharmacy_suppliers WHERE id = ?', [id]);
            if (!sup) return res.status(404).json({ success: false, message: 'Supplier not found' });

            let query = `SELECT * FROM pharmacy_supplier_ledger WHERE supplier_id = ?`;
            const params = [id];

            if (startDate && endDate) {
                query += ` AND date(entry_date) BETWEEN ? AND ?`;
                params.push(startDate, endDate);
            } else if (startDate) {
                query += ` AND date(entry_date) >= ?`;
                params.push(startDate);
            } else if (endDate) {
                query += ` AND date(entry_date) <= ?`;
                params.push(endDate);
            }

            query += ` ORDER BY date(entry_date) ASC, id ASC`;
            const entries = await d.all(query, params);

            res.json({ success: true, supplier: sup, ledger: entries });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/suppliers/payment', async (req, res) => {
        try {
            const d = db();
            const { supplier_id, amount, payment_mode, reference_no, notes, username } = req.body;

            const amt = parseFloat(amount);
            if (!supplier_id || !amt || amt <= 0) {
                return res.status(400).json({ success: false, message: 'Valid supplier and payment amount required' });
            }

            const sup = await d.get('SELECT * FROM pharmacy_suppliers WHERE id = ?', [supplier_id]);
            if (!sup) return res.status(404).json({ success: false, message: 'Supplier not found' });

            await d.run('BEGIN TRANSACTION');

            // 1. Generate receipt number with uniqueness retry
            let receiptNo = null;
            let paymentInserted = false;
            for (let retry = 0; retry < 5 && !paymentInserted; retry++) {
                receiptNo = await generateReceiptNumber('SUPPLIER_PAYMENT');
                try {
                    await d.run(`
                        INSERT INTO pharmacy_payments 
                        (receipt_number, payment_type, reference_type, reference_no, party_type, party_id, party_name,
                         amount, payment_mode, transaction_ref, payment_date, notes, received_by)
                        VALUES (?, 'SUPPLIER_PAYMENT', 'SUPPLIER_OUTSTANDING', ?, 'SUPPLIER', ?, ?, ?, ?, ?, date('now', 'localtime'), ?, ?)
                    `, [
                        receiptNo, reference_no || '', String(sup.id), sup.name, amt,
                        payment_mode || 'Bank Transfer', reference_no || '', notes || 'Supplier payment', username || 'PHARMACIST'
                    ]);
                    paymentInserted = true;
                } catch (payErr) {
                    if (payErr.message && payErr.message.includes('UNIQUE constraint failed: pharmacy_payments.receipt_number')) {
                        continue;
                    }
                    throw payErr;
                }
            }
            if (!paymentInserted) {
                throw new Error('Failed to generate unique supplier payment receipt number.');
            }

            // 3. Update supplier current balance
            const newBal = Math.max(0, sup.current_balance - amt);
            await d.run('UPDATE pharmacy_suppliers SET current_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newBal, sup.id]);

            // 4. Insert into supplier ledger
            await d.run(`
                INSERT INTO pharmacy_supplier_ledger 
                (supplier_id, entry_date, transaction_type, reference_no, description, debit_amount, balance, created_by)
                VALUES (?, date('now', 'localtime'), 'PAYMENT', ?, ?, ?, ?, ?)
            `, [
                sup.id, receiptNo, `Payment made via ${payment_mode || 'Bank Transfer'}. Ref: ${reference_no || '-'}`,
                amt, newBal, username || 'PHARMACIST'
            ]);

            await d.run('COMMIT');

            await logAudit(username, 'SUPPLIER_PAYMENT', 'SUPPLIER', sup.id, receiptNo, `Paid ₹${amt} to supplier ${sup.name}`);

            res.json({
                success: true,
                message: 'Supplier payment recorded successfully',
                receipt_number: receiptNo,
                new_balance: newBal
            });
        } catch (e) {
            try { await db().run('ROLLBACK'); } catch(re){}
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 4. PURCHASE MANAGEMENT APIS (ATOMIC INVENTORY & LEDGER POSTING)
    // =========================================================================

    router.get('/purchases', async (req, res) => {
        try {
            const d = db();
            const { supplier_id, startDate, endDate, search, page = 1, limit = 50 } = req.query;

            let query = `SELECT * FROM pharmacy_purchases WHERE 1=1`;
            const params = [];

            if (supplier_id) {
                query += ` AND supplier_id = ?`;
                params.push(supplier_id);
            }
            if (startDate && endDate) {
                query += ` AND date(purchase_date) BETWEEN ? AND ?`;
                params.push(startDate, endDate);
            } else if (startDate) {
                query += ` AND date(purchase_date) >= ?`;
                params.push(startDate);
            } else if (endDate) {
                query += ` AND date(purchase_date) <= ?`;
                params.push(endDate);
            }
            if (search) {
                query += ` AND (purchase_number LIKE ? OR supplier_invoice_no LIKE ? OR supplier_name LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`);
            }

            query += ` ORDER BY date(purchase_date) DESC, id DESC`;

            const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
            query += ` LIMIT ${parseInt(limit, 10)} OFFSET ${offset}`;

            const rows = await d.all(query, params);
            res.json({ success: true, purchases: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/purchases/:id', async (req, res) => {
        try {
            const d = db();
            const purch = await d.get('SELECT * FROM pharmacy_purchases WHERE id = ?', [req.params.id]);
            if (!purch) return res.status(404).json({ success: false, message: 'Purchase invoice not found' });

            const items = await d.all('SELECT * FROM pharmacy_purchase_items WHERE purchase_id = ?', [purch.id]);
            res.json({ success: true, purchase: purch, items });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/purchases', async (req, res) => {
        try {
            const d = db();
            const body = req.body;

            if (!body.supplier_id) return res.status(400).json({ success: false, message: 'Supplier is required' });
            if (!body.supplier_invoice_no) return res.status(400).json({ success: false, message: 'Supplier Invoice Number is required' });
            if (!body.items || !body.items.length) return res.status(400).json({ success: false, message: 'At least one medicine item is required' });

            const sup = await d.get('SELECT * FROM pharmacy_suppliers WHERE id = ?', [body.supplier_id]);
            if (!sup) return res.status(400).json({ success: false, message: 'Invalid supplier' });

            // Check duplicate supplier invoice posting
            const dupInv = await d.get(`
                SELECT id FROM pharmacy_purchases 
                WHERE supplier_id = ? AND supplier_invoice_no = ? AND status = 'Posted'
            `, [body.supplier_id, body.supplier_invoice_no]);
            if (dupInv) {
                return res.status(400).json({ success: false, message: `Supplier Invoice #${body.supplier_invoice_no} has already been posted.` });
            }

            // ATOMIC TRANSACTION BEGIN
            await d.run('BEGIN TRANSACTION');

            // 1. Generate unique purchase number
            const purchaseNo = await getNextNumber('purchase_prefix', 'purchase_next_number', 'PUR-2026-');

            // 2. Validate calculations server-side
            let calcGross = 0;
            let calcItemDisc = 0;
            let calcTaxable = 0;
            let calcCGST = 0;
            let calcSGST = 0;
            let calcIGST = 0;

            const preparedItems = [];

            for (const it of body.items) {
                const med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [it.medicine_id]);
                if (!med) throw new Error(`Medicine #${it.medicine_id} does not exist`);

                if (!it.batch_number) throw new Error(`Batch number required for ${med.name}`);
                if (!it.expiry_date) throw new Error(`Expiry date required for ${med.name}`);

                // Expiry date validation: cannot purchase expired goods
                if (new Date(it.expiry_date) < new Date(getTodayStr())) {
                    throw new Error(`Cannot accept expired stock for ${med.name} (Expiry: ${it.expiry_date})`);
                }

                const packQty = parseInt(it.pack_qty, 10) || 0;
                const freeQty = parseInt(it.free_qty, 10) || 0;
                const conversion = parseInt(it.pack_conversion, 10) || med.conversion_factor || 1;
                const totalUnits = (packQty + freeQty) * conversion;

                const packRate = parseFloat(it.purchase_rate_per_pack) || (parseFloat(it.purchase_rate_per_unit) * conversion) || 0;
                const unitRate = parseFloat(it.purchase_rate_per_unit) || (packRate / conversion) || 0;
                const mrpUnit = parseFloat(it.mrp_per_unit) || (unitRate * 1.3);
                const saleRateUnit = parseFloat(it.sale_rate_per_unit) || (unitRate * 1.2);

                const itemGross = packQty * packRate;
                const discPct = parseFloat(it.discount_percent) || 0;
                const itemDisc = Math.round((itemGross * (discPct / 100)) * 100) / 100;
                const itemTaxable = Math.max(0, itemGross - itemDisc);

                const gstRate = parseFloat(it.gst_rate) || med.gst_rate || 12.0;
                const halfGst = gstRate / 2;
                const isInterState = sup.state && sup.state.toUpperCase() !== 'MADHYA PRADESH';

                let cgst = 0, sgst = 0, igst = 0;
                if (isInterState) {
                    igst = Math.round((itemTaxable * (gstRate / 100)) * 100) / 100;
                } else {
                    cgst = Math.round((itemTaxable * (halfGst / 100)) * 100) / 100;
                    sgst = Math.round((itemTaxable * (halfGst / 100)) * 100) / 100;
                }

                const lineTotal = itemTaxable + cgst + sgst + igst;

                calcGross += itemGross;
                calcItemDisc += itemDisc;
                calcTaxable += itemTaxable;
                calcCGST += cgst;
                calcSGST += sgst;
                calcIGST += igst;

                preparedItems.push({
                    medicine_id: med.id,
                    medicine_name: med.name,
                    medicine_code: med.medicine_code,
                    batch_number: it.batch_number.trim().toUpperCase(),
                    mfg_date: it.mfg_date || null,
                    expiry_date: it.expiry_date,
                    pack_qty: packQty,
                    free_qty: freeQty,
                    pack_conversion: conversion,
                    total_unit_qty: totalUnits,
                    purchase_rate_per_pack: packRate,
                    purchase_rate_per_unit: unitRate,
                    mrp_per_unit: mrpUnit,
                    sale_rate_per_unit: saleRateUnit,
                    discount_percent: discPct,
                    discount_amount: itemDisc,
                    taxable_amount: itemTaxable,
                    gst_rate: gstRate,
                    cgst_amount: cgst,
                    sgst_amount: sgst,
                    igst_amount: igst,
                    line_total: lineTotal
                });
            }

            const invDisc = parseFloat(body.invoice_discount) || 0;
            const netBeforeRound = Math.max(0, (calcTaxable - invDisc) + calcCGST + calcSGST + calcIGST);
            const netAmount = Math.round(netBeforeRound);
            const roundOff = Math.round((netAmount - netBeforeRound) * 100) / 100;

            const paidAmt = parseFloat(body.paid_amount) || 0;
            const balAmt = Math.max(0, netAmount - paidAmt);
            const payStatus = balAmt === 0 ? 'Paid' : (paidAmt > 0 ? 'Partial' : 'Unpaid');

            // 3. Insert Purchase Header
            const purchRes = await d.run(`
                INSERT INTO pharmacy_purchases 
                (purchase_number, purchase_date, supplier_id, supplier_name, supplier_invoice_no,
                 supplier_invoice_date, store_location, payment_terms, payment_status, gross_amount,
                 item_discount, invoice_discount, taxable_amount, cgst_amount, sgst_amount, igst_amount,
                 round_off, net_amount, paid_amount, balance_amount, payment_mode, notes, created_by, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Posted')
            `, [
                purchaseNo, body.purchase_date || getTodayStr(), sup.id, sup.name, body.supplier_invoice_no,
                body.supplier_invoice_date || null, body.store_location || 'Main Pharmacy', body.payment_terms || 'Net 30',
                payStatus, calcGross, calcItemDisc, invDisc, calcTaxable, calcCGST, calcSGST, calcIGST,
                roundOff, netAmount, paidAmt, balAmt, body.payment_mode || 'Credit', body.notes || null,
                body.username || 'PHARMACIST'
            ]);

            const purchaseId = purchRes.lastID;

            // 4. Insert Items and Update Batch & Stock Ledger
            for (const item of preparedItems) {
                await d.run(`
                    INSERT INTO pharmacy_purchase_items 
                    (purchase_id, medicine_id, medicine_name, medicine_code, batch_number, mfg_date,
                     expiry_date, pack_qty, free_qty, pack_conversion, total_unit_qty, purchase_rate_per_pack,
                     purchase_rate_per_unit, mrp_per_unit, sale_rate_per_unit, discount_percent, discount_amount,
                     taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, line_total)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    purchaseId, item.medicine_id, item.medicine_name, item.medicine_code, item.batch_number,
                    item.mfg_date, item.expiry_date, item.pack_qty, item.free_qty, item.pack_conversion,
                    item.total_unit_qty, item.purchase_rate_per_pack, item.purchase_rate_per_unit, item.mrp_per_unit,
                    item.sale_rate_per_unit, item.discount_percent, item.discount_amount, item.taxable_amount,
                    item.gst_rate, item.cgst_amount, item.sgst_amount, item.igst_amount, item.line_total
                ]);

                // Batch upsert: check if batch already exists for this medicine
                let batch = await d.get(`
                    SELECT * FROM pharmacy_batches 
                    WHERE medicine_id = ? AND batch_number = ?
                `, [item.medicine_id, item.batch_number]);

                let batchId;
                let newBatchStock = item.total_unit_qty;

                if (batch) {
                    batchId = batch.id;
                    newBatchStock = batch.current_stock + item.total_unit_qty;
                    await d.run(`
                        UPDATE pharmacy_batches SET
                            current_stock = ?,
                            purchase_rate_per_unit = ?,
                            mrp_per_unit = ?,
                            sale_rate_per_unit = ?,
                            expiry_date = ?,
                            status = 'Active',
                            updated_at = datetime('now')
                        WHERE id = ?
                    `, [newBatchStock, item.purchase_rate_per_unit, item.mrp_per_unit, item.sale_rate_per_unit, item.expiry_date, batchId]);
                } else {
                    const bRes = await d.run(`
                        INSERT INTO pharmacy_batches 
                        (medicine_id, batch_number, mfg_date, expiry_date, purchase_rate_per_unit,
                         mrp_per_unit, sale_rate_per_unit, current_stock, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')
                    `, [
                        item.medicine_id, item.batch_number, item.mfg_date, item.expiry_date,
                        item.purchase_rate_per_unit, item.mrp_per_unit, item.sale_rate_per_unit,
                        item.total_unit_qty
                    ]);
                    batchId = bRes.lastID;
                }

                // Inventory Ledger signed entry
                await d.run(`
                    INSERT INTO pharmacy_inventory_ledger 
                    (medicine_id, batch_id, transaction_type, reference_type, reference_no, reference_id,
                     qty_change, balance_after, unit_rate, notes, created_by)
                    VALUES (?, ?, 'PURCHASE', 'PURCHASE_INVOICE', ?, ?, ?, ?, ?, ?, ?)
                `, [
                    item.medicine_id, batchId, purchaseNo, purchaseId, item.total_unit_qty,
                    newBatchStock, item.purchase_rate_per_unit, `Purchase receipt ${body.supplier_invoice_no}`,
                    body.username || 'PHARMACIST'
                ]);
            }

            // 5. Update Supplier Balance & Supplier Ledger
            const newSupplierBal = sup.current_balance + balAmt;
            await d.run('UPDATE pharmacy_suppliers SET current_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newSupplierBal, sup.id]);

            // Supplier ledger entry for purchase
            await d.run(`
                INSERT INTO pharmacy_supplier_ledger 
                (supplier_id, entry_date, transaction_type, reference_no, reference_id, description, credit_amount, balance, created_by)
                VALUES (?, ?, 'PURCHASE', ?, ?, ?, ?, ?, ?)
            `, [
                sup.id, body.purchase_date || getTodayStr(), purchaseNo, purchaseId,
                `Purchase Invoice #${body.supplier_invoice_no}`, netAmount, sup.current_balance + netAmount,
                body.username || 'PHARMACIST'
            ]);

            // If cash/immediate payment was made
            if (paidAmt > 0) {
                let payReceipt = null;
                let payInserted = false;
                for (let retry = 0; retry < 5 && !payInserted; retry++) {
                    payReceipt = await generateReceiptNumber('SUPPLIER_PAYMENT');
                    try {
                        await d.run(`
                            INSERT INTO pharmacy_payments 
                            (receipt_number, payment_type, reference_type, reference_no, reference_id, party_type,
                             party_id, party_name, amount, payment_mode, transaction_ref, payment_date, notes, received_by)
                            VALUES (?, 'SUPPLIER_PAYMENT', 'PURCHASE_INVOICE', ?, ?, 'SUPPLIER', ?, ?, ?, ?, ?, ?, 'Immediate purchase payment', ?)
                        `, [
                            payReceipt, purchaseNo, purchaseId, String(sup.id), sup.name, paidAmt,
                            body.payment_mode || 'Bank Transfer', body.payment_ref || '', body.purchase_date || getTodayStr(),
                            body.username || 'PHARMACIST'
                        ]);
                        payInserted = true;
                    } catch (payErr) {
                        if (payErr.message && payErr.message.includes('UNIQUE constraint failed: pharmacy_payments.receipt_number')) {
                            continue;
                        }
                        throw payErr;
                    }
                }
                if (!payInserted) {
                    throw new Error('Failed to generate unique purchase payment receipt number.');
                }

                await d.run(`
                    INSERT INTO pharmacy_supplier_ledger 
                    (supplier_id, entry_date, transaction_type, reference_no, reference_id, description, debit_amount, balance, created_by)
                    VALUES (?, ?, 'PAYMENT', ?, ?, ?, ?, ?, ?)
                `, [
                    sup.id, body.purchase_date || getTodayStr(), payReceipt, purchaseId,
                    `Payment for Invoice #${body.supplier_invoice_no}`, paidAmt, newSupplierBal,
                    body.username || 'PHARMACIST'
                ]);
            }

            // ATOMIC TRANSACTION COMMIT
            await d.run('COMMIT');

            await logAudit(body.username, 'POST_PURCHASE', 'PURCHASE', purchaseId, purchaseNo, `Posted purchase ₹${netAmount} from ${sup.name}`);

            res.json({
                success: true,
                message: 'Purchase invoice posted successfully',
                id: purchaseId,
                purchase_number: purchaseNo,
                net_amount: netAmount,
                supplier_balance: newSupplierBal
            });
        } catch (e) {
            try { await db().run('ROLLBACK'); } catch(re){}
            console.error("Purchase posting failed:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Purchase Return
    router.post('/purchases/return', async (req, res) => {
        try {
            const d = db();
            const { purchase_id, supplier_id, reason, items, username } = req.body;

            if (!supplier_id || !items || !items.length) {
                return res.status(400).json({ success: false, message: 'Supplier and return items required' });
            }

            const sup = await d.get('SELECT * FROM pharmacy_suppliers WHERE id = ?', [supplier_id]);
            if (!sup) return res.status(404).json({ success: false, message: 'Supplier not found' });

            await d.run('BEGIN TRANSACTION');

            const returnNo = await getNextNumber('pr_prefix', 'pr_next_number', 'PR-2026-');
            let totReturnAmt = 0;

            const retHeaderRes = await d.run(`
                INSERT INTO pharmacy_purchase_returns 
                (return_number, purchase_id, supplier_id, return_date, reason, total_amount, status, created_by)
                VALUES (?, ?, ?, date('now', 'localtime'), ?, 0, 'Posted', ?)
            `, [returnNo, purchase_id || null, sup.id, reason || 'Stock return to vendor', username || 'PHARMACIST']);

            const returnId = retHeaderRes.lastID;

            for (const it of items) {
                const batch = await d.get('SELECT * FROM pharmacy_batches WHERE id = ?', [it.batch_id]);
                if (!batch) throw new Error(`Batch #${it.batch_id} not found`);

                const retQty = parseInt(it.quantity, 10) || 0;
                if (retQty <= 0) continue;
                if (batch.current_stock < retQty) {
                    throw new Error(`Insufficient stock in batch ${batch.batch_number} (Available: ${batch.current_stock}, Requested: ${retQty})`);
                }

                const unitRate = parseFloat(it.unit_rate) || batch.purchase_rate_per_unit;
                const lineTotal = retQty * unitRate;
                totReturnAmt += lineTotal;

                await d.run(`
                    INSERT INTO pharmacy_purchase_return_items 
                    (return_id, medicine_id, batch_id, batch_number, quantity, unit_rate, total_amount)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `, [returnId, batch.medicine_id, batch.id, batch.batch_number, retQty, unitRate, lineTotal]);

                // Deduct stock from batch
                const remStock = batch.current_stock - retQty;
                await d.run('UPDATE pharmacy_batches SET current_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [remStock, batch.id]);

                // Log inventory ledger
                await d.run(`
                    INSERT INTO pharmacy_inventory_ledger 
                    (medicine_id, batch_id, transaction_type, reference_type, reference_no, reference_id,
                     qty_change, balance_after, unit_rate, notes, created_by)
                    VALUES (?, ?, 'PURCHASE_RETURN', 'PURCHASE_RETURN', ?, ?, ?, ?, ?, 'Return to supplier', ?)
                `, [batch.medicine_id, batch.id, returnNo, returnId, -retQty, remStock, unitRate, username || 'PHARMACIST']);
            }

            // Update header total
            await d.run('UPDATE pharmacy_purchase_returns SET total_amount = ? WHERE id = ?', [totReturnAmt, returnId]);

            // Update supplier balance and ledger debit
            const newSupBal = Math.max(0, sup.current_balance - totReturnAmt);
            await d.run('UPDATE pharmacy_suppliers SET current_balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newSupBal, sup.id]);

            await d.run(`
                INSERT INTO pharmacy_supplier_ledger 
                (supplier_id, entry_date, transaction_type, reference_no, reference_id, description, debit_amount, balance, created_by)
                VALUES (?, date('now', 'localtime'), 'RETURN_CREDIT', ?, ?, 'Purchase Return Debit Note', ?, ?, ?)
            `, [sup.id, returnNo, returnId, totReturnAmt, newSupBal, username || 'PHARMACIST']);

            await d.run('COMMIT');

            await logAudit(username, 'PURCHASE_RETURN', 'SUPPLIER', sup.id, returnNo, `Returned ₹${totReturnAmt} stock to ${sup.name}`);

            res.json({ success: true, message: 'Purchase return completed', return_number: returnNo, total_amount: totReturnAmt });
        } catch (e) {
            try { await db().run('ROLLBACK'); } catch(re){}
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 5. INVENTORY MANAGEMENT APIS (BATCH-WISE STOCK & FEFO)
    // =========================================================================

    router.get('/inventory/stock', async (req, res) => {
        try {
            const d = db();
            const { medicine_id, search, status, nearExpiry } = req.query;

            let query = `
                SELECT b.*, m.name as medicine_name, m.medicine_code, m.generic_name, m.category_name,
                       m.issue_unit, m.rack_number as default_rack, m.min_stock
                FROM pharmacy_batches b
                JOIN pharmacy_medicines m ON b.medicine_id = m.id
                WHERE 1=1
            `;
            const params = [];

            if (medicine_id) {
                query += ` AND b.medicine_id = ?`;
                params.push(medicine_id);
            }
            if (search) {
                query += ` AND (m.name LIKE ? OR m.medicine_code LIKE ? OR b.batch_number LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`);
            }
            if (status) {
                query += ` AND b.status = ?`;
                params.push(status);
            }
            if (nearExpiry) {
                query += ` AND date(b.expiry_date) <= date('now', 'localtime', '+90 days')`;
            }

            query += ` ORDER BY date(b.expiry_date) ASC, m.name ASC`;
            const batches = await d.all(query, params);

            res.json({ success: true, batches });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/inventory/ledger', async (req, res) => {
        try {
            const d = db();
            const { medicine_id, startDate, endDate, transaction_type, limit = 100 } = req.query;

            let query = `
                SELECT l.*, m.name as medicine_name, m.medicine_code, b.batch_number
                FROM pharmacy_inventory_ledger l
                JOIN pharmacy_medicines m ON l.medicine_id = m.id
                JOIN pharmacy_batches b ON l.batch_id = b.id
                WHERE 1=1
            `;
            const params = [];

            if (medicine_id) {
                query += ` AND l.medicine_id = ?`;
                params.push(medicine_id);
            }
            if (transaction_type) {
                query += ` AND l.transaction_type = ?`;
                params.push(transaction_type);
            }
            if (startDate && endDate) {
                query += ` AND date(l.created_at) BETWEEN ? AND ?`;
                params.push(startDate, endDate);
            } else if (startDate) {
                query += ` AND date(l.created_at) >= ?`;
                params.push(startDate);
            } else if (endDate) {
                query += ` AND date(l.created_at) <= ?`;
                params.push(endDate);
            }

            query += ` ORDER BY l.id DESC LIMIT ${parseInt(limit, 10)}`;
            const rows = await d.all(query, params);

            res.json({ success: true, ledger: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/inventory/adjust', async (req, res) => {
        try {
            const d = db();
            const { batch_id, adjustment_type, quantity, reason, username } = req.body;

            const qty = parseInt(quantity, 10);
            if (!batch_id || !qty || qty <= 0 || !reason) {
                return res.status(400).json({ success: false, message: 'Batch, quantity, and reason required' });
            }

            const batch = await d.get('SELECT * FROM pharmacy_batches WHERE id = ?', [batch_id]);
            if (!batch) return res.status(404).json({ success: false, message: 'Batch not found' });

            await d.run('BEGIN TRANSACTION');

            let signedQty = qty;
            let newStock = batch.current_stock;

            if (adjustment_type === 'ADD') {
                newStock += qty;
                signedQty = qty;
            } else if (adjustment_type === 'DEDUCT' || adjustment_type === 'WRITE_OFF' || adjustment_type === 'EXPIRY_DISCARD') {
                if (batch.current_stock < qty) {
                    throw new Error(`Cannot deduct ${qty} units. Current stock is ${batch.current_stock}`);
                }
                newStock -= qty;
                signedQty = -qty;
            } else {
                throw new Error('Invalid adjustment type');
            }

            // Update batch
            await d.run('UPDATE pharmacy_batches SET current_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newStock, batch.id]);

            // Unique adjustment number
            const adjNo = await getNextNumber('adj_prefix', 'adj_next_number', 'ADJ-2026-');

            // Log adjustment record
            await d.run(`
                INSERT INTO pharmacy_stock_adjustments 
                (adjustment_number, adjustment_date, medicine_id, batch_id, adjustment_type, quantity, reason, authorized_by)
                VALUES (?, date('now', 'localtime'), ?, ?, ?, ?, ?, ?)
            `, [adjNo, batch.medicine_id, batch.id, adjustment_type, qty, reason, username || 'ADMIN']);

            // Insert inventory ledger signed entry
            await d.run(`
                INSERT INTO pharmacy_inventory_ledger 
                (medicine_id, batch_id, transaction_type, reference_type, reference_no, qty_change,
                 balance_after, unit_rate, notes, created_by)
                VALUES (?, ?, 'STOCK_ADJUSTMENT', 'ADJUSTMENT', ?, ?, ?, ?, ?, ?)
            `, [batch.medicine_id, batch.id, adjNo, signedQty, newStock, batch.purchase_rate_per_unit, reason, username || 'ADMIN']);

            await d.run('COMMIT');

            await logAudit(username, 'STOCK_ADJUSTMENT', 'BATCH', batch.id, adjNo, `${adjustment_type} ${qty} units: ${reason}`);

            res.json({ success: true, message: 'Stock adjusted successfully', adjustment_number: adjNo, current_stock: newStock });
        } catch (e) {
            try { await db().run('ROLLBACK'); } catch(re){}
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/inventory/alerts', async (req, res) => {
        try {
            const d = db();

            // Low Stock
            const lowStock = await d.all(`
                SELECT m.id, m.medicine_code, m.name, m.min_stock, m.reorder_level, m.rack_number,
                       COALESCE(SUM(b.current_stock), 0) as available_stock
                FROM pharmacy_medicines m
                LEFT JOIN pharmacy_batches b ON m.id = b.medicine_id AND b.status = 'Active'
                WHERE m.status = 'Active'
                GROUP BY m.id
                HAVING available_stock <= m.min_stock
                ORDER BY available_stock ASC
            `);

            // Near Expiry (within 90 days)
            const nearExpiry = await d.all(`
                SELECT b.id as batch_id, b.batch_number, b.expiry_date, b.current_stock,
                       m.name as medicine_name, m.medicine_code, m.rack_number,
                       CAST((julianday(b.expiry_date) - julianday('now', 'localtime')) AS INTEGER) as days_to_expiry
                FROM pharmacy_batches b
                JOIN pharmacy_medicines m ON b.medicine_id = m.id
                WHERE b.current_stock > 0
                  AND date(b.expiry_date) >= date('now', 'localtime')
                  AND date(b.expiry_date) <= date('now', 'localtime', '+90 days')
                ORDER BY date(b.expiry_date) ASC
            `);

            // Expired stock
            const expired = await d.all(`
                SELECT b.id as batch_id, b.batch_number, b.expiry_date, b.current_stock,
                       m.name as medicine_name, m.medicine_code,
                       (b.current_stock * b.purchase_rate_per_unit) as stock_loss_val
                FROM pharmacy_batches b
                JOIN pharmacy_medicines m ON b.medicine_id = m.id
                WHERE b.current_stock > 0
                  AND date(b.expiry_date) < date('now', 'localtime')
                ORDER BY date(b.expiry_date) DESC
            `);

            res.json({ success: true, lowStock, nearExpiry, expired });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 6. PHARMACY BILLING & FAST POINT OF SALE APIS (FEFO ATOMIC POSTING)
    // =========================================================================

    // Medicine search for fast billing: includes live stock and available batches sorted by FEFO
    router.get('/medicines/search-for-billing', async (req, res) => {
        try {
            const d = db();
            const { q } = req.query;

            let query = `
                SELECT m.id, m.medicine_code, m.barcode, m.name, m.generic_name, m.category_name,
                       m.issue_unit, m.gst_rate, m.hsn_code, m.prescription_required, m.rack_number,
                       b.id as batch_id, b.batch_number, b.expiry_date, b.sale_rate_per_unit,
                       b.mrp_per_unit, b.current_stock
                FROM pharmacy_medicines m
                JOIN pharmacy_batches b ON m.id = b.medicine_id
                WHERE b.current_stock > 0
                  AND b.status = 'Active'
                  AND date(b.expiry_date) >= date('now', 'localtime')
                  AND m.status = 'Active'
            `;
            const params = [];

            if (q && q.trim()) {
                const term = q.trim();
                query += ` AND (m.name LIKE ? OR m.medicine_code LIKE ? OR m.barcode LIKE ? OR b.batch_number LIKE ?)`;
                params.push(`%${term}%`, `%${term}%`, `%${term}%`, `%${term}%`);
            }

            // FEFO Sorting: nearest expiry first!
            query += ` ORDER BY date(b.expiry_date) ASC, m.name ASC LIMIT 50`;

            const rows = await d.all(query, params);
            res.json({ success: true, results: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Sale / Dispensing Invoice Creation
    router.post('/sales', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const body = req.body;

            if (!body.items || !body.items.length) {
                return res.status(400).json({ success: false, message: 'At least one medicine item is required.' });
            }

            if (!body.patient_name || !body.patient_name.trim()) {
                return res.status(400).json({ success: false, message: 'Patient name is required.' });
            }

            if (body.uhid && String(body.uhid).trim()) {
                const pat = await d.get('SELECT uhid, location_id FROM patients WHERE uhid = ?', [String(body.uhid).trim()]);
                if (pat && !isSameLocationRecord(req, pat.location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to a different environment/location.' });
                }
            }
            if (body.ipd_number && String(body.ipd_number).trim()) {
                const adm = await d.get('SELECT ipd_number, location_id FROM ipd_admissions WHERE ipd_number = ?', [String(body.ipd_number).trim()]);
                if (adm && !isSameLocationRecord(req, adm.location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: IPD admission belongs to a different environment/location.' });
                }
            }
            if (body.opd_number && String(body.opd_number).trim()) {
                const opd = await d.get('SELECT opd_number, location_id FROM opd_visits WHERE opd_number = ?', [String(body.opd_number).trim()]);
                if (opd && !isSameLocationRecord(req, opd.location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: OPD visit belongs to a different environment/location.' });
                }
            }

            const responsePayload = await withTransaction(async () => {

            // 1. Generate unique invoice number safely on server side
            const invoiceNo = await getNextInvoiceNumber();

            // 2. Validate all batches and stock atomically
            let grossAmount = 0;
            let totalDiscAmount = 0;
            let taxableAmount = 0;
            let cgstAmount = 0;
            let sgstAmount = 0;
            let igstAmount = 0;

            const processedItems = [];

            for (const item of body.items) {
                const qty = parseInt(item.quantity, 10);
                if (!qty || qty <= 0) throw new Error(`Invalid quantity for ${item.medicine_name}`);

                const batch = await d.get(`
                    SELECT b.*, m.name as medicine_name, m.medicine_code, m.gst_rate, m.issue_unit
                    FROM pharmacy_batches b
                    JOIN pharmacy_medicines m ON b.medicine_id = m.id
                    WHERE b.id = ?
                `, [item.batch_id]);

                if (!batch) throw new Error(`Batch #${item.batch_id} not found`);

                // Check expiry
                if (new Date(batch.expiry_date) < new Date(getTodayStr())) {
                    throw new Error(`Batch ${batch.batch_number} of ${batch.medicine_name} is EXPIRED. Dispensing prohibited!`);
                }

                // Check negative stock
                if (batch.current_stock < qty) {
                    throw new Error(`Insufficient stock for ${batch.medicine_name} (Batch: ${batch.batch_number}). Available: ${batch.current_stock}, Requested: ${qty}`);
                }

                const rate = parseFloat(item.rate) || batch.sale_rate_per_unit;
                const discPct = parseFloat(item.discount_percent) || 0;
                const lineGross = qty * rate;
                const lineDisc = Math.round((lineGross * (discPct / 100)) * 100) / 100;
                const lineTaxable = Math.max(0, lineGross - lineDisc);

                const gstRate = parseFloat(item.gst_rate) || batch.gst_rate || 12.0;
                const halfGst = gstRate / 2;
                const isInterState = body.is_inter_state ? true : false;

                let lineCgst = 0, lineSgst = 0, lineIgst = 0;
                if (isInterState) {
                    lineIgst = Math.round((lineTaxable * (gstRate / 100)) * 100) / 100;
                } else {
                    lineCgst = Math.round((lineTaxable * (halfGst / 100)) * 100) / 100;
                    lineSgst = Math.round((lineTaxable * (halfGst / 100)) * 100) / 100;
                }

                const lineTotal = lineTaxable + lineCgst + lineSgst + lineIgst;

                grossAmount += lineGross;
                totalDiscAmount += lineDisc;
                taxableAmount += lineTaxable;
                cgstAmount += lineCgst;
                sgstAmount += lineSgst;
                igstAmount += lineIgst;

                processedItems.push({
                    medicine_id: batch.medicine_id,
                    medicine_code: batch.medicine_code,
                    medicine_name: batch.medicine_name,
                    batch_id: batch.id,
                    batch_number: batch.batch_number,
                    expiry_date: batch.expiry_date,
                    quantity: qty,
                    unit: item.unit || batch.issue_unit || 'Tablet',
                    rate: rate,
                    mrp: batch.mrp_per_unit,
                    discount_percent: discPct,
                    discount_amount: lineDisc,
                    taxable_amount: lineTaxable,
                    gst_rate: gstRate,
                    cgst_amount: lineCgst,
                    sgst_amount: lineSgst,
                    igst_amount: lineIgst,
                    line_total: lineTotal,
                    old_stock: batch.current_stock
                });
            }

            const invoiceDiscount = parseFloat(body.invoice_discount) || 0;
            totalDiscAmount += invoiceDiscount;
            const finalTaxable = Math.max(0, taxableAmount - invoiceDiscount);
            const netBeforeRound = finalTaxable + cgstAmount + sgstAmount + igstAmount;
            const netAmount = Math.round(netBeforeRound);
            const roundOff = Math.round((netAmount - netBeforeRound) * 100) / 100;

            const rawPaid = parseFloat(body.paid_amount);
            const paidAmount = body.payment_mode === 'Credit' ? 0 : (!isNaN(rawPaid) ? rawPaid : netAmount);

            if (paidAmount < 0) {
                throw new Error('Paid amount cannot be negative.');
            }
            if (paidAmount > netAmount) {
                throw new Error(`Paid amount (₹${paidAmount}) cannot exceed net payable amount (₹${netAmount}).`);
            }

            const balanceAmount = Math.max(0, netAmount - paidAmount);
            const paymentStatus = balanceAmount === 0 ? 'Paid' : (paidAmount > 0 ? 'Partial' : 'Unpaid');

            // 3. Insert Pharmacy Sales Header
            const saleRes = await d.run(`
                INSERT INTO pharmacy_sales 
                (invoice_number, sale_date, patient_type, uhid, patient_name, patient_phone, patient_gender,
                 patient_age, opd_number, ipd_number, doctor_id, doctor_name, department_id, department_name,
                 ward_bed, prescription_no, gross_amount, discount_amount, taxable_amount, cgst_amount,
                 sgst_amount, igst_amount, round_off, net_amount, paid_amount, balance_amount, payment_mode,
                 payment_status, status, billed_by, location_id)
                VALUES (?, datetime('now', 'localtime'), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?)
            `, [
                invoiceNo, body.patient_type || 'COUNTER', body.uhid || null, body.patient_name.trim(),
                body.patient_phone || null, body.patient_gender || null, body.patient_age || null,
                body.opd_number || null, body.ipd_number || null, body.doctor_id || null, body.doctor_name || null,
                body.department_id || null, body.department_name || null, body.ward_bed || null,
                body.prescription_no || null, grossAmount, totalDiscAmount, finalTaxable, cgstAmount,
                sgstAmount, igstAmount, roundOff, netAmount, paidAmount, balanceAmount, body.payment_mode || 'Cash',
                paymentStatus, body.username || 'PHARMACIST', locId
            ]);

            const saleId = saleRes.lastID;

            // 4. Insert Items and Deduct Inventory
            for (const item of processedItems) {
                await d.run(`
                    INSERT INTO pharmacy_sale_items 
                    (sale_id, medicine_id, medicine_code, medicine_name, batch_id, batch_number, expiry_date,
                     quantity, unit, rate, mrp, discount_percent, discount_amount, taxable_amount, gst_rate,
                     cgst_amount, sgst_amount, igst_amount, line_total)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    saleId, item.medicine_id, item.medicine_code, item.medicine_name, item.batch_id,
                    item.batch_number, item.expiry_date, item.quantity, item.unit, item.rate, item.mrp,
                    item.discount_percent, item.discount_amount, item.taxable_amount, item.gst_rate,
                    item.cgst_amount, item.sgst_amount, item.igst_amount, item.line_total
                ]);

                // Deduct stock from batch
                const remStock = item.old_stock - item.quantity;
                await d.run('UPDATE pharmacy_batches SET current_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [remStock, item.batch_id]);

                // Signed inventory ledger entry
                await d.run(`
                    INSERT INTO pharmacy_inventory_ledger 
                    (medicine_id, batch_id, transaction_type, reference_type, reference_no, reference_id,
                     qty_change, balance_after, unit_rate, notes, created_by)
                    VALUES (?, ?, 'SALE_DISPENSE', 'PHARMACY_SALE', ?, ?, ?, ?, ?, ?, ?)
                `, [
                    item.medicine_id, item.batch_id, invoiceNo, saleId, -item.quantity,
                    remStock, item.rate, `Dispensed to ${body.patient_name}`, body.username || 'PHARMACIST'
                ]);
            }

            // 5. Payment Transaction if paid
            let recNo = null;
            if (paidAmount > 0) {
                let paymentInserted = false;
                for (let retry = 0; retry < 5 && !paymentInserted; retry++) {
                    recNo = await generateReceiptNumber('PATIENT_SALE');
                    try {
                        await d.run(`
                            INSERT INTO pharmacy_payments 
                            (receipt_number, payment_type, reference_type, reference_no, reference_id, party_type,
                             party_id, party_name, amount, payment_mode, transaction_ref, payment_date, notes, received_by, location_id)
                            VALUES (?, 'PATIENT_SALE', 'SALE_INVOICE', ?, ?, 'PATIENT', ?, ?, ?, ?, ?, date('now', 'localtime'), 'Sale invoice payment', ?, ?)
                        `, [
                            recNo, invoiceNo, saleId, body.uhid || '', body.patient_name, paidAmount,
                            body.payment_mode || 'Cash', body.transaction_ref || '', body.username || 'PHARMACIST', locId
                        ]);
                        paymentInserted = true;
                    } catch (payErr) {
                        if (payErr.message && payErr.message.includes('UNIQUE constraint failed: pharmacy_payments.receipt_number')) {
                            continue;
                        }
                        throw payErr;
                    }
                }
                if (!paymentInserted) {
                    throw new Error('Failed to generate a unique receipt number for payment. Please try again.');
                }
            }

            // 6. IPD Service Linkage: if IPD issue, seamlessly post to ipd_patient_services for centralized discharge billing!
            if (body.patient_type === 'IPD' && body.ipd_number && body.uhid) {
                try {
                    await d.run(`
                        INSERT INTO ipd_patient_services 
                        (ipd_number, uhid, service_name, service_date, service_type, amount, discount, paid_amount, status, location_id)
                        VALUES (?, ?, ?, date('now', 'localtime'), 'Pharmacy', ?, ?, ?, ?, ?)
                    `, [
                        body.ipd_number, body.uhid, `Pharmacy Medicine Bill #${invoiceNo}`,
                        netAmount, totalDiscAmount, paidAmount, paymentStatus === 'Paid' ? 'Paid' : 'Unpaid', locId
                    ]);
                } catch (ipdPostErr) {
                    console.warn("Could not link to ipd_patient_services:", ipdPostErr.message);
                }
            }

                // Fetch created invoice for print
                const createdSale = await d.get('SELECT * FROM pharmacy_sales WHERE id = ?', [saleId]);
                const createdItems = await d.all('SELECT * FROM pharmacy_sale_items WHERE sale_id = ?', [saleId]);

                return {
                    success: true,
                    message: 'Invoice generated successfully',
                    invoice: createdSale,
                    items: createdItems,
                    receipt_number: recNo
                };
            });

            await logAudit(body.username, 'CREATE_INVOICE', 'SALE', responsePayload.invoice.id, responsePayload.invoice.invoice_number, `Issued bill ₹${responsePayload.invoice.net_amount} to ${body.patient_name} (${body.patient_type})`);

            res.json(responsePayload);
        } catch (e) {
            console.error("Sale posting error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/sales', async (req, res) => {
        try {
            const d = db();
            const locWhere = sqlLocWhere(req);
            const { search, patient_type, startDate, endDate, status, page = 1, limit = 50 } = req.query;

            let query = `SELECT * FROM pharmacy_sales WHERE 1=1 ${locWhere.clause}`;
            const params = [...locWhere.params];

            if (search) {
                query += ` AND (invoice_number LIKE ? OR patient_name LIKE ? OR uhid LIKE ? OR opd_number LIKE ? OR ipd_number LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
            }
            if (patient_type) {
                query += ` AND patient_type = ?`;
                params.push(patient_type);
            }
            if (status) {
                query += ` AND status = ?`;
                params.push(status);
            }
            if (startDate && endDate) {
                query += ` AND date(sale_date) BETWEEN ? AND ?`;
                params.push(startDate, endDate);
            } else if (startDate) {
                query += ` AND date(sale_date) >= ?`;
                params.push(startDate);
            } else if (endDate) {
                query += ` AND date(sale_date) <= ?`;
                params.push(endDate);
            }

            query += ` ORDER BY date(sale_date) DESC, id DESC`;

            const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
            query += ` LIMIT ${parseInt(limit, 10)} OFFSET ${offset}`;

            const rows = await d.all(query, params);
            res.json({ success: true, sales: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // GET Sales Returns list with filters
    router.get('/sales/returns', async (req, res) => {
        try {
            const d = db();
            const { search, startDate, endDate, limit = 50, page = 1 } = req.query;

            let query = `
                SELECT sr.*,
                       (SELECT COUNT(*) FROM pharmacy_sales_return_items WHERE return_id = sr.id) as item_count,
                       (SELECT COALESCE(SUM(quantity), 0) FROM pharmacy_sales_return_items WHERE return_id = sr.id) as total_qty,
                       (SELECT GROUP_CONCAT(m.name || ' (' || sri.quantity || ')', ', ') 
                        FROM pharmacy_sales_return_items sri 
                        JOIN pharmacy_medicines m ON sri.medicine_id = m.id 
                        WHERE sri.return_id = sr.id) as items_summary
                FROM pharmacy_sales_returns sr
                WHERE 1=1
            `;
            const params = [];

            if (search) {
                query += ` AND (sr.return_number LIKE ? OR sr.invoice_number LIKE ? OR sr.patient_name LIKE ? OR sr.uhid LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
            }
            if (startDate && endDate) {
                query += ` AND date(sr.return_date) BETWEEN ? AND ?`;
                params.push(startDate, endDate);
            } else if (startDate) {
                query += ` AND date(sr.return_date) >= ?`;
                params.push(startDate);
            } else if (endDate) {
                query += ` AND date(sr.return_date) <= ?`;
                params.push(endDate);
            }

            query += ` ORDER BY sr.return_date DESC, sr.id DESC`;
            const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
            query += ` LIMIT ${parseInt(limit, 10)} OFFSET ${offset}`;

            const returns = await d.all(query, params);
            res.json({ success: true, returns });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // GET single Sales Return detail for viewing / printing receipt
    router.get('/sales/returns/:id', async (req, res) => {
        try {
            const d = db();
            const ret = await d.get(`
                SELECT sr.*, s.sale_date, s.net_amount as original_net_amount, s.payment_mode as original_payment_mode,
                       s.patient_type, s.ipd_number, s.doctor_name
                FROM pharmacy_sales_returns sr
                LEFT JOIN pharmacy_sales s ON sr.sale_id = s.id
                WHERE sr.id = ? OR sr.return_number = ?
            `, [req.params.id, req.params.id]);

            if (!ret) return res.status(404).json({ success: false, message: 'Sales return not found' });

            const items = await d.all(`
                SELECT sri.*, m.name as medicine_name, m.medicine_code, m.issue_unit, psi.rate as original_rate,
                       psi.discount_percent, psi.gst_rate
                FROM pharmacy_sales_return_items sri
                LEFT JOIN pharmacy_medicines m ON sri.medicine_id = m.id
                LEFT JOIN pharmacy_sale_items psi ON sri.sale_item_id = psi.id
                WHERE sri.return_id = ?
            `, [ret.id]);

            res.json({ success: true, return_record: ret, items });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/sales/:id', async (req, res) => {
        try {
            const d = db();
            const sale = await d.get('SELECT * FROM pharmacy_sales WHERE id = ? OR invoice_number = ?', [req.params.id, req.params.id]);
            if (!sale) return res.status(404).json({ success: false, message: 'Invoice not found' });
            if (!isSameLocationRecord(req, sale.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Invoice belongs to a different environment/location.' });
            }

            const items = await d.all('SELECT * FROM pharmacy_sale_items WHERE sale_id = ?', [sale.id]);
            const payments = await d.all('SELECT * FROM pharmacy_payments WHERE reference_no = ?', [sale.invoice_number]);

            res.json({ success: true, sale, items, payments });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Cancel Invoice with complete reversal
    router.post('/sales/:id/cancel', async (req, res) => {
        try {
            const d = db();
            const { reason, username } = req.body;
            const saleId = req.params.id;

            if (!reason || !reason.trim()) return res.status(400).json({ success: false, message: 'Cancellation reason is required' });

            const sale = await d.get('SELECT * FROM pharmacy_sales WHERE id = ? OR invoice_number = ?', [saleId, saleId]);
            if (!sale) return res.status(404).json({ success: false, message: 'Invoice not found' });
            if (!isSameLocationRecord(req, sale.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Invoice belongs to a different environment/location.' });
            }

            if (sale.status === 'Cancelled') {
                return res.status(400).json({ success: false, message: 'Invoice is already cancelled' });
            }

            await d.run('BEGIN TRANSACTION');

            // 1. Mark sale as Cancelled
            await d.run(`
                UPDATE pharmacy_sales SET 
                    status = 'Cancelled', cancellation_reason = ?, cancelled_by = ?, cancelled_at = datetime('now', 'localtime')
                WHERE id = ?
            `, [reason.trim(), username || 'ADMIN', sale.id]);

            // 2. Reverse batch stock and log inventory ledger (only for unreturned quantity)
            const items = await d.all('SELECT * FROM pharmacy_sale_items WHERE sale_id = ?', [sale.id]);
            for (const it of items) {
                const batch = await d.get('SELECT * FROM pharmacy_batches WHERE id = ?', [it.batch_id]);
                if (batch) {
                    const restoreQty = it.quantity - (it.returned_qty || 0);
                    if (restoreQty > 0) {
                        const newStock = batch.current_stock + restoreQty;
                        await d.run('UPDATE pharmacy_batches SET current_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newStock, batch.id]);

                        await d.run(`
                            INSERT INTO pharmacy_inventory_ledger 
                            (medicine_id, batch_id, transaction_type, reference_type, reference_no, reference_id,
                             qty_change, balance_after, unit_rate, notes, created_by)
                            VALUES (?, ?, 'STOCK_ADJUSTMENT', 'CANCEL_INVOICE', ?, ?, ?, ?, ?, 'Bill cancellation reversal', ?)
                        `, [it.medicine_id, batch.id, sale.invoice_number, sale.id, restoreQty, newStock, it.rate, username || 'ADMIN']);
                    }
                }
            }

            // 3. Reverse IPD service charge if applicable
            if (sale.patient_type === 'IPD' && sale.ipd_number) {
                await d.run(`
                    DELETE FROM ipd_patient_services 
                    WHERE ipd_number = ? AND service_name LIKE ? AND COALESCE(location_id, ?) = ?
                `, [sale.ipd_number, `%${sale.invoice_number}%`, getReqLocationId(req), getReqLocationId(req)]);
            }

            await d.run('COMMIT');

            await logAudit(username, 'CANCEL_INVOICE', 'SALE', sale.id, sale.invoice_number, `Cancelled bill: ${reason.trim()}`);

            res.json({ success: true, message: 'Invoice cancelled and stock reversed successfully' });
        } catch (e) {
            try { await db().run('ROLLBACK'); } catch(re){}
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Sales Return
    router.post('/sales/return', async (req, res) => {
        try {
            const d = db();
            const { sale_id, items, reason, stock_action, refund_mode, username } = req.body;

            if (!sale_id || !items || !items.length) {
                return res.status(400).json({ success: false, message: 'Sale and return items required' });
            }

            const sale = await d.get('SELECT * FROM pharmacy_sales WHERE id = ? OR invoice_number = ?', [sale_id, sale_id]);
            if (!sale) return res.status(404).json({ success: false, message: 'Original invoice not found' });
            if (!isSameLocationRecord(req, sale.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Invoice belongs to a different environment/location.' });
            }
            const locId = getReqLocationId(req);

            if (sale.status === 'Cancelled') {
                return res.status(400).json({ success: false, message: 'Cancelled bills cannot be returned' });
            }

            await d.run('BEGIN TRANSACTION');

            const returnNo = await getNextNumber('return_prefix', 'return_next_number', 'SR-2026-');
            let totalRefund = 0;

            const retHeaderRes = await d.run(`
                INSERT INTO pharmacy_sales_returns 
                (return_number, sale_id, invoice_number, return_date, patient_name, uhid,
                 refund_amount, refund_mode, reason, stock_action, created_by, location_id)
                VALUES (?, ?, ?, datetime('now', 'localtime'), ?, ?, 0, ?, ?, ?, ?, ?)
            `, [
                returnNo, sale.id, sale.invoice_number, sale.patient_name, sale.uhid,
                refund_mode || 'Cash', reason || 'Patient medicine return', stock_action || 'Restock', username || 'PHARMACIST', locId
            ]);

            const returnId = retHeaderRes.lastID;

            for (const it of items) {
                const sItem = await d.get('SELECT * FROM pharmacy_sale_items WHERE id = ? AND sale_id = ?', [it.sale_item_id, sale.id]);
                if (!sItem) throw new Error(`Sale item #${it.sale_item_id} not found in this bill`);

                const retQty = parseInt(it.quantity, 10) || 0;
                if (retQty <= 0) continue;

                const eligibleQty = sItem.quantity - (sItem.returned_qty || 0);
                if (retQty > eligibleQty) {
                    throw new Error(`Cannot return ${retQty} units of ${sItem.medicine_name}. Maximum eligible: ${eligibleQty}`);
                }

                const unitLineTotal = sItem.quantity > 0 ? (sItem.line_total / sItem.quantity) : sItem.rate;
                const refundRate = sItem.rate;
                const lineRefund = Math.round(unitLineTotal * retQty * 100) / 100;
                const totalTaxOnItem = (sItem.cgst_amount || 0) + (sItem.sgst_amount || 0) + (sItem.igst_amount || 0);
                const taxRefund = sItem.quantity > 0 ? Math.round((totalTaxOnItem / sItem.quantity) * retQty * 100) / 100 : 0;
                totalRefund += lineRefund;

                // Insert return item
                await d.run(`
                    INSERT INTO pharmacy_sales_return_items 
                    (return_id, sale_item_id, medicine_id, batch_id, batch_number, quantity, refund_rate, tax_refund, total_refund)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [returnId, sItem.id, sItem.medicine_id, sItem.batch_id, sItem.batch_number, retQty, refundRate, taxRefund, lineRefund]);

                // Update sale item returned qty
                await d.run('UPDATE pharmacy_sale_items SET returned_qty = returned_qty + ? WHERE id = ?', [retQty, sItem.id]);

                // Restock batch if stock_action is Restock
                if (stock_action !== 'Discard') {
                    const batch = await d.get('SELECT * FROM pharmacy_batches WHERE id = ?', [sItem.batch_id]);
                    if (batch) {
                        const newStock = batch.current_stock + retQty;
                        await d.run('UPDATE pharmacy_batches SET current_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [newStock, batch.id]);

                        await d.run(`
                            INSERT INTO pharmacy_inventory_ledger 
                            (medicine_id, batch_id, transaction_type, reference_type, reference_no, reference_id,
                             qty_change, balance_after, unit_rate, notes, created_by)
                            VALUES (?, ?, 'SALE_RETURN', 'SALES_RETURN', ?, ?, ?, ?, ?, 'Restocked from sales return', ?)
                        `, [sItem.medicine_id, batch.id, returnNo, returnId, retQty, newStock, refundRate, username || 'PHARMACIST']);
                    }
                }
            }

            // Update header refund total
            await d.run('UPDATE pharmacy_sales_returns SET refund_amount = ? WHERE id = ?', [totalRefund, returnId]);

            // Check if all items in bill are now fully returned
            const remainingCheck = await d.get('SELECT COUNT(*) as unreturned FROM pharmacy_sale_items WHERE sale_id = ? AND quantity > returned_qty', [sale.id]);
            if (remainingCheck && remainingCheck.unreturned === 0) {
                await d.run("UPDATE pharmacy_sales SET status = 'Returned' WHERE id = ?", [sale.id]);
            }

            // Payment refund record only if actual cash/bank payout is specified
            const actualRefundModes = ['Cash', 'UPI', 'Bank', 'Card'];
            if (actualRefundModes.includes(refund_mode) && totalRefund > 0) {
                let recNo = null;
                let refundPayInserted = false;
                for (let retry = 0; retry < 5 && !refundPayInserted; retry++) {
                    recNo = await generateReceiptNumber('REFUND');
                    try {
                        await d.run(`
                            INSERT INTO pharmacy_payments 
                            (receipt_number, payment_type, reference_type, reference_no, reference_id, party_type,
                             party_id, party_name, amount, payment_mode, payment_date, notes, received_by)
                            VALUES (?, 'REFUND', 'SALES_RETURN', ?, ?, 'PATIENT', ?, ?, ?, ?, date('now', 'localtime'), 'Refund for returned medicines', ?)
                        `, [
                            recNo, returnNo, returnId, sale.uhid || '', sale.patient_name, totalRefund,
                            refund_mode, username || 'PHARMACIST'
                        ]);
                        refundPayInserted = true;
                    } catch (payErr) {
                        if (payErr.message && payErr.message.includes('UNIQUE constraint failed: pharmacy_payments.receipt_number')) {
                            continue;
                        }
                        throw payErr;
                    }
                }
                if (!refundPayInserted) {
                    throw new Error('Failed to generate unique refund receipt number.');
                }
            }

            await d.run('COMMIT');

            await logAudit(username, 'SALES_RETURN', 'SALE', sale.id, returnNo, `Processed return ₹${totalRefund} for ${sale.patient_name}`);

            res.json({ success: true, message: 'Sales return processed', return_number: returnNo, refund_amount: totalRefund, return_id: returnId });
        } catch (e) {
            try { await db().run('ROLLBACK'); } catch(re){}
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 7. OPD & IPD INTEGRATION APIS
    // =========================================================================

    // Patient unified search across HIMS
    router.get('/patient/search', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const { q } = req.query;
            if (!q || !q.trim()) return res.json({ success: true, patients: [] });

            const term = q.trim();
            const results = await d.all(`
                SELECT p.uhid, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.city,
                       opd.opd_number, opd.doctor_id as opd_doctor_id, opd.department_id as opd_dept_id,
                       ipd.ipd_number, ipd.ward, ipd.bed_number, ipd.status as ipd_status
                FROM patients p
                LEFT JOIN (
                    SELECT uhid, opd_number, doctor_id, department_id 
                    FROM opd_visits 
                    WHERE location_id = ?
                    ORDER BY created_at DESC LIMIT 1
                ) opd ON p.uhid = opd.uhid
                LEFT JOIN (
                    SELECT uhid, ipd_number, ward, bed_number, status 
                    FROM ipd_admissions 
                    WHERE status = 'Admitted' AND location_id = ?
                    ORDER BY admission_date DESC LIMIT 1
                ) ipd ON p.uhid = ipd.uhid
                WHERE p.location_id = ?
                  AND (p.uhid LIKE ? OR p.patient_name LIKE ? OR p.phone LIKE ?
                   OR p.uhid IN (SELECT uhid FROM opd_visits WHERE location_id = ? AND opd_number LIKE ?)
                   OR p.uhid IN (SELECT uhid FROM ipd_admissions WHERE location_id = ? AND ipd_number LIKE ?))
                LIMIT 20
            `, [locId, locId, locId, `%${term}%`, `%${term}%`, `%${term}%`, locId, `%${term}%`, locId, `%${term}%`]);

            res.json({ success: true, patients: results });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Inpatient Admissions list with search, filters, and metadata
    router.get('/ipd/admissions', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const { q, search, department, ward, date, status } = req.query;
            const searchTerm = (q || search || '').trim();
            const filterDept = (department || '').trim();
            const filterWard = (ward || '').trim();
            const filterDate = (date || '').trim();
            const filterStatus = (status || 'Admitted').trim();

            let whereClauses = ['a.location_id = ?', 'p.location_id = ?'];
            let params = [locId, locId];

            // Status filter: defaults to 'Admitted' (active admissions)
            if (filterStatus && filterStatus !== 'ALL') {
                whereClauses.push('a.status = ?');
                params.push(filterStatus);
            }

            // Search by patient name, UHID, IPD number, ward, bed, doctor
            if (searchTerm) {
                whereClauses.push(`(
                    p.patient_name LIKE ? OR 
                    a.uhid LIKE ? OR 
                    a.ipd_number LIKE ? OR 
                    a.ward LIKE ? OR 
                    a.bed_number LIKE ? OR 
                    doc.name LIKE ?
                )`);
                const termPattern = `%${searchTerm}%`;
                params.push(termPattern, termPattern, termPattern, termPattern, termPattern, termPattern);
            }

            // Department filter
            if (filterDept && filterDept !== 'ALL') {
                whereClauses.push('(d.name = ? OR a.department_id = ?)');
                params.push(filterDept, filterDept);
            }

            // Ward filter
            if (filterWard && filterWard !== 'ALL') {
                if (filterWard === 'Not Assigned') {
                    whereClauses.push("(a.ward IS NULL OR a.ward = '')");
                } else {
                    whereClauses.push('a.ward = ?');
                    params.push(filterWard);
                }
            }

            // Admission date filter (e.g. YYYY-MM-DD)
            if (filterDate) {
                whereClauses.push("DATE(a.admission_date) = ?");
                params.push(filterDate);
            }

            const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

            const admissions = await d.all(`
                SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.admission_date, a.status, a.discharge_date,
                       p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address, p.city, p.patient_category,
                       d.name as department, d.name as department_name, 
                       doc.name as attending_doctor, doc.name as doctor_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                ${whereSql}
                ORDER BY a.admission_date DESC
            `, params);

            // Fetch distinct active departments and wards for filter dropdowns
            const departments = await d.all(`
                SELECT DISTINCT d.name 
                FROM ipd_admissions a
                JOIN departments d ON a.department_id = d.id
                WHERE a.status = 'Admitted' AND a.location_id = ? AND d.name IS NOT NULL
                ORDER BY d.name
            `, [locId]);

            const wards = await d.all(`
                SELECT DISTINCT a.ward 
                FROM ipd_admissions a
                WHERE a.status = 'Admitted' AND a.location_id = ? AND a.ward IS NOT NULL AND a.ward != ''
                ORDER BY a.ward
            `, [locId]);

            // Total count of all currently active admitted inpatients in the hospital
            const countRow = await d.get(`SELECT COUNT(*) as active_count FROM ipd_admissions WHERE status = 'Admitted' AND location_id = ?`, [locId]);

            res.json({
                success: true,
                total_active: countRow ? countRow.active_count : admissions.length,
                filtered_count: admissions.length,
                departments: departments.map(d => d.name),
                wards: wards.map(w => w.ward),
                admissions
            });
        } catch (e) {
            console.error("GET /api/pharmacy/ipd/admissions error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Single Inpatient Admission Details
    router.get('/ipd/admissions/:ipd_number', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const ipdNumber = req.params.ipd_number;
            const admission = await d.get(`
                SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.admission_date, a.status, a.discharge_date,
                       a.location_id, p.location_id as patient_location_id,
                       p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address, p.city, p.patient_category,
                       p.guardian_name, p.guardian_relation,
                       d.name as department, d.name as department_name, 
                       doc.name as attending_doctor, doc.name as doctor_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE a.ipd_number = ?
            `, [ipdNumber]);

            if (!admission) {
                return res.status(404).json({ success: false, message: 'Inpatient admission record not found' });
            }
            if (!isSameLocationRecord(req, admission.location_id ?? admission.patient_location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: IPD admission belongs to a different environment/location.' });
            }

            // Linked pharmacy sales / medicine issues for this IPD admission
            const issuedMedicines = await d.all(`
                SELECT s.invoice_number, s.sale_date, s.sale_date as invoice_date, s.net_amount, s.payment_status,
                       i.medicine_name, i.quantity, i.unit, i.rate, i.rate as sale_rate, i.line_total, i.line_total as total_amount, i.batch_number
                FROM pharmacy_sales s
                JOIN pharmacy_sale_items i ON s.id = i.sale_id
                WHERE (s.ipd_number = ? OR (s.uhid = ? AND s.patient_type = 'IPD')) AND s.location_id = ?
                ORDER BY s.sale_date DESC
                LIMIT 20
            `, [ipdNumber, admission.uhid, locId]);

            res.json({
                success: true,
                admission,
                issued_medicines: issuedMedicines,
                medicine_issues: issuedMedicines
            });
        } catch (e) {
            console.error("GET /api/pharmacy/ipd/admissions/:ipd_number error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Patient Medicine History / Statement
    router.get('/patient/:uhid/history', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const uhid = req.params.uhid;

            const pat = await d.get('SELECT uhid, location_id FROM patients WHERE uhid = ?', [uhid]);
            if (pat && !isSameLocationRecord(req, pat.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to a different environment/location.' });
            }

            const sales = await d.all(`
                SELECT s.invoice_number, s.sale_date, s.patient_type, s.opd_number, s.ipd_number,
                       s.net_amount, s.payment_status,
                       i.medicine_name, i.batch_number, i.quantity, i.unit, i.rate, i.line_total, i.returned_qty
                FROM pharmacy_sales s
                JOIN pharmacy_sale_items i ON s.id = i.sale_id
                WHERE s.uhid = ? AND s.location_id = ?
                ORDER BY s.sale_date DESC
            `, [uhid, locId]);

            res.json({ success: true, history: sales });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 8. PRESCRIPTION MANAGEMENT APIS
    // =========================================================================

    // =========================================================================
    // 8. PRESCRIPTION MANAGEMENT & DISPENSING REGISTER APIS
    // =========================================================================

    // List prescriptions from doctor_prescriptions with search, multi-criteria filters, and stats
    router.get('/prescriptions', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const {
                q, search, status, uhid, patient_type, encounter_type,
                department, doctor, startDate, endDate, date_from, date_to
            } = req.query;

            const searchTerm = (q || search || '').trim();
            const filterType = (patient_type || encounter_type || 'ALL').trim();
            const filterStatus = (status || 'ALL').trim();
            const filterDept = (department || 'ALL').trim();
            const filterDoc = (doctor || 'ALL').trim();
            const fromDate = (startDate || date_from || '').trim();
            const toDate = (endDate || date_to || '').trim();

            let whereClauses = ['COALESCE(dp.location_id, p.location_id) = ?'];
            let params = [locId];

            // Status filter (by default exclude Drafts unless explicitly requested)
            if (filterStatus && filterStatus !== 'ALL') {
                if (filterStatus === 'Pending' || filterStatus === 'Submitted') {
                    whereClauses.push("(dp.status = 'Submitted' OR dp.status = 'Pending')");
                } else {
                    whereClauses.push('dp.status = ?');
                    params.push(filterStatus);
                }
            } else {
                whereClauses.push("dp.status != 'Draft'");
            }

            if (filterType && filterType !== 'ALL') {
                whereClauses.push('dp.encounter_type = ?');
                params.push(filterType);
            }

            if (uhid) {
                whereClauses.push('dp.uhid = ?');
                params.push(uhid);
            }

            if (searchTerm) {
                whereClauses.push(`(
                    dp.prescription_number LIKE ? OR
                    dp.patient_name LIKE ? OR
                    dp.uhid LIKE ? OR
                    dp.opd_number LIKE ? OR
                    dp.ipd_number LIKE ? OR
                    dp.doctor_name LIKE ? OR
                    dp.diagnosis LIKE ?
                )`);
                const p = `%${searchTerm}%`;
                params.push(p, p, p, p, p, p, p);
            }

            if (filterDept && filterDept !== 'ALL') {
                whereClauses.push('(dp.department_name = ? OR dept.name = ?)');
                params.push(filterDept, filterDept);
            }

            if (filterDoc && filterDoc !== 'ALL') {
                whereClauses.push('(dp.doctor_name = ? OR dp.doctor_name LIKE ?)');
                params.push(filterDoc, `%${filterDoc}%`);
            }

            if (fromDate) {
                whereClauses.push('date(dp.prescription_date) >= date(?)');
                params.push(fromDate);
            }

            if (toDate) {
                whereClauses.push('date(dp.prescription_date) <= date(?)');
                params.push(toDate);
            }

            const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

            const prescriptions = await d.all(`
                SELECT dp.*, 
                       p.gender, p.age, p.phone, p.address,
                       COALESCE(dp.department_name, dept.name, 'General') as department,
                       COUNT(dpi.id) as total_items,
                       COALESCE(SUM(dpi.quantity), 0) as total_prescribed_qty,
                       COALESCE(SUM(dpi.issued_quantity), 0) as total_dispensed_qty
                FROM doctor_prescriptions dp
                JOIN patients p ON dp.uhid = p.uhid
                LEFT JOIN departments dept ON dp.department_id = dept.id
                LEFT JOIN doctor_prescription_items dpi ON dp.id = dpi.prescription_id
                ${whereSql}
                GROUP BY dp.id
                ORDER BY dp.prescription_date DESC, dp.id DESC
            `, params);

            // Fetch overall summary KPI counts
            const stats = await d.get(`
                SELECT 
                    COUNT(*) as total,
                    SUM(CASE WHEN dp.status IN ('Submitted', 'Pending') THEN 1 ELSE 0 END) as pending_count,
                    SUM(CASE WHEN dp.status = 'Partially Dispensed' THEN 1 ELSE 0 END) as partial_count,
                    SUM(CASE WHEN dp.status = 'Fully Dispensed' THEN 1 ELSE 0 END) as full_count,
                    COUNT(DISTINCT dp.doctor_name) as doctor_count
                FROM doctor_prescriptions dp
                JOIN patients p ON dp.uhid = p.uhid
                WHERE dp.status != 'Draft' AND COALESCE(dp.location_id, p.location_id) = ?
            `, [locId]);

            // Distinct departments & doctors for filter dropdowns
            const depts = await d.all(`
                SELECT DISTINCT COALESCE(dp.department_name, dept.name) as name
                FROM doctor_prescriptions dp
                JOIN patients p ON dp.uhid = p.uhid
                LEFT JOIN departments dept ON dp.department_id = dept.id
                WHERE dp.status != 'Draft' AND COALESCE(dp.location_id, p.location_id) = ?
                  AND (dp.department_name IS NOT NULL OR dept.name IS NOT NULL)
            `, [locId]);

            const doctors = await d.all(`
                SELECT DISTINCT dp.doctor_name as name
                FROM doctor_prescriptions dp
                JOIN patients p ON dp.uhid = p.uhid
                WHERE dp.status != 'Draft' AND COALESCE(dp.location_id, p.location_id) = ?
                  AND dp.doctor_name IS NOT NULL AND dp.doctor_name != ''
                ORDER BY dp.doctor_name
            `, [locId]);

            res.json({
                success: true,
                total_count: (stats && stats.total) || prescriptions.length,
                filtered_count: prescriptions.length,
                pending_count: (stats && stats.pending_count) || 0,
                partial_count: (stats && stats.partial_count) || 0,
                full_count: (stats && stats.full_count) || 0,
                doctor_count: (stats && stats.doctor_count) || 0,
                departments: depts.map(d => d.name).filter(Boolean),
                doctors: doctors.map(doc => doc.name).filter(Boolean),
                prescriptions
            });
        } catch (e) {
            console.error("GET /api/pharmacy/prescriptions error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Single Prescription Details with Patient, Items, FEFO Batches, and Dispensing History
    router.get('/prescriptions/:id', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const id = req.params.id;
            const rx = await d.get(`
                SELECT dp.*, 
                       COALESCE(dp.location_id, p.location_id) as effective_location_id,
                       p.gender, p.age, p.phone, p.address, p.city, p.patient_category,
                       COALESCE(dp.department_name, dept.name, 'General') as department
                FROM doctor_prescriptions dp
                JOIN patients p ON dp.uhid = p.uhid
                LEFT JOIN departments dept ON dp.department_id = dept.id
                WHERE dp.id = ? OR dp.prescription_number = ?
            `, [id, id]);

            if (!rx) {
                return res.status(404).json({ success: false, message: 'Prescription record not found' });
            }
            if (!isSameLocationRecord(req, rx.effective_location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Prescription belongs to a different environment/location.' });
            }

            // If IPD, fetch ward and bed number
            if (rx.encounter_type === 'IPD' && rx.ipd_number) {
                const adm = await d.get('SELECT ward, bed_number FROM ipd_admissions WHERE ipd_number = ? AND location_id = ?', [rx.ipd_number, locId]);
                rx.ward = adm ? (adm.ward || 'Not Assigned') : 'Not Assigned';
                rx.bed_number = adm ? (adm.bed_number || 'Not Assigned') : 'Not Assigned';
            } else {
                rx.ward = 'N/A (OPD)';
                rx.bed_number = 'N/A (OPD)';
            }

            // Fetch prescribed items
            const rawItems = await d.all(`
                SELECT * FROM doctor_prescription_items 
                WHERE prescription_id = ? 
                ORDER BY id ASC
            `, [rx.id]);

            const items = [];
            for (const it of rawItems) {
                const prescribedQty = it.quantity || 1;
                const dispensedQty = it.issued_quantity || 0;
                const remainingQty = Math.max(0, prescribedQty - dispensedQty);

                // Find matching medicine ID and GST
                let medId = it.medicine_id;
                let gstRate = 12.0;
                if (medId) {
                    const med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [medId]);
                    if (med && med.gst_rate !== null && med.gst_rate !== undefined) gstRate = med.gst_rate;
                } else {
                    const med = await d.get('SELECT * FROM pharmacy_medicines WHERE name = ? COLLATE NOCASE', [it.medicine_name]);
                    if (med) {
                        medId = med.id;
                        if (med.gst_rate !== null && med.gst_rate !== undefined) gstRate = med.gst_rate;
                    }
                }

                // Available FEFO stock from pharmacy_batches
                let availableBatches = [];
                let totalAvailableStock = 0;
                if (medId) {
                    availableBatches = await d.all(`
                        SELECT id as batch_id, batch_number, expiry_date, current_stock as available_stock,
                               mrp_per_unit as mrp, sale_rate_per_unit as sale_price, purchase_rate_per_unit
                        FROM pharmacy_batches
                        WHERE medicine_id = ? AND current_stock > 0 AND status = 'Active'
                          AND date(expiry_date) >= date('now', 'localtime')
                        ORDER BY date(expiry_date) ASC, id ASC
                    `, [medId]);
                    totalAvailableStock = availableBatches.reduce((sum, b) => sum + b.available_stock, 0);
                }

                items.push({
                    ...it,
                    prescribed_quantity: prescribedQty,
                    dispensed_quantity: dispensedQty,
                    remaining_quantity: remainingQty,
                    available_stock: totalAvailableStock,
                    available_batches: availableBatches,
                    gst_rate: gstRate,
                    is_stocked: totalAvailableStock > 0
                });
            }

            // Fetch linked dispensing sales invoices and payments
            const dispensingHistory = await d.all(`
                SELECT s.id, s.invoice_number, s.sale_date, s.net_amount, s.payment_status,
                       i.medicine_name, i.batch_number, i.quantity, i.rate, i.line_total
                FROM pharmacy_sales s
                JOIN pharmacy_sale_items i ON s.id = i.sale_id
                WHERE ((s.order_source = 'DOCTOR_RX' AND s.order_id = ?)
                   OR s.prescription_no = ?
                   OR s.order_number = ?) AND s.location_id = ?
                ORDER BY s.sale_date DESC, s.id DESC
            `, [rx.id, rx.prescription_number, rx.prescription_number, locId]);

            rx.items = items;
            rx.dispensing_history = dispensingHistory;

            res.json({
                success: true,
                prescription: rx,
                items,
                dispensing_history: dispensingHistory
            });
        } catch (e) {
            console.error("GET /api/pharmacy/prescriptions/:id error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Dedicated Atomic Prescription Dispensing Endpoint
    router.post('/prescriptions/:id/dispense', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const rxId = req.params.id;
            const { items, payment_mode, paid_amount, notes, username } = req.body;

            if (!items || !items.length) {
                return res.status(400).json({ success: false, message: 'No items selected for dispensing' });
            }

            const rx = await d.get(`
                SELECT dp.*, COALESCE(dp.location_id, p.location_id) as effective_location_id
                FROM doctor_prescriptions dp
                LEFT JOIN patients p ON dp.uhid = p.uhid
                WHERE dp.id = ?
            `, [rxId]);
            if (!rx) {
                return res.status(404).json({ success: false, message: 'Prescription not found' });
            }
            if (!isSameLocationRecord(req, rx.effective_location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Prescription belongs to a different environment/location.' });
            }

            if (rx.status === 'Draft') {
                return res.status(403).json({ success: false, message: 'Draft prescriptions cannot be dispensed. Prescribing doctor must authorize first.' });
            }

            if (rx.status === 'Fully Dispensed' || rx.status === 'Cancelled' || rx.status === 'Discontinued') {
                return res.status(400).json({ success: false, message: `Cannot dispense prescription with status '${rx.status}'` });
            }

            // 1. Validate Items & Batch Stock
            const validatedItems = [];
            for (const itm of items) {
                const issueQty = parseInt(itm.issue_quantity, 10);
                if (isNaN(issueQty) || issueQty <= 0) continue;

                const rxItem = await d.get('SELECT * FROM doctor_prescription_items WHERE id = ? AND prescription_id = ?', [itm.item_id, rx.id]);
                if (!rxItem) {
                    return res.status(400).json({ success: false, message: `Prescription item ID ${itm.item_id} not found` });
                }

                const remainingQty = Math.max(0, (rxItem.quantity || 0) - (rxItem.issued_quantity || 0));
                if (issueQty > remainingQty) {
                    return res.status(400).json({
                        success: false,
                        message: `Cannot dispense ${issueQty} units of ${rxItem.medicine_name}. Only ${remainingQty} units remaining in this prescription.`
                    });
                }

                const batch = await d.get(`
                    SELECT *, current_stock as available_stock, sale_rate_per_unit as sale_price, mrp_per_unit as mrp 
                    FROM pharmacy_batches WHERE id = ?
                `, [itm.batch_id]);

                if (!batch) {
                    return res.status(400).json({ success: false, message: `Selected batch ID ${itm.batch_id} not found` });
                }

                if (batch.status !== 'Active') {
                    return res.status(400).json({ success: false, message: `Batch ${batch.batch_number} is blocked or inactive.` });
                }

                const expDate = new Date(batch.expiry_date);
                const today = new Date();
                today.setHours(0,0,0,0);
                if (expDate < today) {
                    return res.status(400).json({ success: false, message: `Batch ${batch.batch_number} has expired (${batch.expiry_date}) and cannot be dispensed.` });
                }

                if (batch.current_stock < issueQty) {
                    return res.status(400).json({
                        success: false,
                        message: `Insufficient stock in batch ${batch.batch_number}. Available: ${batch.current_stock}, Requested: ${issueQty}`
                    });
                }

                const med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [batch.medicine_id]);
                const gstRate = (med && med.gst_rate !== null && med.gst_rate !== undefined) ? med.gst_rate : 12.0;
                const saleRate = itm.rate ? parseFloat(itm.rate) : (batch.sale_rate_per_unit || batch.mrp_per_unit);

                const taxableUnit = saleRate / (1 + (gstRate / 100));
                const lineGross = saleRate * issueQty;
                const lineTaxable = taxableUnit * issueQty;
                const lineGst = lineGross - lineTaxable;

                validatedItems.push({
                    rx_item_id: rxItem.id,
                    medicine_id: batch.medicine_id,
                    medicine_name: rxItem.medicine_name,
                    medicine_code: med ? med.item_code : '',
                    batch_id: batch.id,
                    batch_number: batch.batch_number,
                    expiry_date: batch.expiry_date,
                    issue_qty: issueQty,
                    rate: saleRate,
                    gst_rate: gstRate,
                    line_gross: lineGross,
                    line_taxable: lineTaxable,
                    line_gst: lineGst,
                    line_total: lineGross
                });
            }

            if (!validatedItems.length) {
                return res.status(400).json({ success: false, message: 'Please specify at least one valid item and quantity to dispense' });
            }

            // 2. Perform Atomic Dispensing & Stock Update Transaction
            await d.run('BEGIN TRANSACTION');

            try {
                let grossTotal = 0;
                let gstTotal = 0;
                let netTotal = 0;

                for (const vi of validatedItems) {
                    grossTotal += vi.line_gross;
                    gstTotal += vi.line_gst;
                    netTotal += vi.line_total;

                    // Deduct stock
                    await d.run(`
                        UPDATE pharmacy_batches 
                        SET current_stock = current_stock - ? 
                        WHERE id = ?
                    `, [vi.issue_qty, vi.batch_id]);

                    // Update issued quantity in prescription items
                    await d.run(`
                        UPDATE doctor_prescription_items 
                        SET issued_quantity = issued_quantity + ? 
                        WHERE id = ?
                    `, [vi.issue_qty, vi.rx_item_id]);

                    // Record stock ledger movement in pharmacy_inventory_ledger
                    const updatedBatch = await d.get('SELECT current_stock FROM pharmacy_batches WHERE id = ?', [vi.batch_id]);
                    const remStock = updatedBatch ? updatedBatch.current_stock : 0;
                    await d.run(`
                        INSERT INTO pharmacy_inventory_ledger 
                        (medicine_id, batch_id, transaction_type, reference_type, reference_no, reference_id,
                         qty_change, balance_after, unit_rate, notes, created_by)
                        VALUES (?, ?, 'SALE_DISPENSE', 'PRESCRIPTION_DISPENSE', ?, ?, ?, ?, ?, ?, ?)
                    `, [
                        vi.medicine_id, vi.batch_id, rx.prescription_number, rx.id, -vi.issue_qty,
                        remStock, vi.rate, `Doctor prescription ${rx.prescription_number} dispensing`, username || 'PHARMACIST'
                    ]);
                }

                // Check overall prescription completion status
                const allRxItems = await d.all('SELECT quantity, issued_quantity FROM doctor_prescription_items WHERE prescription_id = ?', [rx.id]);
                const allCompleted = allRxItems.every(i => (i.issued_quantity || 0) >= (i.quantity || 0));
                const newStatus = allCompleted ? 'Fully Dispensed' : 'Partially Dispensed';

                await d.run('UPDATE doctor_prescriptions SET status = ? WHERE id = ?', [newStatus, rx.id]);

                // Create Pharmacy Sales Invoice
                const invNo = await getNextInvoiceNumber();
                const paidAmt = (paid_amount !== undefined && paid_amount !== null) ? parseFloat(paid_amount) : netTotal;
                const balAmt = Math.max(0, netTotal - paidAmt);
                const payStatus = balAmt <= 0 ? 'Paid' : (paidAmt > 0 ? 'Partial' : 'Pending');

                let wardBedStr = '';
                if (rx.encounter_type === 'IPD' && rx.ipd_number) {
                    const adm = await d.get('SELECT ward, bed_number FROM ipd_admissions WHERE ipd_number = ? AND location_id = ?', [rx.ipd_number, locId]);
                    if (adm) wardBedStr = `${adm.ward || ''} / ${adm.bed_number || ''}`.trim();
                }

                const resSale = await d.run(`
                    INSERT INTO pharmacy_sales 
                    (invoice_number, sale_date, patient_type, uhid, patient_name,
                     opd_number, ipd_number, doctor_id, doctor_name, ward_bed,
                     prescription_no, gross_amount, discount_amount, taxable_amount,
                     cgst_amount, sgst_amount, igst_amount, round_off, net_amount,
                     paid_amount, balance_amount, payment_mode, payment_status,
                     status, billed_by, order_source, order_id, order_number, location_id)
                    VALUES (?, datetime('now', 'localtime'), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, 'Completed', ?, 'DOCTOR_RX', ?, ?, ?)
                `, [
                    invNo, rx.encounter_type || 'OPD', rx.uhid, rx.patient_name,
                    rx.opd_number || null, rx.ipd_number || null, rx.doctor_id || null, rx.doctor_name || '', wardBedStr,
                    rx.prescription_number, grossTotal, (netTotal - gstTotal), (gstTotal / 2), (gstTotal / 2),
                    netTotal, paidAmt, balAmt, payment_mode || 'Cash', payStatus,
                    username || 'PHARMACIST', rx.id, rx.prescription_number, locId
                ]);

                const saleId = resSale.lastID;

                // Insert sale line items
                for (const vi of validatedItems) {
                    await d.run(`
                        INSERT INTO pharmacy_sale_items 
                        (sale_id, medicine_id, medicine_code, medicine_name, batch_id, batch_number, expiry_date,
                         quantity, unit, rate, mrp, discount_percent, discount_amount, taxable_amount, gst_rate,
                         cgst_amount, sgst_amount, igst_amount, line_total)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Unit', ?, ?, 0, 0, ?, ?, ?, ?, 0, ?)
                    `, [
                        saleId, vi.medicine_id, vi.medicine_code, vi.medicine_name, vi.batch_id, vi.batch_number, vi.expiry_date,
                        vi.issue_qty, vi.rate, vi.rate, vi.line_taxable, vi.gst_rate, vi.line_gst / 2, vi.line_gst / 2, vi.line_total
                    ]);
                }

                // Generate unique receipt number and insert payment record
                let recNo = null;
                if (paidAmt > 0) {
                    recNo = await generateReceiptNumber('PATIENT_SALE');
                    await d.run(`
                        INSERT INTO pharmacy_payments 
                        (receipt_number, payment_type, reference_type, reference_no, reference_id, party_type,
                         party_id, party_name, amount, payment_mode, payment_date, notes, received_by, location_id)
                        VALUES (?, 'SALE', 'SALE_INVOICE', ?, ?, 'PATIENT', ?, ?, ?, ?, date('now', 'localtime'), 'Prescription dispensing invoice settlement', ?, ?)
                    `, [
                        recNo, invNo, saleId, rx.uhid, rx.patient_name, paidAmt, payment_mode || 'Cash', username || 'PHARMACIST', locId
                    ]);
                }

                await d.run('COMMIT');

                res.json({
                    success: true,
                    message: `Prescription medicines dispensed successfully. Status updated to ${newStatus}.`,
                    invoice_id: saleId,
                    sale_id: saleId,
                    invoice_number: invNo,
                    receipt_number: recNo,
                    prescription_status: newStatus,
                    status: newStatus,
                    net_amount: netTotal
                });

            } catch (txErr) {
                await d.run('ROLLBACK');
                throw txErr;
            }

        } catch (e) {
            console.error("POST /api/pharmacy/prescriptions/:id/dispense error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 9. PAYMENTS & ACCOUNTS APIS
    // =========================================================================

    router.get('/payments', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const { party_type, payment_mode, startDate, endDate } = req.query;
            let query = `SELECT * FROM pharmacy_payments WHERE (party_type != 'PATIENT' OR location_id = ?)`;
            const params = [locId];

            if (party_type) { query += ` AND party_type = ?`; params.push(party_type); }
            if (payment_mode) { query += ` AND payment_mode = ?`; params.push(payment_mode); }
            if (startDate && endDate) {
                query += ` AND date(payment_date) BETWEEN ? AND ?`;
                params.push(startDate, endDate);
            } else if (startDate) {
                query += ` AND date(payment_date) >= ?`;
                params.push(startDate);
            } else if (endDate) {
                query += ` AND date(payment_date) <= ?`;
                params.push(endDate);
            }

            query += ` ORDER BY date(payment_date) DESC, id DESC LIMIT 100`;
            const rows = await d.all(query, params);
            res.json({ success: true, payments: rows });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    router.post('/payments/patient-due', async (req, res) => {
        try {
            const d = db();
            const { invoice_id, amount, payment_mode, transaction_ref, username } = req.body;
            const amt = parseFloat(amount);
            if (!invoice_id || !amt || amt <= 0) {
                return res.status(400).json({ success: false, message: 'Valid invoice and payment amount required' });
            }

            const sale = await d.get('SELECT * FROM pharmacy_sales WHERE id = ?', [invoice_id]);
            if (!sale) return res.status(404).json({ success: false, message: 'Invoice not found' });
            if (!isSameLocationRecord(req, sale.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Invoice belongs to a different environment/location.' });
            }
            const locId = getReqLocationId(req);

            if (sale.balance_amount <= 0) {
                return res.status(400).json({ success: false, message: 'Invoice has zero balance due' });
            }

            await d.run('BEGIN TRANSACTION');

            let recNo = null;
            let duePayInserted = false;
            for (let retry = 0; retry < 5 && !duePayInserted; retry++) {
                recNo = await generateReceiptNumber('PATIENT_DUES');
                try {
                    await d.run(`
                        INSERT INTO pharmacy_payments 
                        (receipt_number, payment_type, reference_type, reference_no, reference_id, party_type,
                         party_id, party_name, amount, payment_mode, transaction_ref, payment_date, notes, received_by, location_id)
                        VALUES (?, 'PATIENT_DUES', 'SALE_INVOICE', ?, ?, 'PATIENT', ?, ?, ?, ?, ?, date('now', 'localtime'), 'Outstanding dues clearance', ?, ?)
                    `, [
                        recNo, sale.invoice_number, sale.id, sale.uhid || '', sale.patient_name, amt,
                        payment_mode || 'Cash', transaction_ref || '', username || 'PHARMACIST', locId
                    ]);
                    duePayInserted = true;
                } catch (payErr) {
                    if (payErr.message && payErr.message.includes('UNIQUE constraint failed: pharmacy_payments.receipt_number')) {
                        continue;
                    }
                    throw payErr;
                }
            }
            if (!duePayInserted) {
                throw new Error('Failed to generate unique patient dues payment receipt number.');
            }

            const newPaid = sale.paid_amount + amt;
            const newBal = Math.max(0, sale.balance_amount - amt);
            const newPayStatus = newBal === 0 ? 'Paid' : 'Partial';

            await d.run(`
                UPDATE pharmacy_sales SET 
                    paid_amount = ?, balance_amount = ?, payment_status = ?
                WHERE id = ?
            `, [newPaid, newBal, newPayStatus, sale.id]);

            await d.run('COMMIT');

            await logAudit(username, 'PAYMENT_RECEIVED', 'SALE', sale.id, recNo, `Received ₹${amt} dues for bill ${sale.invoice_number}`);

            res.json({ success: true, message: 'Payment recorded', receipt_number: recNo, remaining_balance: newBal });
        } catch (e) {
            try { await db().run('ROLLBACK'); } catch(re){}
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/payments/daily-summary', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const date = req.query.date || getTodayStr();

            const summary = await d.all(`
                SELECT payment_mode, party_type, payment_type, COUNT(*) as tx_count, SUM(amount) as total_amount
                FROM pharmacy_payments
                WHERE date(payment_date) = ? AND (party_type != 'PATIENT' OR location_id = ?)
                GROUP BY payment_mode, party_type, payment_type
            `, [date, locId]);

            const totalInflow = await d.get(`
                SELECT SUM(amount) as total 
                FROM pharmacy_payments 
                WHERE date(payment_date) = ? AND party_type = 'PATIENT' AND location_id = ? AND payment_type IN ('PATIENT_SALE', 'PATIENT_DUES')
            `, [date, locId]);

            const totalOutflow = await d.get(`
                SELECT SUM(amount) as total 
                FROM pharmacy_payments 
                WHERE date(payment_date) = ? AND (party_type != 'PATIENT' OR location_id = ?) AND payment_type IN ('SUPPLIER_PAYMENT', 'REFUND')
            `, [date, locId]);

            res.json({
                success: true,
                date,
                breakdown: summary,
                total_inflow: totalInflow ? (totalInflow.total || 0) : 0,
                total_outflow: totalOutflow ? (totalOutflow.total || 0) : 0
            });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    // =========================================================================
    // 10. COMPREHENSIVE REPORTS APIS
    // =========================================================================

    router.get('/reports/:type', async (req, res) => {
        try {
            const d = db();
            const type = req.params.type;
            const { startDate, endDate, filter, search, location_scope } = req.query;
            const sLoc = buildReportLocationFilter(req, '', location_scope);
            const aliasSLoc = buildReportLocationFilter(req, 's', location_scope);
            const aliasSrLoc = buildReportLocationFilter(req, 'sr', location_scope);
            const isAllLocScope = sLoc.effectiveScope === 'ALL';

            let sDate = startDate || '2020-01-01';
            let eDate = endDate || '2030-12-31';

            if (startDate && !endDate) {
                eDate = startDate;
            } else if (!startDate && endDate) {
                sDate = endDate;
            }

            if (filter === 'today') {
                sDate = getTodayStr();
                eDate = getTodayStr();
            } else if (filter === 'this_month') {
                const now = new Date();
                const ym = now.toISOString().substring(0, 7);
                const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                sDate = `${ym}-01`;
                eDate = `${ym}-${String(lastDay).padStart(2, '0')}`;
            }

            let data = [];
            let totals = {};

            switch (type) {
                case 'daily-sales': {
                    data = await d.all(`
                        SELECT date(sale_date) as date, COUNT(id) as invoice_count,
                               SUM(gross_amount) as gross, SUM(discount_amount) as discount,
                               SUM(taxable_amount) as taxable, SUM(cgst_amount + sgst_amount + igst_amount) as tax,
                               SUM(net_amount) as net_sales, SUM(paid_amount) as collected, SUM(balance_amount) as outstanding,
                               CASE WHEN location_id = 2 THEN 'Location 2 (DUMMY)' WHEN location_id = 1 THEN 'Location 1 (REAL)' ELSE 'Unassigned' END as location_source
                        FROM pharmacy_sales
                        WHERE status = 'Completed' AND date(sale_date) BETWEEN ? AND ? AND ${sLoc.clause}
                        GROUP BY date(sale_date)${isAllLocScope ? ', location_id' : ''}
                        ORDER BY date DESC
                    `, [sDate, eDate, ...sLoc.params]);
                    break;
                }
                case 'monthly-sales': {
                    data = await d.all(`
                        SELECT strftime('%Y-%m', sale_date) as month, COUNT(id) as invoice_count,
                               SUM(gross_amount) as gross, SUM(discount_amount) as discount,
                               SUM(taxable_amount) as taxable, SUM(cgst_amount + sgst_amount + igst_amount) as tax,
                               SUM(net_amount) as net_sales, SUM(paid_amount) as collected,
                               CASE WHEN location_id = 2 THEN 'Location 2 (DUMMY)' WHEN location_id = 1 THEN 'Location 1 (REAL)' ELSE 'Unassigned' END as location_source
                        FROM pharmacy_sales
                        WHERE status = 'Completed' AND date(sale_date) BETWEEN ? AND ? AND ${sLoc.clause}
                        GROUP BY month${isAllLocScope ? ', location_id' : ''}
                        ORDER BY month DESC
                    `, [sDate, eDate, ...sLoc.params]);
                    break;
                }
                case 'purchase-register': {
                    data = await d.all(`
                        SELECT p.*, s.supplier_code
                        FROM pharmacy_purchases p
                        JOIN pharmacy_suppliers s ON p.supplier_id = s.id
                        WHERE date(p.purchase_date) BETWEEN ? AND ?
                        ORDER BY p.purchase_date DESC
                    `, [sDate, eDate]);
                    break;
                }
                case 'purchase-returns': {
                    data = await d.all(`
                        SELECT pr.*, s.name as supplier_name, s.supplier_code
                        FROM pharmacy_purchase_returns pr
                        JOIN pharmacy_suppliers s ON pr.supplier_id = s.id
                        WHERE date(pr.return_date) BETWEEN ? AND ?
                        ORDER BY pr.return_date DESC
                    `, [sDate, eDate]);
                    break;
                }
                case 'sales-returns': {
                    data = await d.all(`
                        SELECT sr.*,
                               CASE WHEN sr.location_id = 2 THEN 'Location 2 (DUMMY)' WHEN sr.location_id = 1 THEN 'Location 1 (REAL)' ELSE 'Unassigned' END as location_source
                        FROM pharmacy_sales_returns sr
                        WHERE date(sr.return_date) BETWEEN ? AND ? AND ${aliasSrLoc.clause}
                        ORDER BY sr.return_date DESC
                    `, [sDate, eDate, ...aliasSrLoc.params]);
                    break;
                }
                case 'current-stock': {
                    data = await d.all(`
                        SELECT m.medicine_code, m.name, m.generic_name, m.category_name, m.issue_unit,
                               m.min_stock, m.rack_number,
                               COALESCE(SUM(b.current_stock), 0) as total_stock,
                               COALESCE(SUM(b.current_stock * b.purchase_rate_per_unit), 0) as stock_valuation
                        FROM pharmacy_medicines m
                        LEFT JOIN pharmacy_batches b ON m.id = b.medicine_id AND b.status = 'Active'
                        WHERE m.status = 'Active'
                        GROUP BY m.id
                        ORDER BY m.name ASC
                    `);
                    break;
                }
                case 'batch-stock': {
                    data = await d.all(`
                        SELECT b.*, m.name as medicine_name, m.medicine_code, m.category_name, m.issue_unit,
                               (b.current_stock * b.purchase_rate_per_unit) as valuation
                        FROM pharmacy_batches b
                        JOIN pharmacy_medicines m ON b.medicine_id = m.id
                        WHERE b.current_stock > 0
                        ORDER BY m.name ASC, date(b.expiry_date) ASC
                    `);
                    break;
                }
                case 'expiry-report': {
                    data = await d.all(`
                        SELECT b.*, m.name as medicine_name, m.medicine_code, m.rack_number,
                               (b.current_stock * b.purchase_rate_per_unit) as valuation,
                               CAST((julianday(b.expiry_date) - julianday('now', 'localtime')) AS INTEGER) as days_remaining
                        FROM pharmacy_batches b
                        JOIN pharmacy_medicines m ON b.medicine_id = m.id
                        WHERE b.current_stock > 0
                          AND date(b.expiry_date) <= date('now', 'localtime', '+90 days')
                        ORDER BY date(b.expiry_date) ASC
                    `);
                    break;
                }
                case 'low-stock': {
                    data = await d.all(`
                        SELECT m.*, COALESCE(SUM(b.current_stock), 0) as available_stock
                        FROM pharmacy_medicines m
                        LEFT JOIN pharmacy_batches b ON m.id = b.medicine_id AND b.status = 'Active'
                        WHERE m.status = 'Active'
                        GROUP BY m.id
                        HAVING available_stock <= m.min_stock
                        ORDER BY available_stock ASC
                    `);
                    break;
                }
                case 'consumption': {
                    data = await d.all(`
                        SELECT i.medicine_name, i.medicine_code, i.unit,
                               SUM(i.quantity) as total_dispensed,
                               SUM(i.line_total) as total_val,
                               COUNT(DISTINCT s.id) as orders_count
                        FROM pharmacy_sale_items i
                        JOIN pharmacy_sales s ON i.sale_id = s.id
                        WHERE s.status = 'Completed' AND date(s.sale_date) BETWEEN ? AND ? AND ${aliasSLoc.clause}
                        GROUP BY i.medicine_id
                        ORDER BY total_dispensed DESC
                    `, [sDate, eDate, ...aliasSLoc.params]);
                    break;
                }
                case 'opd-pharmacy': {
                    data = await d.all(`
                        SELECT s.*,
                               CASE WHEN s.location_id = 2 THEN 'Location 2 (DUMMY)' WHEN s.location_id = 1 THEN 'Location 1 (REAL)' ELSE 'Unassigned' END as location_source
                        FROM pharmacy_sales s
                        WHERE s.patient_type = 'OPD' AND date(s.sale_date) BETWEEN ? AND ? AND ${aliasSLoc.clause}
                        ORDER BY s.sale_date DESC
                    `, [sDate, eDate, ...aliasSLoc.params]);
                    break;
                }
                case 'ipd-pharmacy': {
                    data = await d.all(`
                        SELECT s.*,
                               CASE WHEN s.location_id = 2 THEN 'Location 2 (DUMMY)' WHEN s.location_id = 1 THEN 'Location 1 (REAL)' ELSE 'Unassigned' END as location_source
                        FROM pharmacy_sales s
                        WHERE s.patient_type = 'IPD' AND date(s.sale_date) BETWEEN ? AND ? AND ${aliasSLoc.clause}
                        ORDER BY s.sale_date DESC
                    `, [sDate, eDate, ...aliasSLoc.params]);
                    break;
                }
                case 'tax-summary': {
                    data = await d.all(`
                        SELECT strftime('%Y-%m', sale_date) as month,
                               SUM(taxable_amount) as total_taxable,
                               SUM(cgst_amount) as total_cgst,
                               SUM(sgst_amount) as total_sgst,
                               SUM(igst_amount) as total_igst,
                               SUM(cgst_amount + sgst_amount + igst_amount) as total_tax,
                               SUM(net_amount) as total_invoice_amount,
                               CASE WHEN location_id = 2 THEN 'Location 2 (DUMMY)' WHEN location_id = 1 THEN 'Location 1 (REAL)' ELSE 'Unassigned' END as location_source
                        FROM pharmacy_sales
                        WHERE status = 'Completed' AND date(sale_date) BETWEEN ? AND ? AND ${sLoc.clause}
                        GROUP BY month${isAllLocScope ? ', location_id' : ''}
                        ORDER BY month DESC
                    `, [sDate, eDate, ...sLoc.params]);
                    break;
                }
                case 'profitability': {
                    data = await d.all(`
                        SELECT i.medicine_name, i.medicine_code,
                               SUM(i.quantity) as units_sold,
                               SUM(i.quantity * b.purchase_rate_per_unit) as total_cost,
                               SUM(i.line_total) as total_revenue,
                               (SUM(i.line_total) - SUM(i.quantity * b.purchase_rate_per_unit)) as gross_profit,
                               ROUND(((SUM(i.line_total) - SUM(i.quantity * b.purchase_rate_per_unit)) / SUM(i.line_total)) * 100, 2) as margin_pct
                        FROM pharmacy_sale_items i
                        JOIN pharmacy_sales s ON i.sale_id = s.id
                        JOIN pharmacy_batches b ON i.batch_id = b.id
                        WHERE s.status = 'Completed' AND date(s.sale_date) BETWEEN ? AND ? AND ${aliasSLoc.clause}
                        GROUP BY i.medicine_id
                        ORDER BY gross_profit DESC
                    `, [sDate, eDate, ...aliasSLoc.params]);
                    break;
                }
                case 'cancelled-bills': {
                    data = await d.all(`
                        SELECT *, CASE WHEN location_id = 2 THEN 'Location 2 (DUMMY)' WHEN location_id = 1 THEN 'Location 1 (REAL)' ELSE 'Unassigned' END as location_source
                        FROM pharmacy_sales 
                        WHERE status = 'Cancelled' AND date(sale_date) BETWEEN ? AND ? AND ${sLoc.clause}
                        ORDER BY sale_date DESC
                    `, [sDate, eDate, ...sLoc.params]);
                    break;
                }
                case 'audit-report': {
                    data = await d.all(`
                        SELECT a.*
                        FROM pharmacy_audit_logs a
                        LEFT JOIN pharmacy_sales s ON a.entity_type = 'SALE' AND a.entity_id = s.id
                        WHERE date(a.created_at) BETWEEN ? AND ?
                          AND (a.entity_type != 'SALE' OR s.id IS NULL OR ${aliasSLoc.clause})
                        ORDER BY a.id DESC LIMIT 200
                    `, [sDate, eDate, ...aliasSLoc.params]);
                    break;
                }
                default:
                    return res.status(400).json({ success: false, message: 'Unknown report type' });
            }

            res.json({
                success: true,
                reportType: type,
                filterRange: { startDate: sDate, endDate: eDate },
                records: data,
                count: data.length
            });
        } catch (e) {
            console.error("Report generation error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 11. SETTINGS & AUDIT LOGS
    // =========================================================================

    router.get('/settings', async (req, res) => {
        try {
            const rows = await db().all('SELECT * FROM pharmacy_settings');
            const settingsMap = {};
            rows.forEach(r => settingsMap[r.key] = r.value);
            res.json({ success: true, settings: settingsMap });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    router.post('/settings', async (req, res) => {
        try {
            const d = db();
            const { settings, username } = req.body;
            if (!settings || typeof settings !== 'object') {
                return res.status(400).json({ success: false, message: 'Settings object required' });
            }

            for (const [k, v] of Object.entries(settings)) {
                await d.run(`
                    INSERT INTO pharmacy_settings (key, value) VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = ?
                `, [k, String(v), String(v)]);
            }

            await logAudit(username, 'UPDATE_SETTINGS', 'SETTINGS', 'CONFIG', '', 'Updated pharmacy settings');
            res.json({ success: true, message: 'Settings updated successfully' });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    router.get('/audit-logs', async (req, res) => {
        try {
            const logs = await db().all('SELECT * FROM pharmacy_audit_logs ORDER BY id DESC LIMIT 100');
            res.json({ success: true, logs });
        } catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });

    // Mount router on app
    app.use('/api/pharmacy', router);
    console.log("✅ Pharmacy API routes mounted on /api/pharmacy");
}

module.exports = { initPharmacyRoutes };
