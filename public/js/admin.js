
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

// Authoritative Admin Authentication & Authorization Check
async function authorizeAccess() {
    try {
        const res = await fetch('/api/user/permissions');
        if (res.status === 401) {
            window.location.href = 'login.html?redirect=' + encodeURIComponent(window.location.pathname);
            return;
        }
        const data = await res.json();
        if (!data.success || !data.user) {
            window.location.href = 'login.html';
            return;
        }

        const user = data.user;
        const hasAdminAccess = Boolean(user.isAdmin && user.permissions && user.permissions['Admin']);

        if (!hasAdminAccess) {
            alert('Access Denied: You do not have permission to access the Admin Management System.');
            window.location.href = 'dashboard.html';
            return;
        }

        if (typeof currentUser !== 'undefined') currentUser = user;
        const nameEl = document.getElementById('current_username');
        if (nameEl) nameEl.innerText = user.username.toUpperCase();

        localStorage.setItem('himsUser', JSON.stringify(user));
    } catch (e) {
        console.error("Authorization check failed:", e);
        const userData = localStorage.getItem('himsUser');
        if (!userData) {
            window.location.href = 'login.html';
            return;
        }
        const user = JSON.parse(userData);
        if (!user.isAdmin || !user.permissions || !user.permissions['Admin']) {
            window.location.href = 'dashboard.html';
            return;
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    authorizeAccess();
});

function openAdminWindow(id) {
    const adminWindows = ['createUserWindow', 'updateUserWindow', 'loginInfoWindow'];
    adminWindows.forEach(wId => {
        const el = document.getElementById(wId);
        if (el) {
            el.style.display = (wId === id) ? 'flex' : 'none';
        }
    });

    document.querySelectorAll('.menu-item').forEach(item => item.classList.remove('active'));
    if (id === 'createUserWindow') {
        document.getElementById('nav_createUser')?.classList.add('active');
    } else if (id === 'updateUserWindow') {
        document.getElementById('nav_updateUser')?.classList.add('active');
    } else if (id === 'loginInfoWindow') {
        document.getElementById('nav_loginInfo')?.classList.add('active');
    }
}

function closeAdminWindow(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
    document.querySelectorAll('.menu-item').forEach(item => item.classList.remove('active'));
}
