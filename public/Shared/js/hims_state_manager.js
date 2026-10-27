/**
 * HIMS Global Page & UI State Persistence Manager
 * Ensures that open pages, forms, reports, modals, internal tabs, scroll positions,
 * and filter selections remain open and active across browser refreshes (F5 / Ctrl+R),
 * and only close when the user explicitly triggers a manual close action.
 */

(function(window) {
    'use strict';

    if (window.HimsPageStateManager && window.HimsPageStateManager._initialized) {
        return; // Already initialized
    }

    const HimsPageStateManager = {
        _initialized: false,
        _restored: false,
        _storagePrefix: 'hims_state_',
        _scrollDebounceTimer: null,
        _filterDebounceTimer: null,

        // Resolve normalized module/page identifier (e.g. 'doctor', 'opd', 'nursing', 'billing', 'mail_helpdesk')
        getPageKey: function() {
            let path = window.location.pathname || '';
            const segments = path.split('/').filter(Boolean);
            let filename = segments.pop() || 'dashboard';
            filename = filename.replace(/\.html$/i, '').toLowerCase();
            return filename || 'dashboard';
        },

        // Safe SessionStorage operations
        saveState: function(subKey, val) {
            try {
                const key = this._storagePrefix + this.getPageKey() + '_' + subKey;
                if (val === null || val === undefined) {
                    sessionStorage.removeItem(key);
                } else {
                    sessionStorage.setItem(key, JSON.stringify(val));
                }
            } catch (e) {
                console.warn('[HimsPageStateManager] saveState error:', e);
            }
        },

        getState: function(subKey, defaultVal = null) {
            try {
                const key = this._storagePrefix + this.getPageKey() + '_' + subKey;
                const raw = sessionStorage.getItem(key);
                if (raw === null || raw === undefined) return defaultVal;
                return JSON.parse(raw);
            } catch (e) {
                console.warn('[HimsPageStateManager] getState error:', e);
                return defaultVal;
            }
        },

        removeState: function(subKey) {
            try {
                const key = this._storagePrefix + this.getPageKey() + '_' + subKey;
                sessionStorage.removeItem(key);
            } catch (e) {}
        },

        // --- Active Tab & Open Tabs Management ---
        saveActiveTab: function(tabId) {
            if (!tabId || this.getPageKey() === 'ris') return;
            this.saveState('active_tab', tabId);
            let tabs = this.getState('open_tabs', []);
            if (!Array.isArray(tabs)) tabs = [];
            if (!tabs.includes(tabId)) {
                tabs.push(tabId);
                this.saveState('open_tabs', tabs);
            }
        },

        getActiveTab: function() {
            return this.getState('active_tab', null);
        },

        clearActiveTab: function() {
            this.removeState('active_tab');
        },

        getOpenTabs: function() {
            return this.getState('open_tabs', []);
        },

        removeOpenTab: function(tabId) {
            if (!tabId) return;
            let tabs = this.getState('open_tabs', []);
            if (Array.isArray(tabs)) {
                tabs = tabs.filter(t => t !== tabId);
                if (tabs.length === 0) {
                    this.removeState('open_tabs');
                } else {
                    this.saveState('open_tabs', tabs);
                }
            }
            if (this.getActiveTab() === tabId) {
                this.clearActiveTab();
            }
        },

        // --- Modals & Open Windows Tracking ---
        trackModalOpen: function(modalId, params = null) {
            if (!modalId || this.getPageKey() === 'ris') return;
            let list = this.getState('open_modals', []);
            if (!Array.isArray(list)) list = [];
            const existingIdx = list.findIndex(item => (typeof item === 'string' ? item === modalId : item.id === modalId));
            const entry = params ? { id: modalId, params: params, time: Date.now() } : modalId;
            if (existingIdx >= 0) {
                list[existingIdx] = entry;
            } else {
                list.push(entry);
            }
            this.saveState('open_modals', list);
        },

        trackModalClose: function(modalId) {
            if (!modalId) return;
            let list = this.getState('open_modals', []);
            if (!Array.isArray(list)) return;
            list = list.filter(item => (typeof item === 'string' ? item !== modalId : item.id !== modalId));
            if (list.length === 0) {
                this.removeState('open_modals');
            } else {
                this.saveState('open_modals', list);
            }
        },

        getOpenModals: function() {
            return this.getState('open_modals', []);
        },

        clearOpenModals: function() {
            this.removeState('open_modals');
        },

        // --- Pharmacy Workspace & Sub-Tab Tracking ---
        savePharmacyWorkspace: function(ws, subTab) {
            this.saveState('pharmacy_ws', { workspace: ws, subTab: subTab, time: Date.now() });
        },

        getPharmacyWorkspace: function() {
            return this.getState('pharmacy_ws', null);
        },

        // --- Billing Windows Tracking ---
        saveBillingWindows: function() {
            if (typeof window.billingInstances !== 'undefined' && window.billingInstances instanceof Map) {
                const list = [];
                for (const [id, ctx] of window.billingInstances.entries()) {
                    let rect = null;
                    if (ctx.winEl) {
                        rect = {
                            left: parseInt(ctx.winEl.style.left) || ctx.winEl.offsetLeft || 0,
                            top: parseInt(ctx.winEl.style.top) || ctx.winEl.offsetTop || 0,
                            width: parseInt(ctx.winEl.style.width) || ctx.winEl.offsetWidth || 0,
                            height: parseInt(ctx.winEl.style.height) || ctx.winEl.offsetHeight || 0
                        };
                    }
                    list.push({
                        instanceId: id,
                        type: ctx.type,
                        title: ctx.title,
                        isMinimized: Boolean(ctx.isMinimized),
                        isMaximized: Boolean(ctx.isMaximized),
                        geometry: rect
                    });
                }
                if (list.length === 0) {
                    this.removeState('billing_windows');
                } else {
                    this.saveState('billing_windows', {
                        windows: list,
                        activeId: window.activeBillingWindow || null,
                        time: Date.now()
                    });
                }
            }
        },

        getBillingWindows: function() {
            return this.getState('billing_windows', null);
        },

        // --- Scroll Position Preservation ---
        saveScrollPosition: function() {
            try {
                const scrollData = {
                    x: window.scrollX || window.pageXOffset || 0,
                    y: window.scrollY || window.pageYOffset || 0,
                    containers: {}
                };
                const majorSelectors = [
                    '.workspace', '.main-dashboard', '.main-container', '.tab-view',
                    '.modal-body', '.table-responsive', '#mainContentArea',
                    '.proc-item-table-scroll', '.proc-table-scroll', '.orders-table-container'
                ];
                majorSelectors.forEach(sel => {
                    const elements = document.querySelectorAll(sel);
                    elements.forEach((el, idx) => {
                        if (el && (el.scrollTop > 0 || el.scrollLeft > 0)) {
                            const key = sel + (idx > 0 ? '_' + idx : '');
                            scrollData.containers[key] = { top: el.scrollTop, left: el.scrollLeft };
                        }
                    });
                });
                this.saveState('scroll_pos', scrollData);
            } catch (e) {}
        },

        restoreScrollPosition: function() {
            try {
                const scrollData = this.getState('scroll_pos');
                if (!scrollData) return;
                if (scrollData.x > 0 || scrollData.y > 0) {
                    window.scrollTo({ left: scrollData.x, top: scrollData.y, behavior: 'auto' });
                }
                if (scrollData.containers) {
                    Object.keys(scrollData.containers).forEach(key => {
                        const [sel, idxStr] = key.split('_');
                        const idx = idxStr ? parseInt(idxStr, 10) : 0;
                        const elements = document.querySelectorAll(sel);
                        const el = elements[idx] || elements[0];
                        if (el && scrollData.containers[key]) {
                            el.scrollTop = scrollData.containers[key].top || 0;
                            el.scrollLeft = scrollData.containers[key].left || 0;
                        }
                    });
                }
            } catch (e) {}
        },

        // --- Non-Sensitive Filter & Input Preservation ---
        saveFilters: function() {
            try {
                const filterElements = document.querySelectorAll(
                    '[data-filter], .filter-toolbar input:not([type="password"]), .filter-toolbar select, ' +
                    '.filter-bar input:not([type="password"]), .filter-bar select, ' +
                    '.search-box input:not([type="password"]), .compact-filter-toolbar select, ' +
                    '.compact-filter-toolbar input:not([type="password"]), input[type="date"], select[id$="_department"], select[id$="_unit"]'
                );
                const filters = {};
                filterElements.forEach(el => {
                    const id = el.id || el.name;
                    if (!id) return;
                    const idLower = id.toLowerCase();
                    // Explicitly skip any sensitive credentials or tokens
                    if (el.type === 'password' || idLower.includes('password') || idLower.includes('token') || idLower.includes('pin')) return;
                    if (el.type === 'checkbox') {
                        filters[id] = el.checked;
                    } else if (el.value !== undefined && el.value !== '') {
                        filters[id] = el.value;
                    }
                });
                if (Object.keys(filters).length > 0) {
                    this.saveState('filters', filters);
                }
            } catch (e) {}
        },

        restoreFilters: function() {
            try {
                const filters = this.getState('filters');
                if (!filters || typeof filters !== 'object') return;
                Object.keys(filters).forEach(id => {
                    const el = document.getElementById(id) || document.querySelector(`[name="${id}"]`);
                    if (!el) return;
                    const idLower = id.toLowerCase();
                    if (el.type === 'password' || idLower.includes('password') || idLower.includes('token')) return;
                    if (el.type === 'checkbox') {
                        el.checked = Boolean(filters[id]);
                    } else if (el.value !== filters[id] && (!el.value || el.value === 'all' || el.value === '')) {
                        el.value = filters[id];
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                });
            } catch (e) {}
        },

        // --- Function Interception Setup ---
        setupFunctionInterceptors: function() {
            const self = this;

            // 1. Intercept switchTab (Doctor Desk, Nursing, etc.)
            if (typeof window.switchTab === 'function' && !window.switchTab._himsStateIntercepted) {
                const origSwitchTab = window.switchTab;
                const wrapped = function(viewId, ...args) {
                    self.saveActiveTab(viewId);
                    return origSwitchTab.apply(this, [viewId, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.switchTab = wrapped;
            }

            // 2. Intercept switchMainTab & selectMailFolder (Mail & Helpdesk)
            if (typeof window.switchMainTab === 'function' && !window.switchMainTab._himsStateIntercepted) {
                const origSwitchMainTab = window.switchMainTab;
                const wrapped = function(tabName, ...args) {
                    self.saveActiveTab(tabName);
                    return origSwitchMainTab.apply(this, [tabName, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.switchMainTab = wrapped;
            }
            if (typeof window.selectMailFolder === 'function' && !window.selectMailFolder._himsStateIntercepted) {
                const origSelectFolder = window.selectMailFolder;
                const wrapped = function(folder, ...args) {
                    self.saveState('mail_folder', folder);
                    return origSelectFolder.apply(this, [folder, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.selectMailFolder = wrapped;
            }

            // 3. Intercept openAdminWindow & closeAdminWindow (Admin)
            if (typeof window.openAdminWindow === 'function' && !window.openAdminWindow._himsStateIntercepted) {
                const origOpenAdmin = window.openAdminWindow;
                const wrapped = function(id, ...args) {
                    self.saveActiveTab(id);
                    self.trackModalOpen(id);
                    return origOpenAdmin.apply(this, [id, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.openAdminWindow = wrapped;
            }
            if (typeof window.closeAdminWindow === 'function' && !window.closeAdminWindow._himsStateIntercepted) {
                const origCloseAdmin = window.closeAdminWindow;
                const wrapped = function(id, ...args) {
                    self.trackModalClose(id);
                    self.removeOpenTab(id);
                    return origCloseAdmin.apply(this, [id, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.closeAdminWindow = wrapped;
            }

            // 4. Intercept openModal & closeModal (Doctor, Nursing, Pharmacy, Billing, etc.)
            if (typeof window.openModal === 'function' && !window.openModal._himsStateIntercepted) {
                const origOpenModal = window.openModal;
                const wrapped = function(id, ...args) {
                    self.trackModalOpen(id);
                    return origOpenModal.apply(this, [id, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.openModal = wrapped;
            }
            if (typeof window.closeModal === 'function' && !window.closeModal._himsStateIntercepted) {
                const origCloseModal = window.closeModal;
                const wrapped = function(id, ...args) {
                    self.trackModalClose(id);
                    return origCloseModal.apply(this, [id, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.closeModal = wrapped;
            }

            // 5. Intercept openWindow & closeWindow (OPD, IPD, OT, etc.)
            if (typeof window.openWindow === 'function' && !window.openWindow._himsStateIntercepted) {
                const origOpenWindow = window.openWindow;
                const wrapped = function(id, ...args) {
                    self.trackModalOpen(id);
                    return origOpenWindow.apply(this, [id, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.openWindow = wrapped;
            }
            if (typeof window.closeWindow === 'function' && !window.closeWindow._himsStateIntercepted) {
                const origCloseWindow = window.closeWindow;
                const wrapped = function(id, ...args) {
                    self.trackModalClose(id);
                    if (window.HimsWindowManager && window.HimsWindowManager.windows.has(id)) {
                        window.HimsWindowManager.close(id);
                    }
                    return origCloseWindow.apply(this, [id, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.closeWindow = wrapped;
            }

            // 6. Intercept openEMRWindow & closeEMRWindow (EMR)
            if (typeof window.openEMRWindow === 'function' && !window.openEMRWindow._himsStateIntercepted) {
                const origOpenEMR = window.openEMRWindow;
                const wrapped = function(id, ...args) {
                    self.trackModalOpen(id);
                    return origOpenEMR.apply(this, [id, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.openEMRWindow = wrapped;
            }
            if (typeof window.closeEMRWindow === 'function' && !window.closeEMRWindow._himsStateIntercepted) {
                const origCloseEMR = window.closeEMRWindow;
                const wrapped = function(id, ...args) {
                    self.trackModalClose(id);
                    if (window.HimsWindowManager && window.HimsWindowManager.windows.has(id)) {
                        window.HimsWindowManager.close(id);
                    }
                    return origCloseEMR.apply(this, [id, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.closeEMRWindow = wrapped;
            }

            // 7. Intercept Pharmacy workspace functions
            if (typeof window.openMedicineOrdersView === 'function' && !window.openMedicineOrdersView._himsStateIntercepted) {
                const origOrdersView = window.openMedicineOrdersView;
                const wrapped = function(tab, ...args) {
                    self.savePharmacyWorkspace('orders', tab || 'ALL');
                    return origOrdersView.apply(this, [tab, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.openMedicineOrdersView = wrapped;
            }
            if (typeof window.openCurrentAdmissionsView === 'function' && !window.openCurrentAdmissionsView._himsStateIntercepted) {
                const origAdmView = window.openCurrentAdmissionsView;
                const wrapped = function(...args) {
                    self.savePharmacyWorkspace('admissions', null);
                    return origAdmView.apply(this, args);
                };
                wrapped._himsStateIntercepted = true;
                window.openCurrentAdmissionsView = wrapped;
            }
            if (typeof window.openPrescriptionsView === 'function' && !window.openPrescriptionsView._himsStateIntercepted) {
                const origRxView = window.openPrescriptionsView;
                const wrapped = function(...args) {
                    self.savePharmacyWorkspace('prescriptions', null);
                    return origRxView.apply(this, args);
                };
                wrapped._himsStateIntercepted = true;
                window.openPrescriptionsView = wrapped;
            }
            if (typeof window.openDashboardView === 'function' && !window.openDashboardView._himsStateIntercepted) {
                const origDashView = window.openDashboardView;
                const wrapped = function(...args) {
                    self.savePharmacyWorkspace('dashboard', null);
                    return origDashView.apply(this, args);
                };
                wrapped._himsStateIntercepted = true;
                window.openDashboardView = wrapped;
            }
            if (typeof window.filterOrdersByTab === 'function' && !window.filterOrdersByTab._himsStateIntercepted) {
                const origFilterOrders = window.filterOrdersByTab;
                const wrapped = function(tab, ...args) {
                    const currentWs = self.getPharmacyWorkspace();
                    self.savePharmacyWorkspace('orders', tab || (currentWs ? currentWs.subTab : 'ALL'));
                    return origFilterOrders.apply(this, [tab, ...args]);
                };
                wrapped._himsStateIntercepted = true;
                window.filterOrdersByTab = wrapped;
            }

            // 8. Intercept Billing Window management
            if (typeof window.createBillingWindow === 'function' && !window.createBillingWindow._himsStateIntercepted) {
                const origCreateBilling = window.createBillingWindow;
                const wrapped = async function(type, options = {}) {
                    const ctx = await origCreateBilling.apply(this, [type, options]);
                    self.saveBillingWindows();
                    return ctx;
                };
                wrapped._himsStateIntercepted = true;
                window.createBillingWindow = wrapped;
            }
            if (typeof window.closeBillingWindow === 'function' && !window.closeBillingWindow._himsStateIntercepted) {
                const origCloseBilling = window.closeBillingWindow;
                const wrapped = function(instanceId, ...args) {
                    const res = origCloseBilling.apply(this, [instanceId, ...args]);
                    self.saveBillingWindows();
                    return res;
                };
                wrapped._himsStateIntercepted = true;
                window.closeBillingWindow = wrapped;
            }
            if (typeof window.bringBillingWindowToFront === 'function' && !window.bringBillingWindowToFront._himsStateIntercepted) {
                const origBringFront = window.bringBillingWindowToFront;
                const wrapped = function(instanceId, ...args) {
                    const res = origBringFront.apply(this, [instanceId, ...args]);
                    self.saveBillingWindows();
                    return res;
                };
                wrapped._himsStateIntercepted = true;
                window.bringBillingWindowToFront = wrapped;
            }

            // 9. Intercept RIS Report Windows
            const risCloseFunctions = [
                'closeXRayReportWindow', 'closeUSGReportWindow', 'closeCTReportWindow',
                'closeMRIReportWindow', 'closePatientReportsModal', 'closeDateWiseSummaryReport',
                'closePatientCensusReport', 'closeTestReportStatusModal'
            ];
            risCloseFunctions.forEach(fnName => {
                if (typeof window[fnName] === 'function' && !window[fnName]._himsStateIntercepted) {
                    const origFn = window[fnName];
                    const wrapped = function(...args) {
                        const res = origFn.apply(this, args);
                        // Extract target modal id by naming convention
                        const guessedId = fnName.replace(/^close/, '').replace(/Window$/, 'Window').replace(/Modal$/, 'Modal');
                        const candidate = guessedId.charAt(0).toLowerCase() + guessedId.slice(1);
                        self.trackModalClose(candidate);
                        if (window.HimsWindowManager && window.HimsWindowManager.windows.has(candidate)) {
                            window.HimsWindowManager.close(candidate);
                        }
                        return res;
                    };
                    wrapped._himsStateIntercepted = true;
                    window[fnName] = wrapped;
                }
            });
        },

        // --- Core UI State Restoration ---
        restoreUI: function() {
            if (this._restored) return;
            this._restored = true;

            const self = this;
            const pageKey = this.getPageKey();

            try {
                // Ensure interceptors are attached
                this.setupFunctionInterceptors();

                // 1. Restore non-sensitive filters
                this.restoreFilters();

                // 2. Restore active internal tab & workspace
                if (pageKey === 'pharmacy') {
                    const phWs = this.getPharmacyWorkspace();
                    if (phWs && phWs.workspace) {
                        if (phWs.workspace === 'orders' && typeof window.openMedicineOrdersView === 'function') {
                            window.openMedicineOrdersView(phWs.subTab || 'ALL');
                        } else if (phWs.workspace === 'admissions' && typeof window.openCurrentAdmissionsView === 'function') {
                            window.openCurrentAdmissionsView();
                        } else if (phWs.workspace === 'prescriptions' && typeof window.openPrescriptionsView === 'function') {
                            window.openPrescriptionsView();
                        }
                    }
                } else if (pageKey === 'mail_helpdesk') {
                    const savedTab = this.getActiveTab();
                    if (savedTab && typeof window.switchMainTab === 'function') {
                        window.switchMainTab(savedTab);
                    }
                    const savedFolder = this.getState('mail_folder');
                    if (savedFolder && typeof window.selectMailFolder === 'function') {
                        window.selectMailFolder(savedFolder);
                    }
                } else {
                    const savedTab = this.getActiveTab();
                    if (savedTab) {
                        // Prevent automatic redirection to Inpatients Round in Doctor Desk
                        if (pageKey === 'doctor' && savedTab === 'ipdPatientsView') {
                            this.removeState('active_tab');
                            if (typeof window.switchTab === 'function') {
                                window.switchTab('dashboardView');
                            }
                            return;
                        }
                        const targetEl = document.getElementById(savedTab);
                        if (targetEl) {
                            if (typeof window.switchTab === 'function') {
                                window.switchTab(savedTab);
                            } else if (typeof window.openAdminWindow === 'function') {
                                window.openAdminWindow(savedTab);
                            } else {
                                // Generic class toggle
                                document.querySelectorAll('.tab-view, .tab-pane, .view-panel').forEach(v => v.classList.remove('active'));
                                targetEl.classList.add('active');
                                const navBtn = Array.from(document.querySelectorAll('.nav-tab-btn, .tab-btn, .menu-item')).find(b => b.getAttribute('onclick')?.includes(savedTab));
                                if (navBtn) {
                                    document.querySelectorAll('.nav-tab-btn, .tab-btn').forEach(b => b.classList.remove('active'));
                                    navBtn.classList.add('active');
                                }
                            }
                        }
                    } else if (pageKey === 'doctor' && typeof window.switchTab === 'function') {
                        window.switchTab('dashboardView');
                    }
                }

                // 3. Restore open modals / dialogs
                if (pageKey === 'ris') {
                    this.clearOpenModals();
                    this.clearActiveTab();
                    this.removeState('open_tabs');
                } else {
                    const openModals = this.getOpenModals();
                    if (Array.isArray(openModals) && openModals.length > 0) {
                        openModals.forEach(item => {
                            const modalId = (typeof item === 'string') ? item : item.id;
                            const modalEl = document.getElementById(modalId);
                            if (!modalEl) return;

                            // Avoid reopening if already visible
                            const isVisible = (modalEl.offsetWidth > 0 || modalEl.offsetHeight > 0 || modalEl.style.display === 'flex' || modalEl.style.display === 'block');
                            if (isVisible) return;

                            if (modalId === 'doctorDischargeSummaryModal' && typeof window.openDoctorDischargeSummaryModal === 'function') {
                                const p = (item && item.params) ? item.params : {};
                                window.openDoctorDischargeSummaryModal(p.ipdNumber || '', p.uhid || '', p.doctorId || '', p.doctorName || '');
                            } else if (typeof window.openModal === 'function') {
                                window.openModal(modalId);
                            } else if (typeof window.openWindow === 'function') {
                                window.openWindow(modalId);
                            } else if (typeof window.openEMRWindow === 'function') {
                                window.openEMRWindow(modalId);
                            } else if (typeof window.openAdminWindow === 'function') {
                                window.openAdminWindow(modalId);
                            } else {
                                modalEl.style.display = 'flex';
                                modalEl.classList.add('active');
                            }
                        });
                    }
                }

                // 4. Restore scroll positions
                setTimeout(() => {
                    self.restoreScrollPosition();
                }, 120);

            } catch (e) {
                console.warn('[HimsPageStateManager] restoreUI error:', e);
            }
        },

        // --- Initialization ---
        init: function() {
            if (this._initialized) return;
            this._initialized = true;

            const self = this;

            // Global capture listener to immediately untrack closed modals/windows upon manual close clicks
            document.addEventListener('click', function(e) {
                const closeBtn = e.target.closest(
                    '.win-btn-close, .modal-close-btn, .tab-close, .btn-close, [data-dismiss="modal"], [data-close], button[title="Close"]'
                );
                if (closeBtn) {
                    const modalOrWin = closeBtn.closest(
                        '.modal-overlay, .modern-window, .hims-desktop-window, .modal-container, .billing-window, [id$="Modal"], [id$="Window"]'
                    );
                    if (modalOrWin && modalOrWin.id) {
                        self.trackModalClose(modalOrWin.id);
                        if (window.HimsWindowManager && window.HimsWindowManager.windows.has(modalOrWin.id)) {
                            window.HimsWindowManager.close(modalOrWin.id);
                        }
                    }
                }
            }, true);

            // Debounced scroll listener to continuously update scroll state
            window.addEventListener('scroll', () => {
                if (self._scrollDebounceTimer) clearTimeout(self._scrollDebounceTimer);
                self._scrollDebounceTimer = setTimeout(() => {
                    self.saveScrollPosition();
                }, 200);
            }, { passive: true });

            // Beforeunload and pagehide handlers to persist state before refresh
            const handleBeforeUnload = () => {
                self.saveScrollPosition();
                self.saveFilters();
                self.saveBillingWindows();
            };
            window.addEventListener('beforeunload', handleBeforeUnload);
            window.addEventListener('pagehide', handleBeforeUnload);

            // Re-setup interceptors and run restoration after DOM ready
            const runRestoration = () => {
                self.setupFunctionInterceptors();
                setTimeout(() => {
                    self.setupFunctionInterceptors();
                    self.restoreUI();
                }, 80);
            };

            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', runRestoration);
            } else {
                runRestoration();
            }

            // Window load safety pass
            window.addEventListener('load', () => {
                self.setupFunctionInterceptors();
                setTimeout(() => {
                    self.restoreScrollPosition();
                }, 180);
            });
        }
    };

    HimsPageStateManager.init();
    window.HimsPageStateManager = HimsPageStateManager;

})(window);
