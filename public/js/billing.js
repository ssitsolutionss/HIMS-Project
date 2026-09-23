
function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}

// Billing Shell Logic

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
    if (!user.permissions.includes('billing')) {
        alert("You do not have permission to access the Billing module.");
        window.location.href = 'dashboard.html';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    authorizeAccess();
});
