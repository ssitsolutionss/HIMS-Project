// =========================================================================
// EMR MODULE — PATIENT CLINICAL SUMMARY CONTROLLER
// Handles Patient Search, Chronological Timeline, OPD/IPD Histories,
// Doctor & Nursing Notes, Vitals Chart, Medications, Investigations & Billing
// =========================================================================

function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDate === 'function') {
        const res = window.GlobalDateUtils.formatDate(dateInput);
        return res === 'INVALID DATE' ? dateInput : res;
    }
    const clean = String(dateInput).trim().split('T')[0].split(' ')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        const p = clean.split('-');
        return `${p[2]}-${p[1]}-${p[0]}`;
    }
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear();
}

function formatGlobalDateTime(dateStr, timeStr = '') {
    if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDateTime === 'function') {
        return window.GlobalDateUtils.formatDateTime(dateStr, timeStr);
    }
    const d = formatGlobalDate(dateStr);
    return timeStr ? `${d} ${timeStr}` : d;
}

let currentEMRClinicalSummaryData = null;
let emrVitalsChartInstance = null;

function onOpenEMRClinicalSummary() {
    const sec = document.getElementById('searchSection');
    if (sec) sec.style.display = 'block';

    const watermark = document.getElementById('emrWatermark');
    if (watermark) watermark.style.display = 'none';

    // Hide any other open modal windows in EMR
    document.querySelectorAll('.emr-modal').forEach(el => el.style.display = 'none');

    const input = document.getElementById('emrCsSearchInput');
    if (input) {
        if (!currentEMRClinicalSummaryData) {
            input.focus();
        }
    }
}

function closeEMRSearchSection() {
    const sec = document.getElementById('searchSection');
    if (sec) sec.style.display = 'none';

    const watermark = document.getElementById('emrWatermark');
    if (watermark) watermark.style.display = 'block';
}

function onEMRSearchTypeChange(type) {
    const input = document.getElementById('emrCsSearchInput');
    if (!input) return;
    if (type === 'IPD') {
        input.placeholder = 'Enter IPD Number (e.g. IPD-1064, IP26-220901)...';
    } else if (type === 'OPD') {
        input.placeholder = 'Enter OPD Registration Number (e.g. 001313, 001025)...';
    } else if (type === 'UHID') {
        input.placeholder = 'Enter UHID / Patient ID (e.g. 001310, 001023)...';
    } else {
        input.placeholder = 'Enter IPD Number / OPD Number / UHID (e.g. IPD-1064, 001313, 001023)...';
    }
}

function onToggleIncludePrevOpd(checked) {
    if (currentEMRClinicalSummaryData) {
        const query = document.getElementById('emrCsSearchInput')?.value.trim() || '';
        const searchType = document.getElementById('emrCsSearchType')?.value || 'AUTO';
        const fromDate = document.getElementById('emrCsFromDate')?.value || '';
        const toDate = document.getElementById('emrCsToDate')?.value || '';
        searchEMRClinicalSummary(query, fromDate, toDate, searchType, null, checked);
    }
}

function onEMRClinicalSummarySearchClick() {
    const input = document.getElementById('emrCsSearchInput');
    const query = input ? input.value.trim() : '';
    if (!query) {
        showEMRToast('Please enter an IPD Number, OPD Number, or UHID to search', 'warning');
        if (input) input.focus();
        return;
    }
    const searchType = document.getElementById('emrCsSearchType')?.value || 'AUTO';
    const fromDate = document.getElementById('emrCsFromDate')?.value || '';
    const toDate = document.getElementById('emrCsToDate')?.value || '';
    const includePrevOpd = document.getElementById('emrIncludePrevOpdCheckbox')?.checked || false;
    searchEMRClinicalSummary(query, fromDate, toDate, searchType, null, includePrevOpd);
}

async function searchEMRClinicalSummary(query, fromDate = '', toDate = '', searchType = 'AUTO', selectedEncounter = null, includePrevOpd = false) {
    const loading = document.getElementById('emrCsLoadingIndicator');
    const alertBox = document.getElementById('emrCsAlertBox');
    const alertMsg = document.getElementById('emrCsAlertMessage');
    const emptyState = document.getElementById('emrCsInitialEmptyState');
    const workspace = document.getElementById('emrCsActiveWorkspace');
    const genReportBtn = document.getElementById('emrCsGenerateReportBtn');
    const printBtn = document.getElementById('emrCsPrintBtn');
    const viewReportBtn = document.getElementById('emrCsViewReportBtn');
    const savePdfBtn = document.getElementById('emrCsSavePdfBtn');

    if (loading) loading.style.display = 'block';
    if (alertBox) alertBox.style.display = 'none';

    try {
        let url = `/api/emr/patient-clinical-summary?ipd=${encodeURIComponent(query)}`;
        if (searchType && searchType !== 'AUTO') url += `&type=${encodeURIComponent(searchType)}`;
        if (selectedEncounter) url += `&encounter=${encodeURIComponent(selectedEncounter)}`;
        if (includePrevOpd) url += `&include_prev_opd=1`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url);
        const data = await res.json();

        if (loading) loading.style.display = 'none';

        if (!res.ok || !data.success) {
            currentEMRClinicalSummaryData = null;
            if (emptyState) emptyState.style.display = 'block';
            if (workspace) workspace.style.display = 'none';
            if (genReportBtn) genReportBtn.disabled = true;
            if (printBtn) printBtn.disabled = true;
            if (viewReportBtn) viewReportBtn.disabled = true;
            if (savePdfBtn) savePdfBtn.disabled = true;

            const errMsg = data.message || 'No patient or medical record found for this identifier.';
            if (alertMsg) alertMsg.textContent = errMsg;
            if (alertBox) alertBox.style.display = 'flex';
            showEMRToast(errMsg, 'error');
            return;
        }

        // Search successful
        currentEMRClinicalSummaryData = data;
        if (emptyState) emptyState.style.display = 'none';
        if (workspace) workspace.style.display = 'block';
        if (genReportBtn) genReportBtn.disabled = false;
        if (printBtn) printBtn.disabled = false;
        if (viewReportBtn) viewReportBtn.disabled = false;
        if (savePdfBtn) savePdfBtn.disabled = false;

        renderEMRClinicalSummary(data);

    } catch (err) {
        console.error("EMR Clinical Summary Fetch Error:", err);
        if (loading) loading.style.display = 'none';
        if (alertMsg) alertMsg.textContent = 'Server error communicating with HIMS clinical database: ' + err.message;
        if (alertBox) alertBox.style.display = 'flex';
        showEMRToast('Error loading patient medical record', 'error');
    }
}

function clearEMRClinicalSummarySearch() {
    const input = document.getElementById('emrCsSearchInput');
    const fromDate = document.getElementById('emrCsFromDate');
    const toDate = document.getElementById('emrCsToDate');
    const searchType = document.getElementById('emrCsSearchType');
    const prevOpdChk = document.getElementById('emrIncludePrevOpdCheckbox');
    const alertBox = document.getElementById('emrCsAlertBox');
    const emptyState = document.getElementById('emrCsInitialEmptyState');
    const workspace = document.getElementById('emrCsActiveWorkspace');
    const genReportBtn = document.getElementById('emrCsGenerateReportBtn');
    const printBtn = document.getElementById('emrCsPrintBtn');
    const viewReportBtn = document.getElementById('emrCsViewReportBtn');
    const savePdfBtn = document.getElementById('emrCsSavePdfBtn');

    if (input) input.value = '';
    if (searchType) searchType.value = 'IPD';
    if (prevOpdChk) prevOpdChk.checked = false;
    if (fromDate) fromDate.value = '';
    if (toDate) toDate.value = '';
    if (alertBox) alertBox.style.display = 'none';
    if (emptyState) emptyState.style.display = 'block';
    if (workspace) workspace.style.display = 'none';
    if (genReportBtn) genReportBtn.disabled = true;
    if (printBtn) printBtn.disabled = true;
    if (viewReportBtn) viewReportBtn.disabled = true;
    if (savePdfBtn) savePdfBtn.disabled = true;

    currentEMRClinicalSummaryData = null;
}

function applyEMRClinicalSummaryDateFilter() {
    if (!currentEMRClinicalSummaryData) {
        showEMRToast('Please search for a patient first before filtering dates', 'warning');
        return;
    }
    const currentId = currentEMRClinicalSummaryData.encounterType === 'IPD'
        ? (currentEMRClinicalSummaryData.admission?.ipd_number || currentEMRClinicalSummaryData.patient?.uhid)
        : (currentEMRClinicalSummaryData.opdVisit?.opd_number || currentEMRClinicalSummaryData.patient?.uhid);
    const searchType = currentEMRClinicalSummaryData.encounterType || 'AUTO';
    const fromDate = document.getElementById('emrCsFromDate')?.value || '';
    const toDate = document.getElementById('emrCsToDate')?.value || '';
    const includePrevOpd = document.getElementById('emrIncludePrevOpdCheckbox')?.checked || false;
    searchEMRClinicalSummary(currentId, fromDate, toDate, searchType, null, includePrevOpd);
}

function resetEMRClinicalSummaryDateFilter() {
    const fromDate = document.getElementById('emrCsFromDate');
    const toDate = document.getElementById('emrCsToDate');
    if (fromDate) fromDate.value = '';
    if (toDate) toDate.value = '';
    if (currentEMRClinicalSummaryData) {
        const currentId = currentEMRClinicalSummaryData.encounterType === 'IPD'
            ? (currentEMRClinicalSummaryData.admission?.ipd_number || currentEMRClinicalSummaryData.patient?.uhid)
            : (currentEMRClinicalSummaryData.opdVisit?.opd_number || currentEMRClinicalSummaryData.patient?.uhid);
        const searchType = currentEMRClinicalSummaryData.encounterType || 'AUTO';
        const includePrevOpd = document.getElementById('emrIncludePrevOpdCheckbox')?.checked || false;
        searchEMRClinicalSummary(currentId, '', '', searchType, null, includePrevOpd);
    }
}

function onEMREncounterSelectedChange(val) {
    if (!val || !currentEMRClinicalSummaryData) return;
    const fromDate = document.getElementById('emrCsFromDate')?.value || '';
    const toDate = document.getElementById('emrCsToDate')?.value || '';
    const includePrevOpd = document.getElementById('emrIncludePrevOpdCheckbox')?.checked || false;
    const uhid = currentEMRClinicalSummaryData.patient?.uhid || val;

    const isValIpd = (currentEMRClinicalSummaryData.allAdmissions || []).some(a => a.ipd_number === val);
    const encType = isValIpd ? 'IPD' : 'OPD';

    const input = document.getElementById('emrCsSearchInput');
    if (input) input.value = val;

    searchEMRClinicalSummary(uhid, fromDate, toDate, encType, val, includePrevOpd);
}

// =========================================================================
// RENDER CLINICAL SUMMARY SECTIONS
// =========================================================================

function renderEMRClinicalSummary(data) {
    const pat = data.patient || {};
    const adm = data.admission;
    const opd = data.opdVisit;
    const sc = data.summaryCards || {};
    const isIPD = data.encounterType === 'IPD';

    // 1. Patient Identification Header (Section 4)
    document.getElementById('emrCsPatName').textContent = pat.patient_name || '--';
    document.getElementById('emrCsPatGenderAge').textContent = `(${pat.gender || '--'}, ${pat.age || '--'} ${pat.age_unit || 'Yrs'})`;
    document.getElementById('emrCsPatUHID').textContent = pat.uhid || '--';
    
    const ipdEl = document.getElementById('emrCsPatIPD');
    if (ipdEl) ipdEl.textContent = isIPD && adm ? adm.ipd_number : (adm?.ipd_number || 'N/A (OPD)');

    const opdEl = document.getElementById('emrCsPatOPD');
    if (opdEl) opdEl.textContent = !isIPD && opd ? opd.opd_number : (opd?.opd_number || 'N/A (IPD)');

    document.getElementById('emrCsPatPhone').textContent = pat.phone || 'Not recorded';

    const addrEl = document.getElementById('emrCsPatAddress');
    if (addrEl) addrEl.textContent = `${pat.address || ''}${pat.city ? ', ' + pat.city : ''}${pat.state ? ', ' + pat.state : ''}`.trim() || 'Not recorded';

    const guardEl = document.getElementById('emrCsPatGuardian');
    if (guardEl) guardEl.textContent = pat.guardian_name ? `${pat.guardian_name} (${pat.guardian_relation || 'Guardian'})` : 'Not recorded';

    const encDateLbl = document.getElementById('emrCsEncounterDateLabel');
    const wardBedLbl = document.getElementById('emrCsWardBedLabel');
    const diagLbl = document.getElementById('emrCsDiagnosisLabel');
    const disDateLbl = document.getElementById('emrCsDischargeDateLabel');

    if (isIPD && adm) {
        if (encDateLbl) encDateLbl.textContent = 'Admission Date & Time';
        if (wardBedLbl) wardBedLbl.textContent = 'Ward & Bed';
        if (diagLbl) diagLbl.textContent = 'Provisional Diagnosis';
        if (disDateLbl) disDateLbl.textContent = 'Discharge Date';

        document.getElementById('emrCsAdmDateTime').textContent = formatGlobalDate(adm.admission_date) || '--';
        document.getElementById('emrCsAdmDept').textContent = adm.department_name || '--';
        document.getElementById('emrCsAdmDoctor').textContent = adm.doctor_name || '--';
        document.getElementById('emrCsAdmWardBed').textContent = `${adm.ward || '--'} / Bed ${adm.bed_number || '--'}`;
        document.getElementById('emrCsAdmDiagnosis').textContent = adm.provisional_diagnosis || 'None recorded';
        document.getElementById('emrCsAdmDischargeDate').textContent = formatGlobalDate(adm.discharge_date || (data.discharge?.discharge_date || '')) || 'Currently Admitted';
    } else if (opd) {
        if (encDateLbl) encDateLbl.textContent = 'OPD Visit Date & Time';
        if (wardBedLbl) wardBedLbl.textContent = 'OPD Unit / Room';
        if (diagLbl) diagLbl.textContent = 'Clinical Diagnosis';
        if (disDateLbl) disDateLbl.textContent = 'Encounter Status';

        document.getElementById('emrCsAdmDateTime').textContent = formatGlobalDateTime(opd.visit_date, opd.visit_time || '');
        document.getElementById('emrCsAdmDept').textContent = opd.department_name || '--';
        document.getElementById('emrCsAdmDoctor').textContent = opd.doctor_name || 'OPD Consultant';
        document.getElementById('emrCsAdmWardBed').textContent = opd.unit || 'OPD Clinic';
        document.getElementById('emrCsAdmDiagnosis').textContent = opd.primary_diagnosis || opd.diagnosis || 'Clinical Evaluation';
        document.getElementById('emrCsAdmDischargeDate').textContent = 'Consultation Completed';
    }

    document.getElementById('emrCsAdmAllergies').textContent = pat.known_allergies || 'None recorded';
    document.getElementById('emrCsAdmBloodGroup').textContent = pat.blood_group || 'Not recorded';

    // Status Badge
    const badge = document.getElementById('emrCsAdmStatusBadge');
    if (badge) {
        if (isIPD) {
            const st = (adm?.status || 'Admitted').toLowerCase();
            if (st === 'admitted') {
                badge.className = 'cs-badge cs-badge-success';
                badge.textContent = 'Currently Admitted';
            } else if (st === 'discharged') {
                badge.className = 'cs-badge cs-badge-warning';
                badge.textContent = 'Discharged';
            } else {
                badge.className = 'cs-badge cs-badge-secondary';
                badge.textContent = adm?.status || 'Inpatient';
            }
        } else {
            badge.className = 'cs-badge cs-badge-info';
            badge.textContent = 'Outpatient Visit';
        }
    }

    // Encounter Selector (Both IPD & OPD)
    const encSelector = document.getElementById('emrCsEncounterSelector');
    if (encSelector) {
        let optionsHtml = '';
        const allAdm = data.allAdmissions || [];
        const allOpd = data.allOpdVisits || [];

        if (allAdm.length > 0) {
            optionsHtml += '<optgroup label="Inpatient Admissions (IPD)">';
            allAdm.forEach(a => {
                const isSel = isIPD && adm && a.ipd_number === adm.ipd_number;
                optionsHtml += `<option value="${a.ipd_number}" ${isSel ? 'selected' : ''}>${a.ipd_number} (${formatGlobalDate(a.admission_date) || '--'} - ${a.status || 'Admitted'})</option>`;
            });
            optionsHtml += '</optgroup>';
        }

        if (allOpd.length > 0) {
            optionsHtml += '<optgroup label="Outpatient Visits (OPD)">';
            allOpd.forEach(v => {
                const isSel = !isIPD && opd && v.opd_number === opd.opd_number;
                optionsHtml += `<option value="${v.opd_number}" ${isSel ? 'selected' : ''}>OPD ${v.opd_number} (${formatGlobalDate(v.visit_date)} - ${v.department_name || 'OPD'})</option>`;
            });
            optionsHtml += '</optgroup>';
        }

        if (!optionsHtml) {
            optionsHtml = '<option value="">No encounters found</option>';
        }
        encSelector.innerHTML = optionsHtml;
    }

    // 2. Summary KPI Cards
    const kpiAdm = document.getElementById('emrCsKpiAdmStatus');
    if (kpiAdm) kpiAdm.textContent = isIPD ? (adm?.status || 'Admitted') : 'OPD Visit';

    const vitalsKpi = document.getElementById('emrCsKpiLatestVitals');
    if (vitalsKpi) {
        if (sc.latestVitals) {
            const isAbn = sc.latestVitals.is_abnormal;
            vitalsKpi.innerHTML = `${isAbn ? '<span style="color:#dc2626;">⚠️ </span>' : ''}${sc.latestVitals.bp} | ${sc.latestVitals.pulse}`;
        } else {
            vitalsKpi.textContent = 'Not Recorded';
        }
    }

    document.getElementById('emrCsKpiDoctorNotes').textContent = sc.totalDoctorNotes ?? (sc.doctorNotesCount || 0);
    document.getElementById('emrCsKpiNursingNotes').textContent = sc.totalNursingNotes ?? (sc.nursingNotesCount || 0);
    document.getElementById('emrCsKpiPendingLab').textContent = sc.pendingLabReportsCount || 0;
    document.getElementById('emrCsKpiCompletedLab').textContent = sc.completedLabReportsCount || 0;
    document.getElementById('emrCsKpiActiveRx').textContent = sc.activePrescriptionsCount || 0;
    document.getElementById('emrCsKpiPendingMedReqs').textContent = sc.pendingMedRequestsCount || 0;

    // 3. Render Individual Subtabs (Section 4)
    renderEMROverviewTab(data);
    renderEMRTimelineTab(data.timeline || []);
    renderEMROpdTab(data.opdVisits || []);
    renderEMRIpdTab(data);
    renderEMRDoctorTab(data.doctorNotes || {}, data.doctorFollowUps || []);
    renderEMRNursingTab(data);
    renderEMRVitalsTab(data.vitalSigns || [], sc.latestVitals);
    renderEMRVitalsChart(data.vitalSigns || []);
    renderEMRAssessmentsTab(data.nursingAssessments || []);
    renderEMRCarePlansTab(data.carePlans || [], data.nursingTasks || []);
    renderEMRMedicationsTab(data.prescriptions || [], data.medicineRequests || [], data.pharmacySales || []);
    renderEMRLabTab(data.labReports || []);
    renderEMRRadTab(data.radiologyReports || []);
    renderEMROtTab(data.otProcedures || []);
    renderEMROtherTab(data.billingSummary || {}, data.transfers || [], data.discharge);

    // 4. Render Consolidated Printable EMR Report
    renderPrintableEMRReport(data);

    // Default to Overview tab
    switchEMRCsSubTab('overview');
}

// -------------------------------------------------------------------------
// Subtab 1: Overview
// -------------------------------------------------------------------------
function renderEMROverviewTab(data) {
    const pat = data.patient || {};
    const adm = data.admission || {};
    const sc = data.summaryCards || {};

    const ovAdmStatus = document.getElementById('emrCsOvAdmStatusBadge');
    if (ovAdmStatus) {
        ovAdmStatus.textContent = adm.status === 'Admitted' ? 'Currently Admitted' : (adm.status || 'Admitted');
        ovAdmStatus.className = adm.status === 'Admitted' ? 'cs-badge cs-badge-success' : 'cs-badge cs-badge-secondary';
    }
    const ovDiag = document.getElementById('emrCsOvDiagnosis');
    if (ovDiag) ovDiag.textContent = adm.provisional_diagnosis || 'None recorded';

    const ovWardBed = document.getElementById('emrCsOvWardBed');
    if (ovWardBed) ovWardBed.textContent = `${adm.ward || '--'} / Bed ${adm.bed_number || '--'}`;

    const ovDoctor = document.getElementById('emrCsOvDoctor');
    if (ovDoctor) ovDoctor.textContent = adm.doctor_name || '--';

    const ovAllergies = document.getElementById('emrCsOvAllergies');
    if (ovAllergies) ovAllergies.textContent = pat.known_allergies || 'None recorded';

    // Latest Vitals Snapshot
    const lv = sc.latestVitals;
    const ovBp = document.getElementById('emrCsOvBP');
    const ovPulse = document.getElementById('emrCsOvPulse');
    const ovTemp = document.getElementById('emrCsOvTemp');
    const ovSpO2 = document.getElementById('emrCsOvSpO2');
    const ovRR = document.getElementById('emrCsOvRR');
    const ovSugar = document.getElementById('emrCsOvSugar');
    const ovTime = document.getElementById('emrCsOvVitalsTimestamp');

    if (ovBp) ovBp.textContent = lv ? (lv.bp || '--') : '--';
    if (ovPulse) ovPulse.textContent = lv ? (lv.pulse || '--') : '--';
    if (ovTemp) ovTemp.textContent = lv ? (lv.temp || '--') : '--';
    if (ovSpO2) ovSpO2.textContent = lv ? (lv.spo2 || '--') : '--';
    if (ovRR) ovRR.textContent = lv && lv.details?.respiratory_rate ? `${lv.details.respiratory_rate}/min` : '--';
    if (ovSugar) ovSugar.textContent = lv && lv.details?.blood_sugar ? `${lv.details.blood_sugar} mg/dL` : '--';
    if (ovTime) ovTime.textContent = lv ? `Recorded: ${lv.date || ''} ${lv.time || ''}` : 'No vitals recorded';

    // Active Prescriptions Snapshot
    const rxContainer = document.getElementById('emrCsOvActiveRxContainer');
    if (rxContainer) {
        const pres = data.prescriptions || [];
        if (pres.length > 0) {
            rxContainer.innerHTML = pres.map(p => {
                const meds = (p.items || []).map(i => `<strong>${i.medicine_name}</strong> (${i.dosage || ''} ${i.frequency || ''} ${i.duration || ''})`).join('<br>');
                return `
                    <div style="border-bottom:1px solid #e2e8f0; padding:6px 0; margin-bottom:6px;">
                        <div style="display:flex; justify-content:space-between; font-weight:600; color:#0369a1;">
                            <span>${p.prescription_number || 'Rx'} (Dr. ${p.doctor_name || '--'})</span>
                            <span style="font-size:11px; color:#64748b;">${p.prescription_date}</span>
                        </div>
                        <div style="font-size:12px; color:#1e293b; margin-top:2px;">${meds || 'Medications prescribed'}</div>
                    </div>
                `;
            }).join('');
        } else {
            rxContainer.innerHTML = '<div style="color:#64748b; padding:10px; text-align:center;">No doctor prescriptions on record.</div>';
        }
    }

    // Latest Nursing Notes Card
    const nursingNotesCard = document.getElementById('emrCsOvNursingNotesCard');
    if (nursingNotesCard) {
        const asms = data.nursingAssessments || [];
        const notes = data.nursingNotes || [];
        if (asms.length > 0 || notes.length > 0) {
            let html = '';
            if (asms.length > 0) {
                const latestAsm = asms[0];
                html += `
                    <div style="margin-bottom:8px;">
                        <div style="font-weight:600; color:#0f172a;">${latestAsm.assessment_type || 'General'} Assessment (${latestAsm.assessment_no || '--'})</div>
                        <div style="font-size:12px; color:#475569; margin:2px 0;">
                            <strong>Complaints:</strong> ${latestAsm.chief_complaint || 'None'} | <strong>Pain:</strong> ${latestAsm.pain_score ?? 0}/10 | <strong>Fall Risk:</strong> ${latestAsm.fall_risk_level || 'Low'}
                        </div>
                        <div style="font-size:11px; color:#64748b;">${latestAsm.assessment_date} ${latestAsm.assessment_time || ''} | Nurse: ${latestAsm.nurse_name || 'Staff Nurse'}</div>
                    </div>
                `;
            }
            if (notes.length > 0) {
                const latestNote = notes[0];
                html += `
                    <div style="border-top:1px dashed #cbd5e1; padding-top:6px; margin-top:6px;">
                        <div style="font-size:12px; font-weight:600; color:#0369a1;">Latest Note: ${latestNote.note_type}</div>
                        <div style="font-size:12px; color:#334155;">${latestNote.note_content}</div>
                        <div style="font-size:11px; color:#64748b; margin-top:2px;">${latestNote.date_time} | ${latestNote.nurse_name}</div>
                    </div>
                `;
            }
            nursingNotesCard.innerHTML = html;
        } else {
            nursingNotesCard.innerHTML = '<div style="color:#64748b;">No nursing assessments or notes recorded.</div>';
        }
    }

    // Latest Doctor Round Card
    const doctorNotesCard = document.getElementById('emrCsOvDoctorNotesCard');
    if (doctorNotesCard) {
        const rounds = (data.doctorNotes && data.doctorNotes.rounds) || [];
        const consults = (data.doctorNotes && data.doctorNotes.consultations) || [];
        if (rounds.length > 0) {
            const lr = rounds[0];
            doctorNotesCard.innerHTML = `
                <div>
                    <div style="font-weight:600; color:#0f172a;">Dr. ${lr.doctor_name || '--'} (${lr.round_no || 'Round'})</div>
                    <div style="font-size:12px; color:#475569; margin:3px 0;">
                        <strong>Status:</strong> <span class="badge ${lr.clinical_status === 'Critical' ? 'badge-danger' : 'badge-success'}">${lr.clinical_status || 'Stable'}</span>
                        &nbsp;|&nbsp; <strong>Plan:</strong> ${lr.treatment_plan || 'Continue treatment'}
                    </div>
                    <div style="font-size:12px; color:#334155; margin-bottom:4px;">
                        <strong>Instructions for Nurse:</strong> ${lr.instructions_for_nurse || 'Monitor vitals'}
                    </div>
                    <div style="font-size:11px; color:#64748b;">${lr.round_date} ${lr.round_time || ''}</div>
                </div>
            `;
        } else if (consults.length > 0) {
            const lc = consults[0];
            doctorNotesCard.innerHTML = `
                <div>
                    <div style="font-weight:600; color:#0f172a;">Dr. ${lc.doctor_name || '--'} (${lc.department_name || 'Consultation'})</div>
                    <div style="font-size:12px; color:#475569; margin:3px 0;">
                        <strong>Diagnosis:</strong> ${lc.diagnosis_description || lc.chief_complaint || '--'}
                    </div>
                    <div style="font-size:12px; color:#334155;"><strong>Plan:</strong> ${lc.treatment_plan || '--'}</div>
                    <div style="font-size:11px; color:#64748b; margin-top:3px;">${lc.consultation_date} ${lc.consultation_time || ''}</div>
                </div>
            `;
        } else {
            doctorNotesCard.innerHTML = '<div style="color:#64748b;">No doctor daily progress notes recorded.</div>';
        }
    }

    // Recent Activity Stream (top 5)
    const recentActivityContainer = document.getElementById('emrCsOvRecentActivityContainer');
    if (recentActivityContainer) {
        const top5 = (data.timeline || []).slice(0, 5);
        if (top5.length > 0) {
            recentActivityContainer.innerHTML = top5.map(item => `
                <div style="display:flex; align-items:flex-start; gap:12px; padding:10px 0; border-bottom:1px solid #f1f5f9;">
                    <div style="width:32px; height:32px; border-radius:50%; background:${item.icon_color || '#0284c7'}15; color:${item.icon_color || '#0284c7'}; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                        <i class="fa-solid ${item.icon || 'fa-notes-medical'}"></i>
                    </div>
                    <div style="flex:1; min-width:0;">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <strong style="font-size:13px; color:#0f172a;">${item.title}</strong>
                            <span style="font-size:11.5px; color:#64748b;"><i class="fa-regular fa-clock"></i> ${item.date_display}</span>
                        </div>
                        <div style="font-size:12px; color:#475569; margin:2px 0;">${item.summary}</div>
                        <div style="font-size:11px; color:#64748b;">Recorded by: ${item.author} (${item.department || '--'})</div>
                    </div>
                    <button type="button" class="emr-btn" style="padding:2px 8px; font-size:11px; align-self:center;" onclick="showEMRRecordDetails('${item.id}')">
                        Details
                    </button>
                </div>
            `).join('');
        } else {
            recentActivityContainer.innerHTML = '<div style="color:#64748b; text-align:center; padding:12px;">No recent clinical activities.</div>';
        }
    }
}

// -------------------------------------------------------------------------
// Subtab 2: Chronological Clinical Timeline (Section 6)
// -------------------------------------------------------------------------
function filterEMRTimeline() {
    if (!currentEMRClinicalSummaryData || !currentEMRClinicalSummaryData.timeline) return;

    const typeFilter = document.getElementById('emrCsTimelineTypeFilter')?.value || 'ALL';
    const sortOrder = document.getElementById('emrCsTimelineSort')?.value || 'DESC';

    let filtered = [...currentEMRClinicalSummaryData.timeline];

    if (typeFilter !== 'ALL') {
        filtered = filtered.filter(item => {
            if (typeFilter === 'OPD_VISIT') return item.type === 'OPD_VISIT';
            if (typeFilter === 'IPD_ADMISSION') return item.type === 'ADMISSION' || item.type === 'DISCHARGE' || item.type === 'BED_TRANSFER';
            if (typeFilter === 'DOCTOR_NOTE') return item.type === 'DOCTOR_ROUND' || item.type === 'DOCTOR_CONSULTATION' || item.type === 'DOCTOR_FOLLOWUP';
            if (typeFilter === 'NURSING_NOTE') return item.type === 'NURSING_NOTE' || (item.id && item.id.startsWith('note-'));
            if (typeFilter === 'VITAL_SIGNS') return item.type === 'VITAL_SIGNS';
            if (typeFilter === 'NURSING_ASSESSMENT') return item.type === 'NURSING_ASSESSMENT';
            if (typeFilter === 'CARE_PLAN') return item.type === 'CARE_PLAN';
            if (typeFilter === 'NURSING_TASK') return item.type === 'NURSING_TASK';
            if (typeFilter === 'MEDICATION') return item.type === 'PRESCRIPTION' || item.type === 'MEDICINE_REQUEST' || item.type === 'PHARMACY_DISPENSED';
            if (typeFilter === 'LABORATORY_REPORT') return item.type === 'LABORATORY_REPORT';
            if (typeFilter === 'RADIOLOGY_REPORT') return item.type === 'RADIOLOGY_REPORT';
            if (typeFilter === 'PROCEDURE_OT') return item.type === 'PROCEDURE_OT';
            if (typeFilter === 'OTHER') return ['ADMISSION', 'DISCHARGE', 'BED_TRANSFER'].includes(item.type);
            return item.type === typeFilter;
        });
    }

    filtered.sort((a, b) => {
        const comp = (b.timestamp || '').localeCompare(a.timestamp || '');
        return sortOrder === 'ASC' ? -comp : comp;
    });

    renderEMRTimelineTab(filtered);
}

function renderEMRTimelineTab(items) {
    const container = document.getElementById('emrCsTimelineContainer');
    const emptyMsg = document.getElementById('emrCsTimelineEmptyMessage');
    if (!container) return;

    if (!items || items.length === 0) {
        container.innerHTML = '';
        if (emptyMsg) emptyMsg.style.display = 'block';
        return;
    }

    if (emptyMsg) emptyMsg.style.display = 'none';

    container.innerHTML = items.map(item => `
        <div class="cs-timeline-item" id="${item.id}">
            <div class="cs-timeline-marker" style="background:${item.icon_color || '#0284c7'};">
                <i class="fa-solid ${item.icon || 'fa-notes-medical'}"></i>
            </div>
            <div class="cs-timeline-card">
                <div class="cs-timeline-header">
                    <div class="cs-timeline-title">
                        <span style="color:${item.icon_color || '#0284c7'}; margin-right:6px;"><i class="fa-solid ${item.icon}"></i></span>
                        ${item.title}
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="cs-badge ${item.status_class || 'cs-badge-info'}">${item.status || 'Recorded'}</span>
                        <span style="font-size:12px; font-weight:600; color:#64748b;"><i class="fa-regular fa-clock"></i> ${item.date_display}</span>
                    </div>
                </div>
                <div class="cs-timeline-body">
                    ${item.summary || '--'}
                </div>
                <div class="cs-timeline-footer">
                    <div>
                        <strong>Recorded By:</strong> ${item.author || 'Staff'} &nbsp;|&nbsp;
                        <strong>Department/Ward:</strong> ${item.department || '--'}
                    </div>
                    <div>
                        <button type="button" class="emr-btn" style="padding:3px 10px; font-size:11.5px;" onclick="showEMRRecordDetails('${item.id}')">
                            <i class="fa-solid fa-eye"></i> View Details
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `).join('');
}

// -------------------------------------------------------------------------
// Subtab 3: OPD History (Section 7)
// -------------------------------------------------------------------------
function renderEMROpdTab(opdVisits) {
    const tbody = document.getElementById('emrCsOpdTableBody');
    if (!tbody) return;

    if (opdVisits && opdVisits.length > 0) {
        tbody.innerHTML = opdVisits.map(v => `
            <tr>
                <td><strong>${v.opd_number}</strong></td>
                <td>${v.visit_date} ${v.visit_time || ''}</td>
                <td><strong>${v.department_name || '--'}</strong></td>
                <td>Dr. ${v.doctor_name || '--'}</td>
                <td>${v.unit || '--'}</td>
                <td>${v.diagnosis || '--'}</td>
                <td>${v.investigation || '--'}</td>
                <td>₹${Number(v.registration_fee || 0).toLocaleString('en-IN')}</td>
                <td><span class="badge badge-success">Completed</span></td>
                <td>
                    <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('opd-${v.opd_number}')">
                        <i class="fa-solid fa-eye"></i> Details
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b; padding:20px;">No OPD visits recorded for this patient.</td></tr>';
    }
}

// -------------------------------------------------------------------------
// Subtab 4: IPD History (Section 8)
// -------------------------------------------------------------------------
function renderEMRIpdTab(data) {
    const adm = data.admission || {};
    const allAdmissions = data.allAdmissions || [adm];
    const transfers = data.transfers || [];
    const discharge = data.discharge;

    // Admissions Table
    const admTbody = document.getElementById('emrCsIpdAdmissionsTableBody');
    if (admTbody) {
        admTbody.innerHTML = allAdmissions.map(a => `
            <tr style="${a.ipd_number === adm.ipd_number ? 'background-color:#eff6ff;' : ''}">
                <td><strong>${a.ipd_number}</strong> ${a.ipd_number === adm.ipd_number ? '<span class="cs-badge cs-badge-info" style="font-size:10px;">Active Selection</span>' : ''}</td>
                <td>${formatGlobalDate(a.admission_date) || '--'}</td>
                <td>${formatGlobalDate(a.discharge_date) || '--'}</td>
                <td>${a.department_name || adm.department_name || '--'}</td>
                <td>${a.doctor_name || adm.doctor_name || '--'}</td>
                <td>${a.ward || '--'} / Bed ${a.bed_number || '--'}</td>
                <td><span class="badge ${a.status === 'Admitted' ? 'badge-success' : 'badge-warning'}">${a.status || 'Admitted'}</span></td>
                <td>
                    ${a.ipd_number !== adm.ipd_number ? `
                        <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="onEMRAdmissionSelectedChange('${a.ipd_number}')">
                            <i class="fa-solid fa-folder-open"></i> Switch
                        </button>
                    ` : '<span style="font-size:11px; color:#15803d; font-weight:600;">Selected</span>'}
                </td>
            </tr>
        `).join('');
    }

    // Transfers Table
    const trfTbody = document.getElementById('emrCsIpdTransfersTableBody');
    if (trfTbody) {
        if (transfers.length > 0) {
            trfTbody.innerHTML = transfers.map(t => `
                <tr>
                    <td>${formatGlobalDateTime(t.transfer_date, t.transfer_time || '')}</td>
                    <td>${t.old_ward || '--'} / Bed ${t.old_bed_number || '--'}</td>
                    <td><strong style="color:#15803d;">${t.new_ward} / Bed ${t.new_bed_number}</strong></td>
                    <td>${t.comment || '--'}</td>
                    <td><span class="badge badge-secondary">Transferred</span></td>
                </tr>
            `).join('');
        } else {
            trfTbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#64748b;">No internal bed or ward transfers recorded.</td></tr>';
        }
    }

    // Discharge Details
    const disBox = document.getElementById('emrCsIpdDischargeDetails');
    if (disBox) {
        if (discharge) {
            disBox.innerHTML = `
                <div style="background:#fefce8; border:1px solid #fef08a; border-radius:6px; padding:12px 16px; font-size:13px;">
                    <div style="font-weight:700; color:#854d0e; margin-bottom:6px;">
                        <i class="fa-solid fa-door-open"></i> Discharge Summary (${discharge.discharge_status || 'Discharged'})
                    </div>
                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:10px;">
                        <div><strong>Discharge Date/Time:</strong> ${discharge.discharge_date} ${discharge.discharge_time || ''}</div>
                        <div><strong>Status:</strong> ${discharge.discharge_status || '--'}</div>
                        <div><strong>ICD Code:</strong> ${discharge.icd_code || '--'}</div>
                        <div><strong>Final Diagnosis:</strong> ${discharge.final_diagnosis || '--'}</div>
                    </div>
                    <div style="margin-top:8px;"><strong>Doctor Remarks:</strong> ${discharge.remark || 'Discharged in stable condition.'}</div>
                </div>
            `;
        } else {
            disBox.innerHTML = '<div style="color:#64748b; font-size:13px;">Patient is currently admitted (not discharged).</div>';
        }
    }
}

// -------------------------------------------------------------------------
// Subtab 5: Doctor Notes (Section 9)
// -------------------------------------------------------------------------
function renderEMRDoctorTab(doctorNotes, followUps = []) {
    const roundsBody = document.getElementById('emrCsDoctorRoundsTableBody');
    const rounds = (doctorNotes && doctorNotes.rounds) || [];
    if (roundsBody) {
        if (rounds.length > 0) {
            roundsBody.innerHTML = rounds.map(r => `
                <tr>
                    <td><strong>${r.round_date}</strong> ${r.round_time || ''}</td>
                    <td><span class="badge badge-info">${r.round_no || 'Round'}</span></td>
                    <td>Dr. ${r.doctor_name || '--'}</td>
                    <td><span class="badge ${r.clinical_status === 'Critical' ? 'badge-danger' : 'badge-success'}">${r.clinical_status || 'Stable'}</span></td>
                    <td>${r.notes || r.clinical_examination || '--'}</td>
                    <td>${r.treatment_plan || '--'}</td>
                    <td>${r.instructions_for_nurse || '--'}</td>
                    <td>
                        <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('rnd-${r.id}')">
                            <i class="fa-solid fa-eye"></i> Full Note
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            roundsBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#64748b;">No doctor daily rounds recorded.</td></tr>';
        }
    }

    const consultBody = document.getElementById('emrCsDoctorConsultTableBody');
    const consults = (doctorNotes && doctorNotes.consultations) || [];
    if (consultBody) {
        if (consults.length > 0) {
            consultBody.innerHTML = consults.map(c => `
                <tr>
                    <td><strong>${c.consultation_date}</strong> ${c.consultation_time || ''}</td>
                    <td><strong>${c.consultation_no || '--'}</strong></td>
                    <td>Dr. ${c.doctor_name || '--'}</td>
                    <td>${c.department_name || '--'}</td>
                    <td>${c.diagnosis_description || c.chief_complaint || '--'}</td>
                    <td>${c.treatment_plan || '--'}</td>
                    <td>
                        <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('cns-${c.id}')">
                            <i class="fa-solid fa-eye"></i> Full Note
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            consultBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No doctor consultations recorded.</td></tr>';
        }
    }

    const fuBody = document.getElementById('emrCsDoctorFollowUpsTableBody');
    if (fuBody) {
        if (followUps && followUps.length > 0) {
            fuBody.innerHTML = followUps.map(f => `
                <tr>
                    <td><strong>${f.follow_up_date}</strong></td>
                    <td>Dr. ${f.doctor_name || '--'}</td>
                    <td>${f.instructions || '--'}</td>
                    <td><span class="badge badge-info">${f.status || 'Active'}</span></td>
                    <td>
                        <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('fu-${f.id}')">
                            <i class="fa-solid fa-eye"></i> Full Note
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            fuBody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#64748b;">No doctor follow-ups recorded.</td></tr>';
        }
    }
}

// -------------------------------------------------------------------------
// Subtab 6: Nursing Notes (Section 10)
// -------------------------------------------------------------------------
function renderEMRNursingTab(data) {
    const notesBody = document.getElementById('emrCsNursingNotesTableBody');
    if (notesBody) {
        const notes = data.nursingNotes || [];
        if (notes.length > 0) {
            notesBody.innerHTML = notes.map(n => `
                <tr>
                    <td><strong>${n.date_time || n.date}</strong></td>
                    <td><span class="badge badge-info">${n.note_type}</span></td>
                    <td style="font-size:12.5px;">${n.note_content}</td>
                    <td>${n.nurse_name || 'Staff Nurse'}</td>
                    <td>${n.ward || '--'} / Bed ${n.bed_number || '--'}</td>
                    <td><span style="font-size:11.5px; color:#64748b;">${n.related_record || '--'}</span></td>
                    <td>
                        <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRGenericRecordModal('Nursing Note', ${JSON.stringify(n).replace(/"/g, '&quot;')})">
                            <i class="fa-solid fa-eye"></i> Full Note
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            notesBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No nursing notes recorded.</td></tr>';
        }
    }

    const handoversBody = document.getElementById('emrCsHandoversTableBody');
    if (handoversBody) {
        const handovers = data.wardShiftHandovers || [];
        if (handovers.length > 0) {
            handoversBody.innerHTML = handovers.map(h => `
                <tr style="background:#f8fafc;">
                    <td><strong>${h.handover_no || '--'}</strong></td>
                    <td>${h.handover_date}</td>
                    <td><span class="badge badge-info">${h.outgoing_shift || '--'}</span></td>
                    <td><span class="badge badge-success">${h.incoming_shift || '--'}</span></td>
                    <td>${h.handed_over_by || 'Staff Nurse'}</td>
                    <td>${h.bed_occupancy || h.total_patients || '--'}</td>
                    <td style="font-size:12px;">${h.general_observations || h.pending_tasks || '--'}</td>
                    <td><span class="badge badge-secondary">${h.status || 'Completed'}</span></td>
                    <td>
                        <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRGenericRecordModal('Ward Shift Handover', ${JSON.stringify(h).replace(/"/g, '&quot;')})">
                            <i class="fa-solid fa-eye"></i> Details
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            handoversBody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b;">No ward handovers recorded for this ward.</td></tr>';
        }
    }
}

// -------------------------------------------------------------------------
// Subtab 7: Vital Signs (Section 11)
// -------------------------------------------------------------------------
function renderEMRVitalsTab(vitals, latestVitals) {
    const cardBp = document.getElementById('emrCsVitBP');
    const cardPulse = document.getElementById('emrCsVitPulse');
    const cardTemp = document.getElementById('emrCsVitTemp');
    const cardRR = document.getElementById('emrCsVitRR');
    const cardSpO2 = document.getElementById('emrCsVitSpO2');
    const cardSugar = document.getElementById('emrCsVitSugar');
    const timestamp = document.getElementById('emrCsLatestVitalsTimestamp');

    if (latestVitals) {
        if (cardBp) cardBp.textContent = latestVitals.bp || '--';
        if (cardPulse) cardPulse.textContent = latestVitals.pulse || '--';
        if (cardTemp) cardTemp.textContent = latestVitals.temp || '--';
        if (cardRR) cardRR.textContent = latestVitals.details?.respiratory_rate ? `${latestVitals.details.respiratory_rate}/min` : '--';
        if (cardSpO2) cardSpO2.textContent = latestVitals.spo2 || '--';
        if (cardSugar) cardSugar.textContent = latestVitals.details?.blood_sugar ? `${latestVitals.details.blood_sugar} mg/dL` : '--';
        if (timestamp) timestamp.textContent = `Recorded: ${latestVitals.date || ''} ${latestVitals.time || ''}`;
    } else {
        if (cardBp) cardBp.textContent = '--';
        if (cardPulse) cardPulse.textContent = '--';
        if (cardTemp) cardTemp.textContent = '--';
        if (cardRR) cardRR.textContent = '--';
        if (cardSpO2) cardSpO2.textContent = '--';
        if (cardSugar) cardSugar.textContent = '--';
        if (timestamp) timestamp.textContent = 'No vitals recorded';
    }

    const tbody = document.getElementById('emrCsVitalsTableBody');
    if (!tbody) return;
    if (vitals && vitals.length > 0) {
        tbody.innerHTML = vitals.map(v => `
            <tr style="${v.is_abnormal ? 'background-color:#fff5f5;' : ''}">
                <td><strong>${v.reading_date}</strong> ${v.reading_time || ''}</td>
                <td><strong>${v.blood_pressure_systolic ?? '--'}/${v.blood_pressure_diastolic ?? '--'}</strong></td>
                <td>${v.pulse_rate ? v.pulse_rate + ' bpm' : '--'}</td>
                <td>${v.temperature ? v.temperature + ' °F' : '--'}</td>
                <td>${v.respiratory_rate ? v.respiratory_rate + '/min' : '--'}</td>
                <td>${v.spo2 ? v.spo2 + '%' : '--'}</td>
                <td>${v.blood_sugar ? v.blood_sugar + ' mg/dL' : '--'}</td>
                <td>${v.weight ? v.weight + ' kg' : '--'}</td>
                <td>
                    ${v.is_abnormal ? '<span class="badge badge-danger">Critical Alert</span>' : '<span class="badge badge-success">Normal</span>'}
                </td>
                <td>${v.recorded_by || 'Staff Nurse'}</td>
                <td>
                    <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('vit-${v.id}')">
                        <i class="fa-solid fa-eye"></i> Details
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No vital signs recorded.</td></tr>';
    }
}

function renderEMRVitalsChart(vitals) {
    const canvas = document.getElementById('emrCsVitalsChart');
    if (!canvas) return;

    if (emrVitalsChartInstance) {
        emrVitalsChartInstance.destroy();
        emrVitalsChartInstance = null;
    }

    if (!window.Chart) {
        console.warn("Chart.js not available for EMR vitals");
        return;
    }

    if (!vitals || vitals.length === 0) {
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
    }

    const chronologicalVitals = [...vitals].sort((a, b) => {
        const d1 = `${a.reading_date} ${a.reading_time || '00:00:00'}`;
        const d2 = `${b.reading_date} ${b.reading_time || '00:00:00'}`;
        return d1.localeCompare(d2);
    });

    const labels = chronologicalVitals.map(v => `${v.reading_date} ${v.reading_time || ''}`.trim());
    const systolic = chronologicalVitals.map(v => v.blood_pressure_systolic ?? null);
    const diastolic = chronologicalVitals.map(v => v.blood_pressure_diastolic ?? null);
    const pulse = chronologicalVitals.map(v => v.pulse_rate ?? null);
    const temp = chronologicalVitals.map(v => v.temperature ?? null);
    const spo2 = chronologicalVitals.map(v => v.spo2 ?? null);

    emrVitalsChartInstance = new Chart(canvas, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'BP Systolic (mmHg)',
                    data: systolic,
                    borderColor: '#ef4444',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'BP Diastolic (mmHg)',
                    data: diastolic,
                    borderColor: '#f97316',
                    backgroundColor: 'rgba(249, 115, 22, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'Pulse (bpm)',
                    data: pulse,
                    borderColor: '#0284c7',
                    backgroundColor: 'rgba(2, 132, 199, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'Temp (°F)',
                    data: temp,
                    borderColor: '#8b5cf6',
                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'SpO2 (%)',
                    data: spo2,
                    borderColor: '#10b981',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        boxWidth: 12,
                        font: { size: 11 }
                    }
                },
                tooltip: {
                    backgroundColor: '#1e293b'
                }
            },
            scales: {
                y: {
                    beginAtZero: false,
                    grid: { color: '#f1f5f9' }
                },
                x: {
                    grid: { color: '#f8fafc' },
                    ticks: { font: { size: 10 } }
                }
            }
        }
    });
}

// -------------------------------------------------------------------------
// Subtab 8: Nursing Assessments (Section 8 / 10)
// -------------------------------------------------------------------------
function renderEMRAssessmentsTab(assessments) {
    const tbody = document.getElementById('emrCsAssessmentsTableBody');
    if (!tbody) return;
    if (assessments && assessments.length > 0) {
        tbody.innerHTML = assessments.map(a => `
            <tr>
                <td><strong>${a.assessment_no || '--'}</strong></td>
                <td>${a.assessment_date} ${a.assessment_time || ''}</td>
                <td><span class="badge badge-info">${a.assessment_type || 'General'}</span></td>
                <td>${a.chief_complaint || '--'}</td>
                <td><strong>${a.pain_score ?? 0}</strong>/10</td>
                <td><span class="badge ${a.fall_risk_level === 'High Risk' ? 'badge-danger' : 'badge-success'}">${a.fall_risk_level || 'Low'}</span></td>
                <td>${a.mobility_status || 'Independent'}</td>
                <td><span style="color:${a.allergies ? '#dc2626' : '#64748b'};">${a.allergies || 'None'}</span></td>
                <td>${a.nurse_name || 'Staff Nurse'}</td>
                <td><span class="badge badge-success">${a.status || 'Submitted'}</span></td>
                <td>
                    <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('asm-${a.id}')">
                        <i class="fa-solid fa-eye"></i> Details
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No nursing assessments recorded.</td></tr>';
    }
}

// -------------------------------------------------------------------------
// Subtab 9: Care Plans & Tasks (Section 8 / 10)
// -------------------------------------------------------------------------
function renderEMRCarePlansTab(carePlans, tasks) {
    const cpBody = document.getElementById('emrCsCarePlansTableBody');
    if (cpBody) {
        if (carePlans && carePlans.length > 0) {
            cpBody.innerHTML = carePlans.map(cp => {
                const planNo = cp.care_plan_no || cp.plan_no || '--';
                const need = cp.identified_need || cp.nursing_need || '--';
                const goal = cp.goal || cp.care_goal || '--';
                const interventions = cp.planned_intervention || cp.planned_interventions || '--';
                const staff = cp.created_by || cp.responsible_staff || 'Staff Nurse';
                const startDate = cp.start_date ? (typeof formatDisplayDate === 'function' ? formatDisplayDate(cp.start_date) : cp.start_date) : '--';
                const reviewDate = cp.review_date ? (typeof formatDisplayDate === 'function' ? formatDisplayDate(cp.review_date) : cp.review_date) : '--';

                return `
                <tr>
                    <td><strong>${planNo}</strong></td>
                    <td>${escapeHtml(need)}</td>
                    <td>${escapeHtml(goal)}</td>
                    <td>${escapeHtml(interventions)}</td>
                    <td>${startDate}</td>
                    <td>${reviewDate}</td>
                    <td><span class="badge ${cp.status === 'Active' ? 'badge-success' : 'badge-secondary'}">${cp.status || 'Active'}</span></td>
                    <td>${escapeHtml(staff)}</td>
                    <td>
                        <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRGenericRecordModal('Care Plan', ${JSON.stringify(cp).replace(/"/g, '&quot;')})">
                            <i class="fa-solid fa-eye"></i> Details
                        </button>
                    </td>
                </tr>
                `;
            }).join('');
        } else {
            cpBody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b;">No care plans created.</td></tr>';
        }
    }

    const tskBody = document.getElementById('emrCsTasksTableBody');
    if (tskBody) {
        if (tasks && tasks.length > 0) {
            tskBody.innerHTML = tasks.map(t => `
                <tr>
                    <td><strong>${t.task_no || '--'}</strong></td>
                    <td>${t.task_description || '--'}</td>
                    <td>${t.due_date} ${t.due_time || ''}</td>
                    <td><span class="badge ${t.priority === 'High' ? 'badge-danger' : 'badge-info'}">${t.priority || 'Routine'}</span></td>
                    <td>${t.assigned_nurse || 'Staff Nurse'}</td>
                    <td><span class="badge ${t.status === 'Completed' ? 'badge-success' : 'badge-warning'}">${t.status || 'Pending'}</span></td>
                    <td>${t.completion_notes || '--'}</td>
                    <td>
                        <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRGenericRecordModal('Nursing Task', ${JSON.stringify(t).replace(/"/g, '&quot;')})">
                            <i class="fa-solid fa-eye"></i> Details
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tskBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#64748b;">No nursing tasks scheduled.</td></tr>';
        }
    }
}

// -------------------------------------------------------------------------
// Subtab 10: Medication History (Section 12)
// -------------------------------------------------------------------------
function renderEMRMedicationsTab(prescriptions, medRequests, pharmacySales) {
    // A. Doctor Prescriptions
    const rxBody = document.getElementById('emrCsPrescriptionsTableBody');
    if (rxBody) {
        if (prescriptions && prescriptions.length > 0) {
            rxBody.innerHTML = prescriptions.map(p => {
                const meds = (p.items || []).map(i => `${i.medicine_name} (${i.dosage || ''} ${i.frequency || ''} ${i.duration || ''})`).join('<br>');
                return `
                    <tr>
                        <td><strong>${p.prescription_number || '--'}</strong></td>
                        <td>${p.prescription_date}</td>
                        <td>Dr. ${p.doctor_name || '--'}</td>
                        <td style="font-size:12.5px;">${meds || 'No items'}</td>
                        <td>${p.advice_instructions || '--'}</td>
                        <td><span class="badge badge-success">${p.status || 'Active'}</span></td>
                        <td>
                            <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('rx-${p.id}')">
                                <i class="fa-solid fa-eye"></i> View Rx
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            rxBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No doctor prescriptions on record.</td></tr>';
        }
    }

    // B. Nursing Medicine Requests
    const reqBody = document.getElementById('emrCsMedRequestsTableBody');
    if (reqBody) {
        if (medRequests && medRequests.length > 0) {
            reqBody.innerHTML = medRequests.map(m => {
                const items = (m.items || []).map(i => `${i.medicine_name} [Req: ${i.requested_quantity} ${i.unit || ''}]`).join(', ');
                return `
                    <tr>
                        <td><strong>${m.request_number || '--'}</strong></td>
                        <td>${m.request_date} ${m.request_time || ''}</td>
                        <td>${m.requested_by || 'Staff Nurse'}</td>
                        <td><span class="badge ${m.priority === 'Stat / Emergency' ? 'badge-danger' : 'badge-info'}">${m.priority || 'Routine'}</span></td>
                        <td style="font-size:12.5px;">${items || 'No items'}</td>
                        <td>${m.reason_notes || '--'}</td>
                        <td><span class="badge ${m.status === 'Approved' ? 'badge-success' : (m.status === 'Submitted' ? 'badge-warning' : 'badge-secondary')}">${m.status || 'Submitted'}</span></td>
                        <td>
                            <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('medreq-${m.id}')">
                                <i class="fa-solid fa-eye"></i> View Request
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            reqBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#64748b;">No nursing medicine requests on record.</td></tr>';
        }
    }

    // C. Pharmacy Dispensing History
    const phmBody = document.getElementById('emrCsPharmacySalesTableBody');
    if (phmBody) {
        if (pharmacySales && pharmacySales.length > 0) {
            phmBody.innerHTML = pharmacySales.map(s => {
                const items = (s.items || []).map(i => `${i.medicine_name} (Qty: ${i.quantity})`).join(', ');
                return `
                    <tr>
                        <td><strong>${s.invoice_number || '--'}</strong></td>
                        <td>${(s.sale_date || s.created_at || '').substring(0, 19).replace('T', ' ')}</td>
                        <td>${s.billed_by || 'Pharmacist'}</td>
                        <td style="font-size:12.5px;">${items || 'Medicines dispensed'}</td>
                        <td><strong>₹${Number(s.net_amount || 0).toLocaleString('en-IN')}</strong></td>
                        <td><span class="badge badge-success">${s.status || 'Completed'}</span></td>
                        <td>
                            <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('phm-${s.id}')">
                                <i class="fa-solid fa-eye"></i> Details
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            phmBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No pharmacy dispensing transactions recorded.</td></tr>';
        }
    }
}

// -------------------------------------------------------------------------
// Subtab 11: Laboratory Reports (Section 13)
// -------------------------------------------------------------------------
function renderEMRLabTab(labReports) {
    const labBody = document.getElementById('emrCsLabTableBody');
    if (!labBody) return;
    if (labReports && labReports.length > 0) {
        labBody.innerHTML = labReports.map(l => `
            <tr>
                <td><strong>${l.order_number}</strong></td>
                <td><strong>${l.investigation_name}</strong></td>
                <td>${l.service_date}</td>
                <td><span class="badge badge-info">Laboratory</span></td>
                <td>₹${Number(l.amount || 0).toLocaleString('en-IN')}</td>
                <td><span class="badge badge-success">${l.status || 'Completed'}</span></td>
                <td>
                    <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('inv-${l.id}')">
                        <i class="fa-solid fa-eye"></i> Report
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        labBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b; padding:20px;">No laboratory investigations recorded.</td></tr>';
    }
}

// -------------------------------------------------------------------------
// Subtab 12: Radiology Reports (Section 14)
// -------------------------------------------------------------------------
function renderEMRRadTab(radiologyReports) {
    const radBody = document.getElementById('emrCsRadTableBody');
    if (!radBody) return;
    if (radiologyReports && radiologyReports.length > 0) {
        radBody.innerHTML = radiologyReports.map(r => `
            <tr>
                <td><strong>${r.order_number}</strong></td>
                <td><strong>${r.investigation_name}</strong></td>
                <td>${r.service_date}</td>
                <td><span class="badge badge-info">Radiology</span></td>
                <td>₹${Number(r.amount || 0).toLocaleString('en-IN')}</td>
                <td><span class="badge badge-success">${r.status || 'Completed'}</span></td>
                <td>
                    <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('inv-${r.id}')">
                        <i class="fa-solid fa-eye"></i> Report
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        radBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b; padding:20px;">No radiology reports recorded.</td></tr>';
    }
}

// -------------------------------------------------------------------------
// Subtab 13: Procedures & OT (Section 15)
// -------------------------------------------------------------------------
function renderEMROtTab(otProcedures) {
    const tbody = document.getElementById('emrCsProceduresTableBody');
    if (!tbody) return;
    if (otProcedures && otProcedures.length > 0) {
        tbody.innerHTML = otProcedures.map(ot => `
            <tr>
                <td><strong>${ot.ot_no}</strong></td>
                <td>${ot.ot_date} ${ot.ot_time || ''}</td>
                <td><strong>${ot.operation_name || 'Surgical Procedure'}</strong></td>
                <td>${ot.surgeon_name ? 'Dr. ' + ot.surgeon_name : 'Surgeon'}</td>
                <td>${ot.room_name || 'OT Room'}</td>
                <td><span class="badge badge-info">${ot.operation_type || 'Elective'}</span></td>
                <td>${ot.diagnosis || '--'}</td>
                <td><span class="badge badge-warning">${ot.status || 'Scheduled'}</span></td>
                <td>
                    <button type="button" class="emr-btn" style="padding:3px 8px; font-size:11px;" onclick="showEMRRecordDetails('ot-${ot.ot_no}')">
                        <i class="fa-solid fa-eye"></i> Details
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b; padding:20px;">No surgical/OT procedures recorded.</td></tr>';
    }
}

// -------------------------------------------------------------------------
// Subtab 14: Other Records & Billing Summary
// -------------------------------------------------------------------------
function renderEMROtherTab(billing, transfers, discharge) {
    const totalBilled = Number(billing.total_billed || 0);
    const totalPaid = Number(billing.total_paid || 0);
    const balance = Number(billing.outstanding_balance || 0);

    const billEl = document.getElementById('emrCsBillTotalBilled');
    const paidEl = document.getElementById('emrCsBillTotalPaid');
    const balEl = document.getElementById('emrCsBillOutstanding');

    if (billEl) billEl.textContent = `₹${totalBilled.toLocaleString('en-IN')}`;
    if (paidEl) paidEl.textContent = `₹${totalPaid.toLocaleString('en-IN')}`;
    if (balEl) balEl.textContent = `₹${balance.toLocaleString('en-IN')}`;

    const tbody = document.getElementById('emrCsBillingServicesTableBody');
    const services = billing.services || [];
    if (tbody) {
        if (services.length > 0) {
            tbody.innerHTML = services.map(s => `
                <tr>
                    <td>${s.service_date}</td>
                    <td><strong>${s.service_name}</strong></td>
                    <td><span class="badge badge-info">${s.service_type || 'Service'}</span></td>
                    <td>₹${Number(s.amount || 0).toLocaleString('en-IN')}</td>
                    <td>₹${Number(s.paid_amount || 0).toLocaleString('en-IN')}</td>
                    <td><span class="badge ${s.status === 'Paid' ? 'badge-success' : 'badge-warning'}">${s.status || 'Billed'}</span></td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No services billed for this admission.</td></tr>';
        }
    }
}

// =========================================================================
// SUBTAB SWITCHING & ROUTING
// =========================================================================

function switchEMRCsSubTab(tabName) {
    document.querySelectorAll('.emr-cs-subtab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.emr-cs-subview').forEach(view => view.style.display = 'none');

    const tabMap = {
        'overview': { btn: 'btnEmrCsOverview', view: 'emrCsViewOverview' },
        'printReport': { btn: 'btnEmrCsPrintReport', view: 'emrCsViewPrintReport' },
        'timeline': { btn: 'btnEmrCsTimeline', view: 'emrCsViewTimeline' },
        'opd': { btn: 'btnEmrCsOpd', view: 'emrCsViewOpd' },
        'ipd': { btn: 'btnEmrCsIpd', view: 'emrCsViewIpd' },
        'doctor': { btn: 'btnEmrCsDoctor', view: 'emrCsViewDoctor' },
        'nursing': { btn: 'btnEmrCsNursing', view: 'emrCsViewNursing' },
        'vitals': { btn: 'btnEmrCsVitals', view: 'emrCsViewVitals' },
        'assessments': { btn: 'btnEmrCsAssessments', view: 'emrCsViewAssessments' },
        'carePlans': { btn: 'btnEmrCsCarePlans', view: 'emrCsViewCarePlans' },
        'medications': { btn: 'btnEmrCsMedications', view: 'emrCsViewMedications' },
        'lab': { btn: 'btnEmrCsLab', view: 'emrCsViewLab' },
        'rad': { btn: 'btnEmrCsRad', view: 'emrCsViewRad' },
        'procedures': { btn: 'btnEmrCsProcedures', view: 'emrCsViewProcedures' },
        'other': { btn: 'btnEmrCsOther', view: 'emrCsViewOther' }
    };

    const target = tabMap[tabName] || tabMap['overview'];
    const btnEl = document.getElementById(target.btn);
    const viewEl = document.getElementById(target.view);

    if (btnEl) btnEl.classList.add('active');
    if (viewEl) viewEl.style.display = 'block';

    if (tabName === 'printReport' && currentEMRClinicalSummaryData) {
        renderPrintableEMRReport(currentEMRClinicalSummaryData);
    } else if (tabName === 'vitals' && currentEMRClinicalSummaryData) {
        setTimeout(() => {
            renderEMRVitalsChart(currentEMRClinicalSummaryData.vitalSigns || []);
        }, 50);
    }
}

// =========================================================================
// DETAIL MODAL LOGIC
// =========================================================================

function showEMRRecordDetails(recordId) {
    if (!currentEMRClinicalSummaryData) return;

    let item = (currentEMRClinicalSummaryData.timeline || []).find(t => t.id === recordId);

    // Check nursing notes fallback
    if (!item && currentEMRClinicalSummaryData.nursingNotes) {
        const note = currentEMRClinicalSummaryData.nursingNotes.find(n => n.id === recordId);
        if (note) {
            item = {
                title: note.note_type,
                date_display: note.date_time,
                author: note.nurse_name,
                department: `${note.ward || ''} / Bed ${note.bed_number || ''}`,
                status: 'Recorded',
                status_class: 'badge-info',
                summary: note.note_content,
                icon: 'fa-user-nurse',
                icon_color: '#0284c7',
                details: note
            };
        }
    }

    // Check doctor follow-ups fallback
    if (!item && currentEMRClinicalSummaryData.doctorFollowUps) {
        const fu = currentEMRClinicalSummaryData.doctorFollowUps.find(f => `fu-${f.id}` === recordId || f.id === recordId);
        if (fu) {
            item = {
                title: 'Doctor Follow-up Instructions',
                date_display: fu.follow_up_date,
                author: fu.doctor_name ? `Dr. ${fu.doctor_name}` : 'Consultant Doctor',
                department: 'Clinical Department',
                status: fu.status || 'Active',
                status_class: 'badge-info',
                summary: `Instructions: ${fu.instructions || 'Review in OPD/Ward'}`,
                icon: 'fa-calendar-check',
                icon_color: '#8b5cf6',
                details: fu
            };
        }
    }

    // Check OPD visits fallback
    if (!item && currentEMRClinicalSummaryData.opdVisits) {
        const v = currentEMRClinicalSummaryData.opdVisits.find(o => `opd-${o.opd_number}` === recordId || o.opd_number === recordId);
        if (v) {
            item = {
                title: `OPD Visit #${v.opd_number}`,
                date_display: `${v.visit_date} ${v.visit_time || ''}`.trim(),
                author: v.doctor_name || 'OPD Consultant',
                department: v.department_name || 'OPD',
                status: 'Completed',
                status_class: 'badge-success',
                summary: `Dept: ${v.department_name || '--'} | Unit: ${v.unit || '--'} | Diagnosis: ${v.diagnosis || '--'} | Investigation: ${v.investigation || '--'} | Fee: ₹${v.registration_fee || 0}`,
                icon: 'fa-user-injured',
                icon_color: '#0284c7',
                details: v
            };
        }
    }

    if (!item) return;

    const modalTitle = document.getElementById('emrCsRecordModalTitle');
    const modalMeta = document.getElementById('emrCsRecordModalMeta');
    const modalBody = document.getElementById('emrCsRecordModalBody');

    if (modalTitle) {
        modalTitle.innerHTML = `<i class="fa-solid ${item.icon || 'fa-file-medical'}" style="color:${item.icon_color || '#0284c7'}; margin-right:8px;"></i> ${item.title}`;
    }
    if (modalMeta) {
        modalMeta.textContent = `Timestamp: ${item.date_display} | Author: ${item.author} | Dept: ${item.department}`;
    }

    if (modalBody) {
        const details = item.details || {};
        let detailsHtml = `
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 16px; margin-bottom:14px;">
                <div style="font-size:14px; font-weight:700; color:#1e293b; margin-bottom:4px;">${item.title}</div>
                <div style="font-size:12.5px; color:#64748b;">
                    <strong>Recorded Date/Time:</strong> ${item.date_display} &nbsp;|&nbsp;
                    <strong>Recorded By:</strong> ${item.author} &nbsp;|&nbsp;
                    <strong>Department:</strong> ${item.department} &nbsp;|&nbsp;
                    <strong>Status:</strong> <span class="cs-badge ${item.status_class || 'cs-badge-info'}">${item.status}</span>
                </div>
            </div>
            <div style="margin-bottom:14px; font-size:13.5px; line-height:1.6; color:#1e293b; padding:10px; background:#ffffff; border:1px solid #cbd5e1; border-radius:6px;">
                <strong>Clinical Summary:</strong><br>${item.summary}
            </div>
        `;

        if (details.items && details.items.length > 0) {
            detailsHtml += `
                <div style="margin-top:14px;">
                    <h4 style="margin:0 0 8px 0; font-size:13px; color:#334155; text-transform:uppercase;">Included Items</h4>
                    <table class="data-table" style="font-size:12px; width:100%; border-collapse:collapse;">
                        <thead>
                            <tr style="background:#f1f5f9; text-align:left;">
                                <th style="padding:6px; border:1px solid #e2e8f0;">Medicine Name</th>
                                <th style="padding:6px; border:1px solid #e2e8f0;">Strength / Form</th>
                                <th style="padding:6px; border:1px solid #e2e8f0;">Quantity / Unit</th>
                                <th style="padding:6px; border:1px solid #e2e8f0;">Instructions / Advice</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${details.items.map(it => `
                                <tr>
                                    <td style="padding:6px; border:1px solid #e2e8f0;"><strong>${it.medicine_name || '--'}</strong></td>
                                    <td style="padding:6px; border:1px solid #e2e8f0;">${it.strength || ''} ${it.dosage_form || ''}</td>
                                    <td style="padding:6px; border:1px solid #e2e8f0;">${it.requested_quantity || it.quantity || '--'} ${it.unit || ''}</td>
                                    <td style="padding:6px; border:1px solid #e2e8f0;">${it.instructions || it.dosage || it.frequency || '--'}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        modalBody.innerHTML = detailsHtml;
    }

    const modal = document.getElementById('emrCsRecordDetailModal');
    if (modal) modal.style.display = 'block';
}

function showEMRGenericRecordModal(title, recordObj) {
    const modalTitle = document.getElementById('emrCsRecordModalTitle');
    const modalMeta = document.getElementById('emrCsRecordModalMeta');
    const modalBody = document.getElementById('emrCsRecordModalBody');

    if (modalTitle) modalTitle.innerHTML = `<i class="fa-solid fa-info-circle" style="color:#0284c7; margin-right:8px;"></i> ${title} Details`;
    if (modalMeta) modalMeta.textContent = 'Record Details';

    if (modalBody) {
        modalBody.innerHTML = `
            <div style="max-height:400px; overflow-y:auto;">
                <table class="data-table" style="font-size:12.5px; width:100%; border-collapse:collapse;">
                    <tbody>
                        ${Object.entries(recordObj).map(([k, v]) => `
                            <tr>
                                <td style="width:35%; font-weight:600; color:#475569; text-transform:capitalize; padding:6px; border:1px solid #e2e8f0;">${k.replace(/_/g, ' ')}</td>
                                <td style="color:#0f172a; padding:6px; border:1px solid #e2e8f0;">${v !== null && v !== undefined ? String(v) : '--'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    const modal = document.getElementById('emrCsRecordDetailModal');
    if (modal) modal.style.display = 'block';
}

function closeEMRRecordDetailModal() {
    const modal = document.getElementById('emrCsRecordDetailModal');
    if (modal) modal.style.display = 'none';
}

// =========================================================================
// CONSOLIDATED PRINTABLE EMR REPORT & PDF EXPORT
// =========================================================================

function generateEMRReport() {
    viewEMRReport();
}

function viewEMRReport() {
    if (!currentEMRClinicalSummaryData) {
        showEMRToast('Please search and select a patient first to generate the complete EMR report.', 'warning');
        return;
    }
    renderPrintableEMRReport(currentEMRClinicalSummaryData);
    switchEMRCsSubTab('printReport');
    const container = document.getElementById('emrCsViewPrintReport');
    if (container) {
        container.scrollIntoView({ behavior: 'smooth' });
    }
    showEMRToast('Consolidated patient EMR report generated successfully.', 'info');
    logEMRAction('GENERATE_EMR_REPORT');
}

function printEMRReport() {
    if (!currentEMRClinicalSummaryData) {
        showEMRToast('Please search and select a patient first to print the EMR report.', 'warning');
        return;
    }
    renderPrintableEMRReport(currentEMRClinicalSummaryData);
    switchEMRCsSubTab('printReport');
    logEMRAction('PRINT_EMR_REPORT');
    setTimeout(() => {
        window.print();
    }, 200);
}

function saveEMRReportAsPDF() {
    if (!currentEMRClinicalSummaryData) {
        showEMRToast('Please search and select a patient first to save the EMR report as PDF.', 'warning');
        return;
    }
    renderPrintableEMRReport(currentEMRClinicalSummaryData);
    switchEMRCsSubTab('printReport');
    const patName = (currentEMRClinicalSummaryData.patient?.patient_name || 'Patient').replace(/[^a-zA-Z0-9_-]/g, '_');
    const encNo = (currentEMRClinicalSummaryData.encounterType === 'OPD' ? 
        (currentEMRClinicalSummaryData.opdVisit?.opd_number || 'OPD') : 
        (currentEMRClinicalSummaryData.admission?.ipd_number || 'IPD')).replace(/[^a-zA-Z0-9_-]/g, '_');
    
    const prevTitle = document.title;
    document.title = `EMR_Report_${patName}_${encNo}`;
    logEMRAction('EXPORT_EMR_PDF');
    showEMRToast('Opening print dialog. Select "Save as PDF" as Destination to download.', 'info');
    setTimeout(() => {
        window.print();
        setTimeout(() => {
            document.title = prevTitle;
        }, 1500);
    }, 250);
}

function printEMRClinicalSummary() {
    printEMRReport();
}

function logEMRAction(action) {
    if (!currentEMRClinicalSummaryData) return;
    try {
        const payload = {
            action,
            uhid: currentEMRClinicalSummaryData.patient?.uhid,
            encounterType: currentEMRClinicalSummaryData.encounterType,
            encounterNo: currentEMRClinicalSummaryData.encounterType === 'IPD' ? 
                currentEMRClinicalSummaryData.admission?.ipd_number : 
                currentEMRClinicalSummaryData.opdVisit?.opd_number,
            patientName: currentEMRClinicalSummaryData.patient?.patient_name
        };
        fetch('/api/emr/audit-log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).catch(() => {});
    } catch(e) {}
}

function renderPrintableEMRReport(data) {
    const container = document.getElementById('emrPrintableReportContainer');
    if (!container) return;

    if (!data) {
        container.innerHTML = '<div style="padding:40px; text-align:center; color:#64748b;">No patient medical record loaded.</div>';
        return;
    }

    const pat = data.patient || {};
    const adm = data.admission;
    const opd = data.opdVisit;
    const isIPD = data.encounterType === 'IPD';
    const isDischarged = isIPD && adm && (adm.status === 'Discharged' || !!adm.discharge_date || !!data.discharge);
    const encounterNo = isIPD ? (adm?.ipd_number || '--') : (opd?.opd_number || '--');
    const encounterDate = isIPD ? (adm?.admission_date || '--') : (`${opd?.visit_date || '--'} ${opd?.visit_time || ''}`);
    const doctorName = isIPD ? (adm?.doctor_name || '--') : (opd?.doctor_name || 'OPD Consultant');
    const deptName = isIPD ? (adm?.department_name || '--') : (opd?.department_name || '--');
    const reportGenDate = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    const user = document.getElementById('displayUser')?.textContent?.trim() || 'Medical Records Dept';

    // Extract discharge/encounter medication items for final section
    let dischargeMedsRows = '';
    const allPrescriptionItems = [];
    (data.prescriptions || []).forEach(p => {
        (p.items || []).forEach(it => allPrescriptionItems.push({ ...it, docName: p.doctor_name, presDate: p.prescription_date }));
    });
    if (allPrescriptionItems.length > 0) {
        dischargeMedsRows = allPrescriptionItems.map((it, idx) => `
            <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td><strong>${it.medicine_name || it.item_name || '--'}</strong></td>
                <td>${it.medicine_type || it.dosage_form || it.route || 'Oral'}</td>
                <td>${it.dosage || it.dose || '--'}</td>
                <td>${it.frequency || '--'}</td>
                <td>${it.duration || '--'}</td>
                <td>${it.instructions || it.special_instructions || 'As advised'}</td>
            </tr>
        `).join('');
    }

    let html = `
    <div class="emr-report-wrapper">
        <!-- ============================================================= -->
        <!-- PAGE 1: COVER AND PATIENT DETAILS                             -->
        <!-- ============================================================= -->
        <div class="emr-report-page">
            <div class="emr-report-header">
                <div class="emr-report-header-left">
                    <div class="emr-report-logo">
                        <i class="fa-solid fa-hospital"></i>
                    </div>
                    <div>
                        <div class="emr-report-hospital-title">MAHATMA GANDHI UNIVERSITY HOSPITAL</div>
                        <div class="emr-report-hospital-sub">
                            Multi-Super-Speciality Healthcare, Research &amp; Teaching Hospital<br>
                            NABH &amp; NABL Accredited | 24x7 Emergency, Trauma, ICU &amp; Inpatient Care
                        </div>
                    </div>
                </div>
                <div class="emr-report-doc-title">
                    <h2>PATIENT MEDICAL RECORD &amp; EMR REPORT</h2>
                    <div>Consolidated Electronic Medical Record</div>
                    <div style="font-weight:600; color:#0369a1; margin-top:2px;">Encounter: ${encounterNo} (${isIPD ? 'IPD' : 'OPD'})</div>
                </div>
            </div>

            <!-- Report Status Notification -->
            <div style="margin-bottom:16px;">
                ${isIPD ? (
                    isDischarged ?
                    `<div style="background:#dcfce7; border:2px solid #16a34a; color:#166534; padding:10px 14px; border-radius:6px; font-weight:700; text-align:center; font-size:13px;">
                        <i class="fa-solid fa-circle-check"></i> DISCHARGED INPATIENT ENCOUNTER &mdash; Comprehensive Admission Record (${formatGlobalDate(adm?.admission_date) || '--'} to ${formatGlobalDate(adm?.discharge_date || data.discharge?.discharge_date) || '--'})
                    </div>` :
                    `<div style="background:#fef3c7; border:2px solid #f59e0b; color:#92400e; padding:10px 14px; border-radius:6px; font-weight:700; text-align:center; font-size:13px;">
                        <i class="fa-solid fa-triangle-exclamation"></i> CURRENTLY ADMITTED &mdash; Interim Electronic Medical Record (Under Active Inpatient Treatment; Not a Final Discharge Record)
                    </div>`
                ) : `
                    <div style="background:#e0f2fe; border:2px solid #0284c7; color:#0369a1; padding:10px 14px; border-radius:6px; font-weight:700; text-align:center; font-size:13px;">
                        <i class="fa-solid fa-stethoscope"></i> OUTPATIENT MEDICAL RECORD &mdash; OPD Visit ${encounterNo} on ${formatGlobalDate(opd?.visit_date) || '--'}
                    </div>
                `}
            </div>

            <!-- Patient Demographic Identification -->
            <div class="emr-report-box">
                <div class="emr-report-box-title">
                    <i class="fa-solid fa-id-card"></i> Patient Identification &amp; Demographics
                </div>
                <div class="emr-report-grid-4">
                    <div>
                        <div class="emr-report-lbl">Patient Full Name</div>
                        <div class="emr-report-val" style="font-size:14px; color:#0369a1;">${pat.patient_name || '--'}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">UHID / Patient ID</div>
                        <div class="emr-report-val">${pat.uhid || '--'}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">Age / Gender</div>
                        <div class="emr-report-val">${pat.age || '--'} ${pat.age_unit || 'Yrs'} / ${pat.gender || '--'}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">Blood Group</div>
                        <div class="emr-report-val">${pat.blood_group || 'Not recorded'}</div>
                    </div>

                    <div>
                        <div class="emr-report-lbl">IPD Number</div>
                        <div class="emr-report-val">${adm?.ipd_number || (isIPD ? encounterNo : 'N/A (OPD)')}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">OPD Reg. Number</div>
                        <div class="emr-report-val">${opd?.opd_number || (!isIPD ? encounterNo : 'N/A (IPD)')}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">Contact Mobile</div>
                        <div class="emr-report-val">${pat.phone || 'Not recorded'}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">Known Allergies</div>
                        <div class="emr-report-val" style="color:#dc2626;">${pat.known_allergies || 'None recorded'}</div>
                    </div>

                    <div style="grid-column: span 2;">
                        <div class="emr-report-lbl">Permanent / Local Address</div>
                        <div class="emr-report-val">${[pat.address, pat.city, pat.state].filter(Boolean).join(', ') || 'Not recorded'}</div>
                    </div>
                    <div style="grid-column: span 2;">
                        <div class="emr-report-lbl">Guardian / Relation</div>
                        <div class="emr-report-val">${pat.guardian_name ? `${pat.guardian_name} (${pat.guardian_relation || 'Guardian'})` : 'Not recorded'}</div>
                    </div>
                </div>
            </div>

            <!-- Encounter & Admission Information -->
            <div class="emr-report-box">
                <div class="emr-report-box-title">
                    <i class="fa-solid fa-hospital-user"></i> Encounter Details &amp; Attending Care Team
                </div>
                <div class="emr-report-grid-3">
                    <div>
                        <div class="emr-report-lbl">${isIPD ? 'Admission Date &amp; Time' : 'OPD Visit Date &amp; Time'}</div>
                        <div class="emr-report-val">${encounterDate}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">${isIPD ? 'Discharge Date &amp; Time' : 'Encounter Status'}</div>
                        <div class="emr-report-val">${isIPD ? (adm?.discharge_date || data.discharge?.discharge_date || 'Currently Admitted') : 'Consultation Completed'}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">Clinical Department</div>
                        <div class="emr-report-val">${deptName}</div>
                    </div>

                    <div>
                        <div class="emr-report-lbl">Attending Consultant Doctor</div>
                        <div class="emr-report-val" style="color:#0369a1;">Dr. ${doctorName}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">${isIPD ? 'Ward / Bed Number' : 'OPD Unit / Room'}</div>
                        <div class="emr-report-val">${isIPD ? `${adm?.ward || '--'} / Bed ${adm?.bed_number || '--'}` : (opd?.unit || 'OPD Clinic')}</div>
                    </div>
                    <div>
                        <div class="emr-report-lbl">Report Generation Date</div>
                        <div class="emr-report-val">${reportGenDate}</div>
                    </div>
                </div>
            </div>

            <!-- Report Overview Summary Cards -->
            <div style="display:grid; grid-template-columns: repeat(4, 1fr); gap:10px; margin-top:14px; text-align:center;">
                <div style="border:1px solid #cbd5e1; border-radius:6px; padding:8px; background:#f8fafc;">
                    <div style="font-size:10.5px; color:#64748b; font-weight:600;">DOCTOR NOTES</div>
                    <div style="font-size:16px; font-weight:700; color:#0f172a;">${(data.doctorNotes?.rounds?.length || 0) + (data.doctorNotes?.consultations?.length || 0) + (data.doctorNotes?.followUps?.length || 0)}</div>
                </div>
                <div style="border:1px solid #cbd5e1; border-radius:6px; padding:8px; background:#f8fafc;">
                    <div style="font-size:10.5px; color:#64748b; font-weight:600;">PRESCRIPTIONS</div>
                    <div style="font-size:16px; font-weight:700; color:#0891b2;">${(data.prescriptions || []).length}</div>
                </div>
                <div style="border:1px solid #cbd5e1; border-radius:6px; padding:8px; background:#f8fafc;">
                    <div style="font-size:10.5px; color:#64748b; font-weight:600;">LAB / RAD INVESTIGATIONS</div>
                    <div style="font-size:16px; font-weight:700; color:#16a34a;">${(data.labReports || []).length + (data.radiologyReports || []).length}</div>
                </div>
                <div style="border:1px solid #cbd5e1; border-radius:6px; padding:8px; background:#f8fafc;">
                    <div style="font-size:10.5px; color:#64748b; font-weight:600;">VITALS RECORDED</div>
                    <div style="font-size:16px; font-weight:700; color:#dc2626;">${(data.vitalSigns || []).length}</div>
                </div>
            </div>

            <!-- Page 1 Running Footer -->
            <div class="emr-report-running-footer">
                <div>Report Generated: ${reportGenDate} &bull; Prepared by: ${user}</div>
                <div>Page 1 &bull; Patient Demographics &amp; Cover</div>
            </div>
        </div>

        <!-- ============================================================= -->
        <!-- PAGE 2: CLINICAL SUMMARY                                      -->
        <!-- ============================================================= -->
        <div class="emr-report-page">
            <div class="emr-report-running-header">
                <div><strong>MAHATMA GANDHI UNIVERSITY HOSPITAL</strong> &bull; Complete Medical Record</div>
                <div>Patient: <strong>${pat.patient_name || '--'}</strong> | ${isIPD ? 'IPD' : 'OPD'}: <strong>${encounterNo}</strong> | UHID: <strong>${pat.uhid || '--'}</strong></div>
            </div>

            <div class="emr-report-section-heading">
                <span><i class="fa-solid fa-file-waveform"></i> Clinical Summary &amp; Diagnostic Formulation</span>
                <span style="font-size:11px; font-weight:normal; text-transform:none;">Encounter: ${encounterNo}</span>
            </div>

            <div class="emr-report-box" style="background:#ffffff;">
                <div style="margin-bottom:12px;">
                    <strong style="color:#0369a1; font-size:12.5px; display:block; margin-bottom:4px;">1. Reason for Visit / Admission &amp; Chief Complaints:</strong>
                    <div style="font-size:12px; color:#1e293b; line-height:1.5; padding-left:8px;">
                        ${isIPD ? (data.nursingAssessments?.find(a => a.chief_complaint)?.chief_complaint || adm?.provisional_diagnosis || 'Inpatient admission for specialized evaluation and management.') : (opd?.chief_complaints || opd?.diagnosis || 'Outpatient consultation and diagnostic evaluation.')}
                    </div>
                </div>

                <div style="margin-bottom:12px;">
                    <strong style="color:#0369a1; font-size:12.5px; display:block; margin-bottom:4px;">2. Principal &amp; Final Diagnoses:</strong>
                    <div style="font-size:12px; color:#1e293b; line-height:1.5; padding-left:8px;">
                        <strong>Primary Diagnosis:</strong> ${isIPD ? (data.discharge?.final_diagnosis || adm?.provisional_diagnosis || 'Under evaluation') : (opd?.primary_diagnosis || opd?.diagnosis || 'General clinical diagnosis')}
                        ${data.discharge?.icd_code ? `<br><strong>ICD Code:</strong> ${data.discharge.icd_code}` : ''}
                        ${adm?.provisional_diagnosis && isIPD ? `<br><strong>Provisional Diagnosis at Admission:</strong> ${adm.provisional_diagnosis}` : ''}
                    </div>
                </div>

                <div style="margin-bottom:12px;">
                    <strong style="color:#0369a1; font-size:12.5px; display:block; margin-bottom:4px;">3. Relevant Past Medical History &amp; Allergies:</strong>
                    <div style="font-size:12px; color:#1e293b; line-height:1.5; padding-left:8px;">
                        <strong>Known Allergies:</strong> ${pat.known_allergies || 'None recorded'}<br>
                        <strong>Blood Group:</strong> ${pat.blood_group || 'Not recorded'}<br>
                        <strong>Prior Hospital Encounters:</strong> ${data.allAdmissions?.length || 0} IPD Admissions, ${data.allOpdVisits?.length || 0} OPD Visits documented in HIMS.
                    </div>
                </div>

                <div style="margin-bottom:12px;">
                    <strong style="color:#0369a1; font-size:12.5px; display:block; margin-bottom:4px;">4. Major Treatments, Procedures &amp; Interventions:</strong>
                    <div style="font-size:12px; color:#1e293b; line-height:1.5; padding-left:8px;">
                        ${(data.otProcedures && data.otProcedures.length > 0) ?
                            data.otProcedures.map(ot => `&bull; Operation: <strong>${ot.operation_name || 'Surgical Procedure'}</strong> (OT #${ot.ot_no}, Date: ${formatGlobalDate(ot.ot_date)}, Surgeon: Dr. ${ot.surgeon_name || '--'}, Room: ${ot.room_name || '--'})`).join('<br>') :
                            'No surgical OT procedures recorded for this encounter.'
                        }
                    </div>
                </div>

                <div style="margin-bottom:12px;">
                    <strong style="color:#0369a1; font-size:12.5px; display:block; margin-bottom:4px;">5. Summary of Hospital Course &amp; Important Clinical Events:</strong>
                    <div style="font-size:12px; color:#1e293b; line-height:1.5; padding-left:8px;">
                        ${isIPD ? `Patient was admitted to ${adm?.ward || 'Ward'} (Bed ${adm?.bed_number || '--'}) under Dr. ${adm?.doctor_name || '--'} on ${adm?.admission_date || '--'}. Managed with active inpatient nursing, daily rounds, diagnostic investigations, and physician orders. ${(data.transfers || []).length > 0 ? `Transfers: ${data.transfers.length} ward/bed transfer(s) documented.` : ''}` : `Patient attended OPD Clinic under Dr. ${opd?.doctor_name || 'Consultant'} on ${opd?.visit_date || '--'}. Outpatient consultation performed and medical prescription issued.`}
                    </div>
                </div>

                <div>
                    <strong style="color:#0369a1; font-size:12.5px; display:block; margin-bottom:4px;">6. Current Discharge / Encounter Status:</strong>
                    <div style="font-size:12px; color:#1e293b; line-height:1.5; padding-left:8px;">
                        ${isIPD ? (
                            isDischarged ?
                            `<strong>Status:</strong> Discharged on ${adm?.discharge_date || data.discharge?.discharge_date || '--'}. Condition on discharge: ${data.discharge?.condition_on_discharge || 'Satisfactory / Improved'}. Status: ${data.discharge?.discharge_status || 'Routine Discharge'}.` :
                            `<strong>Status:</strong> CURRENTLY ADMITTED. Inpatient medical treatment is currently ongoing.`
                        ) : '<strong>Status:</strong> Outpatient visit completed.'}
                    </div>
                </div>
            </div>

            <!-- Page 2 Running Footer -->
            <div class="emr-report-running-footer">
                <div>Report Generated: ${reportGenDate} &bull; Prepared by: ${user}</div>
                <div>Page 2 &bull; Clinical Summary</div>
            </div>
        </div>

        <!-- ============================================================= -->
        <!-- DETAILED CLINICAL RECORDS SECTION                             -->
        <!-- ============================================================= -->
        <div class="emr-report-page">
            <div class="emr-report-running-header">
                <div><strong>MAHATMA GANDHI UNIVERSITY HOSPITAL</strong> &bull; Detailed Clinical Documentation</div>
                <div>Patient: <strong>${pat.patient_name || '--'}</strong> | ${isIPD ? 'IPD' : 'OPD'}: <strong>${encounterNo}</strong> | UHID: <strong>${pat.uhid || '--'}</strong></div>
            </div>

            <!-- SECTION 1: DOCTOR PROGRESS NOTES & ROUNDS -->
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-user-doctor"></i> 1. Doctor Progress Notes, Daily Rounds &amp; Consultations</span>
                    <span>Total: ${(data.doctorNotes?.rounds?.length || 0) + (data.doctorNotes?.consultations?.length || 0)}</span>
                </div>
                ${renderDoctorNotesTable(data.doctorNotes)}
            </div>

            <!-- SECTION 2: NURSING ASSESSMENTS & NOTES (IPD) -->
            ${isIPD ? `
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-user-nurse"></i> 2. Nursing Assessments &amp; Inpatient Care Notes</span>
                    <span>Total: ${(data.nursingNotes || []).length + (data.nursingAssessments || []).length}</span>
                </div>
                ${renderNursingNotesTable(data.nursingNotes, data.nursingAssessments)}
            </div>
            ` : ''}

            <!-- SECTION 3: VITAL SIGNS HISTORY -->
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-heart-pulse"></i> ${isIPD ? '3' : '2'}. Vital Signs Chronological History</span>
                    <span>Readings: ${(data.vitalSigns || []).length}</span>
                </div>
                ${renderVitalsTable(data.vitalSigns)}
            </div>

            <!-- SECTION 4: MEDICATION RECORDS -->
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-prescription"></i> ${isIPD ? '4' : '3'}. Medication Records &amp; Prescriptions</span>
                    <span>Prescriptions: ${(data.prescriptions || []).length}</span>
                </div>
                ${renderMedicationTables(data.prescriptions, data.medicineRequests, data.pharmacySales)}
            </div>

            <!-- SECTION 5: LABORATORY INVESTIGATION REPORTS -->
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-flask"></i> ${isIPD ? '5' : '4'}. Laboratory Investigation Reports</span>
                    <span>Tests: ${(data.labReports || []).length}</span>
                </div>
                ${renderLabReportsTable(data.labReports)}
            </div>

            <!-- SECTION 6: RADIOLOGY INVESTIGATION REPORTS -->
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-xray"></i> ${isIPD ? '6' : '5'}. Radiology Diagnostic Reports</span>
                    <span>Studies: ${(data.radiologyReports || []).length}</span>
                </div>
                ${renderRadReportsTable(data.radiologyReports)}
            </div>

            <!-- SECTION 7: PROCEDURES & OT RECORDS -->
            ${(data.otProcedures && data.otProcedures.length > 0) ? `
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-syringe"></i> ${isIPD ? '7' : '6'}. Surgical Operations &amp; Procedure Records</span>
                    <span>Procedures: ${data.otProcedures.length}</span>
                </div>
                ${renderOTProceduresTable(data.otProcedures)}
            </div>
            ` : ''}

            <!-- SECTION 8: INPATIENT / OPD BILLING SUMMARY -->
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-receipt"></i> Financial &amp; Billing Summary</span>
                    <span>Outstanding: ₹${Number(data.billingSummary?.outstanding_balance || 0).toLocaleString('en-IN')}</span>
                </div>
                ${renderBillingTable(data.billingSummary)}
            </div>

            <!-- SECTION 9: HISTORICAL OPD (IF INCLUDED) -->
            ${(data.previousOpdVisits && data.previousOpdVisits.length > 0) ? `
            <div class="emr-report-section">
                <div class="emr-report-section-heading">
                    <span><i class="fa-solid fa-history"></i> Previous Historical OPD Visits</span>
                    <span>Visits: ${data.previousOpdVisits.length}</span>
                </div>
                ${renderPrevOpdTable(data.previousOpdVisits)}
            </div>
            ` : ''}

            <!-- Detailed Records Running Footer -->
            <div class="emr-report-running-footer">
                <div>Report Generated: ${reportGenDate} &bull; Prepared by: ${user}</div>
                <div>Detailed Clinical Records &bull; Chronological History</div>
            </div>
        </div>

        <!-- ============================================================= -->
        <!-- FINAL SECTION: DISCHARGE SUMMARY / ADVICE & SIGNATORIES      -->
        <!-- ============================================================= -->
        <div class="emr-report-page" style="page-break-before:always;">
            <div class="emr-report-running-header">
                <div><strong>MAHATMA GANDHI UNIVERSITY HOSPITAL</strong> &bull; Discharge &amp; Attestation</div>
                <div>Patient: <strong>${pat.patient_name || '--'}</strong> | ${isIPD ? 'IPD' : 'OPD'}: <strong>${encounterNo}</strong> | UHID: <strong>${pat.uhid || '--'}</strong></div>
            </div>

            <div class="emr-report-section-heading">
                <span><i class="fa-solid fa-file-contract"></i> Discharge Summary, Clinical Advice &amp; Follow-Up</span>
                <span>Encounter: ${encounterNo}</span>
            </div>

            <div class="emr-report-box" style="background:#ffffff;">
                ${isIPD ? (
                    isDischarged ? (
                        data.discharge ? `
                        <div style="margin-bottom:12px;">
                            <strong style="color:#0369a1; font-size:12.5px;">Final Diagnosis at Discharge:</strong>
                            <div style="font-size:12px; margin-top:3px;">${data.discharge.final_diagnosis || adm?.provisional_diagnosis || 'Diagnosis on record'} ${data.discharge.icd_code ? `(ICD-10: ${data.discharge.icd_code})` : ''}</div>
                        </div>
                        <div style="margin-bottom:12px;">
                            <strong style="color:#0369a1; font-size:12.5px;">Condition at Discharge:</strong>
                            <div style="font-size:12px; margin-top:3px;">${data.discharge.condition_on_discharge || 'Satisfactory / Stable / Improved'}</div>
                        </div>
                        <div style="margin-bottom:12px;">
                            <strong style="color:#0369a1; font-size:12.5px;">Discharge Advice &amp; Instructions:</strong>
                            <div style="font-size:12px; margin-top:3px;">${data.discharge.discharge_instructions || data.discharge.remark || 'Continue prescribed medications, rest, and follow dietary restrictions.'}</div>
                        </div>
                        <div style="margin-bottom:12px;">
                            <strong style="color:#0369a1; font-size:12.5px;">Follow-up Schedule:</strong>
                            <div style="font-size:12px; margin-top:3px;">${data.discharge.follow_up_instructions || 'Review in OPD after 7 days or SOS in Emergency.'}</div>
                        </div>
                        ` : `
                        <div style="background:#fef2f2; border:1px solid #ef4444; padding:10px 12px; border-radius:4px; color:#991b1b; font-size:12px; margin-bottom:12px;">
                            <strong><i class="fa-solid fa-triangle-exclamation"></i> Incomplete Electronic Discharge Documentation:</strong><br>
                            Patient is recorded as Discharged on ${adm?.discharge_date || '--'}, but a formal electronic Discharge Summary document has not been filed in the Discharge module. The available clinical notes, vitals, prescriptions, and diagnostic records prior to discharge are compiled in this report.
                        </div>
                        <div style="margin-bottom:12px;">
                            <strong style="color:#0369a1; font-size:12.5px;">Follow-up Advice:</strong>
                            <div style="font-size:12px; margin-top:3px;">Review in OPD clinic as advised by attending consultant Dr. ${doctorName}.</div>
                        </div>
                        `
                    ) : `
                    <div style="background:#fef3c7; border:1px solid #f59e0b; padding:10px 12px; border-radius:4px; color:#92400e; font-size:12px; margin-bottom:12px;">
                        <strong><i class="fa-solid fa-triangle-exclamation"></i> CURRENTLY ADMITTED INPATIENT:</strong><br>
                        Patient is currently admitted under active inpatient care. This report represents an interim clinical summary compiled up to ${reportGenDate}. A final discharge summary, condition assessment, and discharge medications will be generated upon formal medical discharge.
                    </div>
                    `
                ) : `
                    <div style="margin-bottom:12px;">
                        <strong style="color:#0369a1; font-size:12.5px;">Outpatient Advice &amp; Treatment Plan:</strong>
                        <div style="font-size:12px; margin-top:3px;">
                            ${data.prescriptions?.[0]?.advice_instructions || 'Take medications as directed. Maintain adequate hydration and rest.'}
                        </div>
                    </div>
                    <div style="margin-bottom:12px;">
                        <strong style="color:#0369a1; font-size:12.5px;">Follow-up Instructions:</strong>
                        <div style="font-size:12px; margin-top:3px;">
                            ${data.doctorFollowUps?.[0]?.instructions || 'Review in OPD clinic after completing prescribed course or SOS in Emergency.'}
                        </div>
                    </div>
                `}

                <!-- Discharge / Continuation Medications Table -->
                <div style="margin-top:14px; margin-bottom:8px;">
                    <strong style="color:#0369a1; font-size:12.5px; display:block; margin-bottom:4px;">
                        <i class="fa-solid fa-pills"></i> ${isIPD ? 'Discharge / Active Medications List' : 'Prescribed Outpatient Medications'}:
                    </strong>
                    ${dischargeMedsRows ? `
                    <table class="emr-report-table" style="margin-top:4px;">
                        <thead>
                            <tr>
                                <th style="width:30px; text-align:center;">#</th>
                                <th>Medicine Name</th>
                                <th>Form / Route</th>
                                <th>Dosage</th>
                                <th>Frequency</th>
                                <th>Duration</th>
                                <th>Instructions</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${dischargeMedsRows}
                        </tbody>
                    </table>
                    ` : `
                    <div style="font-size:11.5px; color:#64748b; font-style:italic; padding:4px 0;">
                        No specific medications electronically recorded for this encounter.
                    </div>
                    `}
                </div>
            </div>

            <!-- Legal Disclaimer & Authenticity Statement -->
            <div class="emr-report-disclaimer">
                <strong>IMPORTANT NOTICE &amp; ELECTRONIC RECORD DISCLAIMER:</strong><br>
                This consolidated Electronic Medical Record (EMR) report compiles all electronic clinical, diagnostic, nursing, medication, and billing records captured in the MGU Hospital Information Management System (HIMS) for the selected encounter (${encounterNo}). It does not substitute for handwritten paper documents, statutory consent forms, external diagnostic media, or unintegrated external clinic records. Legal certified copies for medicolegal purposes must be officially verified and stamped by the Central Medical Records Department (MRD).
            </div>

            <!-- Signatory Area -->
            <div class="emr-report-sign-area">
                <div class="emr-report-sign-block">
                    <div class="emr-report-sign-line"></div>
                    <strong>Prepared By</strong><br>
                    <span style="font-size:11px; color:#64748b;">${user}</span><br>
                    <span style="font-size:10px; color:#94a3b8;">${reportGenDate}</span>
                </div>
                <div class="emr-report-sign-block">
                    <div class="emr-report-sign-line"></div>
                    <strong>Attending Physician / Consultant</strong><br>
                    <span style="font-size:11px; color:#64748b;">Dr. ${doctorName}</span><br>
                    <span style="font-size:10px; color:#94a3b8;">${deptName}</span>
                </div>
                <div class="emr-report-sign-block">
                    <div class="emr-report-sign-line"></div>
                    <strong>Medical Records Officer (MRO)</strong><br>
                    <span style="font-size:11px; color:#64748b;">Authorized Signatory</span><br>
                    <span style="font-size:10px; color:#94a3b8;">Central MRD, MGU Hospital</span>
                </div>
            </div>

            <!-- Running Footer Final Section -->
            <div class="emr-report-running-footer">
                <div>Report Generated: ${reportGenDate} &bull; Prepared by: ${user}</div>
                <div>MGU Hospital HIMS &bull; Confidential Patient Medical Record &bull; Page End</div>
            </div>
        </div>
    </div>
    `;

    container.innerHTML = html;
}

function renderDoctorNotesTable(doctorNotes) {
    const rounds = (doctorNotes && doctorNotes.rounds) || [];
    const consults = (doctorNotes && doctorNotes.consultations) || [];
    const followUps = (doctorNotes && doctorNotes.followUps) || [];

    if (rounds.length === 0 && consults.length === 0 && followUps.length === 0) {
        return '<div style="padding:10px; color:#64748b; font-style:italic;">No electronic doctor progress notes recorded for this encounter.</div>';
    }

    let rows = '';
    rounds.forEach(r => {
        rows += `
            <tr>
                <td>${r.round_date} ${r.round_time || ''}</td>
                <td><strong>Dr. ${r.doctor_name || '--'}</strong></td>
                <td><span class="badge badge-info">${r.round_no || 'Doctor Round'}</span></td>
                <td><strong>Status:</strong> ${r.clinical_status || 'Stable'}<br><strong>Plan:</strong> ${r.treatment_plan || '--'}</td>
                <td>${r.instructions_for_nurse || 'Monitor vitals'}</td>
            </tr>
        `;
    });
    consults.forEach(c => {
        rows += `
            <tr>
                <td>${c.consultation_date} ${c.consultation_time || ''}</td>
                <td><strong>Dr. ${c.doctor_name || '--'}</strong></td>
                <td><span class="badge badge-success">Consultation</span></td>
                <td><strong>Diagnosis:</strong> ${c.diagnosis_description || c.chief_complaint || '--'}</td>
                <td>${c.treatment_plan || '--'}</td>
            </tr>
        `;
    });
    followUps.forEach(f => {
        rows += `
            <tr>
                <td>${f.follow_up_date || f.created_at || '--'}</td>
                <td><strong>Dr. ${f.doctor_name || '--'}</strong></td>
                <td><span class="badge badge-secondary">Follow-Up Advice</span></td>
                <td>${f.instructions || 'Routine review'}</td>
                <td>Review on: ${f.follow_up_date || '--'}</td>
            </tr>
        `;
    });

    return `
        <table class="emr-report-table">
            <thead>
                <tr>
                    <th style="width:130px;">Date &amp; Time</th>
                    <th style="width:150px;">Doctor</th>
                    <th style="width:110px;">Type</th>
                    <th>Clinical Assessment / Diagnosis</th>
                    <th>Treatment Plan / Instructions</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
    `;
}

function renderNursingNotesTable(nursingNotes, nursingAssessments) {
    const notes = nursingNotes || [];
    const asms = nursingAssessments || [];

    if (notes.length === 0 && asms.length === 0) {
        return '<div style="padding:10px; color:#64748b; font-style:italic;">No electronic nursing care notes recorded for this encounter.</div>';
    }

    let rows = '';
    asms.forEach(a => {
        rows += `
            <tr>
                <td>${a.assessment_date} ${a.assessment_time || ''}</td>
                <td><strong>${a.nurse_name || 'Staff Nurse'}</strong></td>
                <td><span class="badge badge-info">Admission Assessment</span></td>
                <td>
                    <strong>Chief Complaint:</strong> ${a.chief_complaint || 'None'}<br>
                    <strong>Care Plan:</strong> ${a.nursing_care_notes || '--'}
                </td>
            </tr>
        `;
    });
    notes.forEach(n => {
        rows += `
            <tr>
                <td>${n.date_time}</td>
                <td><strong>${n.nurse_name || 'Staff Nurse'}</strong></td>
                <td><span class="badge badge-secondary">${n.note_type || 'Care Note'}</span></td>
                <td>${n.note_content || '--'}</td>
            </tr>
        `;
    });

    return `
        <table class="emr-report-table">
            <thead>
                <tr>
                    <th style="width:130px;">Date &amp; Time</th>
                    <th style="width:140px;">Nurse</th>
                    <th style="width:140px;">Type</th>
                    <th>Nursing Observations &amp; Interventions</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
    `;
}

function renderVitalsTable(vitalSigns) {
    if (!vitalSigns || vitalSigns.length === 0) {
        return '<div style="padding:10px; color:#64748b; font-style:italic;">No vital signs recorded for this encounter.</div>';
    }

    return `
        <table class="emr-report-table">
            <thead>
                <tr>
                    <th>Date &amp; Time</th>
                    <th>BP (mmHg)</th>
                    <th>Pulse (bpm)</th>
                    <th>Temp (°F)</th>
                    <th>SpO2 (%)</th>
                    <th>Resp Rate</th>
                    <th>Blood Sugar</th>
                    <th>Staff</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody>
                ${vitalSigns.map(v => `
                    <tr>
                        <td>${v.reading_date} ${v.reading_time || ''}</td>
                        <td><strong>${v.blood_pressure_systolic ?? '--'}/${v.blood_pressure_diastolic ?? '--'}</strong></td>
                        <td>${v.pulse_rate || '--'}</td>
                        <td>${v.temperature || '--'}</td>
                        <td>${v.spo2 ? v.spo2 + '%' : '--'}</td>
                        <td>${v.respiratory_rate ? v.respiratory_rate + '/min' : '--'}</td>
                        <td>${v.blood_sugar ? v.blood_sugar + ' mg/dL' : '--'}</td>
                        <td>${v.recorded_by || '--'}</td>
                        <td>
                            ${v.is_abnormal ?
                                `<span class="badge badge-danger">Abnormal (${v.abnormal_flags || 'Alert'})</span>` :
                                `<span class="badge badge-success">Normal</span>`
                            }
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

function renderMedicationTables(prescriptions, medicineRequests, pharmacySales) {
    const rx = prescriptions || [];
    const mr = medicineRequests || [];
    const ps = pharmacySales || [];

    if (rx.length === 0 && mr.length === 0 && ps.length === 0) {
        return '<div style="padding:10px; color:#64748b; font-style:italic;">No medication orders or dispensing records found for this encounter.</div>';
    }

    let html = '';

    if (rx.length > 0) {
        html += `
            <div style="font-weight:700; font-size:12px; color:#0369a1; margin-bottom:6px;">A. Doctor Prescriptions:</div>
            <table class="emr-report-table">
                <thead>
                    <tr>
                        <th>Rx No / Date</th>
                        <th>Prescribing Doctor</th>
                        <th>Medicine &amp; Generic Name</th>
                        <th>Form &amp; Strength</th>
                        <th>Dose &amp; Route</th>
                        <th>Frequency &amp; Duration</th>
                        <th>Instructions</th>
                    </tr>
                </thead>
                <tbody>
                    ${rx.map(p => {
                        const items = p.items || [];
                        if (items.length === 0) {
                            return `
                                <tr>
                                    <td><strong>${p.prescription_number}</strong><br><span style="font-size:10px; color:#64748b;">${p.prescription_date}</span></td>
                                    <td>Dr. ${p.doctor_name || '--'}</td>
                                    <td colspan="5" style="color:#64748b; font-style:italic;">No items specified (${p.diagnosis || 'General'})</td>
                                </tr>
                            `;
                        }
                        return items.map((it, idx) => `
                            <tr>
                                ${idx === 0 ? `<td rowspan="${items.length}"><strong>${p.prescription_number}</strong><br><span style="font-size:10px; color:#64748b;">${p.prescription_date}</span></td>` : ''}
                                ${idx === 0 ? `<td rowspan="${items.length}">Dr. ${p.doctor_name || '--'}</td>` : ''}
                                <td><strong>${it.medicine_name}</strong><br><span style="font-size:10px; color:#64748b;">${it.generic_name || ''}</span></td>
                                <td>${it.dosage_form || '--'} ${it.strength || ''}</td>
                                <td>${it.dose || '--'} (${it.route || 'Oral'})</td>
                                <td>${it.frequency || '--'} &times; ${it.duration || '--'}</td>
                                <td>${it.special_instructions || p.advice_instructions || '--'}</td>
                            </tr>
                        `).join('');
                    }).join('')}
                </tbody>
            </table>
        `;
    }

    if (mr.length > 0) {
        html += `
            <div style="font-weight:700; font-size:12px; color:#0369a1; margin:12px 0 6px 0;">B. Nursing Ward Medicine Requests:</div>
            <table class="emr-report-table">
                <thead>
                    <tr>
                        <th>Request #</th>
                        <th>Date &amp; Time</th>
                        <th>Medicine Items &amp; Quantity</th>
                        <th>Ward</th>
                        <th>Priority</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${mr.map(m => `
                        <tr>
                            <td><strong>${m.request_number}</strong></td>
                            <td>${m.request_date} ${m.request_time || ''}</td>
                            <td>${(m.items || []).map(i => `${i.medicine_name} (Qty: ${i.requested_quantity} ${i.unit || 'units'})`).join(', ') || '--'}</td>
                            <td>${m.ward || '--'}</td>
                            <td><span class="badge ${m.priority === 'Emergency' ? 'badge-danger' : 'badge-secondary'}">${m.priority || 'Normal'}</span></td>
                            <td><span class="badge ${m.status === 'Approved' ? 'badge-success' : 'badge-warning'}">${m.status || 'Pending'}</span></td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }

    if (ps.length > 0) {
        html += `
            <div style="font-weight:700; font-size:12px; color:#0369a1; margin:12px 0 6px 0;">C. Pharmacy Dispensing Records:</div>
            <table class="emr-report-table">
                <thead>
                    <tr>
                        <th>Invoice #</th>
                        <th>Dispensed Date</th>
                        <th>Dispensed Items</th>
                        <th>Total Amount</th>
                        <th>Payment Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${ps.map(s => `
                        <tr>
                            <td><strong>${s.invoice_number}</strong></td>
                            <td>${(s.sale_date || s.created_at || '').substring(0, 16)}</td>
                            <td>${(s.items || []).map(i => `${i.medicine_name} (Qty: ${i.quantity})`).join(', ') || '--'}</td>
                            <td>₹${Number(s.net_amount || 0).toLocaleString('en-IN')}</td>
                            <td><span class="badge badge-success">${s.payment_status || 'Paid'}</span></td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }

    return html;
}

function renderLabReportsTable(labReports) {
    if (!labReports || labReports.length === 0) {
        return '<div style="padding:10px; color:#64748b; font-style:italic;">No laboratory investigations recorded for this encounter.</div>';
    }

    return `
        <table class="emr-report-table">
            <thead>
                <tr>
                    <th style="width:110px;">Order #</th>
                    <th style="width:110px;">Date</th>
                    <th>Investigation / Test Name</th>
                    <th>Observed Result</th>
                    <th>Reference Range</th>
                    <th>Units</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody>
                ${labReports.map(l => `
                    <tr>
                        <td><strong>${l.order_number || ('INV-' + l.id)}</strong></td>
                        <td>${l.service_date || '--'}</td>
                        <td><strong>${l.investigation_name || '--'}</strong></td>
                        <td>${l.result_value || 'Report Attached / Verified'}</td>
                        <td>${l.reference_range || 'Normal'}</td>
                        <td>${l.units || '--'}</td>
                        <td><span class="badge badge-success">${l.status || 'Verified'}</span></td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

function renderRadReportsTable(radiologyReports) {
    if (!radiologyReports || radiologyReports.length === 0) {
        return '<div style="padding:10px; color:#64748b; font-style:italic;">No radiology diagnostic examinations recorded for this encounter.</div>';
    }

    return `
        <table class="emr-report-table">
            <thead>
                <tr>
                    <th style="width:110px;">Order #</th>
                    <th style="width:110px;">Date</th>
                    <th>Investigation / Modality</th>
                    <th>Diagnostic Findings &amp; Clinical Impression</th>
                    <th>Radiologist</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody>
                ${radiologyReports.map(r => `
                    <tr>
                        <td><strong>${r.order_number || ('RAD-' + r.id)}</strong></td>
                        <td>${r.service_date || '--'}</td>
                        <td><strong>${r.investigation_name || '--'}</strong></td>
                        <td>${r.findings || 'Examined; no acute abnormality detected.'}</td>
                        <td>Dr. ${r.radiologist_name || 'Consultant Radiologist'}</td>
                        <td><span class="badge badge-success">${r.status || 'Reported'}</span></td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

function renderOTProceduresTable(otProcedures) {
    return `
        <table class="emr-report-table">
            <thead>
                <tr>
                    <th>OT #</th>
                    <th>Date</th>
                    <th>Operation / Procedure</th>
                    <th>Category</th>
                    <th>Surgeon</th>
                    <th>OT Room</th>
                    <th>Findings</th>
                </tr>
            </thead>
            <tbody>
                ${otProcedures.map(ot => `
                    <tr>
                        <td><strong>${ot.ot_no}</strong></td>
                        <td>${ot.ot_date}</td>
                        <td><strong>${ot.operation_name || 'Procedure'}</strong></td>
                        <td><span class="badge badge-info">${ot.op_category || 'General'}</span></td>
                        <td>Dr. ${ot.surgeon_name || '--'}</td>
                        <td>${ot.room_name || '--'}</td>
                        <td>${ot.findings || 'Uneventful procedure'}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

function renderBillingTable(billingSummary) {
    const bs = billingSummary || {};
    const services = bs.services || [];

    return `
        <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:10px; margin-bottom:10px; text-align:center;">
            <div style="background:#f8fafc; border:1px solid #cbd5e1; padding:8px; border-radius:4px;">
                <div style="font-size:10px; color:#64748b; font-weight:600;">TOTAL BILLED</div>
                <div style="font-size:15px; font-weight:700; color:#0f172a;">₹${Number(bs.total_billed || 0).toLocaleString('en-IN')}</div>
            </div>
            <div style="background:#f8fafc; border:1px solid #cbd5e1; padding:8px; border-radius:4px;">
                <div style="font-size:10px; color:#64748b; font-weight:600;">TOTAL PAID</div>
                <div style="font-size:15px; font-weight:700; color:#16a34a;">₹${Number(bs.total_paid || 0).toLocaleString('en-IN')}</div>
            </div>
            <div style="background:#f8fafc; border:1px solid #cbd5e1; padding:8px; border-radius:4px;">
                <div style="font-size:10px; color:#64748b; font-weight:600;">BALANCE OUTSTANDING</div>
                <div style="font-size:15px; font-weight:700; color:#dc2626;">₹${Number(bs.outstanding_balance || 0).toLocaleString('en-IN')}</div>
            </div>
        </div>
        ${services.length > 0 ? `
            <table class="emr-report-table">
                <thead>
                    <tr>
                        <th>Date</th>
                        <th>Service / Investigation Item</th>
                        <th>Type</th>
                        <th>Billed (₹)</th>
                        <th>Paid (₹)</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${services.slice(0, 8).map(s => `
                        <tr>
                            <td>${s.service_date}</td>
                            <td><strong>${s.service_name}</strong></td>
                            <td>${s.service_type || 'Service'}</td>
                            <td>₹${Number(s.amount || 0).toLocaleString('en-IN')}</td>
                            <td>₹${Number(s.paid_amount || 0).toLocaleString('en-IN')}</td>
                            <td><span class="badge ${s.status === 'Paid' ? 'badge-success' : 'badge-warning'}">${s.status || 'Billed'}</span></td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        ` : ''}
    `;
}

function renderPrevOpdTable(previousOpdVisits) {
    return `
        <table class="emr-report-table">
            <thead>
                <tr>
                    <th>Visit Date &amp; Time</th>
                    <th>OPD No</th>
                    <th>Department</th>
                    <th>Consultant Doctor</th>
                    <th>Diagnosis / Reason</th>
                    <th>Fee Paid</th>
                </tr>
            </thead>
            <tbody>
                ${previousOpdVisits.map(v => `
                    <tr>
                        <td>${v.visit_date} ${v.visit_time || ''}</td>
                        <td><strong>${v.opd_number}</strong></td>
                        <td>${v.department_name || '--'}</td>
                        <td>Dr. ${v.doctor_name || '--'}</td>
                        <td>${v.diagnosis || 'Clinical Consult'}</td>
                        <td>₹${v.registration_fee || 0}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

function showEMRToast(msg, type = 'info') {
    let toast = document.getElementById('emrCsToast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'emrCsToast';
        toast.style.cssText = 'position:fixed; bottom:25px; right:25px; padding:10px 18px; border-radius:6px; color:#fff; font-size:13px; z-index:9999; box-shadow:0 4px 12px rgba(0,0,0,0.15); transition:opacity 0.3s;';
        document.body.appendChild(toast);
    }
    toast.style.background = type === 'error' ? '#dc2626' : (type === 'warning' ? '#d97706' : '#0284c7');
    toast.textContent = msg;
    toast.style.opacity = '1';
    toast.style.display = 'block';
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.style.display = 'none', 300);
    }, 3000);
}

// Auto Initialize keyboard enter event on search input
document.addEventListener('DOMContentLoaded', () => {
    const csInput = document.getElementById('emrCsSearchInput');
    if (csInput) {
        csInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                onEMRClinicalSummarySearchClick();
            }
        });
    }
});
