/**
 * Synthetic Laboratory Parameter & Radiology Report Templates
 * All outputs carry explicit SIMULATED identifiers and watermarks and are
 * strictly isolated from authentic clinical reporting workflows.
 */

const SIM_WATERMARK = 'SIMULATED - NOT FOR CLINICAL USE';

function randRange(min, max, decimals = 1) {
    const val = min + Math.random() * (max - min);
    return decimals === 0 ? Math.round(val) : Number(val.toFixed(decimals));
}

function generateLabParameters(testCode, testName, gender = 'Male') {
    const code = (testCode || '').toUpperCase();
    const name = (testName || '').toLowerCase();
    const isFemale = String(gender).toLowerCase() === 'female';

    if (code === 'LAB-CBC' || code === 'LAB-HEMO' || name.includes('cbc') || name.includes('complete blood') || name.includes('haemogram')) {
        const hb = isFemale ? randRange(11.5, 14.5, 1) : randRange(13.0, 16.5, 1);
        const rbc = isFemale ? randRange(3.9, 5.1, 2) : randRange(4.4, 5.7, 2);
        const wbc = randRange(4500, 10800, 0);
        const platelets = randRange(165, 380, 0);
        const neut = randRange(45, 70, 0);
        const lymph = randRange(20, Math.min(40, 95 - neut), 0);
        const mono = randRange(2, Math.max(3, 98 - neut - lymph), 0);
        const eos = Math.max(1, 100 - neut - lymph - mono);
        return [
            { parameter: 'Hemoglobin (Hb)', value: hb, unit: 'g/dL', ref_range: isFemale ? '12.0 - 15.5' : '13.5 - 17.5', flag: hb < (isFemale ? 12.0 : 13.5) ? 'L' : 'N' },
            { parameter: 'RBC Count', value: rbc, unit: 'million/cu.mm', ref_range: isFemale ? '3.8 - 5.2' : '4.5 - 5.9', flag: 'N' },
            { parameter: 'Total WBC Count', value: wbc, unit: 'cells/cu.mm', ref_range: '4000 - 11000', flag: 'N' },
            { parameter: 'Platelet Count', value: platelets, unit: 'x10^3/uL', ref_range: '150 - 410', flag: 'N' },
            { parameter: 'Neutrophils', value: neut, unit: '%', ref_range: '40 - 75', flag: 'N' },
            { parameter: 'Lymphocytes', value: lymph, unit: '%', ref_range: '20 - 45', flag: 'N' },
            { parameter: 'Monocytes', value: mono, unit: '%', ref_range: '2 - 10', flag: 'N' },
            { parameter: 'Eosinophils', value: eos, unit: '%', ref_range: '1 - 6', flag: 'N' }
        ];
    }

    if (code === 'LAB-LFT' || name.includes('liver function') || name.includes('lft')) {
        const sgot = randRange(16, 44, 0);
        const sgpt = randRange(14, 46, 0);
        const totalBili = randRange(0.3, 1.2, 2);
        const directBili = Number((totalBili * randRange(0.2, 0.35, 2)).toFixed(2));
        const albumin = randRange(3.6, 4.9, 1);
        const alp = randRange(48, 125, 0);
        return [
            { parameter: 'SGOT (AST)', value: sgot, unit: 'U/L', ref_range: '10 - 40', flag: sgot > 40 ? 'H' : 'N' },
            { parameter: 'SGPT (ALT)', value: sgpt, unit: 'U/L', ref_range: '10 - 45', flag: sgpt > 45 ? 'H' : 'N' },
            { parameter: 'Total Bilirubin', value: totalBili, unit: 'mg/dL', ref_range: '0.2 - 1.2', flag: 'N' },
            { parameter: 'Direct Bilirubin', value: directBili, unit: 'mg/dL', ref_range: '0.0 - 0.3', flag: directBili > 0.3 ? 'H' : 'N' },
            { parameter: 'Serum Albumin', value: albumin, unit: 'g/dL', ref_range: '3.5 - 5.2', flag: 'N' },
            { parameter: 'Alkaline Phosphatase (ALP)', value: alp, unit: 'U/L', ref_range: '44 - 147', flag: 'N' }
        ];
    }

    if (code === 'LAB-KFT' || name.includes('kidney function') || name.includes('kft') || name.includes('rft')) {
        const urea = randRange(16, 42, 1);
        const creat = isFemale ? randRange(0.6, 1.1, 2) : randRange(0.7, 1.3, 2);
        const uric = isFemale ? randRange(2.8, 6.0, 1) : randRange(3.5, 7.2, 1);
        const na = randRange(136, 145, 0);
        const k = randRange(3.6, 5.0, 1);
        return [
            { parameter: 'Blood Urea', value: urea, unit: 'mg/dL', ref_range: '15 - 45', flag: 'N' },
            { parameter: 'Serum Creatinine', value: creat, unit: 'mg/dL', ref_range: isFemale ? '0.6 - 1.1' : '0.7 - 1.3', flag: 'N' },
            { parameter: 'Serum Uric Acid', value: uric, unit: 'mg/dL', ref_range: isFemale ? '2.6 - 6.0' : '3.5 - 7.2', flag: 'N' },
            { parameter: 'Serum Sodium (Na+)', value: na, unit: 'mEq/L', ref_range: '135 - 145', flag: 'N' },
            { parameter: 'Serum Potassium (K+)', value: k, unit: 'mEq/L', ref_range: '3.5 - 5.1', flag: 'N' }
        ];
    }

    if (code === 'LAB-LIPID' || name.includes('lipid')) {
        const chol = randRange(145, 225, 0);
        const trig = randRange(80, 175, 0);
        const hdl = randRange(38, 62, 0);
        const vldl = Math.round(trig / 5);
        const ldl = Math.max(50, chol - hdl - vldl);
        return [
            { parameter: 'Total Cholesterol', value: chol, unit: 'mg/dL', ref_range: '< 200', flag: chol >= 200 ? 'H' : 'N' },
            { parameter: 'Triglycerides', value: trig, unit: 'mg/dL', ref_range: '< 150', flag: trig >= 150 ? 'H' : 'N' },
            { parameter: 'HDL Cholesterol', value: hdl, unit: 'mg/dL', ref_range: '> 40', flag: hdl < 40 ? 'L' : 'N' },
            { parameter: 'LDL Cholesterol', value: ldl, unit: 'mg/dL', ref_range: '< 130', flag: ldl >= 130 ? 'H' : 'N' },
            { parameter: 'VLDL Cholesterol', value: vldl, unit: 'mg/dL', ref_range: '10 - 30', flag: vldl > 30 ? 'H' : 'N' }
        ];
    }

    if (code === 'LAB-FBS' || code === 'LAB-PPBS' || code === 'LAB-RBS' || code === 'LAB-HBA1C' || name.includes('sugar') || name.includes('glucose') || name.includes('hba1c')) {
        const fbs = randRange(78, 128, 0);
        const rows = [
            {
                parameter: code === 'LAB-PPBS' ? 'Post Prandial Blood Sugar' : (code === 'LAB-RBS' ? 'Random Blood Sugar' : 'Fasting Blood Sugar'),
                value: code === 'LAB-PPBS' ? randRange(105, 165, 0) : (code === 'LAB-RBS' ? randRange(88, 155, 0) : fbs),
                unit: 'mg/dL',
                ref_range: code === 'LAB-PPBS' ? '70 - 140' : (code === 'LAB-RBS' ? '70 - 140' : '70 - 110'),
                flag: fbs > 110 ? 'H' : 'N'
            }
        ];
        if (code === 'LAB-HBA1C' || name.includes('hba1c')) {
            const hba1c = randRange(5.1, 7.2, 1);
            rows.push({ parameter: 'HbA1c (Glycated Hemoglobin)', value: hba1c, unit: '%', ref_range: '4.0 - 5.6 (Normal), < 6.5 (Target)', flag: hba1c > 5.6 ? 'H' : 'N' });
        }
        return rows;
    }

    if (code === 'LAB-THY' || name.includes('thyroid') || name.includes('tsh')) {
        const t3 = randRange(0.9, 1.9, 2);
        const t4 = randRange(5.5, 11.2, 1);
        const tsh = randRange(0.6, 4.8, 2);
        return [
            { parameter: 'Total T3', value: t3, unit: 'ng/mL', ref_range: '0.8 - 2.0', flag: 'N' },
            { parameter: 'Total T4', value: t4, unit: 'ug/dL', ref_range: '5.1 - 14.1', flag: 'N' },
            { parameter: 'TSH (Ultrasensitive)', value: tsh, unit: 'uIU/mL', ref_range: '0.35 - 4.94', flag: 'N' }
        ];
    }

    if (code === 'LAB-ELEC' || name.includes('electrolyte')) {
        return [
            { parameter: 'Serum Sodium (Na+)', value: randRange(136, 144, 0), unit: 'mEq/L', ref_range: '135 - 145', flag: 'N' },
            { parameter: 'Serum Potassium (K+)', value: randRange(3.7, 4.9, 1), unit: 'mEq/L', ref_range: '3.5 - 5.1', flag: 'N' },
            { parameter: 'Serum Chloride (Cl-)', value: randRange(98, 106, 0), unit: 'mEq/L', ref_range: '96 - 106', flag: 'N' }
        ];
    }

    if (code === 'LAB-CALC' || name.includes('calcium')) {
        return [
            { parameter: 'Serum Calcium (Total)', value: randRange(8.6, 10.1, 1), unit: 'mg/dL', ref_range: '8.5 - 10.2', flag: 'N' },
            { parameter: 'Random Blood Glucose', value: randRange(85, 130, 0), unit: 'mg/dL', ref_range: '70 - 140', flag: 'N' }
        ];
    }

    if (code === 'LAB-URIC' || name.includes('uric acid')) {
        return [
            { parameter: 'Serum Uric Acid', value: isFemale ? randRange(3.0, 5.8, 1) : randRange(3.8, 7.0, 1), unit: 'mg/dL', ref_range: isFemale ? '2.6 - 6.0' : '3.5 - 7.2', flag: 'N' }
        ];
    }

    if (code === 'LAB-HB' || name.includes('hemoglobin')) {
        const hb = isFemale ? randRange(11.4, 14.4, 1) : randRange(13.0, 16.4, 1);
        return [{ parameter: 'Hemoglobin (Hb)', value: hb, unit: 'g/dL', ref_range: isFemale ? '12.0 - 15.5' : '13.5 - 17.5', flag: 'N' }];
    }

    if (code === 'LAB-ESR' || name.includes('esr')) {
        return [{ parameter: 'ESR (Westergren 1st Hr)', value: randRange(6, 22, 0), unit: 'mm/hr', ref_range: isFemale ? '0 - 20' : '0 - 15', flag: 'N' }];
    }

    if (code === 'LAB-URINE' || name.includes('urine')) {
        return [
            { parameter: 'Color & Appearance', value: 'Pale Yellow, Clear', unit: '-', ref_range: 'Pale Yellow, Clear', flag: 'N' },
            { parameter: 'Urine pH', value: randRange(5.5, 7.0, 1), unit: '-', ref_range: '5.0 - 8.0', flag: 'N' },
            { parameter: 'Specific Gravity', value: randRange(1.010, 1.025, 3), unit: '-', ref_range: '1.005 - 1.030', flag: 'N' },
            { parameter: 'Protein / Glucose', value: 'Nil / Nil', unit: '-', ref_range: 'Nil', flag: 'N' },
            { parameter: 'Pus Cells', value: '1 - 3', unit: '/HPF', ref_range: '0 - 5 /HPF', flag: 'N' }
        ];
    }

    // Generic fallback for Microbiology / Serology / Other Lab investigations
    return [
        { parameter: `${testName} — Result`, value: 'Within Normal Synthetic Reference Limits', unit: '-', ref_range: 'Negative / Normal', flag: 'N' }
    ];
}

function resolveRadiologyModality(category, subCategory, testName) {
    const combined = `${category || ''} ${subCategory || ''} ${testName || ''}`.toLowerCase();
    if (combined.includes('mri')) return 'MRI';
    if (combined.includes('ct ') || combined.includes('ct-') || combined.includes('hrct') || combined.includes('cect')) return 'CT Scan';
    if (combined.includes('usg') || combined.includes('ultrasound') || combined.includes('sonography') || combined.includes('tvs')) return 'USG';
    if (combined.includes('mammography') || combined.includes('mammo')) return 'Mammography';
    if (combined.includes('ecg') || combined.includes('echo') || combined.includes('tmt')) return 'Cardiology';
    return 'X-Ray';
}

function generateRadiologyReportContent(modality, studyName) {
    const s = (studyName || '').toLowerCase();
    if (modality === 'X-Ray') {
        if (s.includes('chest')) {
            return {
                findings: `[${SIM_WATERMARK}]\nBoth lung fields are clear. No focal parenchymal opacity, consolidation, or pleural effusion noted. Cardiothoracic ratio is within normal limits. Both costophrenic angles are sharp. Bony thorax appears unremarkable.`,
                impression: `SIMULATED REPORT: Normal Chest X-Ray PA study. Not valid for clinical diagnosis.`
            };
        }
        if (s.includes('knee')) {
            return {
                findings: `[${SIM_WATERMARK}]\nJoint spaces of both knees are reasonably preserved. No acute fracture or dislocation seen. Minimal marginal osteophytes may be noted. Soft tissue shadows are unremarkable.`,
                impression: `SIMULATED REPORT: No acute osseous abnormality in bilateral knee study.`
            };
        }
        if (s.includes('spine')) {
            return {
                findings: `[${SIM_WATERMARK}]\nVertebral alignment and curvature are maintained. Vertebral body heights and intervertebral disc spaces are largely preserved. Pedicles and posterior elements appear intact.`,
                impression: `SIMULATED REPORT: Normal spinal alignment without acute fracture.`
            };
        }
        return {
            findings: `[${SIM_WATERMARK}]\nRadiographic evaluation of ${studyName} shows intact cortical margins and preserved joint alignment. No displaced fracture or lytic lesion identified.`,
            impression: `SIMULATED REPORT: Normal radiographic study (${studyName}).`
        };
    }

    if (modality === 'USG') {
        if (s.includes('pelv') || s.includes('obs')) {
            return {
                findings: `[${SIM_WATERMARK}]\nUterus is normal in size and anteverted with homogeneous myometrial echotexture. Endometrial thickness is within physiological limits. Both adnexa appear clear with no free fluid in pouch of Douglas.`,
                impression: `SIMULATED REPORT: Normal pelvic ultrasound study.`
            };
        }
        return {
            findings: `[${SIM_WATERMARK}]\nLiver is normal in size and echotexture with no focal lesion. Gallbladder is well-distended without calculi. Pancreas, spleen, and both kidneys appear normal in size, shape, and echotexture. No free intraperitoneal fluid.`,
            impression: `SIMULATED REPORT: Unremarkable abdominal ultrasound study.`
        };
    }

    if (modality === 'CT Scan') {
        return {
            findings: `[${SIM_WATERMARK}]\nNon-contrast / targeted CT evaluation of ${studyName}: Cerebral parenchyma / target structures show normal attenuation without acute hemorrhage, mass effect, or midline shift. Ventricular system and basal cisterns are symmetrical.`,
            impression: `SIMULATED REPORT: Normal CT scan (${studyName}).`
        };
    }

    if (modality === 'MRI') {
        return {
            findings: `[${SIM_WATERMARK}]\nMultiplanar MR sequences of ${studyName}: Normal parenchymal / soft-tissue signal intensity. No acute infarct, space-occupying lesion, or focal marrow edema identified.`,
            impression: `SIMULATED REPORT: Normal MRI study (${studyName}).`
        };
    }

    return {
        findings: `[${SIM_WATERMARK}]\nSynthetic examination parameters for ${studyName} recorded within normal reference ranges.`,
        impression: `SIMULATED REPORT: Normal ${modality} evaluation.`
    };
}

module.exports = {
    SIM_WATERMARK,
    generateLabParameters,
    resolveRadiologyModality,
    generateRadiologyReportContent
};
