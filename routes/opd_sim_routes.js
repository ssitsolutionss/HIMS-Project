const express = require('express');
const { ensureSyntheticPatientMaster, MASTER_TARGET_COUNT } = require('../database/opd_simulation_db');

function initOpdSimulationRoutes(app, { getDb, engine }) {
    const router = express.Router();

    router.get('/bootstrap', async (req, res) => {
        try {
            const db = getDb();
            const [config, departments, investigations, deptInvestigations, masterRow, dashboard] = await Promise.all([
                engine.getConfig(),
                db.all('SELECT id, name FROM departments ORDER BY id ASC'),
                db.all("SELECT id, test_code, test_name, category, sub_category, standard_rate, sample_type FROM investigation_master WHERE status = 'Active' ORDER BY category ASC, test_name ASC"),
                db.all('SELECT * FROM opd_sim_dept_investigations ORDER BY department_id ASC, id ASC'),
                db.get('SELECT COUNT(*) as c FROM synthetic_patient_master'),
                engine.getDashboardStatus()
            ]);

            res.json({
                success: true,
                config,
                departments,
                investigations,
                dept_investigations: deptInvestigations,
                master_pool_count: masterRow ? masterRow.c : 0,
                dashboard
            });
        } catch (e) {
            console.error('[OPD-Sim] Bootstrap error:', e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/config', async (req, res) => {
        try {
            const db = getDb();
            const body = req.body || {};
            const current = await engine.getConfig();
            if (!current) {
                return res.status(500).json({ success: false, message: 'Simulation config row missing.' });
            }

            const dailyTarget = Math.max(1, Math.min(10000, parseInt(body.daily_target ?? current.daily_target, 10)));
            const enableInv = body.enable_investigation_sim !== undefined
                ? (body.enable_investigation_sim ? 1 : 0)
                : current.enable_investigation_sim;
            const casualtyPct = Math.max(0, Math.min(50, parseFloat(body.casualty_percent ?? current.casualty_percent)));
            const newPct = Math.max(0, Math.min(100, parseFloat(body.new_patient_percent ?? current.new_patient_percent)));
            const revisitPct = Math.max(0, Math.min(100, parseFloat(body.revisit_patient_percent ?? (100 - newPct))));
            const malePct = Math.max(0, Math.min(100, parseFloat(body.male_percent ?? current.male_percent)));
            const femalePct = Math.max(0, Math.min(100, parseFloat(body.female_percent ?? (100 - malePct))));
            const billMin = Math.max(0, parseInt(body.billing_target_min ?? current.billing_target_min, 10));
            const billMax = Math.max(billMin, parseInt(body.billing_target_max ?? current.billing_target_max, 10));
            const billPctMin = Math.max(0, Math.min(100, parseFloat(body.billing_pct_min ?? current.billing_pct_min)));
            const billPctMax = Math.max(billPctMin, Math.min(100, parseFloat(body.billing_pct_max ?? current.billing_pct_max)));
            const speed = Math.max(1, parseFloat(body.simulation_speed_multiplier ?? current.simulation_speed_multiplier));
            const billDelay = Math.max(0, parseInt(body.bill_delay_min_minutes ?? current.bill_delay_min_minutes, 10));
            const collectMin = Math.max(1, parseInt(body.sample_collect_min_minutes ?? current.sample_collect_min_minutes, 10));
            const collectMax = Math.max(collectMin, parseInt(body.sample_collect_max_minutes ?? current.sample_collect_max_minutes, 10));
            const labDelay = Math.max(1, parseInt(body.lab_report_delay_minutes ?? current.lab_report_delay_minutes, 10));

            const slotTargetsJson = body.slot_targets
                ? JSON.stringify(body.slot_targets)
                : current.slot_targets_json;
            const deptDistJson = body.dept_distribution
                ? JSON.stringify(body.dept_distribution)
                : current.dept_distribution_json;

            await db.run(`
                UPDATE opd_sim_config SET
                    daily_target = ?, enable_investigation_sim = ?, casualty_percent = ?,
                    new_patient_percent = ?, revisit_patient_percent = ?, male_percent = ?, female_percent = ?,
                    billing_target_min = ?, billing_target_max = ?, billing_pct_min = ?, billing_pct_max = ?,
                    bill_delay_min_minutes = ?, sample_collect_min_minutes = ?, sample_collect_max_minutes = ?,
                    lab_report_delay_minutes = ?, simulation_speed_multiplier = ?,
                    slot_targets_json = ?, dept_distribution_json = ?, updated_at = datetime('now')
                WHERE id = 1
            `, [
                dailyTarget, enableInv, casualtyPct,
                newPct, revisitPct, malePct, femalePct,
                billMin, billMax, billPctMin, billPctMax,
                billDelay, collectMin, collectMax,
                labDelay, speed,
                slotTargetsJson, deptDistJson
            ]);

            // Save department-wise investigation configurations if provided
            if (Array.isArray(body.dept_investigations)) {
                const upsertStmt = await db.prepare(`
                    INSERT INTO opd_sim_dept_investigations (
                        department_id, investigation_id, enabled, selection_percentage, custom_charge, classification, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
                    ON CONFLICT(department_id, investigation_id) DO UPDATE SET
                        enabled = excluded.enabled,
                        selection_percentage = excluded.selection_percentage,
                        custom_charge = excluded.custom_charge,
                        classification = excluded.classification,
                        updated_at = datetime('now')
                `);

                for (const item of body.dept_investigations) {
                    if (!item.department_id || !item.investigation_id) continue;
                    await upsertStmt.run([
                        parseInt(item.department_id, 10),
                        parseInt(item.investigation_id, 10),
                        item.enabled ? 1 : 0,
                        Math.max(0, Math.min(100, parseFloat(item.selection_percentage ?? 25))),
                        item.custom_charge !== undefined && item.custom_charge !== null && item.custom_charge !== ''
                            ? parseFloat(item.custom_charge)
                            : null,
                        item.classification || 'Laboratory'
                    ]);
                }
                await upsertStmt.finalize();
            }

            const updated = await engine.getConfig();
            const deptInvestigations = await db.all('SELECT * FROM opd_sim_dept_investigations ORDER BY department_id ASC, id ASC');
            res.json({ success: true, message: 'Simulation configuration saved.', config: updated, dept_investigations: deptInvestigations });
        } catch (e) {
            console.error('[OPD-Sim] Save config error:', e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/master-pool/ensure', async (req, res) => {
        try {
            const db = getDb();
            const target = Math.max(50000, Math.min(100000, parseInt((req.body && req.body.targetCount) || MASTER_TARGET_COUNT, 10)));
            const total = await ensureSyntheticPatientMaster(db, target);
            res.json({ success: true, total });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/start', async (req, res) => {
        try {
            const result = await engine.startSimulation(req.body || {});
            res.json({ success: true, ...result });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    });

    router.post('/pause', async (req, res) => {
        try {
            const runId = await engine.pauseSimulation();
            res.json({ success: true, runId, message: 'Simulation paused.' });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    });

    router.post('/resume', async (req, res) => {
        try {
            const runId = await engine.resumeSimulation();
            res.json({ success: true, runId, message: 'Simulation resumed.' });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    });

    router.post('/stop', async (req, res) => {
        try {
            const runId = await engine.stopSimulation();
            res.json({ success: true, runId, message: 'Simulation stopped.' });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    });

    router.post('/reset', async (req, res) => {
        try {
            await engine.resetSimulation();
            res.json({ success: true, message: 'Simulation data reset cleanly. Real patient and master records were preserved.' });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    });

    router.get('/status', async (req, res) => {
        try {
            const dashboard = await engine.getDashboardStatus();
            res.json({ success: true, ...dashboard });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/reports/lab', async (req, res) => {
        try {
            const db = getDb();
            const limit = Math.min(200, parseInt(req.query.limit || 50, 10));
            const search = (req.query.search || '').trim();
            let sql = `SELECT * FROM sim_lab_reports WHERE is_simulated = 1`;
            const params = [];
            if (search) {
                sql += ` AND (patient_name LIKE ? OR uhid LIKE ? OR opd_number LIKE ? OR report_no LIKE ? OR test_name LIKE ?)`;
                const q = `%${search}%`;
                params.push(q, q, q, q, q);
            }
            sql += ` ORDER BY id DESC LIMIT ?`;
            params.push(limit);
            const rows = await db.all(sql, params);
            const reports = rows.map(r => ({
                ...r,
                parameters: JSON.parse(r.parameters_json || '[]')
            }));
            res.json({ success: true, reports });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/reports/radiology', async (req, res) => {
        try {
            const db = getDb();
            const limit = Math.min(200, parseInt(req.query.limit || 50, 10));
            const search = (req.query.search || '').trim();
            const modality = (req.query.modality || '').trim();
            let sql = `SELECT * FROM sim_radiology_reports WHERE is_simulated = 1`;
            const params = [];
            if (modality) {
                sql += ` AND modality = ?`;
                params.push(modality);
            }
            if (search) {
                sql += ` AND (patient_name LIKE ? OR uhid LIKE ? OR opd_number LIKE ? OR report_no LIKE ? OR study_name LIKE ?)`;
                const q = `%${search}%`;
                params.push(q, q, q, q, q);
            }
            sql += ` ORDER BY id DESC LIMIT ?`;
            params.push(limit);
            const reports = await db.all(sql, params);
            res.json({ success: true, reports });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/bills', async (req, res) => {
        try {
            const db = getDb();
            const limit = Math.min(200, parseInt(req.query.limit || 50, 10));
            const search = (req.query.search || '').trim();
            let sql = `SELECT * FROM investigation_bills WHERE is_simulated = 1`;
            const params = [];
            if (search) {
                sql += ` AND (patient_name LIKE ? OR uhid LIKE ? OR opd_number LIKE ? OR bill_number LIKE ?)`;
                const q = `%${search}%`;
                params.push(q, q, q, q);
            }
            sql += ` ORDER BY id DESC LIMIT ?`;
            params.push(limit);
            const bills = await db.all(sql, params);
            for (const b of bills) {
                b.items = await db.all(`SELECT * FROM investigation_bill_items WHERE bill_id = ?`, [b.id]);
            }
            res.json({ success: true, bills });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.use('/api/opd/sim', router);
    console.log('✅ OPD Complete Simulation Engine routes mounted on /api/opd/sim');
}

module.exports = { initOpdSimulationRoutes };
