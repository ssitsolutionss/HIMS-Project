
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

// Admin Shell Logic

function updateClock() {
    const now = new Date();
    document.getElementById('clock').innerText = now.toLocaleString();
}

// Update clock every second
setInterval(updateClock, 1000);
updateClock();

// Authentication Check
async function authorizeAccess() {
    const userData = localStorage.getItem('himsUser');
    if (!userData) {
        window.location.href = 'login.html';
        return;
    }
    
    try {
        const envRes = await fetch('/api/env');
        const env = await envRes.json();
        
        if(env.success && env.DEVELOPMENT_MODE) {
            // GLOBAL BYPASS
            if(typeof currentUser !== 'undefined') currentUser = JSON.parse(userData);
            const nameEl = document.getElementById('current_username');
            if(nameEl) nameEl.innerText = JSON.parse(userData).username.toUpperCase();
            return;
        }
    } catch(e) {}

    const user = JSON.parse(userData);
    if(typeof currentUser !== 'undefined') currentUser = user;
    const nameEl = document.getElementById('current_username');
    if(nameEl) nameEl.innerText = user.username.toUpperCase();
    
    const hasAccess = user.role === 'admin' || user.role === 'Administrator' || (user.permissions && user.permissions.some(p => p.startsWith('admin')));
    if (!hasAccess) {
        alert('You do not have permission to access the Admin module.');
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
