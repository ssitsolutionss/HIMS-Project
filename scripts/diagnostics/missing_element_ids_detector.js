const fs = require('fs');

function extractGetElementByIdCalls(jsContent) {
  const regex = /getElementById\(['"]([^'"]+)['"]\)/g;
  const ids = new Set();
  let match;
  while ((match = regex.exec(jsContent)) !== null) {
    ids.add(match[1]);
  }
  return ids;
}

function extractDomIds(htmlContent) {
  const regex = /id=['"]([^'"]+)['"]/g;
  const ids = new Set();
  let match;
  while ((match = regex.exec(htmlContent)) !== null) {
    ids.add(match[1]);
  }
  return ids;
}

// 1. Check doctor.html and doctor.js
const docHtml = fs.readFileSync('public/doctor.html', 'utf8');
const docJs = fs.readFileSync('public/js/doctor.js', 'utf8');
const docHtmlIds = extractDomIds(docHtml);
const docCalledIds = extractGetElementByIdCalls(docJs + '\n' + docHtml);

const docMissing = [];
docCalledIds.forEach(id => {
  if (!docHtmlIds.has(id)) {
    docMissing.push(id);
  }
});
console.log('Doctor Missing IDs:', docMissing);

// 2. Check discharge_summary.html
const dsPath = fs.existsSync('public/Doctor/discharge_summary.html') ? 'public/Doctor/discharge_summary.html' : 'public/discharge_summary.html';
const dsHtml = fs.readFileSync(dsPath, 'utf8');
const dsHtmlIds = extractDomIds(dsHtml);
const dsCalledIds = extractGetElementByIdCalls(dsHtml);
const dsMissing = [];
dsCalledIds.forEach(id => {
  if (!dsHtmlIds.has(id)) {
    dsMissing.push(id);
  }
});
console.log('Discharge Summary Missing IDs:', dsMissing);

// 3. Check ipd.html discharge-related IDs
const ipdHtml = fs.readFileSync('public/ipd.html', 'utf8');
const ipdJs = fs.readFileSync('public/js/ipd.js', 'utf8');
const ipdHtmlIds = extractDomIds(ipdHtml);
const ipdCalledIds = extractGetElementByIdCalls(ipdJs);
const dischargeRelatedMissing = [];
ipdCalledIds.forEach(id => {
  if ((id.includes('discharge') || id.includes('advice') || id.includes('summary')) && !ipdHtmlIds.has(id)) {
    dischargeRelatedMissing.push(id);
  }
});
console.log('IPD Discharge-Related Missing IDs:', dischargeRelatedMissing);
