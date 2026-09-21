// Admin Shell Logic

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
    if (!user.permissions.includes('admin')) {
        alert("You do not have permission to access the Admin module.");
        window.location.href = 'dashboard.html';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    authorizeAccess();
});

function openAdminWindow(id) {
    document.getElementById(id).style.display = 'flex';
}

function closeAdminWindow(id) {
    document.getElementById(id).style.display = 'none';
}
