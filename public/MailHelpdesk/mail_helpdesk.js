/**
 * HIMS Mail & Helpdesk Client-Side Controller
 * Manages Internal Mail, Helpdesk Tickets, Chronological Activities,
 * Real-time Notifications, Dashboard Metrics, and File Attachments.
 */

// Ensure all API calls inherit current authenticated user context
(function installApiAuthInterceptor() {
    const origFetch = window.fetch;
    window.fetch = function(url, opts) {
        opts = opts || {};
        opts.headers = opts.headers || {};
        try {
            const stored = localStorage.getItem('himsUser');
            if (stored) {
                const u = JSON.parse(stored);
                if (u && u.username) {
                    if (opts.headers instanceof Headers) {
                        if (!opts.headers.has('x-hims-username')) opts.headers.set('x-hims-username', u.username);
                    } else if (Array.isArray(opts.headers)) {
                        opts.headers.push(['x-hims-username', u.username]);
                    } else {
                        if (!opts.headers['x-hims-username']) opts.headers['x-hims-username'] = u.username;
                    }
                }
            }
        } catch(e) {}
        return origFetch(url, opts);
    };
})();

// Global State
let currentUser = null;
let currentMainTab = 'dashboard'; // 'dashboard', 'mail', 'it', 'maint', 'settings'
let currentView = 'dashboard';
let currentFolder = 'inbox';
let currentMailPage = 1;
let currentTicketPage = 1;
let currentTicketDomain = 'IT'; // 'IT' or 'Maintenance'
let currentTicketMode = 'my-tickets'; // 'my-tickets', 'assigned-tickets', 'all-tickets'
let currentOpenMessageId = null;
let currentOpenThreadId = null;
let currentOpenTicketId = null;

let allHimsUsers = [];
let allCategories = [];
let stagedComposeAttachments = [];
let stagedTicketAttachments = [];
let stagedConvReplyAttachments = [];
let selectedComposeTo = [];
let selectedComposeCc = [];

// =========================================================================
// 1. INITIALIZATION & SESSION
// =========================================================================
document.addEventListener('DOMContentLoaded', async () => {
    // Populate cached user in bottom status bar immediately
    try {
        const stored = localStorage.getItem('himsUser');
        if (stored) {
            const u = JSON.parse(stored);
            if (u && u.username) {
                const sEl = document.getElementById('statusUser');
                if (sEl) sEl.innerText = u.username;
            }
        }
    } catch(e) {}

    initClock();
    await initCurrentUser();
    await loadInitialData();
    initFlatpickrs();
    
    // Start periodic polling for notifications and badge counts (every 20s)
    setInterval(() => {
        loadNotifications(false);
        loadFolderCounts();
    }, 20000);

    // Close popovers on click outside
    document.addEventListener('click', (e) => {
        const notifDropdown = document.getElementById('notifDropdown');
        const notifBtn = document.getElementById('notifBellBtn');
        if (notifDropdown && notifBtn && !notifDropdown.contains(e.target) && !notifBtn.contains(e.target)) {
            notifDropdown.style.display = 'none';
        }

        const toDropdown = document.getElementById('composeToDropdown');
        const ccDropdown = document.getElementById('composeCcDropdown');
        if (toDropdown && !toDropdown.contains(e.target)) toDropdown.style.display = 'none';
        if (ccDropdown && !ccDropdown.contains(e.target)) ccDropdown.style.display = 'none';
    });
});

function initClock() {
    function update() {
        const now = new Date();
        const d = String(now.getDate()).padStart(2, '0');
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const y = now.getFullYear();
        const timeStr = now.toLocaleTimeString('en-US', { hour12: false });
        
        // Header clock and dashboard date
        const clockEl = document.getElementById('liveClock');
        if (clockEl) clockEl.innerText = `${d}-${m}-${y} ${timeStr}`;

        const dashDate = document.getElementById('dashTodayDate');
        if (dashDate) dashDate.innerText = `${d}-${m}-${y}`;

        // Bottom status bar
        const statusDateEl = document.getElementById('statusDateTime');
        if (statusDateEl) statusDateEl.innerText = `${d}-${m}-${y} ${timeStr}`;

        const statusDayEl = document.getElementById('statusDay');
        if (statusDayEl) {
            statusDayEl.innerText = now.toLocaleDateString('en-US', { weekday: 'long' });
        }
    }
    update();
    setInterval(update, 1000);
}

function initFlatpickrs() {
    if (typeof flatpickr === 'function') {
        const fromEl = document.getElementById('ticketDateFrom');
        const toEl = document.getElementById('ticketDateTo');
        if (fromEl) flatpickr(fromEl, { dateFormat: "Y-m-d", altInput: true, altFormat: "d-m-Y" });
        if (toEl) flatpickr(toEl, { dateFormat: "Y-m-d", altInput: true, altFormat: "d-m-Y" });
    }
}

async function initCurrentUser() {
    try {
        const stored = localStorage.getItem('himsUser');
        let headerUsername = '';
        if (stored) {
            try {
                const u = JSON.parse(stored);
                headerUsername = u.username || '';
            } catch (e) {}
        }

        const headers = {};
        if (headerUsername) headers['x-hims-username'] = headerUsername;

        const res = await fetch('/api/mail-helpdesk/users', { headers });

        if (res.status === 401) {
            window.location.href = 'login.html';
            return;
        }

        const data = await res.json();

        if (data.success && data.currentUser) {
            currentUser = data.currentUser;
            allHimsUsers = data.users || [];
            localStorage.setItem('himsUser', JSON.stringify(currentUser));

            const perms = currentUser.perms || {};

            // 1. Check No Access: Rule 1: If Mail Access = NO: Block direct access to mail_helpdesk.html
            if (perms.accessLevel === 'No Access' || !perms.canMail) {
                document.body.innerHTML = `
                    <div style="height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #0f172a; color: white; font-family: Cambria, Georgia, 'Times New Roman', serif; text-align: center; padding: 20px;">
                        <div style="width: 80px; height: 80px; border-radius: 50%; background: rgba(239, 68, 68, 0.2); display: flex; align-items: center; justify-content: center; margin-bottom: 20px; font-size: 36px; color: #ef4444;">
                            <i class="fas fa-ban"></i>
                        </div>
                        <h2 style="font-size: 24px; margin-bottom: 10px; color: #f8fafc;">Access Denied</h2>
                        <p style="font-size: 14px; color: #94a3b8; max-width: 480px; line-height: 1.6; margin-bottom: 24px;">
                            You do not have permission to access the <strong>Mail & Helpdesk</strong> module. Please contact your Hospital Administrator to request permission.
                        </p>
                        <a href="dashboard.html" style="background: #0284c7; color: white; padding: 10px 22px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 13px; display: inline-flex; align-items: center; gap: 8px;">
                            <i class="fas fa-arrow-left"></i> Return to Main Dashboard
                        </a>
                    </div>
                `;
                return;
            }

            // Update Bottom Status Bar User
            const uname = (currentUser.username || 'admin');
            const statusUserEl = document.getElementById('statusUser');
            if (statusUserEl) statusUserEl.innerText = uname;

            // Apply Role & Permission Restrictions to Navigation UI
            applySidebarPermissions(perms);

            // Restore saved tab across refresh or default to Dashboard
            const savedTab = window.HimsPageStateManager ? window.HimsPageStateManager.getActiveTab() : null;
            if (savedTab && ['mail', 'it', 'maint', 'settings'].includes(savedTab)) {
                switchMainTab(savedTab);
                if (savedTab === 'mail') {
                    const savedFolder = window.HimsPageStateManager ? window.HimsPageStateManager.getState('mail_folder') : null;
                    if (savedFolder) selectMailFolder(savedFolder);
                }
            } else {
                switchMainTab('dashboard');
            }
        }
    } catch (e) {
        console.error("Failed to initialize user session:", e);
    }
}

function applySidebarPermissions(perms) {
    const canMail = Boolean(perms && perms.canMail);
    const canIt = Boolean(perms && perms.canIt);
    const canMaint = Boolean(perms && perms.canMaintenance);
    const isAdmin = Boolean(currentUser?.isAdmin || (perms && perms.isHelpdeskAdmin));

    // 1. Mail Controls (Top Nav Option & Gmail Sidebar)
    const navMail = document.getElementById('navMainMail');
    if (navMail) navMail.style.display = canMail ? 'inline-flex' : 'none';

    const mailSection = document.getElementById('section-mail');
    if (mailSection && !canMail) mailSection.style.display = 'none';

    const btnCompose = document.getElementById('btnGmailCompose');
    if (btnCompose) btnCompose.style.display = canMail ? 'inline-flex' : 'none';

    // 2. IT Option: If Mail Access = YES but IT Complaints = NO: Hide IT Complaints navigation item.
    const navIt = document.getElementById('navComplaintsIT');
    if (navIt) {
        navIt.style.display = canIt ? 'inline-flex' : 'none';
        if (!canIt) {
            const badge = document.getElementById('badgeItTickets');
            if (badge) badge.innerText = '0';
        }
    }

    // 3. Maintenance Option: If Mail Access = YES but Maintenance = NO: Hide Maintenance navigation item.
    const navMaint = document.getElementById('navComplaintsMaint');
    if (navMaint) {
        navMaint.style.display = canMaint ? 'inline-flex' : 'none';
        if (!canMaint) {
            const badge = document.getElementById('badgeMaintTickets');
            if (badge) badge.innerText = '0';
        }
    }

    // 4. Settings Group Visibility
    // Condition: Visible ONLY when BOTH Assigned Tickets = Yes AND All Tickets = Yes
    const hasAssignedTickets = Boolean(perms?.hasAssignedTickets ?? (perms?.canSupportIt || perms?.canSupportMaint));
    const hasAllTickets = Boolean(perms?.hasAllTickets ?? (perms?.isItManager || perms?.isMaintManager));
    const canSettings = Boolean(perms?.canSettings ?? (hasAssignedTickets && hasAllTickets));

    const adminGrp = document.getElementById('navAdminSettingsGroup');
    if (adminGrp) {
        adminGrp.style.display = canSettings ? 'inline-flex' : 'none';
    }

    const settingsPanel = document.getElementById('view-settings');
    if (settingsPanel && !canSettings) {
        settingsPanel.classList.remove('active');
        settingsPanel.style.display = 'none';
        if (currentMainTab === 'settings') {
            switchMainTab('dashboard');
        }
    }
}

async function loadInitialData() {
    await Promise.all([
        loadFolderCounts(),
        loadNotifications(false),
        loadCategories(),
        loadDepartments(),
        loadDashboard()
    ]);
}

function logoutHIMS() {
    window.location.href = 'dashboard.html';
}

function logoutUser() {
    localStorage.removeItem('himsUser');
    window.location.href = 'login.html';
}

function toggleUserDropdown(event) {
    if (event) event.stopPropagation();
    const dd = document.getElementById('userDropdownMenu');
    if (!dd) return;
    const isVisible = dd.style.display === 'flex' || dd.style.display === 'block';
    dd.style.display = isVisible ? 'none' : 'flex';
}

// =========================================================================
// 2. MAIN NAVIGATION (EXACTLY 4 OPTIONS: MAIL, IT, MAINT, SETTINGS)
// =========================================================================
function switchMainTab(tabName) {
    currentMainTab = tabName;

    // 1. Update top navbar active state
    document.querySelectorAll('#appNavbar .top-nav-item').forEach(el => {
        if (el.getAttribute('data-main') === tabName) {
            el.classList.add('active');
        } else {
            el.classList.remove('active');
        }
    });

    const mailSection = document.getElementById('section-mail');
    const ticketsPanel = document.getElementById('view-tickets-list');
    const settingsPanel = document.getElementById('view-settings');
    const dashPanel = document.getElementById('view-dashboard');

    if (tabName === 'dashboard') {
        if (mailSection) mailSection.style.display = 'none';
        if (ticketsPanel) ticketsPanel.classList.remove('active');
        if (settingsPanel) settingsPanel.classList.remove('active');
        if (dashPanel) {
            dashPanel.style.display = 'flex';
            dashPanel.classList.add('active');
        }
        loadDashboard();
        return;
    }

    if (dashPanel) {
        dashPanel.style.display = 'none';
        dashPanel.classList.remove('active');
    }

    if (tabName === 'mail') {
        const perms = currentUser?.perms || {};
        if (perms.canMail === false) {
            alert("Access Denied: Internal Mail is disabled for your account.");
            return;
        }

        if (mailSection) mailSection.style.display = 'flex';
        if (ticketsPanel) ticketsPanel.classList.remove('active');
        if (settingsPanel) settingsPanel.classList.remove('active');

        // Restore active or default mail folder
        selectMailFolder(currentFolder || 'inbox');
    } else if (tabName === 'it') {
        if (mailSection) mailSection.style.display = 'none';
        if (settingsPanel) settingsPanel.classList.remove('active');
        openComplaintSection('IT');
    } else if (tabName === 'maint') {
        if (mailSection) mailSection.style.display = 'none';
        if (settingsPanel) settingsPanel.classList.remove('active');
        openComplaintSection('Maintenance');
    } else if (tabName === 'settings') {
        const perms = currentUser?.perms || {};
        const hasAssignedTickets = Boolean(perms?.hasAssignedTickets ?? (perms?.canSupportIt || perms?.canSupportMaint));
        const hasAllTickets = Boolean(perms?.hasAllTickets ?? (perms?.isItManager || perms?.isMaintManager));
        const canSettings = Boolean(perms?.canSettings ?? (hasAssignedTickets && hasAllTickets));

        if (!canSettings) {
            alert("Access Denied: Settings requires both 'Assigned Tickets' and 'All Tickets' permissions.");
            switchMainTab('dashboard');
            return;
        }
        if (mailSection) mailSection.style.display = 'none';
        if (ticketsPanel) ticketsPanel.classList.remove('active');
        if (settingsPanel) {
            settingsPanel.style.display = 'flex';
            settingsPanel.classList.add('active');
        }
        loadSettings();
    }
}

// Dedicated Mail Folder Selection (Gmail Sidebar)
function selectMailFolder(folderName) {
    if (currentUser?.perms && currentUser.perms.canMail === false) {
        alert("Access Denied: Internal Mail is disabled for your account.");
        return;
    }

    currentFolder = folderName || 'inbox';
    currentView = currentFolder;

    // Ensure dashboard is hidden
    const dashPanel = document.getElementById('view-dashboard');
    if (dashPanel) {
        dashPanel.style.display = 'none';
        dashPanel.classList.remove('active');
    }

    // Ensure mail section is displayed
    const mailSection = document.getElementById('section-mail');
    if (mailSection) mailSection.style.display = 'flex';

    // Ensure view-mail-list is active and view-mail-detail is hidden
    const mailList = document.getElementById('view-mail-list');
    const mailDetail = document.getElementById('view-mail-detail');
    if (mailList) mailList.classList.add('active');
    if (mailDetail) mailDetail.classList.remove('active');

    // Update active folder item in Gmail sidebar
    document.querySelectorAll('.gmail-folder-item').forEach(el => {
        if (el.getAttribute('data-folder') === currentFolder) {
            el.classList.add('active');
        } else {
            el.classList.remove('active');
        }
    });

    const titles = {
        inbox: 'Inbox',
        sent: 'Sent Mail',
        drafts: 'Drafts',
        starred: 'Starred Messages',
        archive: 'Archived Mail',
        trash: 'Trash'
    };
    const titleEl = document.getElementById('mailFolderTitle');
    if (titleEl) titleEl.innerText = titles[currentFolder] || 'Mail';

    const senderRecipientCol = document.getElementById('colSenderRecipient');
    if (senderRecipientCol) {
        senderRecipientCol.innerText = currentFolder === 'sent' ? 'Recipient & Department' : 'Participant & Department';
    }

    loadMailList(1);
    loadFolderCounts();
}

// Backwards-compatible view router
function switchView(viewName) {
    if (!viewName) return;

    if (viewName === 'dashboard') {
        switchMainTab('dashboard');
    } else if (viewName === 'mail') {
        switchMainTab('mail');
    } else if (['inbox', 'sent', 'drafts', 'starred', 'archive', 'trash'].includes(viewName)) {
        switchMainTab('mail');
        selectMailFolder(viewName);
    } else if (viewName === 'complaints-it' || viewName === 'it') {
        switchMainTab('it');
    } else if (viewName === 'complaints-maint' || viewName === 'maint') {
        switchMainTab('maint');
    } else if (viewName === 'settings') {
        switchMainTab('settings');
    } else if (['my-tickets', 'assigned-tickets', 'all-tickets'].includes(viewName)) {
        const mailSection = document.getElementById('section-mail');
        if (mailSection) mailSection.style.display = 'none';

        const dashPanel = document.getElementById('view-dashboard');
        if (dashPanel) {
            dashPanel.style.display = 'none';
            dashPanel.classList.remove('active');
        }

        const domain = currentTicketDomain || 'IT';
        document.querySelectorAll('#appNavbar .top-nav-item').forEach(el => {
            const expected = domain === 'IT' ? 'it' : 'maint';
            if (el.getAttribute('data-main') === expected) el.classList.add('active');
            else el.classList.remove('active');
        });

        const p = document.getElementById('view-tickets-list');
        if (p) p.classList.add('active');

        switchTicketSubTab(viewName);
    }
}

function openComplaintSection(domain) {
    const perms = currentUser?.perms || {};
    const canIt = Boolean(perms.canIt);
    const canMaint = Boolean(perms.canMaintenance);
    if (domain === 'IT' && !canIt) {
        alert("Access Denied: You do not have permission to access IT Complaints.");
        return;
    }
    if (domain === 'Maintenance' && !canMaint) {
        alert("Access Denied: You do not have permission to access Maintenance Complaints.");
        return;
    }

    currentTicketDomain = domain || 'IT';
    const hasMy = Boolean(currentTicketDomain === 'IT' ? perms.canItMy : perms.canMaintMy);
    const isDomainSupport = Boolean((currentTicketDomain === 'IT' && perms.canSupportIt) || (currentTicketDomain === 'Maintenance' && perms.canSupportMaint));
    const isDomainManager = Boolean((currentTicketDomain === 'IT' && perms.isItManager) || (currentTicketDomain === 'Maintenance' && perms.isMaintManager));

    if (hasMy) {
        currentTicketMode = 'my-tickets';
    } else if (isDomainSupport) {
        currentTicketMode = 'assigned-tickets';
    } else if (isDomainManager) {
        currentTicketMode = 'all-tickets';
    } else {
        alert(`Access Denied: You do not have permission to view tickets in ${domain}.`);
        return;
    }

    // Hide Gmail Mail section and Dashboard so helpdesk takes full width
    const mailSection = document.getElementById('section-mail');
    if (mailSection) mailSection.style.display = 'none';

    const dashPanel = document.getElementById('view-dashboard');
    if (dashPanel) {
        dashPanel.style.display = 'none';
        dashPanel.classList.remove('active');
    }

    // Update active state in top navigation
    document.querySelectorAll('#appNavbar .top-nav-item').forEach(el => {
        const expected = domain === 'IT' ? 'it' : 'maint';
        if (el.getAttribute('data-main') === expected) {
            el.classList.add('active');
        } else {
            el.classList.remove('active');
        }
    });

    // Switch view panel to tickets-list
    document.querySelectorAll('.view-panel').forEach(p => p.classList.remove('active'));
    const p = document.getElementById('view-tickets-list');
    if (p) p.classList.add('active');

    // Update Header Titles and Button Labels
    const titleEl = document.getElementById('ticketsViewTitle');
    if (titleEl) {
        titleEl.innerText = domain === 'IT' ? 'IT Helpdesk' : 'Maintenance Helpdesk';
    }

    const btnCreateText = document.getElementById('btnCreateComplaintText');
    if (btnCreateText) {
        btnCreateText.innerText = domain === 'IT' ? 'New IT Complaint' : 'New Maintenance Complaint';
    }

    // Configure Manager Subtabs for this domain
    configureTicketSubtabs(domain);

    // Populate categories filter for this domain
    populateDomainCategoryFilter(domain);

    // Reset filters without reload and then load tickets
    resetTicketFiltersWithoutReload();
    loadTicketsList(1);
}

function configureTicketSubtabs(domain) {
    const perms = currentUser?.perms || {};
    const canIt = Boolean(perms.canIt);
    const canMaint = Boolean(perms.canMaintenance);
    const hasDomain = domain === 'IT' ? canIt : canMaint;
    const hasMy = hasDomain && Boolean(domain === 'IT' ? perms.canItMy : perms.canMaintMy);
    const isDomainManager = hasDomain && Boolean((domain === 'IT' && perms.isItManager) || (domain === 'Maintenance' && perms.isMaintManager));
    const isDomainSupport = hasDomain && Boolean((domain === 'IT' && perms.canSupportIt) || (domain === 'Maintenance' && perms.canSupportMaint));

    const subtabsBar = document.getElementById('ticketSubtabsBar');
    const tabMy = document.getElementById('tabMyTickets');
    const tabAssigned = document.getElementById('tabAssignedTickets');
    const tabAll = document.getElementById('tabAllTickets');

    if (tabMy) {
        tabMy.className = `btn-tab ${currentTicketMode === 'my-tickets' ? 'active' : ''}`;
        tabMy.style.display = hasMy ? 'inline-flex' : 'none';
    }
    if (tabAssigned) {
        tabAssigned.className = `btn-tab ${currentTicketMode === 'assigned-tickets' ? 'active' : ''}`;
        tabAssigned.style.display = isDomainSupport ? 'inline-flex' : 'none';
    }
    if (tabAll) {
        tabAll.className = `btn-tab ${currentTicketMode === 'all-tickets' ? 'active' : ''}`;
        tabAll.style.display = isDomainManager ? 'inline-flex' : 'none';
    }

    const btnCreate = document.getElementById('btnCreateComplaint');
    if (btnCreate) {
        btnCreate.style.display = hasMy ? 'inline-flex' : 'none';
    }

    const advFilters = document.getElementById('allTicketsAdvancedFilters');
    if (advFilters) advFilters.style.display = currentTicketMode === 'all-tickets' ? 'flex' : 'none';

    if (subtabsBar) subtabsBar.style.display = (hasMy || isDomainSupport || isDomainManager) ? 'flex' : 'none';
}

function switchTicketSubTab(mode) {
    const perms = currentUser?.perms || {};
    const canIt = Boolean(perms.canIt);
    const canMaint = Boolean(perms.canMaintenance);
    const hasDomain = currentTicketDomain === 'IT' ? canIt : canMaint;
    if (!hasDomain) {
        alert(`Access Denied: Access to ${currentTicketDomain} complaints is disabled for your account.`);
        return;
    }
    const hasMy = Boolean(currentTicketDomain === 'IT' ? perms.canItMy : perms.canMaintMy);
    const isDomainManager = (currentTicketDomain === 'IT' && perms.isItManager) ||
                            (currentTicketDomain === 'Maintenance' && perms.isMaintManager);
    const isDomainSupport = (currentTicketDomain === 'IT' && perms.canSupportIt) ||
                            (currentTicketDomain === 'Maintenance' && perms.canSupportMaint);

    if (mode === 'my-tickets' && !hasMy) {
        alert(`Access Denied: You do not have permission to view My Tickets in ${currentTicketDomain}.`);
        return;
    }

    if (mode === 'assigned-tickets' && !isDomainSupport) {
        alert(`Access Denied: You do not have permission to view assigned ${currentTicketDomain} tickets.`);
        return;
    }

    if (mode === 'all-tickets' && !isDomainManager) {
        alert(`Access Denied: Only authorized managers can view all ${currentTicketDomain} tickets.`);
        return;
    }

    currentTicketMode = mode;
    const tabMy = document.getElementById('tabMyTickets');
    const tabAssigned = document.getElementById('tabAssignedTickets');
    const tabAll = document.getElementById('tabAllTickets');

    if (tabMy) tabMy.className = `btn-tab ${mode === 'my-tickets' ? 'active' : ''}`;
    if (tabAssigned) tabAssigned.className = `btn-tab ${mode === 'assigned-tickets' ? 'active' : ''}`;
    if (tabAll) tabAll.className = `btn-tab ${mode === 'all-tickets' ? 'active' : ''}`;

    const advFilters = document.getElementById('allTicketsAdvancedFilters');
    if (advFilters) {
        advFilters.style.display = mode === 'all-tickets' ? 'flex' : 'none';
    }

    loadTicketsList(1);
}

// =========================================================================
// 3. FOLDER COUNTS & NOTIFICATIONS
// =========================================================================
async function loadFolderCounts() {
    try {
        const res = await fetch('/api/mail/folders/counts');
        const data = await res.json();
        if (data.success && data.counts) {
            const c = data.counts;
            setBadge('badgeMailTotal', c.inboxUnread);
            setBadge('badgeInbox', c.inboxUnread);
            setBadge('badgeSent', c.sentTotal);
            setBadge('badgeDrafts', c.draftsTotal);
            setBadge('badgeStarred', c.starredTotal);
            setBadge('badgeItTickets', c.itOpenTickets);
            setBadge('badgeMaintTickets', c.maintOpenTickets);
        }
    } catch (e) {
        console.error("Error loading folder counts:", e);
    }
}

function setBadge(id, count) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerText = count || 0;
    if (!count || count === 0) {
        el.style.display = 'none';
    } else {
        el.style.display = 'inline-block';
    }
}

function toggleNotifDropdown() {
    const dd = document.getElementById('notifDropdown');
    if (!dd) return;
    if (dd.style.display === 'flex') {
        dd.style.display = 'none';
    } else {
        dd.style.display = 'flex';
        loadNotifications(true);
    }
}

async function loadNotifications(markSeen = false) {
    try {
        const res = await fetch('/api/mail-helpdesk/notifications');
        const data = await res.json();
        if (data.success) {
            const badge = document.getElementById('notifBadge');
            if (badge) {
                badge.innerText = data.unreadCount || 0;
                badge.style.display = data.unreadCount > 0 ? 'inline-block' : 'none';
            }

            const listEl = document.getElementById('notifList');
            if (listEl) {
                if (!data.notifications || data.notifications.length === 0) {
                    listEl.innerHTML = '<div style="padding: 24px; text-align: center; color: #94a3b8; font-size: 13px;">No notifications yet</div>';
                    return;
                }

                listEl.innerHTML = data.notifications.map(n => {
                    const icon = n.link_type === 'ticket' ? 'fa-ticket-alt' : 'fa-envelope';
                    const timeStr = formatHimsDateTime(n.created_at);
                    return `
                        <div class="notif-item ${n.is_read ? '' : 'unread'}" onclick="handleNotifClick(${n.id}, '${n.link_type}', ${n.link_id})">
                            <div class="notif-icon"><i class="fas ${icon}"></i></div>
                            <div class="notif-content">
                                <div class="notif-title">${escapeHtml(n.title)}</div>
                                <div class="notif-desc">${escapeHtml(n.message)}</div>
                                <div class="notif-time">${timeStr}</div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }
    } catch (e) {
        console.error("Error loading notifications:", e);
    }
}

async function handleNotifClick(notifId, linkType, linkId) {
    try {
        await fetch(`/api/mail-helpdesk/notifications/${notifId}/read`, { method: 'POST' });
        loadNotifications(false);
    } catch (e) {}

    const dd = document.getElementById('notifDropdown');
    if (dd) dd.style.display = 'none';

    if (linkType === 'mail' && linkId) {
        openMessage(linkId);
    } else if (linkType === 'ticket' && linkId) {
        openTicketDetails(linkId);
    }
}

async function markAllNotificationsRead() {
    try {
        await fetch('/api/mail-helpdesk/notifications/mark-all-read', { method: 'POST' });
        loadNotifications(false);
        showToast("All notifications marked as read.", "success");
    } catch (e) {
        showToast("Failed to mark notifications read", "error");
    }
}

// =========================================================================
// 4. DASHBOARD
// =========================================================================
async function loadDashboard() {
    try {
        const perms = currentUser?.perms || {};
        const canMail = Boolean(perms.canMail);
        const canIt = Boolean(perms.canIt);
        const canMaint = Boolean(perms.canMaintenance);
        const canComplaints = canIt || canMaint;

        const res = await fetch('/api/mail-helpdesk/dashboard');
        const data = await res.json();
        if (!data.success) return;

        const s = data.stats || {};
        setText('statReceived', canMail ? (s.totalReceived || 0) : 0);
        setText('statUnread', canMail ? (s.unreadMessages || 0) : 0);
        setText('statSent', canMail ? (s.sentMessages || 0) : 0);
        setText('statMyOpenTickets', canComplaints ? (s.myOpenTickets || 0) : 0);
        setText('statAssignedToMe', canComplaints ? (s.ticketsAssignedToMe || 0) : 0);
        setText('statInProgress', canComplaints ? (s.ticketsInProgress || 0) : 0);
        setText('statResolved', canComplaints ? (s.resolvedTickets || 0) : 0);
        setText('statCriticalOpen', canComplaints ? (s.criticalOpenTickets || 0) : 0);

        // Control ticket stat cards disabled state
        const ticketCardIds = ['statMyOpenTickets', 'statAssignedToMe', 'statInProgress', 'statResolved', 'statCriticalOpen'];
        ticketCardIds.forEach(id => {
            const el = document.getElementById(id);
            const card = el ? el.closest('.dash-card') : null;
            if (card) {
                if (!canComplaints) {
                    card.classList.add('disabled');
                    card.style.opacity = '0.4';
                    card.style.pointerEvents = 'none';
                    card.style.cursor = 'not-allowed';
                    card.setAttribute('title', 'Helpdesk access disabled');
                } else {
                    card.classList.remove('disabled');
                    card.style.opacity = '';
                    card.style.pointerEvents = '';
                    card.style.cursor = '';
                    card.removeAttribute('title');
                }
            }
        });

        // Control mail stat cards disabled state
        const mailCardIds = ['statReceived', 'statUnread', 'statSent'];
        mailCardIds.forEach(id => {
            const el = document.getElementById(id);
            const card = el ? el.closest('.dash-card') : null;
            if (card) {
                if (!canMail) {
                    card.classList.add('disabled');
                    card.style.opacity = '0.4';
                    card.style.pointerEvents = 'none';
                    card.style.cursor = 'not-allowed';
                    card.setAttribute('title', 'Mail access disabled');
                } else {
                    card.classList.remove('disabled');
                    card.style.opacity = '';
                    card.style.pointerEvents = '';
                    card.style.cursor = '';
                    card.removeAttribute('title');
                }
            }
        });

        // Recent Messages Feed
        const msgContainer = document.getElementById('dashRecentMessagesList');
        if (msgContainer) {
            if (!canMail) {
                msgContainer.innerHTML = '<div style="padding: 24px; text-align: center; color: #94a3b8; font-size: 13px;"><i class="fas fa-lock" style="margin-right: 6px;"></i>Internal Mail access is disabled for your account.</div>';
            } else if (!data.recentMessages || data.recentMessages.length === 0) {
                msgContainer.innerHTML = '<div style="padding: 24px; text-align: center; color: #94a3b8; font-size: 13px;">No recent messages</div>';
            } else {
                msgContainer.innerHTML = `
                    <table class="hims-table">
                        <tbody>
                            ${data.recentMessages.map(m => `
                                <tr class="${m.is_read ? '' : 'unread-row'}" onclick="openMessage(${m.id})">
                                    <td style="width: 24px;"><i class="fas ${m.is_read ? 'fa-envelope-open text-muted' : 'fa-envelope text-primary'}"></i></td>
                                    <td style="width: 130px; font-weight: 600;">${escapeHtml(m.sender_username)}</td>
                                    <td>
                                        <div style="font-weight: ${m.is_read ? '500' : '700'};">${escapeHtml(m.subject)}</div>
                                    </td>
                                    <td style="width: 120px; font-size: 11px; color: #64748b; text-align: right;">${formatHimsDateTime(m.sent_at || m.created_at)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            }
        }

        // Recent Tickets Feed
        const tktContainer = document.getElementById('dashRecentTicketsList');
        const tktHeaderLink = tktContainer?.closest('.panel-card')?.querySelector('.panel-card-header a');
        if (tktHeaderLink) {
            tktHeaderLink.style.display = canComplaints ? 'inline-block' : 'none';
        }
        if (tktContainer) {
            if (!canComplaints) {
                tktContainer.innerHTML = '<div style="padding: 24px; text-align: center; color: #94a3b8; font-size: 13px;"><i class="fas fa-lock" style="margin-right: 6px;"></i>Complaints & Helpdesk access is disabled for your account.</div>';
            } else if (!data.recentTickets || data.recentTickets.length === 0) {
                tktContainer.innerHTML = '<div style="padding: 24px; text-align: center; color: #94a3b8; font-size: 13px;">No recent tickets</div>';
            } else {
                tktContainer.innerHTML = `
                    <table class="hims-table">
                        <tbody>
                            ${data.recentTickets.map(t => `
                                <tr onclick="openTicketDetails(${t.id})">
                                    <td style="width: 120px; font-weight: 700; color: #0284c7;">${escapeHtml(t.ticket_no)}</td>
                                    <td>
                                        <div style="font-weight: 600;">${escapeHtml(t.subject)}</div>
                                        <div style="font-size: 11px; color: #64748b;">By: ${escapeHtml(t.requester_username || 'Staff')} | ${escapeHtml(t.category_name)}</div>
                                    </td>
                                    <td style="width: 90px; text-align: center;">
                                        <span class="priority-badge priority-${(t.priority || 'Normal').toLowerCase()}">${t.priority}</span>
                                    </td>
                                    <td style="width: 100px; text-align: center;">
                                        <span class="status-badge status-${(t.status || 'Open').toLowerCase().replace(' ', '-')}">${t.status}</span>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            }
        }
    } catch (e) {
        console.error("Dashboard Load Error:", e);
    }
}

// =========================================================================
// 5. MAIL LISTING
// =========================================================================
async function loadMailList(page = 1) {
    currentMailPage = page;
    const tbody = document.getElementById('mailTableBody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding: 30px; color:#94a3b8;">Loading conversations...</td></tr>';

    const search = document.getElementById('mailSearchInput')?.value.trim() || '';
    const filter = document.getElementById('mailFilterSelect')?.value || 'all';

    try {
        const url = `/api/mail/messages?folder=${currentFolder}&search=${encodeURIComponent(search)}&filter=${filter}&page=${page}&limit=20`;
        const res = await fetch(url);
        const data = await res.json();

        if (!data.success) {
            if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding: 20px; color:#dc2626;">Error: ${data.message}</td></tr>`;
            return;
        }

        const countEl = document.getElementById('mailFolderCount');
        if (countEl) countEl.innerText = `${data.total} conversations`;

        const prevBtn = document.getElementById('btnMailPrev');
        const nextBtn = document.getElementById('btnMailNext');
        if (prevBtn) prevBtn.disabled = page <= 1;
        if (nextBtn) nextBtn.disabled = page >= data.totalPages;

        const infoEl = document.getElementById('mailPaginationInfo');
        if (infoEl) {
            const start = data.total === 0 ? 0 : (page - 1) * 20 + 1;
            const end = Math.min(page * 20, data.total);
            infoEl.innerText = `Showing ${start}-${end} of ${data.total}`;
        }

        const list = data.conversations || data.messages || [];
        if (!list || list.length === 0) {
            if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding: 40px; color:#94a3b8;">No conversations found in ${currentFolder}</td></tr>`;
            return;
        }

        if (tbody) {
            tbody.innerHTML = list.map((m, idx) => {
                const sNo = (page - 1) * 20 + idx + 1;

                // Other participant name and department
                let participantHtml = '';
                if (m.other_participant_name) {
                    participantHtml = `
                        <div style="font-weight: 700; color: #0f2744; font-size: 13px;">${escapeHtml(m.other_participant_name)}</div>
                        <div style="font-size: 11px; color: #0284c7; font-weight: 600;">
                            <i class="fas fa-building" style="font-size: 10px; margin-right: 3px;"></i>${escapeHtml(m.other_participant_dept || 'General')}
                        </div>
                    `;
                } else if (m.sender_username) {
                    participantHtml = `
                        <div style="font-weight: 700; color: #0f2744; font-size: 13px;">${escapeHtml(m.sender_username)}</div>
                        <div style="font-size: 11px; color: #64748b;">${escapeHtml(m.sender_department || 'Staff')}</div>
                    `;
                } else {
                    participantHtml = `<span style="color:#64748b;">(No other participants)</span>`;
                }

                const dateTime = formatHimsDateTime(m.latest_date || m.sent_at || m.created_at);
                const hasClip = m.has_attachments ? '<i class="fas fa-paperclip text-primary" title="Has Attachments"></i>' : '-';
                const isUnread = (m.unread_count && m.unread_count > 0) || (!m.is_read && m.unread_count === undefined);
                const isStarred = m.is_starred ? 'starred' : '';
                const msgId = m.latest_message_id || m.message_id || m.id;
                const threadId = m.thread_id || msgId;

                const unreadBadge = m.unread_count > 0 ? 
                    `<span class="badge-unread-count" style="margin-right: 6px;">${m.unread_count} new</span>` : '';
                const threadBadge = (m.total_messages && m.total_messages > 1) ? 
                    `<span class="badge-thread-count" style="margin-right: 6px;"><i class="fas fa-comments" style="font-size: 10px; margin-right: 2px;"></i>${m.total_messages}</span>` : '';

                return `
                    <tr class="${isUnread ? 'unread-row' : ''}" data-thread-id="${threadId}" data-msg-id="${msgId}">
                        <td onclick="event.stopPropagation()">
                            <input type="checkbox" class="mail-row-checkbox" value="${msgId}">
                        </td>
                        <td onclick="event.stopPropagation()">
                            <i class="fas fa-star star-icon ${isStarred}" onclick="toggleStarMail(${msgId}, this)"></i>
                        </td>
                        <td>${sNo}</td>
                        <td onclick="openConversation('${threadId}', ${msgId})">${participantHtml}</td>
                        <td onclick="openConversation('${threadId}', ${msgId})">
                            <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
                                ${unreadBadge}
                                ${threadBadge}
                                <span style="font-weight: ${isUnread ? '700' : '600'}; color: #0f2744;">${escapeHtml(m.subject || '(No subject)')}</span>
                                ${m.priority && m.priority !== 'Normal' ? `<span class="priority-badge priority-${m.priority.toLowerCase()}">${m.priority}</span>` : ''}
                            </div>
                            <div style="color: #64748b; font-size: 12px; margin-top: 2px;">
                                ${escapeHtml(m.snippet || m.body || '')}
                            </div>
                        </td>
                        <td style="text-align: center;" onclick="openConversation('${threadId}', ${msgId})">${hasClip}</td>
                        <td onclick="openConversation('${threadId}', ${msgId})" style="font-size: 12px; color: #64748b;">${dateTime}</td>
                        <td style="text-align: center;" onclick="event.stopPropagation()">
                            <button class="btn-action" style="padding: 3px 6px; font-size: 11px; display: inline-flex;" onclick="openConversation('${threadId}', ${msgId})" title="Open Conversation"><i class="fas fa-comments"></i></button>
                            <button class="btn-action btn-danger" style="padding: 3px 6px; font-size: 11px; display: inline-flex;" onclick="quickTrashMail(${msgId})" title="Delete"><i class="fas fa-trash-alt"></i></button>
                        </td>
                    </tr>
                `;
            }).join('');
        }
    } catch (e) {
        console.error("Error loading mail list:", e);
    }
}

function handleMailSearch(e) {
    if (e.key === 'Enter') loadMailList(1);
}

function navigateMailPage(delta) {
    loadMailList(currentMailPage + delta);
}

function toggleSelectAllMails(chk) {
    document.querySelectorAll('.mail-row-checkbox').forEach(c => c.checked = chk.checked);
}

async function toggleStarMail(msgId, el) {
    try {
        const res = await fetch(`/api/mail/messages/${msgId}/star`, { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            if (data.is_starred) el.classList.add('starred');
            else el.classList.remove('starred');
            loadFolderCounts();
        }
    } catch (e) {}
}

async function quickTrashMail(msgId) {
    try {
        const action = currentFolder === 'trash' ? 'permanent_delete' : 'trash';
        const res = await fetch(`/api/mail/messages/${msgId}/trash`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action })
        });
        const data = await res.json();
        if (data.success) {
            showToast(action === 'trash' ? "Message moved to trash" : "Message permanently deleted", "success");
            loadMailList(currentMailPage);
            loadFolderCounts();
        }
    } catch (e) {
        showToast("Failed to delete message", "error");
    }
}

async function batchMailAction(action) {
    const selected = Array.from(document.querySelectorAll('.mail-row-checkbox:checked')).map(c => parseInt(c.value, 10));
    if (selected.length === 0) {
        return alert("Please select at least one message.");
    }

    try {
        const res = await fetch('/api/mail/messages/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messageIds: selected, action })
        });
        const data = await res.json();
        if (data.success) {
            showToast(`Batch operation applied to ${data.count} messages.`, "success");
            loadMailList(currentMailPage);
            loadFolderCounts();
        }
    } catch (e) {
        showToast("Batch action failed", "error");
    }
}

// =========================================================================
// 6. PRIVATE CONVERSATION VIEW & INLINE REPLY
// =========================================================================
async function openConversation(threadId, fallbackMsgId) {
    const target = threadId || fallbackMsgId;
    if (!target) return;

    try {
        const res = await fetch(`/api/mail/conversations/${target}`);
        const data = await res.json();
        if (!data.success) {
            return alert(data.message || "Failed to load conversation");
        }

        currentOpenThreadId = data.threadId || threadId;
        currentOpenMessageId = data.message?.id || fallbackMsgId;

        // Switch to conversation view panel
        const mailSection = document.getElementById('section-mail');
        if (mailSection) mailSection.style.display = 'flex';
        document.querySelectorAll('.view-panel').forEach(p => p.classList.remove('active'));
        const detailPanel = document.getElementById('view-mail-detail');
        if (detailPanel) detailPanel.classList.add('active');

        // Set Subject
        setText('convDetailSubject', data.subject || 'Private Conversation');

        // Participants Chips Bar
        const partChipsEl = document.getElementById('convParticipantsList');
        if (partChipsEl) {
            const parts = data.participants || [];
            if (parts.length === 0) {
                partChipsEl.innerHTML = '<span style="font-size:12px; color:#94a3b8;">No participants listed</span>';
            } else {
                partChipsEl.innerHTML = parts.map(p => {
                    const isMe = currentUser && (p.id === currentUser.id || p.username === currentUser.username);
                    const initials = (p.username || 'U').substring(0, 2).toUpperCase();
                    return `
                        <div class="conv-participant-chip" title="${escapeHtml(p.role || 'Staff')}">
                            <span style="width:20px; height:20px; border-radius:50%; background:#0284c7; color:white; display:inline-flex; align-items:center; justify-content:center; font-size:10px; font-weight:700;">${initials}</span>
                            <span>${escapeHtml(p.username)}</span>
                            <span class="badge-dept">${escapeHtml(p.department_name || 'Staff')}</span>
                            ${isMe ? '<span class="badge-you">You</span>' : ''}
                        </div>
                    `;
                }).join('');
            }
        }

        // Chronological Messages Timeline
        const msgContainer = document.getElementById('convMessagesContainer');
        if (msgContainer) {
            const msgs = data.messages || (data.message ? [data.message] : []);
            if (msgs.length === 0) {
                msgContainer.innerHTML = '<div style="text-align: center; padding: 40px; color: #94a3b8;">No messages in this conversation</div>';
            } else {
                msgContainer.innerHTML = msgs.map(msg => {
                    const isMe = currentUser && (msg.sender_id === currentUser.id || msg.sender_username === currentUser.username);
                    const initials = (msg.sender_username || 'U').substring(0, 2).toUpperCase();
                    const dateTime = formatHimsDateTime(msg.sent_at || msg.created_at);

                    let attsHtml = '';
                    if (msg.attachments && msg.attachments.length > 0) {
                        attsHtml = `
                            <div class="conv-msg-attachments">
                                ${msg.attachments.map(a => `
                                    <a href="/api/mail-helpdesk/attachments/${a.id}/download" target="_blank" class="attachment-pill">
                                        <i class="fas fa-file-download"></i>
                                        <span>${escapeHtml(a.original_filename)}</span>
                                        <span class="file-size">(${formatBytes(a.file_size)})</span>
                                    </a>
                                `).join('')}
                            </div>
                        `;
                    }

                    // Body formatting
                    let bodyHtml = '';
                    if (/<[a-z][\s\S]*>/i.test(msg.body)) {
                        bodyHtml = sanitizeHtmlContent(msg.body);
                    } else {
                        bodyHtml = escapeHtml(msg.body || '').replace(/\n/g, '<br>');
                    }

                    const priorityBadge = (msg.priority && msg.priority !== 'Normal') ?
                        `<span class="priority-badge priority-${msg.priority.toLowerCase()}">${msg.priority}</span>` : '';

                    return `
                        <div class="conv-msg-card ${isMe ? 'from-me' : ''}">
                            <div class="conv-msg-header">
                                <div class="conv-msg-header-left">
                                    <div class="conv-msg-avatar" style="${isMe ? 'background:#0369a1;' : ''}">${initials}</div>
                                    <div>
                                        <div style="font-weight: 700; color: #0f172a; font-size: 13px;">
                                            ${escapeHtml(msg.sender_username)}
                                            <span class="badge-dept" style="margin-left: 4px;">${escapeHtml(msg.sender_department || 'Staff')}</span>
                                            ${isMe ? '<span class="badge-you" style="margin-left: 4px;">You</span>' : ''}
                                        </div>
                                    </div>
                                </div>
                                <div class="conv-msg-header-right">
                                    ${priorityBadge}
                                    <i class="far fa-clock" style="font-size: 11px;"></i>
                                    <span>${dateTime}</span>
                                </div>
                            </div>
                            <div class="conv-msg-body">
                                ${bodyHtml}
                            </div>
                            ${attsHtml}
                        </div>
                    `;
                }).join('');
            }
        }

        // Reset inline reply form
        const replyInput = document.getElementById('convReplyText');
        if (replyInput) replyInput.value = '';
        stagedConvReplyAttachments = [];
        renderConvReplyStagedFiles();

        loadFolderCounts();
    } catch (e) {
        console.error("Error opening conversation:", e);
    }
}

// Backward compatibility alias:
function openMessage(messageId) {
    openConversation(null, messageId);
}

function handleConvReplyFile(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    files.forEach(file => {
        const reader = new FileReader();
        reader.onload = async (evt) => {
            try {
                const base64Data = evt.target.result;
                const res = await fetch('/api/mail-helpdesk/attachments/upload', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        filename: file.name,
                        mimeType: file.type,
                        base64Data
                    })
                });
                const data = await res.json();
                if (data.success && data.attachment) {
                    stagedConvReplyAttachments.push(data.attachment);
                    renderConvReplyStagedFiles();
                } else {
                    showToast(data.message || "Failed to upload file", "error");
                }
            } catch (err) {
                showToast("File upload failed", "error");
            }
        };
        reader.readAsDataURL(file);
    });
    e.target.value = '';
}

function renderConvReplyStagedFiles() {
    const container = document.getElementById('convReplyStagedFiles');
    if (!container) return;
    if (stagedConvReplyAttachments.length === 0) {
        container.innerHTML = '';
        return;
    }
    container.innerHTML = stagedConvReplyAttachments.map((f, idx) => `
        <div class="staged-file-chip">
            <i class="fas fa-paperclip"></i>
            <span>${escapeHtml(f.original_filename)}</span>
            <span style="font-size: 11px; color: #64748b;">(${formatBytes(f.file_size)})</span>
            <i class="fas fa-times remove-file" onclick="removeConvReplyFile(${idx})" title="Remove"></i>
        </div>
    `).join('');
}

function removeConvReplyFile(index) {
    stagedConvReplyAttachments.splice(index, 1);
    renderConvReplyStagedFiles();
}

async function submitConversationReply() {
    if (!currentOpenThreadId) {
        return alert("No active conversation thread found.");
    }

    const replyInput = document.getElementById('convReplyText');
    const body = replyInput?.value.trim() || '';
    const attachmentIds = stagedConvReplyAttachments.map(a => a.id);

    if (!body && attachmentIds.length === 0) {
        return alert("Please enter a reply message or attach a file.");
    }

    const btn = document.getElementById('btnSendConvReply');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
    }

    try {
        const res = await fetch(`/api/mail/conversations/${currentOpenThreadId}/reply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ body, attachmentIds })
        });
        const data = await res.json();

        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Reply';
        }

        if (data.success) {
            showToast("Reply sent successfully.", "success");
            // Reload conversation to display the new reply immediately
            await openConversation(currentOpenThreadId);
            loadFolderCounts();
        } else {
            showToast(data.message || "Failed to send reply", "error");
        }
    } catch (e) {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Reply';
        }
        showToast("Error sending reply", "error");
    }
}

function backToMailList() {
    selectMailFolder(currentFolder || 'inbox');
}

function replyCurrentMail(replyAll = false) {
    if (!currentOpenThreadId) return;
    openConversation(currentOpenThreadId);
    document.getElementById('convReplyText')?.focus();
}

function forwardCurrentMail() {
    if (!currentOpenMessageId) return;
    fetch(`/api/mail/messages/${currentOpenMessageId}`).then(r => r.json()).then(data => {
        if (!data.success) return;
        const m = data.message;
        openComposeModal({
            subject: m.subject.startsWith('Fwd:') ? m.subject : `Fwd: ${m.subject}`,
            body: `<br><br>---------- Forwarded message ---------<br>From: ${m.sender_username}<br>Date: ${m.sent_at}<br>Subject: ${m.subject}<br><br>${m.body}`
        });
    });
}

async function toggleArchiveCurrentMail() {
    if (!currentOpenMessageId) return;
    await fetch(`/api/mail/messages/${currentOpenMessageId}/archive`, { method: 'POST' });
    showToast("Conversation archived.", "success");
    backToMailList();
}

async function trashCurrentMail() {
    if (!currentOpenMessageId) return;
    await fetch(`/api/mail/messages/${currentOpenMessageId}/trash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'trash' })
    });
    showToast("Conversation moved to trash.", "success");
    backToMailList();
}

// =========================================================================
// 7. COMPOSE MODAL & ATTACHMENT STAGING
// =========================================================================
function openComposeModal(prefill = {}) {
    if (currentUser?.perms && currentUser.perms.canMail === false) {
        alert("Access Denied: Internal Mail is disabled for your account.");
        return;
    }
    stagedComposeAttachments = [];
    selectedComposeTo = [];
    selectedComposeCc = [];

    // Reset Form
    document.getElementById('composeForm')?.reset();
    document.getElementById('composeDraftId').value = '';
    document.getElementById('composeParentId').value = prefill.parentMessageId || '';
    
    const editor = document.getElementById('composeEditor');
    if (editor) editor.innerHTML = prefill.body || '';

    // Sender is current user (read only)
    const fromInput = document.getElementById('composeFrom');
    if (fromInput && currentUser) {
        fromInput.value = `${currentUser.username} (${currentUser.role || 'Staff'})`;
    }

    // Prefill subject
    if (prefill.subject) {
        document.getElementById('composeSubject').value = prefill.subject;
    }

    // Prefill Reply To
    if (prefill.replyToUser) {
        addRecipient('composeTo', prefill.replyToUser.id, prefill.replyToUser.username);
    }
    if (prefill.replyAll && prefill.replyAll.to) {
        prefill.replyAll.to.forEach(u => {
            if (u.user_id !== currentUser.id && !selectedComposeTo.some(t => t.id === u.user_id)) {
                addRecipient('composeTo', u.user_id, u.username);
            }
        });
    }

    renderRecipientTags('composeTo');
    renderRecipientTags('composeCc');
    renderStagedFiles('compose');

    const modal = document.getElementById('composeModal');
    if (modal) modal.style.display = 'flex';
}

function closeComposeModal() {
    const modal = document.getElementById('composeModal');
    if (modal) modal.style.display = 'none';
}

function focusTagInput(id) {
    document.getElementById(id)?.focus();
}

function handleUserSearch(inputEl, fieldType) {
    const val = inputEl.value.trim().toLowerCase();
    const dropdown = document.getElementById(`${fieldType}Dropdown`);
    if (!dropdown) return;

    if (!val) {
        dropdown.style.display = 'none';
        return;
    }

    const matches = allHimsUsers.filter(u => 
        u.id !== currentUser.id &&
        (u.username.toLowerCase().includes(val) || (u.displayName && u.displayName.toLowerCase().includes(val)))
    );

    if (matches.length === 0) {
        dropdown.innerHTML = '<div style="padding: 8px 12px; color: #94a3b8; font-size: 12px;">No matching hospital staff found</div>';
    } else {
        dropdown.innerHTML = matches.map(u => `
            <div class="user-autocomplete-item" onclick="selectUserRecipient('${fieldType}', ${u.id}, '${escapeHtml(u.username)}')">
                <strong>${escapeHtml(u.username)}</strong> - <span style="color:#64748b;">${escapeHtml(u.role)} (${escapeHtml(u.department || 'Hospital')})</span>
            </div>
        `).join('');
    }
    dropdown.style.display = 'block';
}

function selectUserRecipient(fieldType, id, username) {
    addRecipient(fieldType, id, username);
    renderRecipientTags(fieldType);
    const input = document.getElementById(`${fieldType}Input`);
    if (input) input.value = '';
    const dropdown = document.getElementById(`${fieldType}Dropdown`);
    if (dropdown) dropdown.style.display = 'none';
}

function addRecipient(fieldType, id, username) {
    const targetArr = fieldType === 'composeTo' ? selectedComposeTo : selectedComposeCc;
    if (!targetArr.some(r => r.id === id)) {
        targetArr.push({ id, username });
    }
}

function removeRecipient(fieldType, id) {
    if (fieldType === 'composeTo') {
        selectedComposeTo = selectedComposeTo.filter(r => r.id !== id);
    } else {
        selectedComposeCc = selectedComposeCc.filter(r => r.id !== id);
    }
    renderRecipientTags(fieldType);
}

function renderRecipientTags(fieldType) {
    const container = document.getElementById(`${fieldType}Container`);
    const input = document.getElementById(`${fieldType}Input`);
    if (!container || !input) return;

    const list = fieldType === 'composeTo' ? selectedComposeTo : selectedComposeCc;
    
    // Clear chips but keep the input
    const chips = container.querySelectorAll('.recipient-tag');
    chips.forEach(c => c.remove());

    list.forEach(r => {
        const chip = document.createElement('span');
        chip.className = 'recipient-tag';
        chip.innerHTML = `${escapeHtml(r.username)} <i class="fas fa-times" onclick="removeRecipient('${fieldType}', ${r.id})"></i>`;
        container.insertBefore(chip, input);
    });
}

function execEditorCmd(cmd, value = null) {
    document.execCommand(cmd, false, value);
    document.getElementById('composeEditor')?.focus();
}

async function handleFileUpload(event, target) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const staged = target === 'compose' ? stagedComposeAttachments : stagedTicketAttachments;

    for (const f of files) {
        if (f.size > 10 * 1024 * 1024) {
            alert(`File "${f.name}" exceeds maximum allowed upload size (10 MB).`);
            continue;
        }

        const base64 = await readFileAsBase64(f);
        try {
            const res = await fetch('/api/mail-helpdesk/attachments/upload', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    filename: f.name,
                    mimeType: f.type,
                    base64Data: base64
                })
            });
            const data = await res.json();
            if (data.success && data.attachment) {
                staged.push(data.attachment);
            } else {
                alert(`Upload failed for ${f.name}: ${data.message}`);
            }
        } catch (e) {
            alert(`Upload failed for ${f.name}`);
        }
    }

    renderStagedFiles(target);
    event.target.value = '';
}

function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function renderStagedFiles(target) {
    const container = document.getElementById(`${target}StagedFiles`);
    if (!container) return;

    const files = target === 'compose' ? stagedComposeAttachments : stagedTicketAttachments;
    container.innerHTML = files.map((f, idx) => `
        <div class="staged-file-chip">
            <i class="fas fa-file"></i>
            <span>${escapeHtml(f.original_filename)} (${formatBytes(f.file_size)})</span>
            <i class="fas fa-times remove-file" onclick="removeStagedFile('${target}', ${idx})"></i>
        </div>
    `).join('');
}

function removeStagedFile(target, idx) {
    const files = target === 'compose' ? stagedComposeAttachments : stagedTicketAttachments;
    files.splice(idx, 1);
    renderStagedFiles(target);
}

async function submitSendMail() {
    const toIds = selectedComposeTo.map(r => r.id);
    const ccIds = selectedComposeCc.map(r => r.id);
    const subject = document.getElementById('composeSubject')?.value.trim();
    const editor = document.getElementById('composeEditor');
    const body = editor ? editor.innerHTML : '';
    const priority = document.getElementById('composePriority')?.value || 'Normal';
    const parentMessageId = document.getElementById('composeParentId')?.value || null;
    const draftId = document.getElementById('composeDraftId')?.value || null;
    const attachmentIds = stagedComposeAttachments.map(a => a.id);

    if (toIds.length === 0) {
        return alert("Please select at least one recipient in the 'To' field.");
    }
    if (!subject) {
        return alert("Subject is required.");
    }

    try {
        const res = await fetch('/api/mail/messages/compose', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                toUserIds: toIds,
                ccUserIds: ccIds,
                subject,
                body,
                priority,
                parentMessageId,
                draftId,
                attachmentIds,
                isDraft: false
            })
        });

        const data = await res.json();
        if (data.success) {
            closeComposeModal();
            showToast("Mail sent successfully!", "success");
            loadFolderCounts();
            if (currentFolder === 'sent') loadMailList(1);
        } else {
            alert(`Error sending mail: ${data.message}`);
        }
    } catch (e) {
        alert("Failed to send mail");
    }
}

async function saveMailDraft() {
    const toIds = selectedComposeTo.map(r => r.id);
    const ccIds = selectedComposeCc.map(r => r.id);
    const subject = document.getElementById('composeSubject')?.value.trim() || 'Untitled Draft';
    const editor = document.getElementById('composeEditor');
    const body = editor ? editor.innerHTML : '';
    const priority = document.getElementById('composePriority')?.value || 'Normal';
    const draftId = document.getElementById('composeDraftId')?.value || null;
    const attachmentIds = stagedComposeAttachments.map(a => a.id);

    try {
        const res = await fetch('/api/mail/messages/compose', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                toUserIds: toIds,
                ccUserIds: ccIds,
                subject,
                body,
                priority,
                draftId,
                attachmentIds,
                isDraft: true
            })
        });
        const data = await res.json();
        if (data.success) {
            closeComposeModal();
            showToast("Draft saved successfully.", "success");
            loadFolderCounts();
            if (currentFolder === 'drafts') loadMailList(1);
        }
    } catch (e) {
        alert("Failed to save draft");
    }
}

// =========================================================================
// 8. IT COMPLAINTS & TICKETS
// =========================================================================
async function loadCategories() {
    try {
        const res = await fetch('/api/helpdesk/categories?all=true');
        const data = await res.json();
        if (data.success && data.categories) {
            allCategories = data.categories;
            populateDomainCategoryFilter(currentTicketDomain || 'IT');
        }
    } catch (e) {}
}

function populateDomainCategoryFilter(domain) {
    const filterSelect = document.getElementById('ticketCategoryFilter');
    if (filterSelect) {
        const targetDomain = domain || currentTicketDomain || 'IT';
        const cats = allCategories.filter(c => c.domain === targetDomain);
        filterSelect.innerHTML = '<option value="">All Categories</option>' +
            cats.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
    }
}

async function loadDepartments() {
    try {
        const res = await fetch('/api/departments');
        const data = await res.json();
        const depts = data.data || data.departments || [];
        const deptSelect = document.getElementById('ticketDeptFilter');
        if (deptSelect && Array.isArray(depts)) {
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                depts.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
        }
    } catch (e) {}
}

function openTicketModal(domain) {
    const perms = currentUser?.perms || {};
    const canIt = Boolean(perms.canIt);
    const canMaint = Boolean(perms.canMaintenance);
    let activeDomain = domain || currentTicketDomain;
    if (!activeDomain) {
        if (canIt) activeDomain = 'IT';
        else if (canMaint) activeDomain = 'Maintenance';
        else activeDomain = 'IT';
    }

    const hasMy = Boolean(activeDomain === 'IT' ? (canIt && perms.canItMy) : (canMaint && perms.canMaintMy));
    if (!hasMy) {
        return alert(`Access Denied: You do not have permission to create ${activeDomain} complaints.`);
    }

    stagedTicketAttachments = [];
    document.getElementById('ticketForm')?.reset();

    const requesterInput = document.getElementById('ticketRequester');
    const deptInput = document.getElementById('ticketDepartment');
    const domainInput = document.getElementById('ticketDomain');

    if (requesterInput && currentUser) {
        requesterInput.value = `${currentUser.username} (${currentUser.role || 'Staff'})`;
    }
    if (deptInput && currentUser) {
        deptInput.value = currentUser.departmentName || 'General Ward / Staff';
    }
    if (domainInput) {
        domainInput.value = activeDomain;
    }

    // Modal title & button text
    const titleText = document.getElementById('ticketModalHeadingText');
    if (titleText) {
        titleText.innerText = activeDomain === 'IT' ? 'Log IT Complaint / Service Request' : 'Log Maintenance Complaint / Service Request';
    }
    const btnText = document.getElementById('btnSubmitTicketText');
    if (btnText) {
        btnText.innerText = activeDomain === 'IT' ? 'Submit IT Ticket' : 'Submit Maintenance Ticket';
    }

    // Populate category dropdown strictly for this domain (active categories only)
    const catSelect = document.getElementById('ticketCategory');
    if (catSelect) {
        const cats = allCategories.filter(c => c.is_active && c.domain === activeDomain);
        catSelect.innerHTML = '<option value="">Select Category...</option>' +
            cats.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    }

    renderStagedFiles('ticket');

    const modal = document.getElementById('ticketModal');
    if (modal) modal.style.display = 'flex';
}

function closeTicketModal() {
    const modal = document.getElementById('ticketModal');
    if (modal) modal.style.display = 'none';
}

async function submitNewTicket(e) {
    e.preventDefault();
    const domain = document.getElementById('ticketDomain')?.value || currentTicketDomain || 'IT';
    const categoryId = document.getElementById('ticketCategory')?.value;
    const priority = document.getElementById('ticketPriority')?.value || 'Normal';
    const subject = document.getElementById('ticketSubject')?.value.trim();
    const description = document.getElementById('ticketDescription')?.value.trim();
    const attachmentIds = stagedTicketAttachments.map(a => a.id);

    if (!categoryId) return alert("Please select an issue category.");
    if (!subject) return alert("Please enter subject.");
    if (!description) return alert("Please enter detailed description.");

    try {
        const res = await fetch('/api/helpdesk/tickets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                domain,
                categoryId: parseInt(categoryId, 10),
                priority,
                subject,
                description,
                attachmentIds
            })
        });

        const data = await res.json();
        if (data.success) {
            closeTicketModal();
            showToast(`${domain} ticket logged: ${data.ticketNo}`, "success");
            loadFolderCounts();
            openComplaintSection(domain);
        } else {
            alert(`Failed to log ticket: ${data.message}`);
        }
    } catch (err) {
        alert("Server error submitting complaint");
    }
}

async function loadTicketsList(page = 1) {
    currentTicketPage = page;
    const tbody = document.getElementById('ticketsTableBody');
    const domain = currentTicketDomain || 'IT';
    const perms = currentUser?.perms || {};
    const canIt = Boolean(perms.canIt);
    const canMaint = Boolean(perms.canMaintenance);

    if (domain === 'IT' && !canIt) {
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 40px; color:#dc2626; font-weight: 600;"><i class="fas fa-ban" style="margin-right: 8px;"></i>Access Denied: You do not have permission to view IT complaints.</td></tr>';
        }
        const countEl = document.getElementById('ticketsCount');
        if (countEl) countEl.innerText = '0 tickets';
        return;
    }
    if (domain === 'Maintenance' && !canMaint) {
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 40px; color:#dc2626; font-weight: 600;"><i class="fas fa-ban" style="margin-right: 8px;"></i>Access Denied: You do not have permission to view Maintenance complaints.</td></tr>';
        }
        const countEl = document.getElementById('ticketsCount');
        if (countEl) countEl.innerText = '0 tickets';
        return;
    }

    const hasMy = Boolean(domain === 'IT' ? perms.canItMy : perms.canMaintMy);
    const isDomainSupport = Boolean(domain === 'IT' ? perms.canSupportIt : perms.canSupportMaint);
    const isDomainManager = Boolean(domain === 'IT' ? perms.isItManager : perms.isMaintManager);

    if (currentTicketMode === 'my-tickets' && !hasMy) {
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 40px; color:#dc2626; font-weight: 600;"><i class="fas fa-ban" style="margin-right: 8px;"></i>Access Denied: You do not have permission to view My Tickets.</td></tr>';
        }
        const countEl = document.getElementById('ticketsCount');
        if (countEl) countEl.innerText = '0 tickets';
        return;
    }
    if (currentTicketMode === 'assigned-tickets' && !isDomainSupport) {
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 40px; color:#dc2626; font-weight: 600;"><i class="fas fa-ban" style="margin-right: 8px;"></i>Access Denied: You do not have permission to view Assigned Tickets.</td></tr>';
        }
        const countEl = document.getElementById('ticketsCount');
        if (countEl) countEl.innerText = '0 tickets';
        return;
    }
    if (currentTicketMode === 'all-tickets' && !isDomainManager) {
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 40px; color:#dc2626; font-weight: 600;"><i class="fas fa-ban" style="margin-right: 8px;"></i>Access Denied: Only authorized managers can view All Tickets.</td></tr>';
        }
        const countEl = document.getElementById('ticketsCount');
        if (countEl) countEl.innerText = '0 tickets';
        return;
    }

    if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 30px; color:#94a3b8;">Loading tickets...</td></tr>';

    const search = document.getElementById('ticketSearchInput')?.value.trim() || '';
    const status = document.getElementById('ticketStatusFilter')?.value || '';
    const priority = document.getElementById('ticketPriorityFilter')?.value || '';
    const category = document.getElementById('ticketCategoryFilter')?.value || '';
    const deptId = document.getElementById('ticketDeptFilter')?.value || '';
    const dateFrom = document.getElementById('ticketDateFrom')?.value || '';
    const dateTo = document.getElementById('ticketDateTo')?.value || '';

    let endpoint = '/api/helpdesk/tickets/my';
    if (currentTicketMode === 'assigned-tickets') endpoint = '/api/helpdesk/tickets/assigned';
    else if (currentTicketMode === 'all-tickets') endpoint = '/api/helpdesk/tickets/all';

    const params = new URLSearchParams({
        page,
        limit: 20,
        search,
        status,
        priority,
        category,
        domain: currentTicketDomain || 'IT'
    });
    if (currentTicketMode === 'all-tickets') {
        if (deptId) params.append('department_id', deptId);
        if (dateFrom) params.append('from_date', dateFrom);
        if (dateTo) params.append('to_date', dateTo);
    }

    try {
        const res = await fetch(`${endpoint}?${params.toString()}`);
        const data = await res.json();

        if (!data.success) {
            if (tbody) tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding: 20px; color:#dc2626;">Error: ${data.message}</td></tr>`;
            return;
        }

        const countEl = document.getElementById('ticketsCount');
        if (countEl) countEl.innerText = `${data.total} tickets`;

        const prevBtn = document.getElementById('btnTicketPrev');
        const nextBtn = document.getElementById('btnTicketNext');
        if (prevBtn) prevBtn.disabled = page <= 1;
        if (nextBtn) nextBtn.disabled = page >= data.totalPages;

        const infoEl = document.getElementById('ticketPaginationInfo');
        if (infoEl) {
            const start = data.total === 0 ? 0 : (page - 1) * 20 + 1;
            const end = Math.min(page * 20, data.total);
            infoEl.innerText = `Showing ${start}-${end} of ${data.total}`;
        }

        if (!data.tickets || data.tickets.length === 0) {
            if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 40px; color:#94a3b8;">No tickets found matching criteria</td></tr>';
            return;
        }

        if (tbody) {
            tbody.innerHTML = data.tickets.map(t => {
                const createdDate = formatHimsDateTime(t.created_at);
                const updatedDate = formatHimsDateTime(t.updated_at);
                const hasAtt = t.attachment_count > 0 ? `<i class="fas fa-paperclip text-primary ms-1" title="${t.attachment_count} attachments"></i>` : '';

                return `
                    <tr onclick="openTicketDetails(${t.id})">
                        <td style="font-weight: 700; color: #0284c7;">${escapeHtml(t.ticket_no)}</td>
                        <td style="font-size: 12px; color: #64748b;">${createdDate}</td>
                        <td style="font-weight: 600;">${escapeHtml(t.requester_username || 'Staff')}</td>
                        <td>${escapeHtml(t.department_name || '-')}</td>
                        <td>
                            <div style="font-weight: 600;">${escapeHtml(t.subject)} ${hasAtt}</div>
                            <div style="font-size: 11px; color: #64748b;">${escapeHtml(t.category_name)}</div>
                        </td>
                        <td style="text-align: center;">
                            <span class="priority-badge priority-${(t.priority || 'Normal').toLowerCase()}">${t.priority}</span>
                        </td>
                        <td>${t.assigned_username ? escapeHtml(t.assigned_username) : '<span style="color:#94a3b8; font-style:italic;">Unassigned</span>'}</td>
                        <td style="font-size: 12px; color: #64748b;">${updatedDate}</td>
                        <td style="text-align: center;">
                            <span class="status-badge status-${(t.status || 'Open').toLowerCase().replace(' ', '-')}">${t.status}</span>
                        </td>
                        <td style="text-align: center;" onclick="event.stopPropagation()">
                            <button class="btn-action" style="padding: 4px 8px; font-size: 11px;" onclick="openTicketDetails(${t.id})">View</button>
                        </td>
                    </tr>
                `;
            }).join('');
        }
    } catch (e) {
        console.error("Error loading tickets:", e);
    }
}

function handleTicketSearch(e) {
    if (e.key === 'Enter') loadTicketsList(1);
}

function navigateTicketPage(delta) {
    loadTicketsList(currentTicketPage + delta);
}

function resetTicketFiltersWithoutReload() {
    const sInput = document.getElementById('ticketSearchInput');
    const sStat = document.getElementById('ticketStatusFilter');
    const sPrio = document.getElementById('ticketPriorityFilter');
    const sCat = document.getElementById('ticketCategoryFilter');
    const sDept = document.getElementById('ticketDeptFilter');
    const sD1 = document.getElementById('ticketDateFrom');
    const sD2 = document.getElementById('ticketDateTo');

    if (sInput) sInput.value = '';
    if (sStat) sStat.value = '';
    if (sPrio) sPrio.value = '';
    if (sCat) sCat.value = '';
    if (sDept) sDept.value = '';
    if (sD1) sD1.value = '';
    if (sD2) sD2.value = '';
}

function resetTicketFilters() {
    resetTicketFiltersWithoutReload();
    loadTicketsList(1);
}

// =========================================================================
// 9. TICKET DETAILS MODAL & WORKFLOW LIFECYCLE
// =========================================================================
async function openTicketDetails(ticketId) {
    currentOpenTicketId = ticketId;
    try {
        const res = await fetch(`/api/helpdesk/tickets/${ticketId}`);
        const data = await res.json();
        if (!data.success) return alert(data.message || "Failed to load ticket details");

        const t = data.ticket;
        const acts = data.activities || [];
        const perms = data.permissions || {};

        document.getElementById('tdTicketId').value = t.id;
        setText('tdTicketNo', t.ticket_no);
        setText('tdSubject', t.subject);
        setText('tdDescription', t.description);
        setText('tdRequester', `${t.requester_username || 'Staff'} (${t.requester_role || 'Staff'})`);
        setText('tdDepartment', t.department_name || 'General');
        setText('tdDomain', t.domain || 'IT');
        setText('tdCategory', t.category_name);
        setText('tdCreated', formatHimsDateTime(t.created_at));
        setText('tdUpdated', formatHimsDateTime(t.updated_at));
        setText('tdAssignedTeam', t.assigned_team || (t.domain === 'Maintenance' ? 'Maintenance Support' : 'IT Support'));
        setText('tdAssignedTo', t.assigned_username ? `${t.assigned_username} (${t.assigned_role || 'Support'})` : 'Unassigned');

        // Status & Priority Badges
        const sBadge = document.getElementById('tdStatusBadge');
        if (sBadge) {
            sBadge.innerText = t.status;
            sBadge.className = `status-badge status-${(t.status || 'Open').toLowerCase().replace(' ', '-')}`;
        }
        const pBadge = document.getElementById('tdPriorityBadge');
        if (pBadge) {
            pBadge.innerText = t.priority;
            pBadge.className = `priority-badge priority-${(t.priority || 'Normal').toLowerCase()}`;
        }

        // Resolution Details Box
        const resBox = document.getElementById('tdResolutionBox');
        const resText = document.getElementById('tdResolutionText');
        if (resBox && resText) {
            if (t.resolution_notes && (t.status === 'Resolved' || t.status === 'Closed')) {
                resText.innerText = t.resolution_notes;
                resBox.style.display = 'block';
            } else {
                resBox.style.display = 'none';
            }
        }

        // Attachments
        const attBox = document.getElementById('tdAttachmentsBox');
        const attList = document.getElementById('tdAttachmentsList');
        if (data.attachments && data.attachments.length > 0) {
            if (attBox) attBox.style.display = 'block';
            setText('tdAttCount', data.attachments.length);
            if (attList) {
                attList.innerHTML = data.attachments.map(a => `
                    <a href="/api/mail-helpdesk/attachments/${a.id}/download" target="_blank" class="attachment-pill">
                        <i class="fas fa-file-download"></i>
                        <span>${escapeHtml(a.original_filename)}</span>
                        <span class="file-size">(${formatBytes(a.file_size)})</span>
                    </a>
                `).join('');
            }
        } else {
            if (attBox) attBox.style.display = 'none';
        }

        // Workflow buttons visibility
        const assignWrap = document.getElementById('tdAssignWrap');
        if (assignWrap) {
            assignWrap.style.display = perms.canAssign ? 'flex' : 'none';
            if (perms.canAssign) {
                const select = document.getElementById('tdAssignStaffSelect');
                if (select) {
                    let targetStaff = [];
                    if (t.domain === 'Maintenance') {
                        targetStaff = allHimsUsers.filter(u => 
                            u.canSupportMaint || u.isMaintManager || u.isAdmin ||
                            (u.department && u.department.toLowerCase().includes('maintenance')) ||
                            (u.role && u.role.toLowerCase().includes('maintenance'))
                        );
                    } else {
                        targetStaff = allHimsUsers.filter(u => 
                            u.canSupportIt || u.isItManager || u.isAdmin ||
                            (u.role && (u.role.toLowerCase().includes('support') || u.role.toLowerCase().includes('admin') || u.role.toLowerCase().includes('technical'))) ||
                            (u.department && (u.department.toLowerCase().includes('it') || u.department.toLowerCase().includes('information technology')))
                        );
                    }
                    if (targetStaff.length === 0) targetStaff = allHimsUsers;

                    select.innerHTML = '<option value="">Assign Staff...</option>' +
                        targetStaff.map(s => `<option value="${s.id}" ${t.assigned_to === s.id ? 'selected' : ''}>${escapeHtml(s.username)} (${escapeHtml(s.role || s.department || 'Staff')})</option>`).join('');
                }
            }
        }

        const btnStart = document.getElementById('btnStartWork');
        const btnHold = document.getElementById('btnPutHold');
        const btnResolve = document.getElementById('btnResolve');
        const btnClose = document.getElementById('btnCloseTicket');
        const btnReopen = document.getElementById('btnReopenTicket');

        if (btnStart) btnStart.style.display = (perms.canChangeStatus && t.status !== 'In Progress' && t.status !== 'Closed') ? 'inline-flex' : 'none';
        if (btnHold) btnHold.style.display = (perms.canChangeStatus && t.status !== 'On Hold' && t.status !== 'Closed' && t.status !== 'Resolved') ? 'inline-flex' : 'none';
        if (btnResolve) btnResolve.style.display = (perms.canChangeStatus && t.status !== 'Resolved' && t.status !== 'Closed') ? 'inline-flex' : 'none';
        if (btnClose) btnClose.style.display = (perms.canClose && t.status !== 'Closed') ? 'inline-flex' : 'none';
        if (btnReopen) btnReopen.style.display = (perms.canReopen && (t.status === 'Closed' || t.status === 'Resolved')) ? 'inline-flex' : 'none';

        const internalLabel = document.getElementById('tdInternalNoteLabel');
        if (internalLabel) {
            internalLabel.style.display = perms.canInternalNote ? 'inline-block' : 'none';
            const chk = document.getElementById('tdIsInternal');
            if (chk) chk.checked = false;
        }

        // Chronological Activity Timeline
        const timeline = document.getElementById('tdTimeline');
        if (timeline) {
            if (acts.length === 0) {
                timeline.innerHTML = '<div style="color:#94a3b8; font-size:12px;">No activity logged yet.</div>';
            } else {
                timeline.innerHTML = acts.map(a => {
                    const timeStr = formatHimsDateTime(a.created_at);
                    let title = '';
                    let itemClass = '';

                    if (a.activity_type === 'created') {
                        title = `Ticket Created by <strong>${escapeHtml(a.username || 'Requester')}</strong>`;
                    } else if (a.activity_type === 'assigned') {
                        title = `Assigned to <strong>${escapeHtml(a.new_value || '')}</strong> by ${escapeHtml(a.username)}`;
                        itemClass = 'status';
                    } else if (a.activity_type === 'status_change') {
                        title = `Status changed to <strong>${escapeHtml(a.new_value || '')}</strong> by ${escapeHtml(a.username)}`;
                        itemClass = 'status';
                    } else if (a.activity_type === 'comment') {
                        title = `Comment by <strong>${escapeHtml(a.username)}</strong> ${a.is_internal ? '<span class="tag-badge" style="background:#f59e0b; font-size:10px;">INTERNAL</span>' : ''}`;
                        itemClass = 'comment';
                    }

                    return `
                        <div class="timeline-item ${itemClass}">
                            <div class="timeline-bubble">
                                <div class="timeline-header">
                                    <span>${title}</span>
                                    <span>${timeStr}</span>
                                </div>
                                ${a.comment ? `<div style="margin-top: 4px; color: #1e293b;">${escapeHtml(a.comment).replace(/\n/g, '<br>')}</div>` : ''}
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        const modal = document.getElementById('ticketDetailModal');
        if (modal) modal.style.display = 'flex';
    } catch (e) {
        console.error("Error opening ticket details:", e);
    }
}

function closeTicketDetailModal() {
    closeResolveTicketModal();
    const modal = document.getElementById('ticketDetailModal');
    if (modal) modal.style.display = 'none';
}

async function submitAssignTicket() {
    const staffId = document.getElementById('tdAssignStaffSelect')?.value;
    if (!staffId) return alert("Please select a staff member to assign.");

    try {
        const res = await fetch(`/api/helpdesk/tickets/${currentOpenTicketId}/assign`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assignedToUserId: parseInt(staffId, 10) })
        });
        const data = await res.json();
        if (data.success) {
            showToast(data.message, "success");
            openTicketDetails(currentOpenTicketId);
            loadTicketsList(currentTicketPage);
            loadFolderCounts();
        } else {
            alert(data.message);
        }
    } catch (e) {
        alert("Failed to assign ticket");
    }
}

async function updateTicketStatus(newStatus, notes = '') {
    try {
        const res = await fetch(`/api/helpdesk/tickets/${currentOpenTicketId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus, notes, resolutionNotes: notes })
        });
        const data = await res.json();
        if (data.success) {
            showToast(`Ticket status updated to ${newStatus}`, "success");
            openTicketDetails(currentOpenTicketId);
            loadTicketsList(currentTicketPage);
            loadFolderCounts();
            return true;
        } else {
            showToast(data.message || `Failed to update status to ${newStatus}`, "error");
            return false;
        }
    } catch (e) {
        showToast("Failed to update status", "error");
        return false;
    }
}

function promptStatusNotes(status) {
    if (status === 'Resolved') {
        openResolveTicketModal();
        return;
    }
    let msg = `Enter notes for changing status to ${status}:`;
    if (status === 'Reopened') msg = "Enter justification / reason for reopening ticket:";

    const notes = prompt(msg);
    if (notes !== null) {
        updateTicketStatus(status, notes);
    }
}

function openResolveTicketModal() {
    const ticketNo = document.getElementById('tdTicketNo')?.innerText?.trim() || (currentOpenTicketId ? `#${currentOpenTicketId}` : '-');
    const modalNoEl = document.getElementById('resolveModalTicketNo');
    if (modalNoEl) modalNoEl.innerText = ticketNo;

    const textarea = document.getElementById('resolveTicketDetails');
    if (textarea) {
        textarea.value = '';
        textarea.style.borderColor = '';
        if (!textarea._hasInputListener) {
            textarea._hasInputListener = true;
            textarea.addEventListener('input', () => {
                if (textarea.value.trim()) {
                    const err = document.getElementById('resolveDetailsError');
                    if (err) err.style.display = 'none';
                    textarea.style.borderColor = '';
                }
            });
        }
    }

    const err = document.getElementById('resolveDetailsError');
    if (err) err.style.display = 'none';

    const modal = document.getElementById('resolveTicketModal');
    if (modal) {
        modal.style.display = 'flex';
        setTimeout(() => {
            if (textarea) textarea.focus();
        }, 60);
    }
}

function closeResolveTicketModal() {
    const modal = document.getElementById('resolveTicketModal');
    if (modal) modal.style.display = 'none';
}

async function submitResolveTicket(e) {
    if (e && e.preventDefault) e.preventDefault();

    const textarea = document.getElementById('resolveTicketDetails');
    const details = textarea ? textarea.value.trim() : '';
    const err = document.getElementById('resolveDetailsError');

    if (!details) {
        if (err) err.style.display = 'block';
        if (textarea) {
            textarea.style.borderColor = '#dc2626';
            textarea.focus();
        }
        showToast("Resolution details are required to resolve the ticket.", "error");
        return;
    }

    if (err) err.style.display = 'none';
    if (textarea) textarea.style.borderColor = '';

    const btn = document.getElementById('btnSubmitResolveTicket');
    const originalText = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Resolving...';
    }

    try {
        const success = await updateTicketStatus('Resolved', details);
        if (success) {
            closeResolveTicketModal();
        }
    } catch (err) {
        console.error("Resolution error:", err);
        showToast("Failed to resolve ticket", "error");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalText || '<i class="fas fa-check"></i> Resolve Ticket';
        }
    }
}

async function submitTicketComment() {
    const comment = document.getElementById('tdCommentInput')?.value.trim();
    const isInternal = document.getElementById('tdIsInternal')?.checked || false;

    if (!comment) return alert("Please write a comment before posting.");

    try {
        const res = await fetch(`/api/helpdesk/tickets/${currentOpenTicketId}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ comment, isInternal })
        });
        const data = await res.json();
        if (data.success) {
            document.getElementById('tdCommentInput').value = '';
            showToast("Comment posted.", "success");
            openTicketDetails(currentOpenTicketId);
        } else {
            alert(data.message);
        }
    } catch (e) {
        alert("Failed to post comment");
    }
}

// =========================================================================
// 10. SETTINGS & CATEGORIES MANAGEMENT (IT & MAINTENANCE HELPDESK)
// =========================================================================
let allSettingsCategories = [];

async function loadSettings() {
    try {
        const perms = currentUser?.perms || {};
        const hasAssignedTickets = Boolean(perms?.hasAssignedTickets ?? (perms?.canSupportIt || perms?.canSupportMaint));
        const hasAllTickets = Boolean(perms?.hasAllTickets ?? (perms?.isItManager || perms?.isMaintManager));
        const canSettings = Boolean(perms?.canSettings ?? (hasAssignedTickets && hasAllTickets));

        if (!canSettings) {
            alert("Access Denied: Settings requires both 'Assigned Tickets' and 'All Tickets' permissions.");
            switchMainTab('dashboard');
            return;
        }

        const isAdmin = Boolean(currentUser?.isAdmin || perms.isHelpdeskAdmin);
        const isItMgr = Boolean(perms.isItManager);
        const isMaintMgr = Boolean(perms.isMaintManager);

        // Adjust Helpdesk Type Filter options based on user role
        const typeFilter = document.getElementById('catHelpdeskTypeFilter');
        if (typeFilter) {
            if (!isAdmin) {
                if (isItMgr && !isMaintMgr) {
                    typeFilter.value = 'IT';
                    typeFilter.querySelector('option[value="Maintenance"]')?.setAttribute('disabled', 'disabled');
                    typeFilter.querySelector('option[value="All"]')?.setAttribute('disabled', 'disabled');
                } else if (isMaintMgr && !isItMgr) {
                    typeFilter.value = 'Maintenance';
                    typeFilter.querySelector('option[value="IT"]')?.setAttribute('disabled', 'disabled');
                    typeFilter.querySelector('option[value="All"]')?.setAttribute('disabled', 'disabled');
                }
            }
        }

        // Load Categories from backend
        const catRes = await fetch('/api/helpdesk/categories?all=true');
        const catData = await catRes.json();
        if (catData.success && catData.categories) {
            allSettingsCategories = catData.categories;
            renderCategorySettingsTable();
        }

        // Load System Settings
        const setRes = await fetch('/api/mail-helpdesk/settings');
        const setData = await setRes.json();
        if (setData.success && setData.settings) {
            const s = setData.settings;
            setValue('set_max_upload_size_mb', s.max_upload_size_mb || 10);
            setValue('set_allowed_file_extensions', s.allowed_file_extensions || 'jpg,png,pdf,docx,xlsx');
            setValue('set_auto_refresh_seconds', s.auto_refresh_seconds || 25);
            setValue('set_ticket_prefix', s.ticket_prefix || 'TKT');
        }
    } catch (e) {
        console.error("Error loading settings:", e);
    }
}

function filterCategorySettingsTable() {
    renderCategorySettingsTable();
}

function renderCategorySettingsTable() {
    const tbody = document.getElementById('categoriesTableBody');
    if (!tbody) return;

    const filterVal = document.getElementById('catHelpdeskTypeFilter')?.value || 'All';
    const filtered = allSettingsCategories.filter(c => {
        if (filterVal === 'All') return true;
        return c.domain === filterVal;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 24px; color: #94a3b8; font-size: 13px;">No ${filterVal === 'All' ? '' : (filterVal + ' ')}ticket categories found.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map(c => {
        const isIt = (c.domain === 'IT');
        const badgeHtml = isIt
            ? `<span class="badge" style="background: #e0f2fe; color: #0369a1; font-weight: 600; padding: 3px 8px; border-radius: 4px; font-size: 11px;"><i class="fas fa-desktop" style="font-size: 10px; margin-right: 4px;"></i>IT Helpdesk</span>`
            : `<span class="badge" style="background: #fef3c7; color: #92400e; font-weight: 600; padding: 3px 8px; border-radius: 4px; font-size: 11px;"><i class="fas fa-wrench" style="font-size: 10px; margin-right: 4px;"></i>Maintenance Helpdesk</span>`;

        return `
            <tr>
                <td>${badgeHtml}</td>
                <td style="font-weight: 600; color: #1e293b;">${escapeHtml(c.name)}</td>
                <td style="font-size: 12px; color: #64748b;">${escapeHtml(c.description || '-')}</td>
                <td style="text-align: center;">
                    <span class="status-badge ${c.is_active ? 'status-resolved' : 'status-closed'}">
                        ${c.is_active ? 'Active' : 'Inactive'}
                    </span>
                </td>
                <td style="text-align: center;">${c.display_order ?? 0}</td>
                <td style="text-align: center;">
                    <button type="button" class="btn-action" style="padding: 3px 10px; font-size: 11px;" onclick="openEditCategoryModal(${c.id})" title="Edit Category">
                        <i class="fas fa-edit"></i> Edit
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function openAddCategoryModal() {
    const perms = currentUser?.perms || {};
    const hasAssignedTickets = Boolean(perms?.hasAssignedTickets ?? (perms?.canSupportIt || perms?.canSupportMaint));
    const hasAllTickets = Boolean(perms?.hasAllTickets ?? (perms?.isItManager || perms?.isMaintManager));
    const canSettings = Boolean(perms?.canSettings ?? (hasAssignedTickets && hasAllTickets));
    if (!canSettings) {
        alert("Access Denied: Settings requires both 'Assigned Tickets' and 'All Tickets' permissions.");
        return;
    }

    document.getElementById('catForm')?.reset();
    document.getElementById('catId').value = '';
    const modalTitle = document.getElementById('catModalTitle');
    if (modalTitle) modalTitle.innerHTML = '<i class="fas fa-tag text-primary"></i> Add Ticket Category';
    const btnSave = document.getElementById('btnSaveCategory');
    if (btnSave) btnSave.innerText = 'Save Category';

    const statusGrp = document.getElementById('catStatusGroup');
    if (statusGrp) statusGrp.style.display = 'none';

    // Default Helpdesk Type based on current filter or user permission
    const currentFilter = document.getElementById('catHelpdeskTypeFilter')?.value;
    const typeSelect = document.getElementById('catHelpdeskType');
    if (typeSelect) {
        if (currentFilter === 'Maintenance') {
            typeSelect.value = 'Maintenance';
        } else if (currentFilter === 'IT') {
            typeSelect.value = 'IT';
        } else {
            if (perms.isMaintManager && !perms.isItManager && !currentUser?.isAdmin && !perms.isHelpdeskAdmin) {
                typeSelect.value = 'Maintenance';
            } else {
                typeSelect.value = 'IT';
            }
        }
    }

    const modal = document.getElementById('categoryModal');
    if (modal) modal.style.display = 'flex';
}

function openEditCategoryModal(catId) {
    const perms = currentUser?.perms || {};
    const hasAssignedTickets = Boolean(perms?.hasAssignedTickets ?? (perms?.canSupportIt || perms?.canSupportMaint));
    const hasAllTickets = Boolean(perms?.hasAllTickets ?? (perms?.isItManager || perms?.isMaintManager));
    const canSettings = Boolean(perms?.canSettings ?? (hasAssignedTickets && hasAllTickets));
    if (!canSettings) {
        alert("Access Denied: Settings requires both 'Assigned Tickets' and 'All Tickets' permissions.");
        return;
    }

    const cat = allSettingsCategories.find(c => c.id === catId) || allCategories.find(c => c.id === catId);
    if (!cat) return;

    document.getElementById('catForm')?.reset();
    document.getElementById('catId').value = cat.id;
    const modalTitle = document.getElementById('catModalTitle');
    if (modalTitle) modalTitle.innerHTML = '<i class="fas fa-edit text-primary"></i> Edit Ticket Category';
    const btnSave = document.getElementById('btnSaveCategory');
    if (btnSave) btnSave.innerText = 'Save Category';

    // Preserve existing Helpdesk Type
    const typeSelect = document.getElementById('catHelpdeskType');
    if (typeSelect) typeSelect.value = cat.domain || 'IT';

    setValue('catName', cat.name || '');
    setValue('catDesc', cat.description || '');
    setValue('catOrder', cat.display_order ?? 0);

    const statusSelect = document.getElementById('catStatus');
    if (statusSelect) statusSelect.value = cat.is_active ? '1' : '0';
    const statusGrp = document.getElementById('catStatusGroup');
    if (statusGrp) statusGrp.style.display = 'block';

    const modal = document.getElementById('categoryModal');
    if (modal) modal.style.display = 'flex';
}

function closeCategoryModal() {
    const modal = document.getElementById('categoryModal');
    if (modal) modal.style.display = 'none';
}

async function submitCategoryForm(e) {
    e.preventDefault();
    const perms = currentUser?.perms || {};
    const hasAssignedTickets = Boolean(perms?.hasAssignedTickets ?? (perms?.canSupportIt || perms?.canSupportMaint));
    const hasAllTickets = Boolean(perms?.hasAllTickets ?? (perms?.isItManager || perms?.isMaintManager));
    const canSettings = Boolean(perms?.canSettings ?? (hasAssignedTickets && hasAllTickets));
    if (!canSettings) {
        alert("Access Denied: Settings requires both 'Assigned Tickets' and 'All Tickets' permissions.");
        return;
    }

    const catId = document.getElementById('catId')?.value;
    const domain = document.getElementById('catHelpdeskType')?.value;
    const name = document.getElementById('catName')?.value.trim();
    const desc = document.getElementById('catDesc')?.value.trim();
    const order = document.getElementById('catOrder')?.value || 0;
    const statusVal = document.getElementById('catStatus')?.value;

    if (!domain) {
        alert("Please select a Helpdesk Type.");
        document.getElementById('catHelpdeskType')?.focus();
        return;
    }
    if (!name) {
        alert("Please enter a Category Name.");
        document.getElementById('catName')?.focus();
        return;
    }

    const payload = {
        domain,
        name,
        description: desc,
        display_order: parseInt(order, 10) || 0
    };
    if (catId) {
        payload.is_active = statusVal === '1' ? 1 : 0;
    }

    try {
        const url = catId ? `/api/helpdesk/categories/${catId}` : '/api/helpdesk/categories';
        const method = catId ? 'PUT' : 'POST';
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
            closeCategoryModal();
            showToast(catId ? "Category updated successfully." : "Category added successfully.", "success");
            await loadCategories();
            await loadSettings();
        } else {
            alert(data.message || "Failed to save category.");
        }
    } catch (e) {
        alert("Failed to save category: Server error");
    }
}

async function saveModuleSettings(e) {
    e.preventDefault();
    const perms = currentUser?.perms || {};
    const hasAssignedTickets = Boolean(perms?.hasAssignedTickets ?? (perms?.canSupportIt || perms?.canSupportMaint));
    const hasAllTickets = Boolean(perms?.hasAllTickets ?? (perms?.isItManager || perms?.isMaintManager));
    const canSettings = Boolean(perms?.canSettings ?? (hasAssignedTickets && hasAllTickets));
    if (!canSettings) {
        alert("Access Denied: Settings requires both 'Assigned Tickets' and 'All Tickets' permissions.");
        return;
    }

    const settings = {
        max_upload_size_mb: document.getElementById('set_max_upload_size_mb')?.value,
        allowed_file_extensions: document.getElementById('set_allowed_file_extensions')?.value,
        auto_refresh_seconds: document.getElementById('set_auto_refresh_seconds')?.value,
        ticket_prefix: document.getElementById('set_ticket_prefix')?.value
    };

    try {
        const res = await fetch('/api/mail-helpdesk/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(settings)
        });
        const data = await res.json();
        if (data.success) {
            showToast("System settings updated successfully.", "success");
        } else {
            alert(data.message);
        }
    } catch (e) {
        alert("Failed to save settings");
    }
}

// =========================================================================
// 11. UTILITIES & TOASTS
// =========================================================================
function formatHimsDateTime(dtInput) {
    if (!dtInput) return '-';
    // If global_date.js is available
    if (window.formatDateTime && typeof window.formatDateTime === 'function') {
        const formatted = window.formatDateTime(dtInput);
        if (formatted && formatted !== 'INVALID DATE') return formatted;
    }
    try {
        const d = new Date(dtInput);
        if (isNaN(d.getTime())) return String(dtInput);
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        const hours = String(d.getHours()).padStart(2, '0');
        const mins = String(d.getMinutes()).padStart(2, '0');
        return `${day}-${month}-${year} ${hours}:${mins}`;
    } catch (e) {
        return String(dtInput);
    }
}

function formatBytes(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sanitizeHtmlContent(html) {
    if (!html) return '';
    // Strip dangerous tags (script, iframe, object, embed, style)
    return html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
               .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
               .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
               .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')
               .replace(/on\w+="[^"]*"/gi, '');
}

function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.innerText = val !== undefined && val !== null ? val : '';
}

function setValue(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = val !== undefined && val !== null ? val : '';
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `hims-toast ${type}`;
    const icon = type === 'success' ? 'fa-check-circle text-success' : (type === 'error' ? 'fa-exclamation-circle text-danger' : 'fa-info-circle text-primary');
    toast.innerHTML = `<i class="fas ${icon}"></i> <span>${escapeHtml(message)}</span>`;

    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        toast.style.transition = 'all 0.3s ease-out';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}
