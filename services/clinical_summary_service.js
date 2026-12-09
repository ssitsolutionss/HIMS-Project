// =========================================================================
// MGU HOSPITAL HIMS - CLINICAL SUMMARY AGGREGATION SERVICE
// Gathers patient medical records across IPD, OPD, Nursing, Doctor, Pharmacy,
// LIS Laboratory, RIS Radiology, OT, and Services
// Supports both IPD Inpatient Admissions and OPD Outpatient Consultations
// =========================================================================

async function getPatientClinicalSummary(db, rawQuery, fromDate = null, toDate = null, searchType = 'ALL', selectedEncounter = null, includePrevOpd = true, locationId = null) {
    if (!rawQuery || !String(rawQuery).trim()) {
        return { error: 'Please enter an IPD Number, OPD Registration Number, or UHID to search.', status: 400 };
    }

    const cleanQuery = String(rawQuery).trim();
    const cleanType = String(searchType || 'ALL').toUpperCase();
    const parsedLocId = locationId ? Number(locationId) : null;
    const locAnd = (alias = '') => (parsedLocId ? ` AND ${alias ? alias + '.' : ''}location_id = ?` : '');
    const locP = () => (parsedLocId ? [parsedLocId] : []);
    const radKeywords = ['X-RAY', 'XRAY', 'ULTRASOUND', 'USG', 'CT', 'MRI', 'SCAN', 'DOPPLER', 'ECHO'];

    let encounterType = null; // 'IPD' or 'OPD'
    let admission = null;
    let opdVisit = null;
    let patientRecord = null;
    let uhid = null;

    // ---------------------------------------------------------------------
    // 1. Resolve Encounter and Patient (Location-Isolated)
    // ---------------------------------------------------------------------

    // A. Explicit Selected Encounter (e.g. user toggled admission or OPD visit from dropdown)
    if (selectedEncounter) {
        const cleanEnc = String(selectedEncounter).trim();
        // Check IPD first
        const admMatch = await db.get(`
            SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                   p.city, p.state, p.guardian_name, p.guardian_relation,
                   d.name as department_name, doc.name as doctor_name
            FROM ipd_admissions a
            JOIN patients p ON a.uhid = p.uhid
            LEFT JOIN departments d ON a.department_id = d.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            WHERE UPPER(TRIM(a.ipd_number)) = UPPER(TRIM(?)) ${locAnd('a')}
        `, [cleanEnc, ...locP()]);

        if (admMatch) {
            encounterType = 'IPD';
            admission = admMatch;
            uhid = admMatch.uhid;
        } else {
            // Check OPD
            const opdMatch = await db.get(`
                SELECT v.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                       p.city, p.state, p.guardian_name, p.guardian_relation,
                       d.name as department_name, doc.name as doctor_name
                FROM opd_visits v
                JOIN patients p ON v.uhid = p.uhid
                LEFT JOIN departments d ON v.department_id = d.id
                LEFT JOIN doctors doc ON v.doctor_id = doc.id
                WHERE UPPER(TRIM(v.opd_number)) = UPPER(TRIM(?)) ${locAnd('v')}
            `, [cleanEnc, ...locP()]);

            if (opdMatch) {
                encounterType = 'OPD';
                opdVisit = opdMatch;
                uhid = opdMatch.uhid;
            }
        }
    }

    // B. If not resolved yet, search based on searchType or cleanQuery
    if (!encounterType) {
        if (cleanType === 'OPD') {
            // Search OPD explicitly
            opdVisit = await db.get(`
                SELECT v.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                       p.city, p.state, p.guardian_name, p.guardian_relation,
                       d.name as department_name, doc.name as doctor_name
                FROM opd_visits v
                JOIN patients p ON v.uhid = p.uhid
                LEFT JOIN departments d ON v.department_id = d.id
                LEFT JOIN doctors doc ON v.doctor_id = doc.id
                WHERE UPPER(TRIM(v.opd_number)) = UPPER(TRIM(?)) ${locAnd('v')}
                ORDER BY v.visit_date DESC, v.visit_time DESC
                LIMIT 1
            `, [cleanQuery, ...locP()]);

            if (!opdVisit && cleanQuery.length >= 3) {
                opdVisit = await db.get(`
                    SELECT v.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                           p.city, p.state, p.guardian_name, p.guardian_relation,
                           d.name as department_name, doc.name as doctor_name
                    FROM opd_visits v
                    JOIN patients p ON v.uhid = p.uhid
                    LEFT JOIN departments d ON v.department_id = d.id
                    LEFT JOIN doctors doc ON v.doctor_id = doc.id
                    WHERE v.opd_number LIKE ? ${locAnd('v')}
                    ORDER BY v.visit_date DESC, v.visit_time DESC
                    LIMIT 1
                `, [`%${cleanQuery}%`, ...locP()]);
            }

            if (!opdVisit) {
                // Try UHID in OPD
                opdVisit = await db.get(`
                    SELECT v.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                           p.city, p.state, p.guardian_name, p.guardian_relation,
                           d.name as department_name, doc.name as doctor_name
                    FROM opd_visits v
                    JOIN patients p ON v.uhid = p.uhid
                    LEFT JOIN departments d ON v.department_id = d.id
                    LEFT JOIN doctors doc ON v.doctor_id = doc.id
                    WHERE UPPER(TRIM(v.uhid)) = UPPER(TRIM(?)) ${locAnd('v')}
                    ORDER BY v.visit_date DESC, v.visit_time DESC
                    LIMIT 1
                `, [cleanQuery, ...locP()]);
            }

            if (opdVisit) {
                encounterType = 'OPD';
                uhid = opdVisit.uhid;
            }

        } else if (cleanType === 'IPD') {
            // Search IPD explicitly
            admission = await db.get(`
                SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                       p.city, p.state, p.guardian_name, p.guardian_relation,
                       d.name as department_name, doc.name as doctor_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE UPPER(TRIM(a.ipd_number)) = UPPER(TRIM(?)) ${locAnd('a')}
                ORDER BY a.admission_date DESC
                LIMIT 1
            `, [cleanQuery, ...locP()]);

            if (!admission && cleanQuery.length >= 3) {
                admission = await db.get(`
                    SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                           p.city, p.state, p.guardian_name, p.guardian_relation,
                           d.name as department_name, doc.name as doctor_name
                    FROM ipd_admissions a
                    JOIN patients p ON a.uhid = p.uhid
                    LEFT JOIN departments d ON a.department_id = d.id
                    LEFT JOIN doctors doc ON a.doctor_id = doc.id
                    WHERE a.ipd_number LIKE ? ${locAnd('a')}
                    ORDER BY a.admission_date DESC
                    LIMIT 1
                `, [`%${cleanQuery}%`, ...locP()]);
            }

            if (!admission) {
                // Try UHID in IPD
                admission = await db.get(`
                    SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                           p.city, p.state, p.guardian_name, p.guardian_relation,
                           d.name as department_name, doc.name as doctor_name
                    FROM ipd_admissions a
                    JOIN patients p ON a.uhid = p.uhid
                    LEFT JOIN departments d ON a.department_id = d.id
                    LEFT JOIN doctors doc ON a.doctor_id = doc.id
                    WHERE UPPER(TRIM(a.uhid)) = UPPER(TRIM(?)) ${locAnd('a')}
                    ORDER BY a.admission_date DESC
                    LIMIT 1
                `, [cleanQuery, ...locP()]);
            }

            if (admission) {
                encounterType = 'IPD';
                uhid = admission.uhid;
            }

        } else if (cleanType === 'UHID') {
            // Search UHID
            patientRecord = await db.get(`SELECT * FROM patients WHERE UPPER(TRIM(uhid)) = UPPER(TRIM(?)) ${locAnd()}`, [cleanQuery, ...locP()]);
            if (!patientRecord && cleanQuery.length >= 3) {
                patientRecord = await db.get(`SELECT * FROM patients WHERE uhid LIKE ? ${locAnd()}`, [`%${cleanQuery}%`, ...locP()]);
            }

            if (patientRecord) {
                uhid = patientRecord.uhid;
                // Check if patient has IPD admissions
                admission = await db.get(`
                    SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                           p.city, p.state, p.guardian_name, p.guardian_relation,
                           d.name as department_name, doc.name as doctor_name
                    FROM ipd_admissions a
                    JOIN patients p ON a.uhid = p.uhid
                    LEFT JOIN departments d ON a.department_id = d.id
                    LEFT JOIN doctors doc ON a.doctor_id = doc.id
                    WHERE a.uhid = ? ${locAnd('a')}
                    ORDER BY a.admission_date DESC
                    LIMIT 1
                `, [uhid, ...locP()]);

                if (admission) {
                    encounterType = 'IPD';
                } else {
                    // Check OPD visits
                    opdVisit = await db.get(`
                        SELECT v.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                               p.city, p.state, p.guardian_name, p.guardian_relation,
                               d.name as department_name, doc.name as doctor_name
                        FROM opd_visits v
                        JOIN patients p ON v.uhid = p.uhid
                        LEFT JOIN departments d ON v.department_id = d.id
                        LEFT JOIN doctors doc ON v.doctor_id = doc.id
                        WHERE v.uhid = ? ${locAnd('v')}
                        ORDER BY v.visit_date DESC, v.visit_time DESC
                        LIMIT 1
                    `, [uhid, ...locP()]);

                    if (opdVisit) {
                        encounterType = 'OPD';
                    }
                }
            }

        } else {
            // Auto-Detect: Check IPD first, then OPD, then UHID
            admission = await db.get(`
                SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                       p.city, p.state, p.guardian_name, p.guardian_relation,
                       d.name as department_name, doc.name as doctor_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE UPPER(TRIM(a.ipd_number)) = UPPER(TRIM(?)) ${locAnd('a')}
                LIMIT 1
            `, [cleanQuery, ...locP()]);

            if (admission) {
                encounterType = 'IPD';
                uhid = admission.uhid;
            } else {
                opdVisit = await db.get(`
                    SELECT v.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                           p.city, p.state, p.guardian_name, p.guardian_relation,
                           d.name as department_name, doc.name as doctor_name
                    FROM opd_visits v
                    JOIN patients p ON v.uhid = p.uhid
                    LEFT JOIN departments d ON v.department_id = d.id
                    LEFT JOIN doctors doc ON v.doctor_id = doc.id
                    WHERE UPPER(TRIM(v.opd_number)) = UPPER(TRIM(?)) ${locAnd('v')}
                    LIMIT 1
                `, [cleanQuery, ...locP()]);

                if (opdVisit) {
                    encounterType = 'OPD';
                    uhid = opdVisit.uhid;
                } else {
                    // Check by UHID in IPD
                    admission = await db.get(`
                        SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                               p.city, p.state, p.guardian_name, p.guardian_relation,
                               d.name as department_name, doc.name as doctor_name
                        FROM ipd_admissions a
                        JOIN patients p ON a.uhid = p.uhid
                        LEFT JOIN departments d ON a.department_id = d.id
                        LEFT JOIN doctors doc ON a.doctor_id = doc.id
                        WHERE UPPER(TRIM(a.uhid)) = UPPER(TRIM(?)) ${locAnd('a')}
                        ORDER BY a.admission_date DESC
                        LIMIT 1
                    `, [cleanQuery, ...locP()]);

                    if (admission) {
                        encounterType = 'IPD';
                        uhid = admission.uhid;
                    } else {
                        // Check by UHID in OPD
                        opdVisit = await db.get(`
                            SELECT v.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                                   p.city, p.state, p.guardian_name, p.guardian_relation,
                                   d.name as department_name, doc.name as doctor_name
                            FROM opd_visits v
                            JOIN patients p ON v.uhid = p.uhid
                            LEFT JOIN departments d ON v.department_id = d.id
                            LEFT JOIN doctors doc ON v.doctor_id = doc.id
                            WHERE UPPER(TRIM(v.uhid)) = UPPER(TRIM(?)) ${locAnd('v')}
                            ORDER BY v.visit_date DESC, v.visit_time DESC
                            LIMIT 1
                        `, [cleanQuery, ...locP()]);

                        if (opdVisit) {
                            encounterType = 'OPD';
                            uhid = opdVisit.uhid;
                        }
                    }
                }
            }
        }
    }

    // If still not found, return 404
    if (!encounterType || !uhid) {
        return { error: 'No patient or admission found for the entered identifier in your active location.', status: 404 };
    }

    // ---------------------------------------------------------------------
    // 2. Fetch Common Encounters & Patient Records
    // ---------------------------------------------------------------------
    const patient = await db.get(`SELECT * FROM patients WHERE uhid = ? ${locAnd()}`, [uhid, ...locP()]);

    const allAdmissions = await db.all(`
        SELECT a.ipd_number, a.uhid, a.admission_date, a.discharge_date, a.status, a.ward, a.bed_number,
               d.name as department_name, doc.name as doctor_name
        FROM ipd_admissions a
        LEFT JOIN departments d ON a.department_id = d.id
        LEFT JOIN doctors doc ON a.doctor_id = doc.id
        WHERE a.uhid = ? ${locAnd('a')}
        ORDER BY a.admission_date DESC
    `, [uhid, ...locP()]);

    const allOpdVisits = await db.all(`
        SELECT v.*, d.name as department_name, doc.name as doctor_name
        FROM opd_visits v
        LEFT JOIN departments d ON v.department_id = d.id
        LEFT JOIN doctors doc ON v.doctor_id = doc.id
        WHERE v.uhid = ? ${locAnd('v')}
        ORDER BY v.visit_date DESC, v.visit_time DESC
    `, [uhid, ...locP()]);

    // ---------------------------------------------------------------------
    // 3A. IPD ENCOUNTER COMPILATION
    // ---------------------------------------------------------------------
    if (encounterType === 'IPD') {
        const ipdNo = admission.ipd_number;

        // Discharge record if applicable
        const discharge = await db.get(`SELECT * FROM ipd_discharges WHERE ipd_number = ? ORDER BY id DESC LIMIT 1`, [ipdNo]);

        // Bed / ward transfers
        const transfers = await db.all(`
            SELECT t.*, d_old.name as old_dept_name, d_new.name as new_dept_name
            FROM ipd_transfer_history t
            LEFT JOIN departments d_old ON t.old_department_id = d_old.id
            LEFT JOIN departments d_new ON t.new_department_id = d_new.id
            WHERE t.ipd_number = ?
            ORDER BY t.transfer_date DESC, t.id DESC
        `, [ipdNo]);

        // Nursing Assessments
        let asmsQuery = `SELECT * FROM nursing_assessments WHERE ipd_number = ?`;
        const asmsParams = [ipdNo];
        if (fromDate) { asmsQuery += ` AND assessment_date >= ?`; asmsParams.push(fromDate); }
        if (toDate) { asmsQuery += ` AND assessment_date <= ?`; asmsParams.push(toDate); }
        asmsQuery += ` ORDER BY assessment_date DESC, id DESC`;
        const nursingAssessments = await db.all(asmsQuery, asmsParams);

        // Vital Signs
        let vitalsQuery = `SELECT * FROM nursing_vital_signs WHERE ipd_number = ?`;
        const vitalsParams = [ipdNo];
        if (fromDate) { vitalsQuery += ` AND reading_date >= ?`; vitalsParams.push(fromDate); }
        if (toDate) { vitalsQuery += ` AND reading_date <= ?`; vitalsParams.push(toDate); }
        vitalsQuery += ` ORDER BY reading_date DESC, reading_time DESC, id DESC`;
        const vitalSigns = await db.all(vitalsQuery, vitalsParams);
        const latestVitals = vitalSigns.length > 0 ? vitalSigns[0] : null;

        // Care Plans
        let cpQuery = `SELECT * FROM nursing_care_plans WHERE ipd_number = ?`;
        const cpParams = [ipdNo];
        if (fromDate) { cpQuery += ` AND start_date >= ?`; cpParams.push(fromDate); }
        if (toDate) { cpQuery += ` AND start_date <= ?`; cpParams.push(toDate); }
        cpQuery += ` ORDER BY id DESC`;
        const carePlans = await db.all(cpQuery, cpParams);

        // Nursing Tasks
        let tskQuery = `SELECT * FROM nursing_tasks WHERE ipd_number = ?`;
        const tskParams = [ipdNo];
        if (fromDate) { tskQuery += ` AND due_date >= ?`; tskParams.push(fromDate); }
        if (toDate) { tskQuery += ` AND due_date <= ?`; tskParams.push(toDate); }
        tskQuery += ` ORDER BY due_date DESC, id DESC`;
        const nursingTasks = await db.all(tskQuery, tskParams);

        // Ward Shift Handovers
        let handoverQuery = `SELECT * FROM nursing_shift_handovers WHERE ward = ? ${locAnd()}`;
        const handoverParams = [admission.ward || 'General Ward', ...locP()];
        if (fromDate) { handoverQuery += ` AND handover_date >= ?`; handoverParams.push(fromDate); }
        if (toDate) { handoverQuery += ` AND handover_date <= ?`; handoverParams.push(toDate); }
        handoverQuery += ` ORDER BY handover_date DESC, id DESC LIMIT 20`;
        const wardShiftHandovers = admission.ward ? await db.all(handoverQuery, handoverParams) : [];

        // Doctor Progress Notes (IPD daily rounds)
        let roundsQuery = `SELECT * FROM doctor_progress_notes WHERE ipd_number = ? ${locAnd()}`;
        const roundsParams = [ipdNo, ...locP()];
        if (fromDate) { roundsQuery += ` AND round_date >= ?`; roundsParams.push(fromDate); }
        if (toDate) { roundsQuery += ` AND round_date <= ?`; roundsParams.push(toDate); }
        roundsQuery += ` ORDER BY round_date DESC, round_time DESC, id DESC`;
        const doctorRounds = await db.all(roundsQuery, roundsParams);

        // Doctor Consultations
        let consultQuery = `SELECT * FROM doctor_consultations WHERE (ipd_number = ? OR (uhid = ? AND consultation_date >= ?)) ${locAnd()}`;
        const consultParams = [ipdNo, uhid, (admission.admission_date || '').split(' ')[0] || '2000-01-01', ...locP()];
        if (fromDate) { consultQuery += ` AND consultation_date >= ?`; consultParams.push(fromDate); }
        if (toDate) { consultQuery += ` AND consultation_date <= ?`; consultParams.push(toDate); }
        consultQuery += ` ORDER BY consultation_date DESC, id DESC`;
        const doctorConsultations = await db.all(consultQuery, consultParams);

        // Doctor Follow-ups
        let followUpQuery = `SELECT * FROM doctor_follow_ups WHERE (ipd_number = ? OR (uhid = ? AND follow_up_date >= ?)) ${locAnd()}`;
        const followUpParams = [ipdNo, uhid, (admission.admission_date || '').split(' ')[0] || '2000-01-01', ...locP()];
        if (fromDate) { followUpQuery += ` AND follow_up_date >= ?`; followUpParams.push(fromDate); }
        if (toDate) { followUpQuery += ` AND follow_up_date <= ?`; followUpParams.push(toDate); }
        followUpQuery += ` ORDER BY follow_up_date DESC, id DESC`;
        const doctorFollowUps = await db.all(followUpQuery, followUpParams);

        // Doctor Prescriptions with items
        let rxQuery = `SELECT * FROM doctor_prescriptions WHERE ipd_number = ?`;
        const rxParams = [ipdNo];
        if (fromDate) { rxQuery += ` AND prescription_date >= ?`; rxParams.push(fromDate); }
        if (toDate) { rxQuery += ` AND prescription_date <= ?`; rxParams.push(toDate); }
        rxQuery += ` ORDER BY prescription_date DESC, id DESC`;
        const prescriptions = await db.all(rxQuery, rxParams);
        for (const rx of prescriptions) {
            rx.items = await db.all(`SELECT * FROM doctor_prescription_items WHERE prescription_id = ?`, [rx.id]);
        }

        // Nursing Medicine Requests with items
        let medReqQuery = `SELECT * FROM nursing_medicine_requests WHERE ipd_number = ?`;
        const medReqParams = [ipdNo];
        if (fromDate) { medReqQuery += ` AND request_date >= ?`; medReqParams.push(fromDate); }
        if (toDate) { medReqQuery += ` AND request_date <= ?`; medReqParams.push(toDate); }
        medReqQuery += ` ORDER BY request_date DESC, request_time DESC, id DESC`;
        const medicineRequests = await db.all(medReqQuery, medReqParams);
        for (const req of medicineRequests) {
            req.items = await db.all(`SELECT * FROM nursing_medicine_request_items WHERE request_id = ?`, [req.id]);
        }

        // Pharmacy Sales (Dispensing) with items
        let salesQuery = `SELECT * FROM pharmacy_sales WHERE ipd_number = ?`;
        const salesParams = [ipdNo];
        if (fromDate) { salesQuery += ` AND sale_date >= ?`; salesParams.push(fromDate); }
        if (toDate) { salesQuery += ` AND sale_date <= ?`; salesParams.push(toDate); }
        salesQuery += ` ORDER BY sale_date DESC, id DESC`;
        const pharmacySales = await db.all(salesQuery, salesParams);
        for (const sale of pharmacySales) {
            sale.items = await db.all(`SELECT * FROM pharmacy_sale_items WHERE sale_id = ?`, [sale.id]);
        }

        // IPD Services (Investigations / Procedures / Charges)
        let servQuery = `SELECT * FROM ipd_patient_services WHERE ipd_number = ?`;
        const servParams = [ipdNo];
        if (fromDate) { servQuery += ` AND service_date >= ?`; servParams.push(fromDate); }
        if (toDate) { servQuery += ` AND service_date <= ?`; servParams.push(toDate); }
        servQuery += ` ORDER BY service_date DESC, id DESC`;
        const services = await db.all(servQuery, servParams);

        // Classify investigations (Lab vs Radiology)
        const investigations = [];
        const labReports = [];
        const radiologyReports = [];

        services.forEach(s => {
            if (s.service_type === 'Investigation' || s.service_type === 'Lab' || s.service_type === 'Radiology') {
                const nameUpper = (s.service_name || '').toUpperCase();
                const isRad = radKeywords.some(kw => nameUpper.includes(kw));
                const item = {
                    id: s.id,
                    order_number: `INV-${s.id}`,
                    investigation_name: s.service_name,
                    category: isRad ? 'Radiology' : 'Laboratory',
                    service_date: s.service_date,
                    amount: s.amount,
                    status: s.status || 'Completed',
                    created_at: s.created_at
                };
                investigations.push(item);
                if (isRad) radiologyReports.push(item);
                else labReports.push(item);
            }
        });

        // OT Operations / Procedures
        const otProcedures = await db.all(`
            SELECT ot.*, op.operation_name, op.category as op_category,
                   doc.name as surgeon_name, rm.room_name
            FROM ot_registrations ot
            LEFT JOIN ot_operations op ON ot.operation_id = op.id
            LEFT JOIN ot_surgeons s ON ot.surgeon_id = s.id
            LEFT JOIN doctors doc ON s.doctor_id = doc.id
            LEFT JOIN ot_rooms rm ON ot.room_id = rm.id
            WHERE (ot.ipd_number = ? OR ot.uhid = ?) ${locAnd('ot')}
            ORDER BY ot.ot_date DESC, ot.ot_no DESC
        `, [ipdNo, uhid, ...locP()]);

        // Billing Summary
        let totalServicesBilled = 0;
        let totalServicesPaid = 0;
        services.forEach(s => {
            totalServicesBilled += Number(s.amount) || 0;
            totalServicesPaid += Number(s.paid_amount) || 0;
        });

        let totalPharmacyBilled = 0;
        let totalPharmacyPaid = 0;
        pharmacySales.forEach(s => {
            totalPharmacyBilled += Number(s.net_amount) || 0;
            totalPharmacyPaid += Number(s.paid_amount) || 0;
        });

        const totalBilled = totalServicesBilled + totalPharmacyBilled;
        const totalPaid = totalServicesPaid + totalPharmacyPaid;
        const outstandingBalance = Math.max(0, totalBilled - totalPaid);

        // Build Chronological Clinical Timeline
        const timeline = [];

        vitalSigns.forEach(v => {
            const dt = `${v.reading_date} ${v.reading_time || '00:00:00'}`;
            timeline.push({
                id: `vit-${v.id}`,
                timestamp: dt,
                date_display: `${v.reading_date} ${v.reading_time || ''}`.trim(),
                type: 'VITAL_SIGNS',
                category: 'Vital Signs',
                icon: 'fa-heartbeat',
                icon_color: v.is_abnormal ? '#dc2626' : '#16a34a',
                title: `Vital Signs Recorded`,
                author: v.recorded_by || 'Staff Nurse',
                department: admission.ward || 'Inpatient Ward',
                summary: `BP: ${v.blood_pressure_systolic ?? '--'}/${v.blood_pressure_diastolic ?? '--'} mmHg | Pulse: ${v.pulse_rate ? v.pulse_rate + ' bpm' : '--'} | Temp: ${v.temperature ? v.temperature + ' °F' : '--'} | SpO2: ${v.spo2 ? v.spo2 + '%' : '--'}`,
                status: v.is_abnormal ? 'Critical Alert' : 'Normal',
                status_class: v.is_abnormal ? 'badge-danger' : 'badge-success',
                details: v
            });
        });

        nursingAssessments.forEach(a => {
            const dt = `${a.assessment_date} ${a.assessment_time || '00:00:00'}`;
            timeline.push({
                id: `asm-${a.id}`,
                timestamp: dt,
                date_display: `${a.assessment_date} ${a.assessment_time || ''}`.trim(),
                type: 'NURSING_ASSESSMENT',
                category: 'Nursing',
                icon: 'fa-clipboard-check',
                icon_color: '#0284c7',
                title: `Nursing Assessment (${a.assessment_type || 'General'})`,
                author: a.nurse_name || 'Staff Nurse',
                department: admission.ward || 'Inpatient Ward',
                summary: `Complaints: ${a.chief_complaint || 'None'} | Pain: ${a.pain_score ?? 0}/10 | Fall Risk: ${a.fall_risk_level || 'Low'}`,
                status: a.status || 'Submitted',
                status_class: a.status === 'Submitted' ? 'badge-success' : 'badge-warning',
                details: a
            });
        });

        doctorRounds.forEach(r => {
            const dt = `${r.round_date} ${r.round_time || '00:00:00'}`;
            timeline.push({
                id: `rnd-${r.id}`,
                timestamp: dt,
                date_display: `${r.round_date} ${r.round_time || ''}`.trim(),
                type: 'DOCTOR_ROUND',
                category: 'Doctor',
                icon: 'fa-user-md',
                icon_color: '#7c3aed',
                title: `Doctor Daily Progress Note (${r.round_no || 'Round'})`,
                author: r.doctor_name || 'Attending Consultant',
                department: admission.department_name || 'Clinical Dept',
                summary: `Status: ${r.clinical_status || 'Stable'} | Plan: ${r.treatment_plan || 'Continue treatment'} | Nurse Instructions: ${r.instructions_for_nurse || 'Monitor patient'}`,
                status: r.clinical_status || 'Active',
                status_class: 'badge-info',
                details: r
            });
        });

        doctorConsultations.forEach(c => {
            const dt = `${c.consultation_date} ${c.consultation_time || '00:00:00'}`;
            timeline.push({
                id: `cns-${c.id}`,
                timestamp: dt,
                date_display: `${c.consultation_date} ${c.consultation_time || ''}`.trim(),
                type: 'DOCTOR_CONSULTATION',
                category: 'Doctor',
                icon: 'fa-stethoscope',
                icon_color: '#0369a1',
                title: `Clinical Consultation (${c.consultation_no})`,
                author: c.doctor_name || 'Consultant Doctor',
                department: c.department_name || admission.department_name || 'OPD/IPD',
                summary: `Diagnosis: ${c.diagnosis_description || c.chief_complaint || 'General Checkup'} | Plan: ${c.treatment_plan || '--'}`,
                status: 'Completed',
                status_class: 'badge-success',
                details: c
            });
        });

        prescriptions.forEach(p => {
            const dt = `${p.prescription_date} 00:00:00`;
            const medNames = (p.items || []).map(i => i.medicine_name).join(', ') || 'Medications';
            timeline.push({
                id: `rx-${p.id}`,
                timestamp: dt,
                date_display: p.prescription_date,
                type: 'PRESCRIPTION',
                category: 'Medication',
                icon: 'fa-prescription',
                icon_color: '#0891b2',
                title: `Doctor Prescription (${p.prescription_number})`,
                author: p.doctor_name || 'Prescribing Doctor',
                department: p.department_name || admission.department_name || 'Inpatient',
                summary: `Medicines (${(p.items || []).length}): ${medNames} | Advice: ${p.advice_instructions || 'Take as advised'}`,
                status: p.status || 'Active',
                status_class: p.status === 'Active' ? 'badge-success' : 'badge-secondary',
                details: p
            });
        });

        medicineRequests.forEach(m => {
            const dt = `${m.request_date} ${m.request_time || '00:00:00'}`;
            const itemsSummary = (m.items || []).map(i => `${i.medicine_name} (${i.requested_quantity} ${i.unit || 'units'})`).join(', ');
            timeline.push({
                id: `medreq-${m.id}`,
                timestamp: dt,
                date_display: `${m.request_date} ${m.request_time || ''}`.trim(),
                type: 'MEDICINE_REQUEST',
                category: 'Medication',
                icon: 'fa-pills',
                icon_color: '#d97706',
                title: `Nursing Medicine Request (${m.request_number})`,
                author: m.requested_by || 'Staff Nurse',
                department: m.ward || admission.ward || 'Inpatient Ward',
                summary: `Items: ${itemsSummary} | Priority: ${m.priority} | Reason: ${m.reason_notes || 'Ward Supply'}`,
                status: m.status || 'Submitted',
                status_class: m.status === 'Approved' ? 'badge-success' : (m.status === 'Submitted' ? 'badge-warning' : 'badge-secondary'),
                details: m
            });
        });

        pharmacySales.forEach(s => {
            const dt = s.sale_date || s.created_at || '2000-01-01 00:00:00';
            const itemsSummary = (s.items || []).map(i => `${i.medicine_name} (Qty: ${i.quantity})`).join(', ');
            timeline.push({
                id: `phm-${s.id}`,
                timestamp: dt,
                date_display: dt.replace('T', ' ').substring(0, 19),
                type: 'PHARMACY_DISPENSED',
                category: 'Medication',
                icon: 'fa-cash-register',
                icon_color: '#16a34a',
                title: `Pharmacy Dispensed (${s.invoice_number})`,
                author: s.billed_by || 'Pharmacist',
                department: 'Pharmacy Department',
                summary: `Dispensed: ${itemsSummary || 'Medicines'} | Net: ₹${s.net_amount} | Status: ${s.status}`,
                status: s.status || 'Completed',
                status_class: 'badge-success',
                details: s
            });
        });

        investigations.forEach(inv => {
            const dt = `${inv.service_date} 00:00:00`;
            timeline.push({
                id: `inv-${inv.id}`,
                timestamp: dt,
                date_display: inv.service_date,
                type: inv.category === 'Radiology' ? 'RADIOLOGY_REPORT' : 'LABORATORY_REPORT',
                category: 'Investigation',
                icon: inv.category === 'Radiology' ? 'fa-x-ray' : 'fa-flask',
                icon_color: inv.category === 'Radiology' ? '#4f46e5' : '#059669',
                title: `${inv.category} Investigation (${inv.investigation_name})`,
                author: 'Diagnostic Services',
                department: inv.category,
                summary: `Test: ${inv.investigation_name} | Order No: ${inv.order_number} | Billed: ₹${inv.amount}`,
                status: inv.status || 'Completed',
                status_class: 'badge-info',
                details: inv
            });
        });

        otProcedures.forEach(ot => {
            const dt = `${ot.ot_date} ${ot.ot_time || '00:00:00'}`;
            timeline.push({
                id: `ot-${ot.ot_no}`,
                timestamp: dt,
                date_display: `${ot.ot_date} ${ot.ot_time || ''}`.trim(),
                type: 'PROCEDURE_OT',
                category: 'Procedure',
                icon: 'fa-hospital-user',
                icon_color: '#ea580c',
                title: `OT Procedure: ${ot.operation_name || 'Surgical Procedure'} (${ot.ot_no})`,
                author: ot.surgeon_name ? `Dr. ${ot.surgeon_name}` : 'Surgeon',
                department: 'Operation Theatre',
                summary: `Room: ${ot.room_name || 'OT Room'} | Diagnosis: ${ot.diagnosis || '--'} | Type: ${ot.operation_type || 'Elective'}`,
                status: ot.status || 'Scheduled',
                status_class: 'badge-warning',
                details: ot
            });
        });

        allOpdVisits.forEach(v => {
            const dt = `${v.visit_date} ${v.visit_time || '00:00:00'}`;
            timeline.push({
                id: `opd-${v.opd_number}`,
                timestamp: dt,
                date_display: `${v.visit_date} ${v.visit_time || ''}`.trim(),
                type: 'OPD_VISIT',
                category: 'OPD',
                icon: 'fa-user-injured',
                icon_color: '#0284c7',
                title: `OPD Visit (${v.opd_number})`,
                author: v.doctor_name || 'OPD Consultant',
                department: v.department_name || 'Outpatient Department',
                summary: `Dept: ${v.department_name || '--'} | Unit: ${v.unit || '--'} | Diagnosis: ${v.diagnosis || 'General Checkup'} | Fee: ₹${v.registration_fee || 0}`,
                status: 'Completed',
                status_class: 'badge-info',
                details: v
            });
        });

        carePlans.forEach(cp => {
            const dt = `${cp.start_date || '2000-01-01'} 00:00:00`;
            timeline.push({
                id: `cp-${cp.id}`,
                timestamp: dt,
                date_display: cp.start_date || 'Date not recorded',
                type: 'CARE_PLAN',
                category: 'Nursing',
                icon: 'fa-notes-medical',
                icon_color: '#0284c7',
                title: `Nursing Care Plan (${cp.care_plan_no || 'Plan'})`,
                author: cp.created_by || 'Staff Nurse',
                department: admission.ward || 'Inpatient Ward',
                summary: `Problem: ${cp.identified_need || '--'} | Goal: ${cp.goal || '--'} | Interventions: ${cp.planned_intervention || '--'}`,
                status: cp.status || 'Active',
                status_class: cp.status === 'Active' ? 'badge-success' : 'badge-secondary',
                details: cp
            });
        });

        nursingTasks.forEach(t => {
            const dt = `${t.due_date || '2000-01-01'} ${t.due_time || '00:00:00'}`;
            timeline.push({
                id: `tsk-${t.id}`,
                timestamp: dt,
                date_display: `${t.due_date || ''} ${t.due_time || ''}`.trim(),
                type: 'NURSING_TASK',
                category: 'Nursing',
                icon: 'fa-tasks',
                icon_color: '#059669',
                title: `Nursing Task: ${t.task_type || 'Task'} (${t.task_no || 'Task'})`,
                author: t.assigned_nurse || 'Staff Nurse',
                department: t.ward || admission.ward || 'Inpatient Ward',
                summary: `${t.task_description || '--'} | Priority: ${t.priority || 'Normal'} | Status: ${t.status || 'Pending'}`,
                status: t.status || 'Pending',
                status_class: t.status === 'Completed' ? 'badge-success' : 'badge-warning',
                details: t
            });
        });

        doctorFollowUps.forEach(f => {
            const dt = `${f.follow_up_date || '2000-01-01'} 00:00:00`;
            timeline.push({
                id: `fu-${f.id}`,
                timestamp: dt,
                date_display: f.follow_up_date || 'Date not recorded',
                type: 'DOCTOR_FOLLOWUP',
                category: 'Doctor',
                icon: 'fa-calendar-check',
                icon_color: '#8b5cf6',
                title: `Doctor Follow-up Scheduled`,
                author: f.doctor_name ? `Dr. ${f.doctor_name}` : 'Consultant Doctor',
                department: admission.department_name || 'Clinical Dept',
                summary: `Instructions: ${f.instructions || 'Review in OPD/Ward'} | Status: ${f.status || 'Active'}`,
                status: f.status || 'Active',
                status_class: 'badge-info',
                details: f
            });
        });

        transfers.forEach(t => {
            const dt = `${t.transfer_date} ${t.transfer_time || '00:00:00'}`;
            timeline.push({
                id: `trf-${t.id}`,
                timestamp: dt,
                date_display: `${t.transfer_date} ${t.transfer_time || ''}`.trim(),
                type: 'BED_TRANSFER',
                category: 'Administrative',
                icon: 'fa-exchange-alt',
                icon_color: '#64748b',
                title: `Patient Bed & Ward Transfer`,
                author: 'Admissions Office',
                department: t.new_ward || 'Ward',
                summary: `Moved from ${t.old_ward || 'Ward'} (${t.old_bed_number || 'Bed'}) to ${t.new_ward} (${t.new_bed_number}) | ${t.comment || ''}`,
                status: 'Transferred',
                status_class: 'badge-secondary',
                details: t
            });
        });

        if (discharge) {
            const dt = `${discharge.discharge_date} ${discharge.discharge_time || '00:00:00'}`;
            timeline.push({
                id: `dis-${discharge.id}`,
                timestamp: dt,
                date_display: `${discharge.discharge_date} ${discharge.discharge_time || ''}`.trim(),
                type: 'DISCHARGE',
                category: 'Administrative',
                icon: 'fa-door-open',
                icon_color: '#d97706',
                title: `Patient Discharged (${discharge.discharge_status || 'Routine Discharge'})`,
                author: 'Attending Physician',
                department: admission.ward || 'Hospital Ward',
                summary: `Final Diagnosis: ${discharge.final_diagnosis || 'Recovered'} | ICD Code: ${discharge.icd_code || '--'} | Remarks: ${discharge.remark || 'Discharged home'}`,
                status: discharge.discharge_status || 'Discharged',
                status_class: 'badge-warning',
                details: discharge
            });
        }

        timeline.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

        // Compile Nursing Notes
        const nursingNotes = [];
        nursingAssessments.forEach(a => {
            if (a.nursing_care_notes) {
                nursingNotes.push({
                    id: `note-asm-care-${a.id}`,
                    date_time: `${a.assessment_date} ${a.assessment_time || ''}`.trim(),
                    note_type: 'Nursing Care Note',
                    note_content: a.nursing_care_notes,
                    nurse_name: a.nurse_name || 'Staff Nurse',
                    ward: admission.ward || '--',
                    bed_number: admission.bed_number || '--',
                    related_record: `Assessment #${a.assessment_no || a.id}`
                });
            }
            if (a.chief_complaint) {
                nursingNotes.push({
                    id: `note-asm-cc-${a.id}`,
                    date_time: `${a.assessment_date} ${a.assessment_time || ''}`.trim(),
                    note_type: 'Patient Observations & Complaints',
                    note_content: a.chief_complaint,
                    nurse_name: a.nurse_name || 'Staff Nurse',
                    ward: admission.ward || '--',
                    bed_number: admission.bed_number || '--',
                    related_record: `Assessment #${a.assessment_no || a.id}`
                });
            }
        });

        vitalSigns.forEach(v => {
            if (v.clinical_notes) {
                nursingNotes.push({
                    id: `note-vit-${v.id}`,
                    date_time: `${v.reading_date} ${v.reading_time || ''}`.trim(),
                    note_type: 'Vitals Clinical Observation Note',
                    note_content: v.clinical_notes,
                    nurse_name: v.recorded_by || 'Staff Nurse',
                    ward: admission.ward || '--',
                    bed_number: admission.bed_number || '--',
                    related_record: `Vitals (${v.blood_pressure_systolic}/${v.blood_pressure_diastolic})`
                });
            }
        });

        wardShiftHandovers.forEach(h => {
            if (h.general_observations || h.pending_tasks_summary) {
                nursingNotes.push({
                    id: `note-ho-${h.id}`,
                    date_time: `${h.handover_date} 00:00:00`,
                    note_type: 'Shift Handover Observation (Ward-level)',
                    note_content: `[${h.outgoing_shift} -> ${h.incoming_shift}] ${h.general_observations || ''} ${h.pending_tasks_summary ? '| Pending Tasks: ' + h.pending_tasks_summary : ''}`.trim(),
                    nurse_name: h.handed_over_by || 'Shift Nurse',
                    ward: h.ward,
                    bed_number: 'Ward Level',
                    related_record: `Handover #${h.handover_number || h.id}`
                });
            }
        });

        nursingNotes.sort((a, b) => (b.date_time || '').localeCompare(a.date_time || ''));

        const summaryCards = {
            admissionStatus: admission.status || 'Admitted',
            admissionDate: admission.admission_date,
            dischargeDate: admission.discharge_date || (discharge ? discharge.discharge_date : null),
            latestVitals: latestVitals ? {
                bp: `${latestVitals.blood_pressure_systolic ?? '--'}/${latestVitals.blood_pressure_diastolic ?? '--'} mmHg`,
                pulse: latestVitals.pulse_rate ? `${latestVitals.pulse_rate} bpm` : '--',
                temp: latestVitals.temperature ? `${latestVitals.temperature} °F` : '--',
                spo2: latestVitals.spo2 ? `${latestVitals.spo2}%` : '--',
                is_abnormal: latestVitals.is_abnormal,
                flags: latestVitals.abnormal_flags,
                date: latestVitals.reading_date,
                time: latestVitals.reading_time
            } : null,
            activePrescriptionsCount: prescriptions.filter(p => p.status === 'Active' || p.status === 'Submitted').length || prescriptions.length,
            pendingMedRequestsCount: medicineRequests.filter(m => m.status === 'Submitted' || m.status === 'Pending').length,
            assessmentsCount: nursingAssessments.length,
            nursingNotesCount: nursingNotes.length,
            doctorNotesCount: doctorRounds.length + doctorConsultations.length + doctorFollowUps.length,
            investigationsCount: investigations.length,
            labReportsCount: labReports.length,
            pendingLabReportsCount: labReports.filter(l => l.status === 'Ordered' || l.status === 'Processing' || l.status === 'Pending').length,
            completedLabReportsCount: labReports.filter(l => l.status === 'Completed' || l.status === 'Verified' || !l.status).length,
            radiologyReportsCount: radiologyReports.length,
            opdVisitsCount: allOpdVisits.length,
            totalDoctorNotes: doctorRounds.length + doctorConsultations.length + doctorFollowUps.length,
            totalNursingNotes: nursingNotes.length,
            billingBalance: outstandingBalance,
            totalBilled,
            totalPaid
        };

        return {
            success: true,
            encounterType: 'IPD',
            patient: {
                uhid: patient?.uhid || admission.uhid,
                patient_name: patient?.patient_name || admission.patient_name,
                gender: patient?.gender || admission.gender,
                age: patient?.age || admission.age,
                age_unit: patient?.age_unit || admission.age_unit || 'Yrs',
                phone: patient?.phone || admission.phone || 'Not recorded',
                address: patient?.address || admission.address || 'Not recorded',
                city: patient?.city || admission.city || '--',
                state: patient?.state || admission.state || '--',
                guardian_name: patient?.guardian_name || admission.guardian_name,
                guardian_relation: patient?.guardian_relation || admission.guardian_relation,
                known_allergies: nursingAssessments.find(a => a.allergies)?.allergies || 'None recorded',
                blood_group: 'Not recorded'
            },
            admission: {
                ipd_number: admission.ipd_number,
                uhid: admission.uhid,
                admission_date: admission.admission_date,
                discharge_date: admission.discharge_date,
                status: admission.status,
                ward: admission.ward,
                bed_number: admission.bed_number,
                unit: admission.unit,
                provisional_diagnosis: admission.provisional_diagnosis,
                department_name: admission.department_name,
                doctor_name: admission.doctor_name
            },
            opdVisit: allOpdVisits[0] || null,
            allAdmissions,
            allOpdVisits,
            discharge,
            transfers,
            summaryCards,
            timeline,
            opdVisits: allOpdVisits,
            nursingNotes,
            nursingAssessments,
            vitalSigns,
            latestVitals,
            carePlans,
            nursingTasks,
            wardShiftHandovers,
            doctorNotes: {
                rounds: doctorRounds,
                consultations: doctorConsultations,
                followUps: doctorFollowUps
            },
            prescriptions,
            medicineRequests,
            pharmacySales,
            investigations,
            labReports,
            radiologyReports,
            otProcedures,
            billingSummary: {
                total_billed: totalBilled,
                total_paid: totalPaid,
                outstanding_balance: outstandingBalance,
                services,
                pharmacy_sales: pharmacySales
            }
        };

    // ---------------------------------------------------------------------
    // 3B. OPD ENCOUNTER COMPILATION
    // ---------------------------------------------------------------------
    } else {
        const opdNo = opdVisit.opd_number;
        const visitDateStr = (opdVisit.visit_date || '').split(' ')[0];

        // 1. Doctor Consultations for this OPD visit
        const doctorConsultations = await db.all(`
            SELECT * FROM doctor_consultations
            WHERE (opd_number = ? OR (uhid = ? AND consultation_date = ?)) ${locAnd()}
            ORDER BY consultation_date DESC, id DESC
        `, [opdNo, uhid, visitDateStr, ...locP()]);

        // 2. Doctor Prescriptions for this OPD visit
        const prescriptions = await db.all(`
            SELECT * FROM doctor_prescriptions
            WHERE (opd_number = ? OR (uhid = ? AND prescription_date = ?)) ${locAnd()}
            ORDER BY prescription_date DESC, id DESC
        `, [opdNo, uhid, visitDateStr, ...locP()]);

        for (const rx of prescriptions) {
            rx.items = await db.all(`SELECT * FROM doctor_prescription_items WHERE prescription_id = ?`, [rx.id]);
        }

        // 3. OPD Services (Investigations, Labs, Radiology)
        const opdServices = await db.all(`
            SELECT * FROM opd_patient_services
            WHERE (opd_number = ? OR (uhid = ? AND service_date = ?)) ${locAnd()}
            ORDER BY service_date DESC, id DESC
        `, [opdNo, uhid, visitDateStr, ...locP()]);

        const investigations = [];
        const labReports = [];
        const radiologyReports = [];

        opdServices.forEach(s => {
            const nameUpper = (s.service_name || '').toUpperCase();
            const isRad = radKeywords.some(kw => nameUpper.includes(kw));
            const item = {
                id: s.id,
                order_number: `OPD-INV-${s.id}`,
                investigation_name: s.service_name,
                category: isRad ? 'Radiology' : 'Laboratory',
                service_date: s.service_date,
                amount: s.amount,
                paid_amount: s.paid_amount,
                status: s.status || 'Completed',
                created_at: s.created_at
            };
            investigations.push(item);
            if (isRad) radiologyReports.push(item);
            else labReports.push(item);
        });

        // 4. Doctor Follow-ups for this patient
        const doctorFollowUps = await db.all(`
            SELECT * FROM doctor_follow_ups
            WHERE uhid = ? AND (follow_up_date >= ? OR created_at >= ?) ${locAnd()}
            ORDER BY follow_up_date DESC, id DESC
        `, [uhid, visitDateStr, visitDateStr, ...locP()]);

        // 5. Vital Signs for patient if any
        const vitalSigns = await db.all(`
            SELECT * FROM nursing_vital_signs
            WHERE uhid = ? ${locAnd()}
            ORDER BY reading_date DESC, reading_time DESC, id DESC
        `, [uhid, ...locP()]);
        const latestVitals = vitalSigns.length > 0 ? vitalSigns[0] : null;

        // 6. OT procedures for this patient if any
        const otProcedures = await db.all(`
            SELECT ot.*, op.operation_name, op.category as op_category,
                   doc.name as surgeon_name, rm.room_name
            FROM ot_registrations ot
            LEFT JOIN ot_operations op ON ot.operation_id = op.id
            LEFT JOIN ot_surgeons s ON ot.surgeon_id = s.id
            LEFT JOIN doctors doc ON s.doctor_id = doc.id
            LEFT JOIN ot_rooms rm ON ot.room_id = rm.id
            WHERE ot.uhid = ? ${locAnd('ot')}
            ORDER BY ot.ot_date DESC, ot.ot_no DESC
        `, [uhid, ...locP()]);

        // Financial & Billing for OPD
        let totalServicesBilled = Number(opdVisit.registration_fee) || 0;
        let totalServicesPaid = Number(opdVisit.registration_fee) || 0;
        opdServices.forEach(s => {
            totalServicesBilled += Number(s.amount) || 0;
            totalServicesPaid += Number(s.paid_amount) || 0;
        });

        // Build Chronological Clinical Timeline for this OPD visit
        const timeline = [];

        // Registration Event
        timeline.push({
            id: `opd-reg-${opdVisit.opd_number}`,
            timestamp: `${opdVisit.visit_date} ${opdVisit.visit_time || '00:00:00'}`,
            date_display: `${opdVisit.visit_date} ${opdVisit.visit_time || ''}`.trim(),
            type: 'OPD_VISIT',
            category: 'OPD Registration',
            icon: 'fa-user-check',
            icon_color: '#0284c7',
            title: `OPD Registration (${opdVisit.opd_number})`,
            author: opdVisit.doctor_name || 'OPD Registration Desk',
            department: opdVisit.department_name || 'Outpatient Department',
            summary: `Dept: ${opdVisit.department_name || '--'} | Unit: ${opdVisit.unit || '--'} | Consultant: Dr. ${opdVisit.doctor_name || '--'} | Fee: ₹${opdVisit.registration_fee || 0} (${opdVisit.payment_mode || 'Cash'})`,
            status: 'Registered',
            status_class: 'badge-success',
            details: opdVisit
        });

        // Doctor Consultations
        doctorConsultations.forEach(c => {
            const dt = `${c.consultation_date} ${c.consultation_time || '00:00:00'}`;
            timeline.push({
                id: `cns-${c.id}`,
                timestamp: dt,
                date_display: `${c.consultation_date} ${c.consultation_time || ''}`.trim(),
                type: 'DOCTOR_CONSULTATION',
                category: 'Doctor',
                icon: 'fa-stethoscope',
                icon_color: '#0369a1',
                title: `Clinical Consultation (${c.consultation_no || 'OPD Consultation'})`,
                author: c.doctor_name ? `Dr. ${c.doctor_name}` : 'Consultant Doctor',
                department: c.department_name || opdVisit.department_name || 'OPD',
                summary: `Chief Complaint: ${c.chief_complaint || 'None'} | Diagnosis: ${c.diagnosis_description || '--'} | Plan: ${c.treatment_plan || '--'}`,
                status: 'Completed',
                status_class: 'badge-success',
                details: c
            });
        });

        // Prescriptions
        prescriptions.forEach(p => {
            const dt = `${p.prescription_date} 00:00:00`;
            const medNames = (p.items || []).map(i => i.medicine_name).join(', ') || 'Medications';
            timeline.push({
                id: `rx-${p.id}`,
                timestamp: dt,
                date_display: p.prescription_date,
                type: 'PRESCRIPTION',
                category: 'Medication',
                icon: 'fa-prescription',
                icon_color: '#0891b2',
                title: `OPD Prescription (${p.prescription_number})`,
                author: p.doctor_name || 'Prescribing Doctor',
                department: p.department_name || opdVisit.department_name || 'OPD',
                summary: `Medicines (${(p.items || []).length}): ${medNames} | Instructions: ${p.advice_instructions || 'Take as advised'}`,
                status: p.status || 'Active',
                status_class: 'badge-success',
                details: p
            });
        });

        // Investigations
        investigations.forEach(inv => {
            const dt = `${inv.service_date} 00:00:00`;
            timeline.push({
                id: `inv-${inv.id}`,
                timestamp: dt,
                date_display: inv.service_date,
                type: inv.category === 'Radiology' ? 'RADIOLOGY_REPORT' : 'LABORATORY_REPORT',
                category: 'Investigation',
                icon: inv.category === 'Radiology' ? 'fa-x-ray' : 'fa-flask',
                icon_color: inv.category === 'Radiology' ? '#4f46e5' : '#059669',
                title: `${inv.category} Order (${inv.investigation_name})`,
                author: 'OPD Diagnostic Services',
                department: inv.category,
                summary: `Test: ${inv.investigation_name} | Amount: ₹${inv.amount} | Status: ${inv.status}`,
                status: inv.status || 'Completed',
                status_class: 'badge-info',
                details: inv
            });
        });

        // Doctor Follow-ups
        doctorFollowUps.forEach(f => {
            const dt = `${f.follow_up_date || '2000-01-01'} 00:00:00`;
            timeline.push({
                id: `fu-${f.id}`,
                timestamp: dt,
                date_display: f.follow_up_date || 'Date not recorded',
                type: 'DOCTOR_FOLLOWUP',
                category: 'Doctor',
                icon: 'fa-calendar-check',
                icon_color: '#8b5cf6',
                title: `Follow-up Advice`,
                author: f.doctor_name ? `Dr. ${f.doctor_name}` : 'Consultant Doctor',
                department: opdVisit.department_name || 'OPD',
                summary: `Instructions: ${f.instructions || 'Review in OPD'} | Review Date: ${f.follow_up_date || '--'}`,
                status: f.status || 'Active',
                status_class: 'badge-info',
                details: f
            });
        });

        // If includePrevOpd, add previous visits
        if (includePrevOpd) {
            allOpdVisits.filter(v => v.opd_number !== opdNo).forEach(v => {
                timeline.push({
                    id: `prev-opd-${v.opd_number}`,
                    timestamp: `${v.visit_date} ${v.visit_time || '00:00:00'}`,
                    date_display: `${v.visit_date} ${v.visit_time || ''}`.trim(),
                    type: 'PREVIOUS_OPD_VISIT',
                    category: 'Historical OPD',
                    icon: 'fa-history',
                    icon_color: '#94a3b8',
                    title: `Previous OPD Visit (${v.opd_number})`,
                    author: v.doctor_name || 'OPD Doctor',
                    department: v.department_name || 'OPD',
                    summary: `Dept: ${v.department_name || '--'} | Diagnosis: ${v.diagnosis || '--'} | Historical Visit`,
                    status: 'Historical',
                    status_class: 'badge-secondary',
                    details: v
                });
            });
        }

        timeline.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

        // Primary diagnosis for OPD
        const primaryDiagnosis = (doctorConsultations[0]?.diagnosis_description) || (opdVisit.diagnosis) || 'General Clinical Evaluation';
        const chiefComplaints = (doctorConsultations[0]?.chief_complaint) || 'Outpatient Consultation';
        const allergies = (doctorConsultations[0]?.allergies) || (patient?.known_allergies) || 'None recorded';

        const summaryCards = {
            admissionStatus: 'Outpatient Visit',
            admissionDate: opdVisit.visit_date,
            dischargeDate: opdVisit.visit_date,
            latestVitals: latestVitals ? {
                bp: `${latestVitals.blood_pressure_systolic ?? '--'}/${latestVitals.blood_pressure_diastolic ?? '--'} mmHg`,
                pulse: latestVitals.pulse_rate ? `${latestVitals.pulse_rate} bpm` : '--',
                temp: latestVitals.temperature ? `${latestVitals.temperature} °F` : '--',
                spo2: latestVitals.spo2 ? `${latestVitals.spo2}%` : '--',
                is_abnormal: latestVitals.is_abnormal,
                flags: latestVitals.abnormal_flags,
                date: latestVitals.reading_date,
                time: latestVitals.reading_time
            } : null,
            activePrescriptionsCount: prescriptions.length,
            pendingMedRequestsCount: 0,
            assessmentsCount: 0,
            nursingNotesCount: 0,
            doctorNotesCount: doctorConsultations.length + doctorFollowUps.length,
            investigationsCount: investigations.length,
            labReportsCount: labReports.length,
            pendingLabReportsCount: labReports.filter(l => l.status === 'Ordered' || l.status === 'Pending').length,
            completedLabReportsCount: labReports.filter(l => l.status === 'Completed' || l.status === 'Verified' || !l.status).length,
            radiologyReportsCount: radiologyReports.length,
            opdVisitsCount: allOpdVisits.length,
            totalDoctorNotes: doctorConsultations.length + doctorFollowUps.length,
            totalNursingNotes: 0,
            billingBalance: Math.max(0, totalServicesBilled - totalServicesPaid),
            totalBilled: totalServicesBilled,
            totalPaid: totalServicesPaid
        };

        return {
            success: true,
            encounterType: 'OPD',
            patient: {
                uhid: patient?.uhid || opdVisit.uhid,
                patient_name: patient?.patient_name || opdVisit.patient_name,
                gender: patient?.gender || opdVisit.gender,
                age: patient?.age || opdVisit.age,
                age_unit: patient?.age_unit || opdVisit.age_unit || 'Yrs',
                phone: patient?.phone || opdVisit.phone || 'Not recorded',
                address: patient?.address || opdVisit.address || 'Not recorded',
                city: patient?.city || opdVisit.city || '--',
                state: patient?.state || opdVisit.state || '--',
                guardian_name: patient?.guardian_name || opdVisit.guardian_name,
                guardian_relation: patient?.guardian_relation || opdVisit.guardian_relation,
                known_allergies: allergies,
                blood_group: 'Not recorded'
            },
            opdVisit: {
                opd_number: opdVisit.opd_number,
                uhid: opdVisit.uhid,
                visit_date: opdVisit.visit_date,
                visit_time: opdVisit.visit_time,
                department_name: opdVisit.department_name,
                doctor_name: opdVisit.doctor_name,
                unit: opdVisit.unit,
                diagnosis: opdVisit.diagnosis,
                investigation: opdVisit.investigation,
                registration_fee: opdVisit.registration_fee,
                payment_mode: opdVisit.payment_mode,
                primary_diagnosis: primaryDiagnosis,
                chief_complaints: chiefComplaints
            },
            admission: null,
            allAdmissions,
            allOpdVisits,
            discharge: null,
            transfers: [],
            summaryCards,
            timeline,
            opdVisits: allOpdVisits,
            previousOpdVisits: allOpdVisits.filter(v => v.opd_number !== opdNo),
            nursingNotes: [],
            nursingAssessments: [],
            vitalSigns,
            latestVitals,
            carePlans: [],
            nursingTasks: [],
            wardShiftHandovers: [],
            doctorNotes: {
                rounds: [],
                consultations: doctorConsultations,
                followUps: doctorFollowUps
            },
            prescriptions,
            medicineRequests: [],
            pharmacySales: [],
            investigations,
            labReports,
            radiologyReports,
            otProcedures,
            billingSummary: {
                total_billed: totalServicesBilled,
                total_paid: totalServicesPaid,
                outstanding_balance: Math.max(0, totalServicesBilled - totalServicesPaid),
                services: opdServices,
                pharmacy_sales: []
            }
        };
    }
}

module.exports = { getPatientClinicalSummary };
