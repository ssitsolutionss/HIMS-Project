/**
 * HIMS Global L1 / L2 Location Filter & Session Synchronization Controller
 * Reuses existing users.user_loc ('Location 1' = L1 REAL, 'Location 2' = L2 DUMMY).
 * - Authorized Multi-Location Admins default to 'ALL LOCATIONS' (L1 + L2 combined)
 *   and can filter to 'L1 – REAL' or 'L2 – DUMMY' on demand.
 * - Single-location users are strictly locked to their assigned location (1 or 2).
 */
(function () {
    'use strict';

    if (window.__HimsLocationInitialized) return;
    window.__HimsLocationInitialized = true;

    const nativeFetch = window.fetch ? window.fetch.bind(window) : null;
    const SYNC_KEY = 'himsLocationSync';

    const state = {
        initialized: false,
        locationFilter: '1', // 'ALL' | '1' | '2'
        locationId: 1,
        assignedLocationId: 1,
        userLoc: 'Location 1',
        locationEnv: 'REAL',
        canSwitchLocation: false,
        username: '',
        isSwitching: false
    };

    function isLoginPage() {
        const p = String(window.location.pathname || '').toLowerCase();
        return p === '/' || p === '/login' || p.endsWith('/login.html');
    }

    function normalizeLocId(val) {
        if (val === 2 || val === '2') return 2;
        if (typeof val === 'string') {
            const s = val.trim().toLowerCase();
            if (s === 'location 2' || s === 'loc 2' || s === 'loc2' || s === 'dummy' || s === 'simulation' || s === 'l2') {
                return 2;
            }
        }
        return 1;
    }

    function normalizeFilterValue(val, canSwitch, assignedId) {
        const s = String(val === null || val === undefined ? '' : val).trim().toUpperCase();
        if (canSwitch) {
            if (s === 'ALL' || s === '0' || s === 'ALL LOCATIONS' || s === 'COMBINED') return 'ALL';
            if (s === '2' || s === 'LOCATION 2' || s === 'DUMMY' || s === 'SIMULATION' || s === 'L2') return '2';
            if (s === '1' || s === 'LOCATION 1' || s === 'REAL' || s === 'L1') return '1';
            return 'ALL';
        }
        return Number(assignedId) === 2 ? '2' : '1';
    }

    function getDisplayLabel(filterVal) {
        if (filterVal === 'ALL') return 'ALL LOCATIONS';
        return String(filterVal) === '2' ? 'L2 – DUMMY' : 'L1 – REAL';
    }

    function getStoredUser() {
        try {
            const raw = localStorage.getItem('himsUser');
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function applyUserObjectToState(user) {
        if (!user || typeof user !== 'object') return;
        const canSwitch = Boolean(user.canSwitchLocation || user.canViewAllLocations);
        const assignedRaw = user.assigned_location_id !== undefined ? user.assigned_location_id : user.location_id;
        const assignedId = normalizeLocId(assignedRaw);
        const rawFilter = user.location_filter !== undefined
            ? user.location_filter
            : (canSwitch ? (user.user_loc === 'ALL' ? 'ALL' : user.location_id) : assignedId);
        const filterVal = normalizeFilterValue(rawFilter, canSwitch, assignedId);
        const activeId = filterVal === '2' ? 2 : (filterVal === '1' ? 1 : assignedId);

        state.canSwitchLocation = canSwitch;
        state.assignedLocationId = assignedId;
        state.locationFilter = filterVal;
        state.locationId = activeId;
        state.userLoc = filterVal === 'ALL' ? 'ALL' : (activeId === 2 ? 'Location 2' : 'Location 1');
        state.locationEnv = filterVal === 'ALL' ? 'ALL' : (activeId === 2 ? 'DUMMY' : 'REAL');
        state.username = user.username || state.username || '';
    }

    function syncLocalUserCache(serverUser) {
        if (!serverUser || typeof serverUser !== 'object') return;
        try {
            const existing = getStoredUser() || {};
            const merged = Object.assign({}, existing, {
                id: serverUser.id ?? existing.id,
                userId: serverUser.id ?? existing.userId,
                username: serverUser.username ?? existing.username,
                role: serverUser.role ?? existing.role,
                assigned_location_id: serverUser.assigned_location_id ?? existing.assigned_location_id ?? state.assignedLocationId,
                assigned_user_loc: serverUser.assigned_user_loc ?? existing.assigned_user_loc,
                location_filter: serverUser.location_filter || state.locationFilter,
                is_all_locations: Boolean(serverUser.is_all_locations !== undefined ? serverUser.is_all_locations : (state.locationFilter === 'ALL')),
                user_loc: serverUser.user_loc || state.userLoc,
                location_id: normalizeLocId(serverUser.location_id ?? state.locationId),
                location_env: serverUser.location_env || state.locationEnv,
                canViewAllLocations: Boolean(serverUser.canViewAllLocations),
                canSwitchLocation: Boolean(serverUser.canSwitchLocation || serverUser.canViewAllLocations),
                isAdmin: Boolean(serverUser.isAdmin),
                permissions: serverUser.permissions || existing.permissions,
                mailHelpdesk: serverUser.mailHelpdesk || existing.mailHelpdesk
            });
            localStorage.setItem('himsUser', JSON.stringify(merged));
        } catch (e) {}
    }

    function syncLegacyBadges() {
        try {
            const isAll = state.locationFilter === 'ALL';
            const isDummy = state.locationFilter === '2';
            const locText = isAll ? 'ALL LOCATIONS (L1 + L2)' : (isDummy ? 'Location 2 (DUMMY)' : 'Location 1 (REAL)');

            const footerBadge = document.getElementById('footerLocationBadge');
            if (footerBadge) {
                footerBadge.style.display = 'inline-block';
                footerBadge.textContent = locText;
                footerBadge.style.background = isAll ? '#dbeafe' : (isDummy ? '#fef3c7' : '#dcfce7');
                footerBadge.style.color = isAll ? '#1e40af' : (isDummy ? '#92400e' : '#166534');
                footerBadge.style.border = isAll ? '1px solid #60a5fa' : (isDummy ? '1px solid #f59e0b' : '1px solid #22c55e');
            }

            const phNameEl = document.getElementById('currentUsername');
            if (phNameEl && phNameEl.innerText && (phNameEl.innerText.includes('[Location') || phNameEl.innerText.includes('[ALL'))) {
                const base = phNameEl.innerText.replace(/\s*\[(Location|ALL)[^\]]*\]/i, '').trim();
                phNameEl.innerText = `${base} [${locText}]`;
            }
        } catch (e) {}
    }

    function isSameOriginApiUrl(url) {
        if (!url) return false;
        const s = String(url);
        if (s.startsWith('/api/') || s.startsWith('api/')) return true;
        try {
            const parsed = new URL(s, window.location.origin);
            return parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/');
        } catch (e) {
            return false;
        }
    }

    function installFetchInterceptor() {
        if (!nativeFetch || window.fetch.__himsLocWrapped) return;
        const wrappedFetch = function (input, init) {
            try {
                const reqUrl = (typeof input === 'string') ? input : (input && input.url ? input.url : '');
                if (isSameOriginApiUrl(reqUrl) && state.canSwitchLocation && state.locationFilter) {
                    const nextInit = init ? Object.assign({}, init) : {};
                    const headers = new Headers(
                        nextInit.headers ||
                        (input instanceof Request ? input.headers : undefined) ||
                        {}
                    );
                    if (!headers.has('X-HIMS-Location')) {
                        headers.set('X-HIMS-Location', String(state.locationFilter));
                    }
                    nextInit.headers = headers;
                    return nativeFetch(input, nextInit);
                }
            } catch (e) {}
            return nativeFetch(input, init);
        };
        wrappedFetch.__himsLocWrapped = true;
        window.fetch = wrappedFetch;
    }

    function clearLocationSensitiveState() {
        try {
            const keysToDelete = [];
            for (let i = 0; i < sessionStorage.length; i++) {
                const k = sessionStorage.key(i);
                if (!k) continue;
                if (
                    k.startsWith('hims_state_') &&
                    (k.endsWith('_filters') ||
                     k.endsWith('_open_modals') ||
                     k.endsWith('_open_tabs') ||
                     k.includes('billing_windows') ||
                     k.includes('patient') ||
                     k.includes('selected'))
                ) {
                    keysToDelete.push(k);
                }
            }
            keysToDelete.forEach(k => sessionStorage.removeItem(k));
        } catch (e) {}
    }

    function findHeaderMountTarget() {
        const explicit = document.getElementById('himsGlobalLocationSlot');
        if (explicit) return { container: explicit, mode: 'slot', dark: false };

        const headerRight =
            document.querySelector('header .header-right') ||
            document.querySelector('header.app-header .header-right');
        if (headerRight) return { container: headerRight, mode: 'header-right', dark: true };

        const barContainer = document.querySelector('header.action-bar .bar-container');
        if (barContainer) return { container: barContainer, mode: 'topmenu', dark: false };

        const topMenu = document.querySelector('.top-menu');
        if (topMenu) return { container: topMenu, mode: 'topmenu', dark: false };

        const fallbackHeader = document.querySelector('header');
        if (fallbackHeader) return { container: fallbackHeader, mode: 'topmenu', dark: true };

        return null;
    }

    function renderSelectOptions(sel) {
        if (!sel) return;
        const desired = state.canSwitchLocation
            ? '<option value="ALL">ALL LOCATIONS</option><option value="1">L1 – REAL</option><option value="2">L2 – DUMMY</option>'
            : (state.assignedLocationId === 2
                ? '<option value="2">L2 – DUMMY</option>'
                : '<option value="1">L1 – REAL</option>');
        if (sel.getAttribute('data-hims-opts') !== (state.canSwitchLocation ? 'ALL' : String(state.assignedLocationId))) {
            sel.innerHTML = desired;
            sel.setAttribute('data-hims-opts', state.canSwitchLocation ? 'ALL' : String(state.assignedLocationId));
        }
    }

    function updateControlUI() {
        const wrap = document.getElementById('himsGlobalLocationWrap');
        const sel = document.getElementById('himsGlobalLocationSelect');
        const lockEl = document.getElementById('himsGlobalLocationLock');
        if (!wrap || !sel) return;

        renderSelectOptions(sel);

        wrap.classList.remove('hims-loc-filter-wrap--loc1', 'hims-loc-filter-wrap--loc2', 'hims-loc-filter-wrap--all');
        if (state.locationFilter === 'ALL') {
            wrap.classList.add('hims-loc-filter-wrap--all');
        } else if (state.locationFilter === '2') {
            wrap.classList.add('hims-loc-filter-wrap--loc2');
        } else {
            wrap.classList.add('hims-loc-filter-wrap--loc1');
        }

        sel.value = String(state.locationFilter);
        sel.disabled = !state.canSwitchLocation || state.isSwitching;

        if (state.canSwitchLocation) {
            wrap.title = 'Global Location Filter: ALL LOCATIONS, L1 – REAL, or L2 – DUMMY';
            if (lockEl) lockEl.style.display = 'none';
        } else {
            wrap.title = `Locked to your assigned location: ${getDisplayLabel(String(state.assignedLocationId))}`;
            if (lockEl) lockEl.style.display = 'inline-flex';
        }
        syncLegacyBadges();
    }

    function mount() {
        if (isLoginPage()) return null;

        let wrap = document.getElementById('himsGlobalLocationWrap');
        if (wrap) {
            updateControlUI();
            return wrap;
        }

        const target = findHeaderMountTarget();
        if (!target || !target.container) return null;

        wrap = document.createElement('div');
        wrap.id = 'himsGlobalLocationWrap';
        wrap.className = 'hims-loc-filter-wrap' +
            (target.mode === 'topmenu' ? ' hims-loc-filter-wrap--topmenu' : '') +
            (target.dark ? ' hims-loc-filter-wrap--dark' : '');

        wrap.innerHTML =
            '<span class="hims-loc-dot" aria-hidden="true"></span>' +
            '<span class="hims-loc-label">LOC</span>' +
            '<select id="himsGlobalLocationSelect" class="hims-loc-select" aria-label="HIMS Environment Location Filter">' +
                '<option value="ALL">ALL LOCATIONS</option>' +
                '<option value="1">L1 – REAL</option>' +
                '<option value="2">L2 – DUMMY</option>' +
            '</select>' +
            '<span id="himsGlobalLocationLock" class="hims-loc-lock" title="Location locked by permissions" aria-hidden="true">' +
                '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
                    '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>' +
                    '<path d="M7 11V7a5 5 0 0 1 10 0v4"></path>' +
                '</svg>' +
            '</span>';

        const sel = wrap.querySelector('#himsGlobalLocationSelect');
        sel.addEventListener('change', function (e) {
            const targetFilter = normalizeFilterValue(e.target.value, state.canSwitchLocation, state.assignedLocationId);
            if (!state.canSwitchLocation) {
                e.target.value = String(state.locationFilter);
                return;
            }
            switchLocation(targetFilter);
        });

        if (target.mode === 'header-right') {
            target.container.insertBefore(wrap, target.container.firstChild);
        } else {
            target.container.appendChild(wrap);
        }

        updateControlUI();
        return wrap;
    }

    async function switchLocation(targetFilter) {
        const nextFilter = normalizeFilterValue(targetFilter, state.canSwitchLocation, state.assignedLocationId);
        if (!state.canSwitchLocation) {
            updateControlUI();
            return false;
        }
        if (nextFilter === state.locationFilter || state.isSwitching) {
            updateControlUI();
            return true;
        }

        state.isSwitching = true;
        updateControlUI();

        try {
            const res = await nativeFetch('/api/user/active-location', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ location_filter: nextFilter })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success || !data.location) {
                state.isSwitching = false;
                updateControlUI();
                alert((data && data.message) || 'You are not authorized to switch locations.');
                return false;
            }

            state.locationFilter = data.location.location_filter || nextFilter;
            state.locationId = normalizeLocId(data.location.location_id);
            state.userLoc = data.location.user_loc || (state.locationFilter === 'ALL' ? 'ALL' : (state.locationId === 2 ? 'Location 2' : 'Location 1'));
            state.locationEnv = data.location.location_env || (state.locationFilter === 'ALL' ? 'ALL' : (state.locationId === 2 ? 'DUMMY' : 'REAL'));
            state.canSwitchLocation = Boolean(data.location.canSwitchLocation || data.location.canViewAllLocations);

            syncLocalUserCache({
                location_filter: state.locationFilter,
                is_all_locations: state.locationFilter === 'ALL',
                location_id: state.locationId,
                user_loc: state.userLoc,
                location_env: state.locationEnv,
                assigned_location_id: data.location.assigned_location_id,
                assigned_user_loc: data.location.assigned_user_loc,
                canSwitchLocation: state.canSwitchLocation,
                canViewAllLocations: state.canSwitchLocation
            });

            clearLocationSensitiveState();

            try {
                localStorage.setItem(SYNC_KEY, JSON.stringify({
                    location_filter: state.locationFilter,
                    ts: Date.now()
                }));
            } catch (e) {}

            state.isSwitching = false;
            updateControlUI();

            const ev = new CustomEvent('hims:location-changed', {
                cancelable: true,
                detail: {
                    locationFilter: state.locationFilter,
                    locationId: state.locationId,
                    userLoc: state.userLoc,
                    locationEnv: state.locationEnv,
                    label: getDisplayLabel(state.locationFilter)
                }
            });
            const notCanceled = window.dispatchEvent(ev);
            if (notCanceled) {
                window.location.reload();
            }
            return true;
        } catch (err) {
            state.isSwitching = false;
            updateControlUI();
            alert('Failed to switch active location: ' + err.message);
            return false;
        }
    }

    async function syncFromServer() {
        if (!nativeFetch || isLoginPage()) return;
        try {
            const res = await nativeFetch('/api/user/permissions', { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json().catch(() => null);
            if (data && data.success && data.user) {
                applyUserObjectToState(data.user);
                syncLocalUserCache(data.user);
                mount();
                updateControlUI();
            }
        } catch (e) {}
    }

    function init() {
        if (isLoginPage()) return;

        installFetchInterceptor();

        const cached = getStoredUser();
        if (cached) {
            applyUserObjectToState(cached);
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () {
                mount();
                syncFromServer();
            });
        } else {
            mount();
            syncFromServer();
        }

        window.addEventListener('storage', function (e) {
            if (e.key === SYNC_KEY && e.newValue) {
                try {
                    const payload = JSON.parse(e.newValue);
                    if (payload && String(payload.location_filter) !== String(state.locationFilter) && state.canSwitchLocation) {
                        clearLocationSensitiveState();
                        window.location.reload();
                    }
                } catch (err) {}
            }
        });

        state.initialized = true;
    }

    window.HimsLocationManager = {
        init,
        mount,
        syncFromServer,
        switchLocation,
        getLocationFilter: () => state.locationFilter,
        getLocationId: () => state.locationId,
        getUserLoc: () => state.userLoc,
        getLabel: () => getDisplayLabel(state.locationFilter),
        canSwitch: () => state.canSwitchLocation
    };

    init();
})();
