
function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}

// RIS Shell Logic

function updateClock() {
    const now = new Date();
    document.getElementById('clock').innerText = now.toLocaleString();
}

// Update clock every second
setInterval(updateClock, 1000);
updateClock();

// Authentication Check
function authorizeAccess() {
    const userData = localStorage.getItem('himsUser');
    if (!userData) {
        window.location.href = 'login.html';
        return;
    }
    const user = JSON.parse(userData);
    if (!user.permissions.includes('ris') && user.role !== 'admin') {
        alert("You do not have permission to access the RIS module.");
        window.location.href = 'dashboard.html';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    authorizeAccess();
});

// Handler for Create Report modality selection
function selectRadiologyModality(modality) {
    console.log("Selected modality:", modality);
    alert(`Create Report (${modality.toUpperCase()}) - Ready for your manual design`);
}


