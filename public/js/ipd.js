function openWindow(id) {
    document.getElementById(id).style.display = 'flex';
}

function closeWindow(id) {
    document.getElementById(id).style.display = 'none';
}

function updateClock() {
    document.getElementById('clock').innerText = new Date().toLocaleTimeString();
}
setInterval(updateClock, 1000);
updateClock();

document.addEventListener('DOMContentLoaded', () => {
    loadDepartments();
    loadDoctors();
    loadNextIPDNumber();
});

async function loadDepartments() {
    try {
        const res = await fetch('/api/departments');
        const data = await res.json();
        if (data.success) {
            const select = document.getElementById('department_id');
            select.innerHTML = '<option value="">Select Department</option>';
            data.data.forEach(d => {
                select.innerHTML += `<option value="${d.id}">${d.name}</option>`;
            });
        }
    } catch (e) {
        console.error("Failed to load departments", e);
    }
}

async function loadDoctors() {
    try {
        const res = await fetch('/api/doctors');
        const data = await res.json();
        if (data.success) {
            const select = document.getElementById('doctor_id');
            select.innerHTML = '<option value="">Select Doctor</option>';
            data.data.forEach(d => {
                select.innerHTML += `<option value="${d.id}">${d.name} (${d.department})</option>`;
            });
        }
    } catch (e) {
        console.error("Failed to load doctors", e);
    }
}

async function fetchPatientDetails() {
    const uhid = document.getElementById('uhid').value;
    if (!uhid) return;
    
    try {
        const res = await fetch(`/api/patients/${uhid}`);
        const data = await res.json();
        if (data.success && data.data) {
            const p = data.data;
            document.getElementById('patientName').value = p.patient_name || '';
            document.getElementById('guardianName').value = p.guardian_name || '';
            document.getElementById('address').value = p.address || '';
            document.getElementById('state').value = p.state || '';
            document.getElementById('phone').value = p.phone || '';
            document.getElementById('gender').value = p.gender || '';
            document.getElementById('age').value = p.age ? `${p.age} ${p.age_unit}` : '';
        } else {
            alert('Patient not found. Please register the patient in OPD first.');
            document.getElementById('patientName').value = '';
            document.getElementById('guardianName').value = '';
            document.getElementById('address').value = '';
            document.getElementById('state').value = '';
            document.getElementById('phone').value = '';
            document.getElementById('gender').value = '';
            document.getElementById('age').value = '';
        }
    } catch (e) {
        console.error("Failed to fetch patient details", e);
    }
}

document.getElementById('ipdAdmissionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    try {
        const res = await fetch('/api/ipd/admit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        
        if (data.success) {
            alert(`Patient admitted successfully! IPD Number: ${data.ipd_number}`);
            e.target.reset();
            document.getElementById('patientName').value = '';
            document.getElementById('gender').value = '';
            document.getElementById('age').value = '';
            closeWindow('admissionWindow');
            loadIPDPatients();
        } else {
            alert("Error admitting patient: " + data.error);
        }
    } catch (err) {
        alert("Server error: " + err.message);
    }
});

async function loadIPDPatients() {
    try {
        const res = await fetch('/api/ipd/patients');
        const data = await res.json();
        const tbody = document.querySelector('#ipdTable tbody');
        tbody.innerHTML = '';
        
        if (data.success) {
            data.data.forEach(p => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${p.ipd_number}</td>
                    <td>${p.uhid}</td>
                    <td>${p.patient_name}</td>
                    <td>${p.department}</td>
                    <td>${p.doctor}</td>
                    <td>${p.ward}</td>
                    <td>${p.bed_number || '-'}</td>
                    <td>${new Date(p.admission_date).toLocaleString()}</td>
                    <td>
                        <span style="background-color: ${p.status === 'Admitted' ? '#e6ffe6' : '#ffe6e6'}; padding: 2px 5px; border-radius: 3px; font-weight: bold; color: ${p.status === 'Admitted' ? 'green' : 'red'};">
                            ${p.status}
                        </span>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) {
        console.error("Failed to load IPD patients", e);
    }
}

// Load Next IPD Number for Registration Form
async function loadNextIPDNumber() {
    try {
        const res = await fetch('/api/ipd/next-id');
        const data = await res.json();
        if (data.success && data.ipd_number) {
            const ipdInput = document.getElementById('ipd_number');
            ipdInput.value = data.ipd_number;
        }
    } catch (e) {
        console.error("Failed to fetch next IPD Number", e);
    }
}

// Drag Modal Logic
function makeDraggable(modalId, headerId) {
    const modal = document.getElementById(modalId);
    const header = document.getElementById(headerId);
    if (!modal || !header) return;

    let isDragging = false;
    let initialMouseX;
    let initialMouseY;

    header.addEventListener('mousedown', (e) => {
        isDragging = true;
        initialMouseX = e.clientX;
        initialMouseY = e.clientY;
        
        modal.style.transition = 'none'; // Disable transition for smooth dragging
        
        // Calculate the current exact pixel position relative to the offset parent
        const rect = modal.getBoundingClientRect();
        const parentRect = modal.parentElement.getBoundingClientRect();
        
        // Lock it in place with exact pixels and remove transform to prevent jumping
        modal.style.left = (rect.left - parentRect.left) + 'px';
        modal.style.top = (rect.top - parentRect.top) + 'px';
        modal.style.transform = 'none';
    });

    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        
        const dx = e.clientX - initialMouseX;
        const dy = e.clientY - initialMouseY;
        
        initialMouseX = e.clientX;
        initialMouseY = e.clientY;
        
        // Move by delta
        modal.style.left = (parseFloat(modal.style.left) + dx) + 'px';
        modal.style.top = (parseFloat(modal.style.top) + dy) + 'px';
    });

    document.addEventListener('mouseup', () => {
        isDragging = false;
    });
}

document.addEventListener('DOMContentLoaded', () => {
    makeDraggable('regModal', 'regHeader');
});
