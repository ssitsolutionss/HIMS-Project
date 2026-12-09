/**
 * OPD Complete Simulation Engine
 * - Persistent database-backed task queue (survives server restarts)
 * - Cumulative time-slot planning (09:00 AM - 03:00 PM, stops at 15:00)
 * - Reuses HIMS getNextUhidNumber(), getNextOpdNumber(), getNextBillNumber()
 * - Independent per-patient Lab & Radiology timed workflows
 * - Pause, Resume, Stop, Reset (strictly isolated: only touches is_simulated=1 / sim_* records)
 */

const {
    SIM_WATERMARK,
    generateLabParameters,
    resolveRadiologyModality,
    generateRadiologyReportContent
} = require('./opd_sim_templates');
const { ensureSyntheticPatientMaster, MASTER_TARGET_COUNT } = require('../database/opd_simulation_db');

const DEPARTMENT_UNITS = {
    'General Medicine': 8,
    'General Surgery': 8,
    'Orthopaedics': 4,
    'Paediatrics': 5,
    'Obstetrics & Gynaecology': 5,
    'ENT': 1,
    'Ophthalmology': 1,
    'Dermatology': 1,
    'Emergency': 1,
    'Emergency Medicine': 1
};

function pad(n) {
    return String(n).padStart(2, '0');
}

function getLocalDateStr(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getLocalTimeStr(d = new Date()) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function createOpdSimulationEngine({ getDb, beginTx, commitTx, rollbackTx, getNextUhidNumber, getNextOpdNumber }) {
    let workerTimer = null;
    let tickInProgress = false;

    async function audit(runId, entityType, entityId, action, details, level = 'INFO') {
        try {
            const db = getDb();
            if (!db) return;
            await db.run(
                `INSERT INTO opd_sim_audit_logs (run_id, entity_type, entity_id, action, details, level) VALUES (?, ?, ?, ?, ?, ?)`,
                [runId || null, entityType, entityId ? String(entityId) : null, action, details, level]
            );
        } catch (e) {
            // Non-fatal
        }
    }

    async function getNextBillNumberSim(prefix = 'MGU-INV-BILL-', key = 'INV_BILL') {
        const db = getDb();
        const now = new Date();
        const dateStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
        const seqKey = `${key}_${dateStr}`;
        let seqVal = 1;
        try {
            const res = await db.get(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, 1)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
                RETURNING current_value
            `, [seqKey]);
            if (res && res.current_value) seqVal = res.current_value;
        } catch (e) {
            const row = await db.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
            seqVal = (row ? row.current_value : 0) + 1;
            await db.run(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, ?)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
            `, [seqKey, seqVal, seqVal]);
        }
        return `${prefix}${dateStr}-${String(seqVal).padStart(5, '0')}`;
    }

    async function getNextSimSequence(prefix, key) {
        const db = getDb();
        const now = new Date();
        const dateStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
        const seqKey = `${key}_${dateStr}`;
        let seqVal = 1;
        try {
            const res = await db.get(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, 1)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
                RETURNING current_value
            `, [seqKey]);
            if (res && res.current_value) seqVal = res.current_value;
        } catch (e) {
            const row = await db.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
            seqVal = (row ? row.current_value : 0) + 1;
            await db.run(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, ?)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
            `, [seqKey, seqVal, seqVal]);
        }
        return `${prefix}${dateStr}-${String(seqVal).padStart(5, '0')}`;
    }

    async function getConfig() {
        const db = getDb();
        const cfg = await db.get('SELECT * FROM opd_sim_config WHERE id = 1');
        if (!cfg) return null;
        return {
            ...cfg,
            slot_targets: JSON.parse(cfg.slot_targets_json || '[]'),
            dept_distribution: JSON.parse(cfg.dept_distribution_json || '[]')
        };
    }

    function pickWeighted(items, weightFn) {
        const total = items.reduce((sum, it) => sum + Math.max(0, weightFn(it)), 0);
        if (total <= 0) return items[0];
        let r = Math.random() * total;
        for (const it of items) {
            r -= Math.max(0, weightFn(it));
            if (r <= 0) return it;
        }
        return items[items.length - 1];
    }

    /**
     * Build cumulative time slots for a target count:
     * 09:00-11:00 -> 600-700 (default 650/2200)
     * 11:00-13:00 -> cumulative 1500/2200
     * 13:00-14:00 -> cumulative 1800/2200
     * 14:00-15:00 -> cumulative 2200/2200 (stops at 15:00)
     */
    function buildSlotPlan(targetCount, slotTargets) {
        const baseTarget = 2200;
        const firstSlot = slotTargets[0] || { code: '09_11', startHour: 9, endHour: 11, cumulativeMin: 600, cumulativeMax: 700 };
        const firstBase = Math.floor(
            firstSlot.cumulativeMin + Math.random() * (firstSlot.cumulativeMax - firstSlot.cumulativeMin + 1)
        );
        const s1Cum = targetCount === baseTarget
            ? firstBase
            : Math.max(1, Math.round((firstBase / baseTarget) * targetCount));
        const s2Cum = targetCount === baseTarget
            ? 1500
            : Math.max(s1Cum, Math.round((1500 / baseTarget) * targetCount));
        const s3Cum = targetCount === baseTarget
            ? 1800
            : Math.max(s2Cum, Math.round((1800 / baseTarget) * targetCount));
        const s4Cum = targetCount;

        return [
            { code: '09_11', startHour: 9, endHour: 11, count: s1Cum, cumulative: s1Cum },
            { code: '11_13', startHour: 11, endHour: 13, count: Math.max(0, s2Cum - s1Cum), cumulative: s2Cum },
            { code: '13_14', startHour: 13, endHour: 14, count: Math.max(0, s3Cum - s2Cum), cumulative: s3Cum },
            { code: '14_15', startHour: 14, endHour: 15, count: Math.max(0, s4Cum - s3Cum), cumulative: s4Cum }
        ];
    }

    /**
     * Start a new complete OPD simulation run (one-click).
     */
    async function startSimulation({ targetCount, speedMultiplier, enableInvestigations } = {}) {
        const db = getDb();
        const activeRun = await db.get(`SELECT id, status FROM opd_sim_runs WHERE status IN ('Running', 'Paused') ORDER BY id DESC LIMIT 1`);
        if (activeRun) {
            throw new Error(`Simulation Run #${activeRun.id} is already ${activeRun.status}. Stop or reset it first.`);
        }

        await ensureSyntheticPatientMaster(db, MASTER_TARGET_COUNT);

        const cfg = await getConfig();
        if (!cfg) throw new Error('Simulation configuration missing.');

        const finalTarget = Math.max(1, Math.min(10000, parseInt(targetCount || cfg.daily_target || 2200, 10)));
        const finalSpeed = speedMultiplier !== undefined && speedMultiplier !== null
            ? Math.max(1, parseFloat(speedMultiplier))
            : Math.max(1, parseFloat(cfg.simulation_speed_multiplier || 60));
        const invEnabled = enableInvestigations !== undefined
            ? (enableInvestigations ? 1 : 0)
            : (cfg.enable_investigation_sim ? 1 : 0);

        const simDate = getLocalDateStr(new Date());
        const nowMs = Date.now();

        // Check real-time cutoff (03:00 PM) if running at 1x real-time
        if (finalSpeed === 1) {
            const now = new Date();
            if (now.getHours() >= 15) {
                throw new Error('OPD real-time generation stops at 03:00 PM (15:00). Use a speed multiplier (> 1x) to simulate after 03:00 PM.');
            }
        }

        // Load departments & department-investigation mappings from DB
        const dbDepts = await db.all('SELECT id, name FROM departments');
        const deptById = new Map(dbDepts.map(d => [d.id, d]));
        const deptDocs = await db.all('SELECT id, department_id FROM doctors');
        const docByDept = new Map();
        for (const doc of deptDocs) {
            if (!docByDept.has(doc.department_id)) docByDept.set(doc.department_id, []);
            docByDept.get(doc.department_id).push(doc.id);
        }
        const fallbackDocId = deptDocs[0] ? deptDocs[0].id : null;

        const deptInvRows = await db.all(`
            SELECT di.*, im.test_code, im.test_name, im.category, im.sub_category, im.standard_rate, im.sample_type
            FROM opd_sim_dept_investigations di
            JOIN investigation_master im ON di.investigation_id = im.id
            WHERE di.enabled = 1 AND im.status = 'Active'
        `);
        const invByDept = new Map();
        for (const row of deptInvRows) {
            if (!invByDept.has(row.department_id)) invByDept.set(row.department_id, []);
            invByDept.get(row.department_id).push(row);
        }

        // Build slot distribution
        const slotPlan = buildSlotPlan(finalTarget, cfg.slot_targets);

        // Build department weights (explicit casualty vs regular OPD)
        const distList = (cfg.dept_distribution || []).filter(d => deptById.has(d.department_id));
        if (distList.length === 0) {
            throw new Error('No valid departments configured in opd_sim_config.');
        }
        const casualtyDepts = distList.filter(d => d.is_casualty || (d.department_name || '').toLowerCase().includes('emergency'));
        const regularDepts = distList.filter(d => !d.is_casualty && !(d.department_name || '').toLowerCase().includes('emergency'));

        // Pre-fetch distinct synthetic patient pools (strictly unique master_patient_id per simulation day)
        // Separate pools: Pediatric (<18), Female Adult (>=18), Male Adult (>=18)
        const pedCountEst = Math.ceil(finalTarget * 0.30) + 100;
        const femaleAdultEst = Math.ceil(finalTarget * 0.70) + 200;
        const maleAdultEst = Math.ceil(finalTarget * 0.70) + 200;

        const [pedPool, femaleAdultPool, maleAdultPool] = await Promise.all([
            db.all(`SELECT * FROM synthetic_patient_master WHERE age < 18 ORDER BY RANDOM() LIMIT ?`, [pedCountEst]),
            db.all(`SELECT * FROM synthetic_patient_master WHERE gender = 'Female' AND age >= 18 ORDER BY RANDOM() LIMIT ?`, [femaleAdultEst]),
            db.all(`SELECT * FROM synthetic_patient_master WHERE gender = 'Male' AND age >= 18 ORDER BY RANDOM() LIMIT ?`, [maleAdultEst])
        ]);

        // Also grab eligible existing patients for REVISIT visits (exclude already used today)
        const existingRevisitPatients = await db.all(`
            SELECT p.uhid, p.name_title, p.patient_name, p.age, p.age_unit, p.gender,
                   p.guardian_relation, p.guardian_name, p.address, p.city, p.state, p.phone
            FROM patients p
            WHERE p.uhid NOT IN (SELECT uhid FROM opd_visits WHERE visit_date = ?)
            ORDER BY RANDOM() LIMIT ?
        `, [simDate, Math.ceil(finalTarget * (cfg.revisit_patient_percent / 100)) + 50]);

        const usedMasterIds = new Set();
        const usedRevisitUhids = new Set();
        let pedIdx = 0;
        let femIdx = 0;
        let maleIdx = 0;
        let revIdx = 0;

        const takeMaster = (filterFn) => {
            if (filterFn === 'PED') {
                while (pedIdx < pedPool.length) {
                    const p = pedPool[pedIdx++];
                    if (!usedMasterIds.has(p.id)) { usedMasterIds.add(p.id); return p; }
                }
            } else if (filterFn === 'FEM_ADULT') {
                while (femIdx < femaleAdultPool.length) {
                    const p = femaleAdultPool[femIdx++];
                    if (!usedMasterIds.has(p.id)) { usedMasterIds.add(p.id); return p; }
                }
            } else if (filterFn === 'MALE_ADULT') {
                while (maleIdx < maleAdultPool.length) {
                    const p = maleAdultPool[maleIdx++];
                    if (!usedMasterIds.has(p.id)) { usedMasterIds.add(p.id); return p; }
                }
            }
            return null;
        };

        const takeRevisit = (isPed, isObGyn, wantFemale) => {
            while (revIdx < existingRevisitPatients.length) {
                const candidate = existingRevisitPatients[revIdx++];
                if (usedRevisitUhids.has(candidate.uhid)) continue;
                const g = (candidate.gender || '').toLowerCase();
                if (isObGyn && g !== 'female') continue;
                if (isPed && parseInt(candidate.age, 10) >= 18) continue;
                if (!isPed && !isObGyn && wantFemale && g !== 'female') continue;
                usedRevisitUhids.add(candidate.uhid);
                return candidate;
            }
            return null;
        };

        // Plan exact patient records across time slots
        const plannedPatients = [];
        const casualtyTarget = Math.round(finalTarget * (cfg.casualty_percent / 100));
        const revisitRatio = (cfg.revisit_patient_percent || 35) / 100;
        const femaleRatio = (cfg.female_percent || 46) / 100;

        // Calculate 09:00 AM anchor on simDate
        const baseDate = new Date();
        baseDate.setHours(9, 0, 0, 0);
        const sim9AmMs = baseDate.getTime();

        let snoCounter = 1;
        let casualtyAssigned = 0;

        for (const slot of slotPlan) {
            const slotStartMin = (slot.startHour - 9) * 60;
            const slotEndMin = (slot.endHour - 9) * 60;

            for (let i = 0; i < slot.count; i++) {
                // Distribute timestamps smoothly within slot (never past 15:00 -> 360 min)
                const progress = slot.count > 1 ? i / slot.count : 0;
                const minuteOffset = Math.min(359.9, slotStartMin + progress * (slotEndMin - slotStartMin));
                const simTimestamp = new Date(sim9AmMs + minuteOffset * 60000);
                const scheduledSimTimeIso = simTimestamp.toISOString();

                // Real execution timestamp based on speedMultiplier
                let execDueMs;
                if (finalSpeed === 1) {
                    execDueMs = Math.max(nowMs, simTimestamp.getTime());
                } else {
                    execDueMs = nowMs + ((minuteOffset * 60000) / finalSpeed);
                }

                // Decide Casualty vs Regular OPD
                const remainingPatients = finalTarget - (snoCounter - 1);
                const remainingCasualty = casualtyTarget - casualtyAssigned;
                const isCasualty = remainingCasualty > 0 && casualtyDepts.length > 0 &&
                    (Math.random() < remainingCasualty / Math.max(1, remainingPatients));

                let chosenDept;
                if (isCasualty) {
                    chosenDept = casualtyDepts[0];
                    casualtyAssigned++;
                } else {
                    chosenDept = pickWeighted(regularDepts.length ? regularDepts : distList, d => d.weight_percent || 1);
                }

                const dbDept = deptById.get(chosenDept.department_id);
                const deptName = dbDept ? dbDept.name : chosenDept.department_name;
                const lowerDept = deptName.toLowerCase();
                const isPed = lowerDept.includes('paediatric') || lowerDept.includes('pediatric') || chosenDept.department_id === 3;
                const isObGyn = lowerDept.includes('obstetric') || lowerDept.includes('gynaecolog') || lowerDept.includes('gynecolog') || chosenDept.department_id === 4;

                const maxUnit = DEPARTMENT_UNITS[deptName] || DEPARTMENT_UNITS[chosenDept.department_name] || 1;
                const unit = `Unit-${1 + Math.floor(Math.random() * maxUnit)}`;
                const deptDocList = docByDept.get(chosenDept.department_id) || [];
                const doctorId = deptDocList.length ? deptDocList[Math.floor(Math.random() * deptDocList.length)] : fallbackDocId;

                const wantRevisit = Math.random() < revisitRatio;
                const wantFemale = isObGyn ? true : (Math.random() < femaleRatio);

                let visitType = 'NEW';
                let existingUhid = null;
                let profile = null;

                if (wantRevisit) {
                    const rev = takeRevisit(isPed, isObGyn, wantFemale);
                    if (rev) {
                        visitType = 'REVISIT';
                        existingUhid = rev.uhid;
                        profile = rev;
                    }
                }

                if (!profile) {
                    if (isPed) {
                        profile = takeMaster('PED');
                    } else if (wantFemale) {
                        profile = takeMaster('FEM_ADULT') || takeMaster('PED');
                    } else {
                        profile = takeMaster('MALE_ADULT') || takeMaster('PED');
                    }
                    if (!profile) {
                        // Fallback query if pre-fetched buffer exhausted
                        profile = await db.get(
                            `SELECT * FROM synthetic_patient_master WHERE ${isPed ? 'age < 18' : (isObGyn ? "gender = 'Female' AND age >= 18" : '1=1')} ORDER BY RANDOM() LIMIT 1`
                        );
                    }
                }

                plannedPatients.push({
                    sno: snoCounter++,
                    master_patient_id: visitType === 'NEW' && profile ? profile.id : null,
                    existing_uhid: existingUhid,
                    slot_code: slot.code,
                    scheduled_opd_at: scheduledSimTimeIso,
                    exec_due_at: new Date(execDueMs).toISOString(),
                    dept_id: chosenDept.department_id,
                    dept_name: deptName === 'Emergency' ? 'Emergency Medicine' : deptName,
                    unit,
                    doctor_id: doctorId,
                    visit_type: visitType,
                    is_casualty: isCasualty ? 1 : 0,
                    name_title: profile.name_title || (profile.gender === 'Female' ? 'MS.' : 'MR.'),
                    patient_name: profile.patient_name,
                    age: parseInt(profile.age, 10) || 30,
                    age_unit: profile.age_unit || 'Years',
                    gender: profile.gender,
                    guardian_relation: profile.guardian_relation || (profile.gender === 'Female' ? 'D/O' : 'S/O'),
                    guardian_name: profile.guardian_name || 'N/A',
                    address: profile.address || 'Bhopal',
                    city: profile.city || 'Bhopal',
                    state: profile.state || 'MADHYA PRADESH',
                    phone: profile.phone || '',
                    selected_for_billing: 0,
                    investigations: []
                });
            }
        }

        // Phase 6: Billing Distribution Selection (340-370 out of 2200 => 15.45% - 16.82%)
        if (invEnabled === 1) {
            const pctMin = parseFloat(cfg.billing_pct_min || 15.45);
            const pctMax = parseFloat(cfg.billing_pct_max || 16.82);
            const pct = pctMin + Math.random() * (pctMax - pctMin);
            let billingTarget = Math.round((finalTarget * pct) / 100);
            if (finalTarget === 2200) {
                billingTarget = Math.max(cfg.billing_target_min || 340, Math.min(cfg.billing_target_max || 370, billingTarget));
            }
            billingTarget = Math.min(billingTarget, plannedPatients.length);

            // Shuffle indices of patients whose department has enabled investigations
            const eligibleIndices = [];
            const fallbackIndices = [];
            plannedPatients.forEach((p, idx) => {
                const deptTests = invByDept.get(p.dept_id);
                if (deptTests && deptTests.length > 0) eligibleIndices.push(idx);
                else fallbackIndices.push(idx);
            });
            for (let i = eligibleIndices.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [eligibleIndices[i], eligibleIndices[j]] = [eligibleIndices[j], eligibleIndices[i]];
            }
            const chosenIndices = eligibleIndices.concat(fallbackIndices).slice(0, billingTarget);

            for (const idx of chosenIndices) {
                const p = plannedPatients[idx];
                const pool = invByDept.get(p.dept_id) || deptInvRows;
                if (!pool || pool.length === 0) continue;

                const testCount = (pool.length >= 2 && Math.random() < 0.35) ? 2 : 1;
                const picked = [];
                for (let t = 0; t < testCount; t++) {
                    const candidate = pickWeighted(pool, x => x.selection_percentage || 10);
                    if (candidate && !picked.some(x => x.investigation_id === candidate.investigation_id)) {
                        picked.push({
                            investigation_id: candidate.investigation_id,
                            test_code: candidate.test_code,
                            test_name: candidate.test_name,
                            category: candidate.classification || candidate.category || 'Laboratory',
                            sub_category: candidate.sub_category || '',
                            sample_type: candidate.sample_type || 'Blood',
                            charge: parseFloat(candidate.custom_charge ?? candidate.standard_rate ?? 300)
                        });
                    }
                }
                if (picked.length > 0) {
                    p.selected_for_billing = 1;
                    p.investigations = picked;
                }
            }
        }

        // Persist run, planned patients, and initial OPD_REGISTER tasks in one transaction
        await beginTx();
        try {
            const runRes = await db.run(`
                INSERT INTO opd_sim_runs (
                    sim_date, status, target_count, speed_multiplier, enable_investigations,
                    stop_at_cutoff_hour, config_snapshot_json, started_at, created_at, updated_at
                ) VALUES (?, 'Running', ?, ?, ?, 15, ?, datetime('now'), datetime('now'), datetime('now'))
            `, [simDate, finalTarget, finalSpeed, invEnabled, JSON.stringify({ cfg, slotPlan })]);
            const runId = runRes.lastID;

            const patStmt = await db.prepare(`
                INSERT INTO opd_sim_patients (
                    run_id, sno, master_patient_id, slot_code, scheduled_opd_at,
                    dept_id, dept_name, unit, doctor_id, visit_type, is_casualty,
                    name_title, patient_name, age, age_unit, gender,
                    guardian_relation, guardian_name, address, city, state, phone,
                    selected_for_billing, investigations_json, uhid, status
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Pending')
            `);

            const taskStmt = await db.prepare(`
                INSERT INTO opd_sim_tasks (
                    run_id, sim_patient_id, task_type, due_at, payload_json, status
                ) VALUES (?, ?, 'OPD_REGISTER', ?, ?, 'Pending')
            `);

            for (const p of plannedPatients) {
                const pRes = await patStmt.run([
                    runId, p.sno, p.master_patient_id, p.slot_code, p.scheduled_opd_at,
                    p.dept_id, p.dept_name, p.unit, p.doctor_id, p.visit_type, p.is_casualty,
                    p.name_title, p.patient_name, p.age, p.age_unit, p.gender,
                    p.guardian_relation, p.guardian_name, p.address, p.city, p.state, p.phone,
                    p.selected_for_billing, JSON.stringify(p.investigations), p.existing_uhid || null
                ]);
                const simPatientId = pRes.lastID;
                await taskStmt.run([
                    runId,
                    simPatientId,
                    p.exec_due_at,
                    JSON.stringify({ slot_code: p.slot_code, scheduled_opd_at: p.scheduled_opd_at })
                ]);
            }

            await patStmt.finalize();
            await taskStmt.finalize();
            await commitTx();

            await audit(runId, 'SIM_RUN', runId, 'START_SIMULATION',
                `Started simulation run #${runId}: target=${finalTarget}, speed=${finalSpeed}x, invEnabled=${invEnabled}`);

            return { runId, targetCount: finalTarget, speedMultiplier: finalSpeed, enableInvestigations: invEnabled };
        } catch (err) {
            await rollbackTx();
            throw err;
        }
    }

    async function pauseSimulation() {
        const db = getDb();
        const run = await db.get(`SELECT id FROM opd_sim_runs WHERE status = 'Running' ORDER BY id DESC LIMIT 1`);
        if (!run) throw new Error('No running simulation found.');
        await db.run(`UPDATE opd_sim_runs SET status = 'Paused', paused_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`, [run.id]);
        await audit(run.id, 'SIM_RUN', run.id, 'PAUSE_SIMULATION', 'Simulation paused by user.');
        return run.id;
    }

    async function resumeSimulation() {
        const db = getDb();
        const run = await db.get(`SELECT id, paused_at FROM opd_sim_runs WHERE status = 'Paused' ORDER BY id DESC LIMIT 1`);
        if (!run) throw new Error('No paused simulation found.');
        // Shift pending tasks forward by paused duration so they don't burst all at once
        if (run.paused_at) {
            const pausedMs = Date.now() - new Date(run.paused_at + 'Z').getTime();
            if (pausedMs > 0) {
                const pendingTasks = await db.all(`SELECT id, due_at FROM opd_sim_tasks WHERE run_id = ? AND status = 'Pending'`, [run.id]);
                const stmt = await db.prepare(`UPDATE opd_sim_tasks SET due_at = ? WHERE id = ?`);
                for (const t of pendingTasks) {
                    const shifted = new Date(new Date(t.due_at).getTime() + pausedMs).toISOString();
                    await stmt.run([shifted, t.id]);
                }
                await stmt.finalize();
            }
        }
        await db.run(`UPDATE opd_sim_runs SET status = 'Running', paused_at = NULL, updated_at = datetime('now') WHERE id = ?`, [run.id]);
        await audit(run.id, 'SIM_RUN', run.id, 'RESUME_SIMULATION', 'Simulation resumed by user.');
        return run.id;
    }

    async function stopSimulation() {
        const db = getDb();
        const run = await db.get(`SELECT id FROM opd_sim_runs WHERE status IN ('Running', 'Paused') ORDER BY id DESC LIMIT 1`);
        if (!run) throw new Error('No active simulation found.');
        await db.run(`UPDATE opd_sim_runs SET status = 'Stopped', updated_at = datetime('now') WHERE id = ?`, [run.id]);
        await db.run(`UPDATE opd_sim_tasks SET status = 'Cancelled', updated_at = datetime('now') WHERE run_id = ? AND status IN ('Pending', 'Processing')`, [run.id]);
        await audit(run.id, 'SIM_RUN', run.id, 'STOP_SIMULATION', 'Simulation stopped by user.');
        return run.id;
    }

    /**
     * Phase 12 Safety: Reset ONLY deletes simulated rows (is_simulated = 1 / sim_* tables).
     * NEVER touches real patient records, manual OPD visits, real bills, real RIS reports, or master data.
     */
    async function resetSimulation() {
        const db = getDb();
        const activeRun = await db.get(`SELECT id FROM opd_sim_runs WHERE status = 'Running' ORDER BY id DESC LIMIT 1`);
        if (activeRun) {
            throw new Error('Cannot reset while simulation is running. Please STOP or PAUSE first.');
        }

        await beginTx();
        try {
            await db.run(`DELETE FROM sim_lab_reports`);
            await db.run(`DELETE FROM sim_lab_samples`);
            await db.run(`DELETE FROM sim_radiology_reports`);
            await db.run(`DELETE FROM sim_radiology_orders`);
            await db.run(`DELETE FROM opd_sim_tasks`);
            await db.run(`DELETE FROM opd_sim_patients`);
            await db.run(`DELETE FROM opd_sim_runs`);
            await db.run(`DELETE FROM opd_sim_audit_logs`);

            // Reverse FK order deletion strictly scoped to is_simulated = 1
            await db.run(`DELETE FROM investigation_bill_items WHERE is_simulated = 1 OR bill_id IN (SELECT id FROM investigation_bills WHERE is_simulated = 1)`);
            await db.run(`DELETE FROM investigation_bills WHERE is_simulated = 1`);
            await db.run(`DELETE FROM doctor_test_order_items WHERE is_simulated = 1 OR order_id IN (SELECT id FROM doctor_test_orders WHERE is_simulated = 1)`);
            await db.run(`DELETE FROM doctor_test_orders WHERE is_simulated = 1`);
            await db.run(`DELETE FROM opd_patient_services WHERE is_simulated = 1`);
            await db.run(`DELETE FROM opd_tokens WHERE is_simulated = 1 OR opd_number IN (SELECT opd_number FROM opd_visits WHERE is_simulated = 1)`);
            await db.run(`DELETE FROM opd_visits WHERE is_simulated = 1`);
            await db.run(`DELETE FROM patients WHERE is_simulated = 1`);

            await commitTx();
        } catch (err) {
            await rollbackTx();
            throw err;
        }
        return true;
    }

    /**
     * Execute one task inside an already-open DB transaction.
     */
    async function executeTask(task, run, cfg) {
        const db = getDb();
        const speed = Math.max(1, parseFloat(run.speed_multiplier || 60));
        const scaleMs = (simMinutes) => Math.round((simMinutes * 60000) / speed);

        const pat = await db.get('SELECT * FROM opd_sim_patients WHERE id = ?', [task.sim_patient_id]);
        if (!pat) throw new Error('Simulated patient record missing');

        if (task.task_type === 'OPD_REGISTER') {
            // Stop OPD generation at 03:00 PM when running in 1x real-time mode
            if (speed === 1 && new Date().getHours() >= (run.stop_at_cutoff_hour || 15)) {
                await db.run(`UPDATE opd_sim_tasks SET status = 'Cancelled', last_error = 'Stopped at 03:00 PM cutoff', updated_at = datetime('now') WHERE id = ?`, [task.id]);
                await db.run(`UPDATE opd_sim_patients SET status = 'Failed', error_message = 'Stopped at 03:00 PM cutoff', updated_at = datetime('now') WHERE id = ?`, [pat.id]);
                return;
            }

            // Duplicate registration guard for same sim patient
            if (pat.status === 'Registered' && pat.opd_number) return;

            // Validate Pediatrics (<18) and Ob/Gyn (Female)
            const lowerDept = (pat.dept_name || '').toLowerCase();
            if ((lowerDept.includes('paediatric') || lowerDept.includes('pediatric') || pat.dept_id === 3) && pat.age >= 18) {
                throw new Error('Pediatrics patients must be below 18 years of age.');
            }
            if ((lowerDept.includes('obstetric') || lowerDept.includes('gynaecolog') || lowerDept.includes('gynecolog') || pat.dept_id === 4) &&
                (pat.gender || '').toLowerCase() !== 'female') {
                throw new Error('Obstetrics & Gynaecology is available only for Female patients.');
            }

            let uhid = pat.uhid;
            let existingPt = uhid ? await db.get('SELECT uhid FROM patients WHERE uhid = ?', [uhid]) : null;
            if (!existingPt) {
                uhid = await getNextUhidNumber();
                await db.run(`
                    INSERT INTO patients (
                        uhid, patient_category, patient_type, panel, source, name_title, patient_name,
                        gender, guardian_relation, guardian_name, city, address, state,
                        age, age_unit, phone, is_simulated, simulation_run_id
                    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)
                `, [
                    uhid,
                    pat.is_casualty ? 'Emergency' : 'General',
                    pat.visit_type === 'REVISIT' ? 'Revisit' : 'New',
                    null,
                    'OPD_SIMULATION',
                    pat.name_title,
                    pat.patient_name,
                    pat.gender,
                    pat.guardian_relation,
                    pat.guardian_name,
                    pat.city || 'Bhopal',
                    pat.address || '',
                    pat.state || 'MADHYA PRADESH',
                    pat.age,
                    pat.age_unit || 'Years',
                    pat.phone || '',
                    run.id
                ]);
            }

            // Generate daily OPD number (DDMMYY + Serial) via existing HIMS function
            const opdDate = new Date(run.sim_date + 'T09:00:00');
            const opdNumber = await getNextOpdNumber(isNaN(opdDate.getTime()) ? new Date() : opdDate);

            const investigations = JSON.parse(pat.investigations_json || '[]');
            const invNames = investigations.map(i => i.test_name).join(', ');
            const visitDate = run.sim_date;
            const schedDt = new Date(pat.scheduled_opd_at);
            const visitTime = isNaN(schedDt.getTime()) ? getLocalTimeStr() : getLocalTimeStr(schedDt);

            await db.run(`
                INSERT INTO opd_visits (
                    opd_number, uhid, is_mlc, department_id, unit, doctor_id,
                    registration_fee, payment_mode, visit_date, visit_time,
                    diagnosis, investigation, source_type, is_simulated, simulation_run_id, is_casualty, visit_type
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            `, [
                opdNumber, uhid, pat.is_casualty ? 1 : 0, pat.dept_id, pat.unit, pat.doctor_id,
                pat.visit_type === 'REVISIT' ? 0 : 10, 'SIMULATED', visitDate, visitTime,
                pat.is_casualty ? 'Emergency Evaluation (Simulated)' : 'OPD Consultation (Simulated)',
                invNames, 'OPD_SIMULATION', 1, run.id, pat.is_casualty ? 1 : 0, pat.visit_type
            ]);

            const tokenRes = await db.get(
                'SELECT MAX(token_number) as max_token FROM opd_tokens WHERE date(created_at) = date("now") AND department_id = ?',
                [pat.dept_id]
            );
            const tokenNumber = (tokenRes && tokenRes.max_token ? tokenRes.max_token : 0) + 1;
            await db.run(
                `INSERT INTO opd_tokens (opd_number, uhid, department_id, doctor_id, token_number, is_simulated, simulation_run_id) VALUES (?,?,?,?,?,1,?)`,
                [opdNumber, uhid, pat.dept_id, pat.doctor_id, tokenNumber, run.id]
            );

            await db.run(
                `UPDATE opd_sim_patients SET uhid = ?, opd_number = ?, status = 'Registered', registered_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
                [uhid, opdNumber, pat.id]
            );

            // Schedule Investigation Bill (+60 minutes simulated) if patient is selected for billing
            if (run.enable_investigations && pat.selected_for_billing && investigations.length > 0) {
                const billDueAt = new Date(new Date(task.due_at).getTime() + scaleMs(cfg.bill_delay_min_minutes || 60)).toISOString();
                await db.run(`
                    INSERT OR IGNORE INTO opd_sim_tasks (run_id, sim_patient_id, task_type, depends_on_task_id, due_at, payload_json, status)
                    VALUES (?, ?, 'INVESTIGATION_BILL', ?, ?, ?, 'Pending')
                `, [run.id, pat.id, task.id, billDueAt, JSON.stringify({ investigations })]);
            }
            return;
        }

        if (task.task_type === 'INVESTIGATION_BILL') {
            if (!pat.opd_number || !pat.uhid) throw new Error('Cannot bill before OPD registration');

            // Duplicate bill prevention
            const existingBill = await db.get(
                `SELECT id, bill_number FROM investigation_bills WHERE opd_number = ? AND is_simulated = 1 LIMIT 1`,
                [pat.opd_number]
            );
            if (existingBill) return;

            const payload = JSON.parse(task.payload_json || '{}');
            const investigations = payload.investigations || JSON.parse(pat.investigations_json || '[]');
            if (!investigations.length) return;

            // Resolve valid doctor
            let docRow = pat.doctor_id
                ? await db.get('SELECT id, name FROM doctors WHERE id = ?', [pat.doctor_id])
                : null;
            if (!docRow) docRow = await db.get('SELECT id, name FROM doctors ORDER BY id ASC LIMIT 1');
            const doctorId = docRow ? docRow.id : 1;
            const doctorName = docRow ? docRow.name : 'Dr. Attending (Sim)';

            const orderNumber = await getNextSimSequence('MGU-SIM-ORD-', 'SIM_TEST_ORDER');
            const billNumber = await getNextBillNumberSim('MGU-INV-BILL-', 'INV_BILL');
            const totalAmount = investigations.reduce((s, it) => s + (parseFloat(it.charge) || 0), 0);
            const billDate = run.sim_date;
            const billTime = getLocalTimeStr(new Date());

            // 1. Create doctor_test_orders (tagged is_simulated = 1, order_source = 'SIMULATION')
            const ordRes = await db.run(`
                INSERT INTO doctor_test_orders (
                    order_number, encounter_type, opd_number, uhid, patient_name,
                    age, gender, department_id, department_name, doctor_id, doctor_name,
                    order_date, order_time, clinical_notes, status, total_amount, created_by,
                    order_source, is_simulated, simulation_run_id
                ) VALUES (?, 'OPD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Billed', ?, 'SIM_ENGINE', 'SIMULATION', 1, ?)
            `, [
                orderNumber, pat.opd_number, pat.uhid, pat.patient_name,
                String(pat.age), pat.gender, pat.dept_id, pat.dept_name, doctorId, doctorName,
                billDate, billTime, SIM_WATERMARK, totalAmount, run.id
            ]);
            const orderId = ordRes.lastID;

            // 2. Create investigation_bills using existing HIMS bill schema + SIMULATED identifier
            const billRes = await db.run(`
                INSERT INTO investigation_bills (
                    bill_number, bill_date, bill_time, uhid, patient_name, patient_type,
                    opd_number, age, gender, phone, doctor_id, doctor_name, department_name,
                    gross_amount, discount_amount, net_amount, paid_amount, due_amount,
                    payment_mode, payment_status, remarks, cashier_username, status,
                    is_simulated, simulation_run_id
                ) VALUES (?, ?, ?, ?, ?, 'OPD', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, 'SIMULATED', 'Paid', ?, 'SIM_ENGINE', 'Completed', 1, ?)
            `, [
                billNumber, billDate, billTime, pat.uhid, pat.patient_name,
                pat.opd_number, String(pat.age), pat.gender, pat.phone || '', doctorId, doctorName, pat.dept_name,
                totalAmount, totalAmount, totalAmount,
                `${SIM_WATERMARK} | Synthetic OPD Investigation Bill`, run.id
            ]);
            const billId = billRes.lastID;

            const baseDueMs = new Date(task.due_at).getTime();

            for (const inv of investigations) {
                const charge = parseFloat(inv.charge) || 0;
                const ordItemRes = await db.run(`
                    INSERT INTO doctor_test_order_items (
                        order_id, order_number, test_id, test_code, test_name,
                        category, rate, instructions, billing_status, bill_id, bill_number, billed_at,
                        is_simulated, simulation_run_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Billed', ?, ?, datetime('now'), 1, ?)
                `, [
                    orderId, orderNumber, inv.investigation_id, inv.test_code, inv.test_name,
                    inv.category, charge, SIM_WATERMARK, billId, billNumber, run.id
                ]);

                await db.run(`
                    INSERT INTO investigation_bill_items (
                        bill_id, bill_number, order_id, order_item_id, order_number,
                        test_id, test_code, test_name, category, rate, quantity,
                        amount, discount, net_amount, is_simulated, simulation_run_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, 1, ?)
                `, [
                    billId, billNumber, orderId, ordItemRes.lastID, orderNumber,
                    inv.investigation_id, inv.test_code, inv.test_name, inv.category, charge,
                    charge, charge, run.id
                ]);

                await db.run(`
                    INSERT INTO opd_patient_services (
                        opd_number, uhid, service_name, service_date, service_type, amount, paid_amount, status,
                        is_simulated, simulation_run_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Paid', 1, ?)
                `, [pat.opd_number, pat.uhid, inv.test_name, billDate, inv.category, charge, charge, run.id]);

                const catLower = (inv.category || '').toLowerCase();
                const isRadiology = catLower === 'radiology' || catLower === 'cardiology' || catLower === 'other' ||
                    /x-?ray|ultrasound|usg|ct |mri|mammography|ecg|echo|tmt|audiometry|slit/i.test(inv.test_name);

                if (!isRadiology) {
                    // Laboratory workflow: Bill -> +10..30m Sample Collect -> Sample Receive -> +150m after Sample Collect -> Lab Report
                    const sampleBarcode = await getNextSimSequence('SIM-SMP-', 'SIM_SAMPLE');
                    const smpRes = await db.run(`
                        INSERT INTO sim_lab_samples (
                            run_id, sim_patient_id, sample_barcode, bill_id, bill_number, order_id,
                            opd_number, uhid, patient_name, age, gender, department_name,
                            test_id, test_code, test_name, sample_type, status, is_simulated
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Collection', 1)
                    `, [
                        run.id, pat.id, sampleBarcode, billId, billNumber, orderId,
                        pat.opd_number, pat.uhid, pat.patient_name, pat.age, pat.gender, pat.dept_name,
                        inv.investigation_id, inv.test_code, inv.test_name, inv.sample_type || 'Blood'
                    ]);
                    const sampleId = smpRes.lastID;

                    const collectMin = parseFloat(cfg.sample_collect_min_minutes || 10);
                    const collectMax = parseFloat(cfg.sample_collect_max_minutes || 30);
                    const collectDelayMin = collectMin + Math.random() * Math.max(0, collectMax - collectMin);
                    const collectDueMs = baseDueMs + scaleMs(collectDelayMin);
                    const receiveDueMs = collectDueMs + scaleMs(2 + Math.random() * 5); // strictly after collection
                    const reportDueMs = Math.max(
                        receiveDueMs + scaleMs(5),
                        collectDueMs + scaleMs(cfg.lab_report_delay_minutes || 150)
                    );

                    const cTaskRes = await db.run(`
                        INSERT OR IGNORE INTO opd_sim_tasks (run_id, sim_patient_id, task_type, depends_on_task_id, due_at, payload_json, status)
                        VALUES (?, ?, ?, ?, ?, ?, 'Pending')
                    `, [run.id, pat.id, `SAMPLE_COLLECT_${sampleId}`, task.id, new Date(collectDueMs).toISOString(), JSON.stringify({ sampleId, billNumber })]);

                    const rTaskRes = await db.run(`
                        INSERT OR IGNORE INTO opd_sim_tasks (run_id, sim_patient_id, task_type, depends_on_task_id, due_at, payload_json, status)
                        VALUES (?, ?, ?, ?, ?, ?, 'Pending')
                    `, [run.id, pat.id, `SAMPLE_RECEIVE_${sampleId}`, cTaskRes.lastID, new Date(receiveDueMs).toISOString(), JSON.stringify({ sampleId, billNumber })]);

                    await db.run(`
                        INSERT OR IGNORE INTO opd_sim_tasks (run_id, sim_patient_id, task_type, depends_on_task_id, due_at, payload_json, status)
                        VALUES (?, ?, ?, ?, ?, ?, 'Pending')
                    `, [run.id, pat.id, `LAB_REPORT_${sampleId}`, rTaskRes.lastID, new Date(reportDueMs).toISOString(), JSON.stringify({ sampleId, billNumber })]);
                } else {
                    // Radiology workflow: Bill -> Procedure Scheduled -> Examination Completed -> Radiology Report Generated
                    const modality = resolveRadiologyModality(inv.category, inv.sub_category, inv.test_name);
                    const radOrderNo = await getNextSimSequence('SIM-RAD-', 'SIM_RAD_ORD');
                    const radRes = await db.run(`
                        INSERT INTO sim_radiology_orders (
                            run_id, sim_patient_id, rad_order_no, bill_id, bill_number,
                            opd_number, uhid, patient_name, age, gender, department_name,
                            test_code, study_name, modality, status, scheduled_at, is_simulated
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Procedure Scheduled', ?, 1)
                    `, [
                        run.id, pat.id, radOrderNo, billId, billNumber,
                        pat.opd_number, pat.uhid, pat.patient_name, pat.age, pat.gender, pat.dept_name,
                        inv.test_code, inv.test_name, modality, new Date(baseDueMs).toISOString()
                    ]);
                    const radOrderId = radRes.lastID;

                    const compDueMs = baseDueMs + scaleMs(cfg.rad_complete_delay_minutes || 25);
                    const radReportDueMs = compDueMs + scaleMs((cfg.rad_report_delay_minutes || 45) - (cfg.rad_complete_delay_minutes || 25));

                    const compTaskRes = await db.run(`
                        INSERT OR IGNORE INTO opd_sim_tasks (run_id, sim_patient_id, task_type, depends_on_task_id, due_at, payload_json, status)
                        VALUES (?, ?, ?, ?, ?, ?, 'Pending')
                    `, [run.id, pat.id, `RAD_COMPLETE_${radOrderId}`, task.id, new Date(compDueMs).toISOString(), JSON.stringify({ radOrderId, billNumber })]);

                    await db.run(`
                        INSERT OR IGNORE INTO opd_sim_tasks (run_id, sim_patient_id, task_type, depends_on_task_id, due_at, payload_json, status)
                        VALUES (?, ?, ?, ?, ?, ?, 'Pending')
                    `, [run.id, pat.id, `RAD_REPORT_${radOrderId}`, compTaskRes.lastID, new Date(radReportDueMs).toISOString(), JSON.stringify({ radOrderId, billNumber })]);
                }
            }
            return;
        }

        const payload = JSON.parse(task.payload_json || '{}');

        if (task.task_type.startsWith('SAMPLE_COLLECT_')) {
            const sample = await db.get('SELECT * FROM sim_lab_samples WHERE id = ?', [payload.sampleId]);
            if (!sample) return;
            await db.run(
                `UPDATE sim_lab_samples SET status = 'Collected', collected_at = ?, updated_at = datetime('now') WHERE id = ? AND status = 'Pending Collection'`,
                [new Date().toISOString(), sample.id]
            );
            return;
        }

        if (task.task_type.startsWith('SAMPLE_RECEIVE_')) {
            const sample = await db.get('SELECT * FROM sim_lab_samples WHERE id = ?', [payload.sampleId]);
            if (!sample) return;
            if (sample.status === 'Pending Collection') {
                throw new Error('Sample Receiving cannot occur before Sample Collection');
            }
            await db.run(
                `UPDATE sim_lab_samples SET status = 'Received', received_at = ?, updated_at = datetime('now') WHERE id = ? AND status = 'Collected'`,
                [new Date().toISOString(), sample.id]
            );
            return;
        }

        if (task.task_type.startsWith('LAB_REPORT_')) {
            const sample = await db.get('SELECT * FROM sim_lab_samples WHERE id = ?', [payload.sampleId]);
            if (!sample) return;
            if (!['Received', 'Processing', 'Report Generated'].includes(sample.status)) {
                throw new Error('Lab Report cannot generate before Sample Receiving');
            }
            const existingReport = await db.get('SELECT id FROM sim_lab_reports WHERE sample_id = ?', [sample.id]);
            if (existingReport) return;

            const paramsJson = JSON.stringify(generateLabParameters(sample.test_code, sample.test_name, sample.gender));
            const reportNo = await getNextSimSequence('SIM-LAB-RPT-', 'SIM_LAB_RPT');
            await db.run(`
                INSERT INTO sim_lab_reports (
                    run_id, sim_patient_id, sample_id, report_no, bill_number,
                    opd_number, uhid, patient_name, age, gender, department_name,
                    test_code, test_name, parameters_json, watermark, clinical_validity, status, generated_at, is_simulated
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC_SIMULATION_ONLY', 'Generated (Simulated)', ?, 1)
            `, [
                run.id, pat.id, sample.id, reportNo, sample.bill_number,
                sample.opd_number, sample.uhid, sample.patient_name, sample.age, sample.gender, sample.department_name,
                sample.test_code, sample.test_name, paramsJson, SIM_WATERMARK, new Date().toISOString()
            ]);
            await db.run(`UPDATE sim_lab_samples SET status = 'Report Generated', updated_at = datetime('now') WHERE id = ?`, [sample.id]);
            return;
        }

        if (task.task_type.startsWith('RAD_COMPLETE_')) {
            await db.run(
                `UPDATE sim_radiology_orders SET status = 'Examination Completed', completed_at = ?, updated_at = datetime('now') WHERE id = ? AND status = 'Procedure Scheduled'`,
                [new Date().toISOString(), payload.radOrderId]
            );
            return;
        }

        if (task.task_type.startsWith('RAD_REPORT_')) {
            const rad = await db.get('SELECT * FROM sim_radiology_orders WHERE id = ?', [payload.radOrderId]);
            if (!rad) return;
            if (rad.status === 'Procedure Scheduled') {
                throw new Error('Radiology report cannot generate before Examination Completed');
            }
            const existingRadRpt = await db.get('SELECT id FROM sim_radiology_reports WHERE rad_order_id = ?', [rad.id]);
            if (existingRadRpt) return;

            const content = generateRadiologyReportContent(rad.modality, rad.study_name);
            const reportNo = await getNextSimSequence('SIM-RAD-RPT-', 'SIM_RAD_RPT');
            await db.run(`
                INSERT INTO sim_radiology_reports (
                    run_id, sim_patient_id, rad_order_id, report_no, bill_number,
                    opd_number, uhid, patient_name, age, gender, department_name,
                    modality, study_name, findings, impression, watermark, clinical_validity, status, generated_at, is_simulated
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC_SIMULATION_ONLY', 'Generated (Simulated)', ?, 1)
            `, [
                run.id, pat.id, rad.id, reportNo, rad.bill_number,
                rad.opd_number, rad.uhid, rad.patient_name, rad.age, rad.gender, rad.department_name,
                rad.modality, rad.study_name, content.findings, content.impression, SIM_WATERMARK, new Date().toISOString()
            ]);
            await db.run(
                `UPDATE sim_radiology_orders SET status = 'Radiology Report Generated', report_generated_at = ?, updated_at = datetime('now') WHERE id = ?`,
                [new Date().toISOString(), rad.id]
            );
        }
    }

    /**
     * Recover any tasks left in 'Processing' if the server restarted mid-batch.
     */
    async function recoverStalledTasks() {
        const db = getDb();
        if (!db) return;
        const res = await db.run(`UPDATE opd_sim_tasks SET status = 'Pending', updated_at = datetime('now') WHERE status = 'Processing'`);
        if (res && res.changes > 0) {
            console.log(`[OPD-Sim] Recovered ${res.changes} stalled task(s) after server restart.`);
            await audit(null, 'WORKER', null, 'RECOVER_STALLED', `Recovered ${res.changes} stalled tasks to Pending.`);
        }
    }

    /**
     * Process one batch of due tasks (called by background scheduler and tests).
     */
    async function processDueBatch(maxBatch = 40) {
        const db = getDb();
        if (!db) return 0;

        const nowIso = new Date().toISOString();
        let run = await db.get(`
            SELECT r.*
            FROM opd_sim_runs r
            JOIN opd_sim_tasks t ON t.run_id = r.id
            LEFT JOIN opd_sim_tasks dep ON t.depends_on_task_id = dep.id
            WHERE r.status = 'Running'
              AND t.status = 'Pending'
              AND t.due_at <= ?
              AND (t.depends_on_task_id IS NULL OR dep.status = 'Completed')
            ORDER BY t.due_at ASC, t.id ASC
            LIMIT 1
        `, [nowIso]);

        if (!run) {
            const finishedRuns = await db.all(`
                SELECT r.id FROM opd_sim_runs r
                WHERE r.status = 'Running'
                  AND (r.config_snapshot_json IS NULL OR r.config_snapshot_json != '{"source":"BULK_QUEUE"}')
                  AND NOT EXISTS (
                      SELECT 1 FROM opd_sim_tasks t WHERE t.run_id = r.id AND t.status IN ('Pending', 'Processing')
                  )
            `);
            for (const fr of finishedRuns) {
                await db.run(
                    `UPDATE opd_sim_runs SET status = 'Completed', completed_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'Running'`,
                    [fr.id]
                );
                await audit(fr.id, 'SIM_RUN', fr.id, 'COMPLETE_SIMULATION', `Simulation Run #${fr.id} completed all scheduled tasks.`);
            }
            return 0;
        }

        const cfg = await getConfig();

        // Only claim tasks whose dependency (if any) is Completed and whose due_at <= now
        const dueTasks = await db.all(`
            SELECT t.*
            FROM opd_sim_tasks t
            LEFT JOIN opd_sim_tasks dep ON t.depends_on_task_id = dep.id
            WHERE t.run_id = ?
              AND t.status = 'Pending'
              AND t.due_at <= ?
              AND (t.depends_on_task_id IS NULL OR dep.status = 'Completed')
            ORDER BY t.due_at ASC, t.id ASC
            LIMIT ?
        `, [run.id, nowIso, maxBatch]);

        if (dueTasks.length === 0) {
            return 0;
        }

        let processedCount = 0;
        await beginTx();
        try {
            for (const task of dueTasks) {
                const claim = await db.run(
                    `UPDATE opd_sim_tasks SET status = 'Processing', started_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'Pending'`,
                    [task.id]
                );
                if (!claim || claim.changes === 0) continue;

                try {
                    await executeTask(task, run, cfg);
                    await db.run(
                        `UPDATE opd_sim_tasks SET status = 'Completed', completed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
                        [task.id]
                    );
                    processedCount++;
                } catch (taskErr) {
                    const nextRetry = (task.retry_count || 0) + 1;
                    const maxRetries = task.max_retries || 3;
                    if (nextRetry < maxRetries) {
                        const backoffDue = new Date(Date.now() + nextRetry * 2000).toISOString();
                        await db.run(
                            `UPDATE opd_sim_tasks SET status = 'Pending', retry_count = ?, due_at = ?, last_error = ?, updated_at = datetime('now') WHERE id = ?`,
                            [nextRetry, backoffDue, taskErr.message, task.id]
                        );
                    } else {
                        await db.run(
                            `UPDATE opd_sim_tasks SET status = 'Failed', retry_count = ?, last_error = ?, updated_at = datetime('now') WHERE id = ?`,
                            [nextRetry, taskErr.message, task.id]
                        );
                        if (task.task_type === 'OPD_REGISTER') {
                            await db.run(`UPDATE opd_sim_patients SET status = 'Failed', error_message = ? WHERE id = ?`, [taskErr.message, task.sim_patient_id]);
                        }
                    }
                    await audit(run.id, 'TASK', task.id, 'TASK_ERROR', `${task.task_type}: ${taskErr.message}`, 'ERROR');
                }
            }
            await commitTx();
        } catch (batchErr) {
            await rollbackTx();
            console.error('[OPD-Sim] Batch transaction error:', batchErr.message);
        }

        return processedCount;
    }

    function startWorker() {
        if (workerTimer) return;
        recoverStalledTasks().catch(() => {});
        workerTimer = setInterval(async () => {
            if (tickInProgress) return;
            tickInProgress = true;
            try {
                await processDueBatch(40);
            } catch (e) {
                console.error('[OPD-Sim] Worker error:', e.message);
            } finally {
                tickInProgress = false;
            }
        }, 300);
    }

    async function getDashboardStatus() {
        const db = getDb();
        const run = await db.get(`SELECT * FROM opd_sim_runs ORDER BY id DESC LIMIT 1`);
        const runId = run ? run.id : null;

        if (!runId) {
            return {
                run: null,
                counters: {
                    total_opd: 0,
                    total_casualty: 0,
                    total_new: 0,
                    total_revisit: 0,
                    investigation_orders: 0,
                    billing_patients: 0,
                    total_bills: 0,
                    pending_sample_collection: 0,
                    pending_sample_receiving: 0,
                    processing_reports: 0,
                    lab_reports_generated: 0,
                    radiology_reports_generated: 0,
                    failed_jobs: 0
                },
                slots: [],
                recent_patients: [],
                audit_logs: []
            };
        }

        const [
            opdStats,
            invOrdersRow,
            billsRow,
            sampleStats,
            radStats,
            failedRow,
            slots,
            recentPatients,
            auditLogs
        ] = await Promise.all([
            db.get(`
                SELECT
                    COUNT(*) as total_planned,
                    SUM(CASE WHEN status = 'Registered' THEN 1 ELSE 0 END) as total_opd,
                    SUM(CASE WHEN status = 'Registered' AND is_casualty = 1 THEN 1 ELSE 0 END) as total_casualty,
                    SUM(CASE WHEN status = 'Registered' AND visit_type = 'NEW' THEN 1 ELSE 0 END) as total_new,
                    SUM(CASE WHEN status = 'Registered' AND visit_type = 'REVISIT' THEN 1 ELSE 0 END) as total_revisit,
                    SUM(CASE WHEN selected_for_billing = 1 THEN 1 ELSE 0 END) as target_billing_patients
                FROM opd_sim_patients WHERE run_id = ?
            `, [runId]),
            db.get(`SELECT COUNT(*) as c FROM doctor_test_orders WHERE simulation_run_id = ? AND is_simulated = 1`, [runId]),
            db.get(`SELECT COUNT(DISTINCT uhid) as patients, COUNT(*) as bills, COALESCE(SUM(net_amount), 0) as total_amount FROM investigation_bills WHERE simulation_run_id = ? AND is_simulated = 1`, [runId]),
            db.get(`
                SELECT
                    SUM(CASE WHEN status = 'Pending Collection' THEN 1 ELSE 0 END) as pending_collection,
                    SUM(CASE WHEN status = 'Collected' THEN 1 ELSE 0 END) as pending_receiving,
                    SUM(CASE WHEN status IN ('Received', 'Processing') THEN 1 ELSE 0 END) as processing_reports,
                    SUM(CASE WHEN status = 'Report Generated' THEN 1 ELSE 0 END) as generated
                FROM sim_lab_samples WHERE run_id = ?
            `, [runId]),
            db.get(`
                SELECT
                    SUM(CASE WHEN status IN ('Procedure Scheduled', 'Examination Completed') THEN 1 ELSE 0 END) as pending_rad,
                    SUM(CASE WHEN status = 'Radiology Report Generated' THEN 1 ELSE 0 END) as generated
                FROM sim_radiology_orders WHERE run_id = ?
            `, [runId]),
            db.get(`SELECT COUNT(*) as c FROM opd_sim_tasks WHERE run_id = ? AND status = 'Failed'`, [runId]),
            db.all(`
                SELECT slot_code,
                       COUNT(*) as planned,
                       SUM(CASE WHEN status = 'Registered' THEN 1 ELSE 0 END) as registered
                FROM opd_sim_patients WHERE run_id = ?
                GROUP BY slot_code
                ORDER BY slot_code ASC
            `, [runId]),
            db.all(`
                SELECT sno, patient_name, age, gender, guardian_relation, guardian_name,
                       dept_name, unit, visit_type, is_casualty, selected_for_billing, status
                FROM opd_sim_patients
                WHERE run_id = ?
                ORDER BY sno DESC LIMIT 100
            `, [runId]),
            db.all(`SELECT * FROM opd_sim_audit_logs WHERE run_id = ? OR run_id IS NULL ORDER BY id DESC LIMIT 30`, [runId])
        ]);

        return {
            run,
            counters: {
                total_planned: opdStats?.total_planned || 0,
                total_opd: opdStats?.total_opd || 0,
                total_casualty: opdStats?.total_casualty || 0,
                total_new: opdStats?.total_new || 0,
                total_revisit: opdStats?.total_revisit || 0,
                target_billing_patients: opdStats?.target_billing_patients || 0,
                investigation_orders: invOrdersRow?.c || 0,
                billing_patients: billsRow?.patients || 0,
                total_bills: billsRow?.bills || 0,
                total_billed_amount: billsRow?.total_amount || 0,
                pending_sample_collection: sampleStats?.pending_collection || 0,
                pending_sample_receiving: sampleStats?.pending_receiving || 0,
                processing_reports: (sampleStats?.processing_reports || 0) + (radStats?.pending_rad || 0),
                lab_reports_generated: sampleStats?.generated || 0,
                radiology_reports_generated: radStats?.generated || 0,
                failed_jobs: failedRow?.c || 0
            },
            slots,
            recent_patients: recentPatients,
            audit_logs: auditLogs
        };
    }

    /**
     * Enqueue a bulk-registered OPD patient for simulated Investigation Billing -> Lab/Radiology pipeline.
     */
    async function scheduleBulkPatientInvestigations({
        uhid, opdNumber, patientName, age, gender, guardianRelation, guardianName,
        address, city, state, phone, deptId, deptName, unit, visitType,
        investigations = [], invNamesText = '', invTestCode = 'LAB-001', invAmount = 300
    }) {
        const db = getDb();
        if (!db || !opdNumber || !uhid) return null;

        const cfg = await getConfig();
        const today = getLocalDateStr();
        const speed = Math.max(1, parseFloat(cfg.simulation_speed_multiplier || 60));

        let run = await db.get(
            `SELECT * FROM opd_sim_runs WHERE sim_date = ? AND status = 'Running' AND config_snapshot_json = '{"source":"BULK_QUEUE"}' ORDER BY id DESC LIMIT 1`,
            [today]
        );
        if (!run) {
            const resRun = await db.run(`
                INSERT INTO opd_sim_runs (
                    sim_date, status, target_count, speed_multiplier, enable_investigations,
                    stop_at_cutoff_hour, config_snapshot_json, started_at
                ) VALUES (?, 'Running', 1, ?, 1, 24, '{"source":"BULK_QUEUE"}', datetime('now'))
            `, [today, speed]);
            run = await db.get('SELECT * FROM opd_sim_runs WHERE id = ?', [resRun.lastID]);
        }

        let resolvedInvestigations = Array.isArray(investigations) ? investigations.filter(Boolean) : [];
        if (resolvedInvestigations.length === 0) {
            const names = (invNamesText || '')
                .split(',')
                .map(s => s.trim())
                .filter(s => s && s !== '-');
            for (const name of names) {
                const row = await db.get(
                    `SELECT id as investigation_id, test_code, test_name, category, sub_category, sample_type, standard_rate as charge
                     FROM investigation_master
                     WHERE test_name = ? OR test_code = ? OR LOWER(test_name) = LOWER(?)
                     LIMIT 1`,
                    [name, invTestCode || name, name]
                );
                if (row) {
                    resolvedInvestigations.push(row);
                } else {
                    resolvedInvestigations.push({
                        investigation_id: 1,
                        test_code: invTestCode || 'LAB-001',
                        test_name: name,
                        category: /x-?ray|usg|ultrasound|ct |mri|ecg/i.test(name) ? 'Radiology' : 'Laboratory',
                        sub_category: '',
                        sample_type: 'Blood',
                        charge: parseFloat(invAmount) || 300
                    });
                }
            }
        }
        if (resolvedInvestigations.length === 0) return null;

        const maxSnoRow = await db.get('SELECT COALESCE(MAX(sno), 0) as m FROM opd_sim_patients WHERE run_id = ?', [run.id]);
        const sno = (maxSnoRow ? maxSnoRow.m : 0) + 1;
        const nowIso = new Date().toISOString();

        const patRes = await db.run(`
            INSERT INTO opd_sim_patients (
                run_id, sno, master_patient_id, slot_code, scheduled_opd_at,
                dept_id, dept_name, unit, doctor_id, visit_type, is_casualty,
                name_title, patient_name, age, age_unit, gender,
                guardian_relation, guardian_name, address, city, state, phone,
                selected_for_billing, investigations_json, uhid, opd_number, status, registered_at
            ) VALUES (?, ?, NULL, 'BULK', ?, ?, ?, ?, NULL, ?, 0, ?, ?, ?, 'Years', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'Registered', ?)
        `, [
            run.id, sno, nowIso,
            deptId || 1, deptName || 'General Medicine', unit || 'Unit-1', visitType || 'NEW',
            gender === 'Female' ? 'MRS.' : 'MR.', patientName, parseInt(age) || 25, gender || 'Male',
            guardianRelation || '', guardianName || '', address || '', city || 'Bhopal', state || 'MADHYA PRADESH', phone || '',
            JSON.stringify(resolvedInvestigations), uhid, opdNumber, nowIso
        ]);
        const simPatientId = patRes.lastID;

        const billDelaySimMins = Math.max(5, Math.min(30, parseFloat(cfg.bill_delay_min_minutes || 15)));
        const billDueMs = Date.now() + Math.max(2000, Math.round((billDelaySimMins * 60000) / speed));
        await db.run(`
            INSERT OR IGNORE INTO opd_sim_tasks (run_id, sim_patient_id, task_type, depends_on_task_id, due_at, payload_json, status)
            VALUES (?, ?, 'INVESTIGATION_BILL', NULL, ?, ?, 'Pending')
        `, [run.id, simPatientId, new Date(billDueMs).toISOString(), JSON.stringify({ investigations: resolvedInvestigations })]);

        await audit(run.id, 'BULK_INV', opdNumber, 'SCHEDULE_PIPELINE', `Scheduled simulated billing & report pipeline for OPD ${opdNumber} (${resolvedInvestigations.map(i => i.test_name).join(', ')})`);
        return { runId: run.id, simPatientId };
    }

    return {
        startWorker,
        processDueBatch,
        recoverStalledTasks,
        startSimulation,
        pauseSimulation,
        resumeSimulation,
        stopSimulation,
        resetSimulation,
        getDashboardStatus,
        getConfig,
        scheduleBulkPatientInvestigations
    };
}

module.exports = { createOpdSimulationEngine };
