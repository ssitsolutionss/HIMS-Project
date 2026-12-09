/**
 * HIMS Unified Desktop Window & Tab Manager
 * Shared window management system for HIMS OPD pages.
 * Handles:
 * - Centering windows horizontally and vertically in the available application viewport.
 * - Accounting for top menu bar, window tab bar, bottom status bar, and viewport dimensions.
 * - Multiple simultaneous open windows/tabs with active indicators.
 * - Independent movable (dragging), resizable (8-direction), focusable, and closable windows.
 * - Constraining oversized windows with internal scrolling.
 * - Preserving form data and preventing unwanted window closing or resets.
 */

(function(window) {
    'use strict';

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    const HimsWindowManager = {
        windows: new Map(), // id -> windowData
        activeWindowId: null,
        highestZIndex: 1100,
        tabBarEl: null,
        enableTabBar: true,
        disableAutoRestore: false,
        _initialized: false,
        _hasRestored: false,

        getPageKey: function() {
            let path = window.location.pathname || '';
            const segments = path.split('/').filter(Boolean);
            let filename = segments.pop() || 'app';
            filename = filename.replace(/\.html$/i, '').toLowerCase();
            return filename || 'app';
        },

        isTabBarDisabledPage: function() {
            const pageKey = this.getPageKey();
            return pageKey === 'ris' || pageKey === 'ot';
        },

        saveState: function() {
            try {
                if (this.isTabBarDisabledPage() || !this.enableTabBar || this.disableAutoRestore) {
                    const key = 'hims_wm_' + this.getPageKey();
                    sessionStorage.removeItem(key);
                    return;
                }
                const key = 'hims_wm_' + this.getPageKey();
                const list = [];
                for (const [id, winData] of this.windows.entries()) {
                    list.push({
                        id: id,
                        title: winData.title,
                        icon: winData.icon,
                        isMinimized: Boolean(winData.isMinimized),
                        isMaximized: Boolean(winData.isMaximized),
                        savedGeometry: winData.savedGeometry || null,
                        showTabBar: winData.showTabBar,
                        options: winData.options || {}
                    });
                }
                if (list.length === 0) {
                    sessionStorage.removeItem(key);
                } else {
                    sessionStorage.setItem(key, JSON.stringify({
                        windows: list,
                        activeWindowId: this.activeWindowId,
                        timestamp: Date.now()
                    }));
                }
            } catch (e) {
                console.warn('HimsWindowManager saveState error:', e);
            }
        },

        restoreState: function() {
            try {
                if (this.isTabBarDisabledPage() || !this.enableTabBar || this.disableAutoRestore) {
                    const key = 'hims_wm_' + this.getPageKey();
                    sessionStorage.removeItem(key);
                    return false;
                }
                const key = 'hims_wm_' + this.getPageKey();
                const raw = sessionStorage.getItem(key);
                if (!raw) return false;
                const data = JSON.parse(raw);
                if (!data || !Array.isArray(data.windows) || data.windows.length === 0) return false;

                data.windows.forEach(item => {
                    const el = document.getElementById(item.id);
                    if (el) {
                        const opts = Object.assign({}, item.options, {
                            title: item.title,
                            icon: item.icon,
                            showTabBar: item.showTabBar
                        });
                        const winData = this.open(item.id, opts);
                        if (winData) {
                            if (item.isMinimized) {
                                this.minimize(item.id);
                            } else if (item.isMaximized) {
                                this.toggleMaximize(item.id);
                            }
                            if (item.savedGeometry && winData.winEl && !item.isMaximized) {
                                winData.winEl.style.left = item.savedGeometry.left + 'px';
                                winData.winEl.style.top = item.savedGeometry.top + 'px';
                                winData.winEl.style.width = item.savedGeometry.width + 'px';
                                winData.winEl.style.height = item.savedGeometry.height + 'px';
                            }
                        }
                    }
                });

                if (data.activeWindowId && this.windows.has(data.activeWindowId)) {
                    this.bringToFront(data.activeWindowId);
                }
                return true;
            } catch (e) {
                console.warn('HimsWindowManager restoreState error:', e);
                return false;
            }
        },

        // Initialize window manager
        init: function(options = {}) {
            if (this.isTabBarDisabledPage()) {
                this.enableTabBar = false;
                this.disableAutoRestore = true;
            } else if (options && options.enableTabBar !== undefined) {
                this.enableTabBar = Boolean(options.enableTabBar);
            }
            if (options && options.disableAutoRestore !== undefined) {
                this.disableAutoRestore = Boolean(options.disableAutoRestore);
            }

            if (this._initialized) {
                if (!this.enableTabBar || this.isTabBarDisabledPage()) {
                    if (this.tabBarEl) {
                        this.tabBarEl.remove();
                        this.tabBarEl = null;
                    }
                    const existing = document.getElementById('himsWindowTabBar');
                    if (existing) existing.remove();
                }
                return;
            }
            this._initialized = true;

            this.injectStyles();
            if (this.enableTabBar && !this.isTabBarDisabledPage()) {
                this.ensureTabBar();
            }
            this.bindGlobalEvents();

            if (!this._hasRestored) {
                this._hasRestored = true;
                if (!this.disableAutoRestore && this.enableTabBar && !this.isTabBarDisabledPage()) {
                    setTimeout(() => {
                        this.restoreState();
                    }, 60);
                } else {
                    try {
                        const key = 'hims_wm_' + this.getPageKey();
                        sessionStorage.removeItem(key);
                    } catch (e) {}
                }
            }
        },

        // Ensure Tab Bar container exists directly below .top-menu
        ensureTabBar: function() {
            if (!this.enableTabBar || this.isTabBarDisabledPage()) {
                if (this.tabBarEl) {
                    this.tabBarEl.remove();
                    this.tabBarEl = null;
                }
                const existing = document.getElementById('himsWindowTabBar');
                if (existing) existing.remove();
                return null;
            }

            if (this.tabBarEl && document.body.contains(this.tabBarEl)) {
                return this.tabBarEl;
            }

            let tabBar = document.getElementById('himsWindowTabBar');
            if (!tabBar) {
                tabBar = document.createElement('div');
                tabBar.id = 'himsWindowTabBar';
                tabBar.className = 'hims-window-tab-bar';
                tabBar.style.display = 'none';

                const topMenu = document.querySelector('.top-menu');
                if (topMenu && topMenu.nextSibling) {
                    topMenu.parentNode.insertBefore(tabBar, topMenu.nextSibling);
                } else if (topMenu) {
                    topMenu.parentNode.appendChild(tabBar);
                } else {
                    document.body.insertBefore(tabBar, document.body.firstChild);
                }
            }
            this.tabBarEl = tabBar;
            return this.tabBarEl;
        },

        // Calculate available viewport area accounting for top menu, tab bar, and status bar
        getWorkspaceBounds: function() {
            const topMenu = document.querySelector('.top-menu');
            const tabBar = this.enableTabBar ? document.getElementById('himsWindowTabBar') : null;
            const statusBar = document.querySelector('.status-bar');

            const topMenuHeight = topMenu ? topMenu.offsetHeight : 35;
            const tabBarHeight = (tabBar && tabBar.style.display !== 'none' && tabBar.children.length > 0) ? tabBar.offsetHeight : 0;
            const statusBarHeight = statusBar ? statusBar.offsetHeight : 26;

            const top = topMenuHeight + tabBarHeight;
            const bottom = window.innerHeight - statusBarHeight;
            const height = Math.max(220, bottom - top);
            const width = window.innerWidth;

            return {
                left: 0,
                top: top,
                bottom: bottom,
                width: width,
                height: height,
                topMenuHeight: topMenuHeight,
                tabBarHeight: tabBarHeight,
                statusBarHeight: statusBarHeight
            };
        },

        // Resolve icon based on window ID or title
        getIconForWindow: function(id, title) {
            const lower = (id + ' ' + (title || '')).toLowerCase();
            if (lower.includes('revisit')) return 'fa-file-medical';
            if (lower.includes('edit')) return 'fa-user-pen';
            if (lower.includes('death')) return 'fa-book-skull';
            if (lower.includes('reg')) return 'fa-users';
            if (lower.includes('search')) return 'fa-magnifying-glass';
            if (lower.includes('stat')) return 'fa-chart-bar';
            if (lower.includes('bulk')) return 'fa-robot';
            if (lower.includes('report') || lower.includes('detail')) return 'fa-file-invoice';
            return 'fa-window-maximize';
        },

        // Open a window centered in the available application viewport
        open: function(id, options = {}) {
            this.init();

            const targetEl = document.getElementById(id);
            if (!targetEl) {
                console.warn('HimsWindowManager: window element not found:', id);
                return null;
            }

            // Identify inner window vs outer overlay
            const innerWin = targetEl.querySelector('.modern-window');
            const winEl = innerWin || targetEl;
            const overlayEl = innerWin ? targetEl : null;

            // Resolve window title
            let title = options.title;
            if (!title) {
                const titleEl = winEl.querySelector('#regWindowTitle, #editRegWindowTitle, #deathRegWindowTitle, #searchWindowTitle, .window-title, .title span, h3');
                title = titleEl ? titleEl.innerText.trim() : id;
            }

            const icon = options.icon || this.getIconForWindow(id, title);

            // Update title spans in window header if title was explicitly provided
            if (options.title) {
                const titleSpan = winEl.querySelector('#regWindowTitle, #editRegWindowTitle, #deathRegWindowTitle, #searchWindowTitle, .window-title, .title span');
                if (titleSpan) {
                    titleSpan.innerText = options.title;
                }
            }

            // Check if window is already tracked
            if (this.windows.has(id)) {
                const winData = this.windows.get(id);
                winData.title = title;
                winData.icon = icon;
                if (options.showTabBar !== undefined) {
                    winData.showTabBar = Boolean(options.showTabBar);
                }

                if (winData.isMinimized) {
                    this.restore(id);
                } else {
                    this.bringToFront(id);
                }
                this.updateTabs();
                this.saveState();
                return winData;
            }

            // Prepare overlay wrapper if present
            if (overlayEl) {
                overlayEl.style.display = 'block';
                overlayEl.style.position = 'fixed';
                overlayEl.style.top = '0';
                overlayEl.style.left = '0';
                overlayEl.style.right = '0';
                overlayEl.style.bottom = '0';
                overlayEl.style.background = 'transparent';
                overlayEl.style.pointerEvents = 'none';
                overlayEl.style.zIndex = this.highestZIndex;
            }

            // Prepare window element
            winEl.style.display = 'flex';
            winEl.style.flexDirection = 'column';
            winEl.style.pointerEvents = 'auto';
            winEl.classList.add('hims-desktop-window');

            // Setup Header controls
            this.setupHeaderControls(id, winEl, title, options);

            // Center window within available workspace
            this.centerWindow(winEl, options);

            // Setup Dragging
            this.setupDragging(id, winEl);

            // Setup Resizing
            this.setupResizing(id, winEl);

            // Click window to bring to front
            if (!winEl._hasFocusHandler) {
                winEl._hasFocusHandler = true;
                winEl.addEventListener('mousedown', () => {
                    this.bringToFront(id);
                });
            }

            const winData = {
                id: id,
                title: title,
                icon: icon,
                winEl: winEl,
                overlayEl: overlayEl,
                isMinimized: false,
                isMaximized: false,
                savedGeometry: null,
                showTabBar: (options.showTabBar !== undefined) ? Boolean(options.showTabBar) : this.enableTabBar,
                options: options
            };

            this.windows.set(id, winData);
            this.bringToFront(id);
            this.updateTabs();
            this.saveState();

            if (window.HimsPageStateManager && typeof window.HimsPageStateManager.trackModalOpen === 'function') {
                window.HimsPageStateManager.trackModalOpen(id);
            }

            return winData;
        },

        // Center window horizontally and vertically within available workspace
        centerWindow: function(winEl, options = {}) {
            const bounds = this.getWorkspaceBounds();

            let targetWidth = options.defaultWidth;
            let targetHeight = options.defaultHeight;

            if (!targetWidth) {
                if (winEl.style.width && winEl.style.width.endsWith('px')) {
                    targetWidth = parseInt(winEl.style.width, 10);
                } else if (winEl.classList.contains('modern-window') || winEl.querySelector('.form-container')) {
                    targetWidth = 1100;
                } else if (winEl.id.toLowerCase().includes('search')) {
                    targetWidth = 1050;
                } else if (winEl.id.toLowerCase().includes('report') || winEl.id.toLowerCase().includes('statistics')) {
                    targetWidth = 1000;
                } else {
                    targetWidth = 960;
                }
            }

            if (!targetHeight) {
                if (winEl.style.height && winEl.style.height.endsWith('px')) {
                    targetHeight = parseInt(winEl.style.height, 10);
                } else if (winEl.classList.contains('modern-window') || winEl.querySelector('.form-container')) {
                    targetHeight = 620;
                } else if (winEl.id.toLowerCase().includes('search')) {
                    targetHeight = 580;
                } else if (winEl.id.toLowerCase().includes('report') || winEl.id.toLowerCase().includes('statistics')) {
                    targetHeight = 560;
                } else {
                    targetHeight = 540;
                }
            }

            // Max dimensions to keep completely within visible application area
            const maxWidth = Math.max(320, bounds.width - 24);
            const maxHeight = Math.max(240, bounds.height - 16);

            const initialWidth = Math.min(targetWidth, maxWidth);
            const initialHeight = Math.min(targetHeight, maxHeight);

            // Centered coordinates:
            const left = Math.max(10, Math.round((bounds.width - initialWidth) / 2));
            const top = Math.max(bounds.top + 4, Math.round(bounds.top + (bounds.height - initialHeight) / 2));

            winEl.style.position = 'fixed';
            winEl.style.left = left + 'px';
            winEl.style.top = top + 'px';
            winEl.style.width = initialWidth + 'px';
            winEl.style.height = initialHeight + 'px';
            winEl.style.maxWidth = maxWidth + 'px';
            winEl.style.maxHeight = maxHeight + 'px';
            winEl.style.transform = 'none';
            winEl.style.margin = '0';
            winEl.style.right = 'auto';
            winEl.style.bottom = 'auto';
            winEl.style.boxSizing = 'border-box';
        },

        // Setup window title bar buttons
        setupHeaderControls: function(id, winEl, defaultTitle, options = {}) {
            const header = winEl.querySelector('.window-header-modern, .proc-title-bar, .modal-header');
            if (!header) return;

            const isReportOrSearch = (id === 'searchWindow' || id.toLowerCase().includes('report') || id === 'statisticsWindow' || [
                'registrationWindow', 'revisitWindow', 'editRegistrationWindow', 'deathRegistrationWindow',
                'patientDetailReportWindow', 'unitWiseReportWindow', 'departmentWiseReportWindow',
                'newOldWiseReportWindow', 'maleFemaleWiseReportWindow', 'areaWiseReportWindow',
                'timeWiseReportWindow', 'mlcReportWindow', 'patientDeathReportWindow', 'statisticsWindow'
            ].includes(id));

            if (options.showControls === false || winEl.dataset.noControls === 'true' || isReportOrSearch) {
                const existingControls = header.querySelector('.window-controls, .controls');
                if (existingControls) existingControls.remove();
                return;
            }

            let controls = header.querySelector('.window-controls');
            if (!controls) {
                controls = document.createElement('div');
                controls.className = 'window-controls';
                header.appendChild(controls);
            }

            // Ensure Minimize button exists
            let btnMin = controls.querySelector('.win-btn-min');
            if (!btnMin) {
                btnMin = document.createElement('button');
                btnMin.type = 'button';
                btnMin.className = 'win-btn win-btn-min';
                btnMin.title = 'Minimize';
                btnMin.innerText = '−';
                controls.appendChild(btnMin);
            }
            btnMin.onclick = (e) => {
                e.stopPropagation();
                this.minimize(id);
            };

            // Ensure Maximize/Restore button exists
            let btnMax = controls.querySelector('.win-btn-max');
            if (!btnMax) {
                btnMax = document.createElement('button');
                btnMax.type = 'button';
                btnMax.className = 'win-btn win-btn-max';
                btnMax.title = 'Maximize';
                btnMax.innerText = '□';
                controls.appendChild(btnMax);
            }
            btnMax.onclick = (e) => {
                e.stopPropagation();
                this.toggleMaximize(id);
            };

            // Ensure Close button exists
            let btnClose = controls.querySelector('.win-btn-close');
            if (!btnClose) {
                btnClose = document.createElement('button');
                btnClose.type = 'button';
                btnClose.className = 'win-btn win-btn-close';
                btnClose.title = 'Close';
                btnClose.innerHTML = '&times;';
                controls.appendChild(btnClose);
            }
            btnClose.onclick = (e) => {
                e.stopPropagation();
                this.close(id);
            };
        },

        // Setup title bar dragging
        setupDragging: function(id, winEl) {
            const header = winEl.querySelector('.window-header-modern, .proc-title-bar, .modal-header');
            if (!header || header._hasDragHandler) return;
            header._hasDragHandler = true;

            header.style.cursor = 'move';
            header.style.userSelect = 'none';

            // Double click header to toggle maximize
            header.addEventListener('dblclick', (e) => {
                if (e.target.closest('button, input, select, textarea, a, .win-btn, .btn')) return;
                const winData = this.windows.get(id);
                if (winData && winData.options && winData.options.showControls === false) return;
                if (id === 'searchWindow' || id.toLowerCase().includes('report') || id === 'statisticsWindow') return;
                this.toggleMaximize(id);
            });

            header.addEventListener('mousedown', (e) => {
                if (e.target.closest('button, input, select, textarea, a, .win-btn, .btn, .btn-small, [role="button"], label, input[type="checkbox"]')) {
                    return;
                }
                if (e.button !== 0) return;

                const winData = this.windows.get(id);
                if (winData && winData.isMaximized) return;

                this.bringToFront(id);

                const rect = winEl.getBoundingClientRect();
                const startX = e.clientX;
                const startY = e.clientY;
                const startLeft = rect.left;
                const startTop = rect.top;

                winEl.style.position = 'fixed';
                winEl.style.transform = 'none';
                winEl.style.left = startLeft + 'px';
                winEl.style.top = startTop + 'px';

                const onMouseMove = (moveEvent) => {
                    const dx = moveEvent.clientX - startX;
                    const dy = moveEvent.clientY - startY;

                    let newLeft = startLeft + dx;
                    let newTop = startTop + dy;

                    const bounds = this.getWorkspaceBounds();
                    const minTop = bounds.top;
                    const maxTop = Math.max(minTop, bounds.bottom - 40);
                    const minLeft = -(winEl.offsetWidth - 100);
                    const maxLeft = bounds.width - 100;

                    newTop = Math.max(minTop, Math.min(newTop, maxTop));
                    newLeft = Math.max(minLeft, Math.min(newLeft, maxLeft));

                    winEl.style.left = Math.round(newLeft) + 'px';
                    winEl.style.top = Math.round(newTop) + 'px';
                };

                const onMouseUp = () => {
                    document.removeEventListener('mousemove', onMouseMove);
                    document.removeEventListener('mouseup', onMouseUp);
                    this.saveState();
                };

                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
                e.preventDefault();
            });
        },

        // Setup 8-direction resizing
        setupResizing: function(id, winEl) {
            if (winEl._hasResizers) return;
            winEl._hasResizers = true;

            const directions = [
                { dir: 'n', cls: 'hims-resizer-t' },
                { dir: 'e', cls: 'hims-resizer-r' },
                { dir: 's', cls: 'hims-resizer-b' },
                { dir: 'w', cls: 'hims-resizer-l' },
                { dir: 'ne', cls: 'hims-resizer-tr' },
                { dir: 'se', cls: 'hims-resizer-br' },
                { dir: 'sw', cls: 'hims-resizer-bl' },
                { dir: 'nw', cls: 'hims-resizer-tl' }
            ];

            directions.forEach(item => {
                const handle = document.createElement('div');
                handle.className = `hims-resizer ${item.cls}`;
                handle.setAttribute('data-dir', item.dir);

                handle.addEventListener('mousedown', (e) => {
                    const winData = this.windows.get(id);
                    if (winData && winData.isMaximized) return;

                    e.preventDefault();
                    e.stopPropagation();

                    this.bringToFront(id);

                    const startMouseX = e.clientX;
                    const startMouseY = e.clientY;
                    const rect = winEl.getBoundingClientRect();
                    const startWidth = rect.width;
                    const startHeight = rect.height;
                    const startLeft = rect.left;
                    const startTop = rect.top;

                    const bounds = this.getWorkspaceBounds();
                    const minW = 320;
                    const minH = 220;
                    const maxW = bounds.width;

                    const onMouseMove = (moveEvent) => {
                        const dx = moveEvent.clientX - startMouseX;
                        const dy = moveEvent.clientY - startMouseY;

                        let newW = startWidth;
                        let newH = startHeight;
                        let newL = startLeft;
                        let newT = startTop;

                        if (item.dir.includes('e')) {
                            newW = Math.max(minW, Math.min(startWidth + dx, maxW - startLeft));
                        }
                        if (item.dir.includes('s')) {
                            newH = Math.max(minH, Math.min(startHeight + dy, bounds.bottom - startTop));
                        }
                        if (item.dir.includes('w')) {
                            const maxDx = startWidth - minW;
                            const minDx = -startLeft;
                            const clampedDx = Math.max(minDx, Math.min(dx, maxDx));
                            newL = startLeft + clampedDx;
                            newW = startWidth - clampedDx;
                        }
                        if (item.dir.includes('n')) {
                            const maxDy = startHeight - minH;
                            const minDy = bounds.top - startTop;
                            const clampedDy = Math.max(minDy, Math.min(dy, maxDy));
                            newT = startTop + clampedDy;
                            newH = startHeight - clampedDy;
                        }

                        winEl.style.left = Math.round(newL) + 'px';
                        winEl.style.top = Math.round(newT) + 'px';
                        winEl.style.width = Math.round(newW) + 'px';
                        winEl.style.height = Math.round(newH) + 'px';
                    };

                    const onMouseUp = () => {
                        document.removeEventListener('mousemove', onMouseMove);
                        document.removeEventListener('mouseup', onMouseUp);
                        this.saveState();
                    };

                    document.addEventListener('mousemove', onMouseMove);
                    document.addEventListener('mouseup', onMouseUp);
                });

                winEl.appendChild(handle);
            });
        },

        // Bring window to foreground and update active tab indicator
        bringToFront: function(id) {
            const winData = this.windows.get(id);
            if (!winData) return;

            this.highestZIndex += 2;
            if (winData.overlayEl) {
                winData.overlayEl.style.zIndex = this.highestZIndex - 1;
            }
            winData.winEl.style.zIndex = this.highestZIndex;
            this.activeWindowId = id;

            this.updateTabs();
            this.saveState();
        },

        // Minimize window
        minimize: function(id) {
            const winData = this.windows.get(id);
            if (!winData) return;

            winData.isMinimized = true;
            winData.winEl.style.display = 'none';
            if (winData.overlayEl) {
                winData.overlayEl.style.display = 'none';
            }

            if (this.activeWindowId === id) {
                this.activeWindowId = null;
                for (const [otherId, otherData] of this.windows.entries()) {
                    if (otherId !== id && !otherData.isMinimized) {
                        this.bringToFront(otherId);
                        break;
                    }
                }
            }
            this.updateTabs();
            this.saveState();
        },

        // Restore minimized window
        restore: function(id) {
            const winData = this.windows.get(id);
            if (!winData) return;

            winData.isMinimized = false;
            if (winData.overlayEl) {
                winData.overlayEl.style.display = 'block';
            }
            winData.winEl.style.display = 'flex';
            this.bringToFront(id);
            this.updateTabs();
            this.saveState();
        },

        // Toggle Maximize / Restore window
        toggleMaximize: function(id) {
            const winData = this.windows.get(id);
            if (!winData) return;

            const winEl = winData.winEl;
            const btnMax = winEl.querySelector('.win-btn-max');

            if (winData.isMaximized) {
                winData.isMaximized = false;
                winEl.classList.remove('is-maximized');
                const bounds = this.getWorkspaceBounds();

                if (winData.savedGeometry) {
                    winEl.style.left = winData.savedGeometry.left + 'px';
                    winEl.style.top = Math.max(bounds.top, winData.savedGeometry.top) + 'px';
                    winEl.style.width = winData.savedGeometry.width + 'px';
                    winEl.style.height = winData.savedGeometry.height + 'px';
                }
                if (btnMax) {
                    btnMax.innerText = '□';
                    btnMax.title = 'Maximize';
                }
            } else {
                const rect = winEl.getBoundingClientRect();
                winData.savedGeometry = {
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                    height: rect.height
                };

                winData.isMaximized = true;
                winEl.classList.add('is-maximized');

                const bounds = this.getWorkspaceBounds();
                winEl.style.left = bounds.left + 'px';
                winEl.style.top = bounds.top + 'px';
                winEl.style.width = bounds.width + 'px';
                winEl.style.height = bounds.height + 'px';

                if (btnMax) {
                    btnMax.innerText = '❐';
                    btnMax.title = 'Restore';
                }
            }

            this.bringToFront(id);
            this.saveState();
        },

        // Close window and remove its tab
        close: function(id) {
            const winData = this.windows.get(id);
            if (winData) {
                if (winData.winEl) {
                    winData.winEl.classList.remove('is-maximized');
                    winData.winEl.classList.remove('is-active-window');
                    winData.winEl.style.display = 'none';
                }
                if (winData.overlayEl) {
                    winData.overlayEl.style.display = 'none';
                }
                const btnMax = winData.winEl ? winData.winEl.querySelector('.win-btn-max') : null;
                if (btnMax) {
                    btnMax.innerText = '□';
                    btnMax.title = 'Maximize';
                }
                this.windows.delete(id);
            } else {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            }

            if (window.HimsPageStateManager && typeof window.HimsPageStateManager.trackModalClose === 'function') {
                window.HimsPageStateManager.trackModalClose(id);
            }

            if (this.activeWindowId === id) {
                this.activeWindowId = null;
                for (const [otherId, otherData] of this.windows.entries()) {
                    if (!otherData.isMinimized) {
                        this.bringToFront(otherId);
                        break;
                    }
                }
            }
            this.updateTabs();
            this.saveState();
        },

        // Close currently active window
        closeActive: function() {
            if (this.activeWindowId) {
                this.close(this.activeWindowId);
            }
        },

        // Render and refresh the Tab Bar
        updateTabs: function() {
            if (!this.enableTabBar || this.isTabBarDisabledPage()) {
                if (this.tabBarEl) {
                    this.tabBarEl.remove();
                    this.tabBarEl = null;
                }
                const existing = document.getElementById('himsWindowTabBar');
                if (existing) existing.remove();
                return;
            }

            let visibleTabsCount = 0;
            for (const winData of this.windows.values()) {
                if (winData.showTabBar !== false) {
                    visibleTabsCount++;
                }
            }

            if (visibleTabsCount === 0 || this.windows.size === 0) {
                if (this.tabBarEl) {
                    this.tabBarEl.style.display = 'none';
                    this.tabBarEl.innerHTML = '';
                }
                return;
            }

            const tabBar = this.ensureTabBar();
            if (!tabBar) return;

            tabBar.style.display = 'flex';
            tabBar.innerHTML = '';

            for (const [id, winData] of this.windows.entries()) {
                if (winData.showTabBar === false) continue;

                const isActive = (this.activeWindowId === id && !winData.isMinimized);
                const isMin = winData.isMinimized;

                const tab = document.createElement('div');
                tab.className = `hims-window-tab ${isActive ? 'active' : ''} ${isMin ? 'minimized' : ''}`;
                tab.title = winData.title;

                tab.innerHTML = `
                    <i class="fa-solid ${winData.icon}"></i>
                    <span class="tab-title">${escapeHtml(winData.title)}</span>
                    <span class="tab-close" title="Close Window">&times;</span>
                `;

                tab.addEventListener('click', (e) => {
                    if (e.target.classList.contains('tab-close')) return;
                    if (winData.isMinimized) {
                        this.restore(id);
                    } else {
                        this.bringToFront(id);
                    }
                });

                const closeBtn = tab.querySelector('.tab-close');
                if (closeBtn) {
                    closeBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.close(id);
                    });
                }

                tabBar.appendChild(tab);
            }
        },

        // Global browser window resize listener
        bindGlobalEvents: function() {
            window.addEventListener('resize', () => {
                const bounds = this.getWorkspaceBounds();
                this.windows.forEach(winData => {
                    if (!winData.winEl || winData.isMinimized) return;
                    const winEl = winData.winEl;

                    if (winData.isMaximized) {
                        winEl.style.left = bounds.left + 'px';
                        winEl.style.top = bounds.top + 'px';
                        winEl.style.width = bounds.width + 'px';
                        winEl.style.height = bounds.height + 'px';
                        return;
                    }

                    const rect = winEl.getBoundingClientRect();
                    let width = rect.width;
                    let height = rect.height;

                    if (width > bounds.width - 20) {
                        width = Math.max(320, bounds.width - 20);
                        winEl.style.width = Math.round(width) + 'px';
                    }
                    if (height > bounds.height - 16) {
                        height = Math.max(220, bounds.height - 16);
                        winEl.style.height = Math.round(height) + 'px';
                    }

                    const minTop = bounds.top;
                    const maxLeft = Math.max(0, bounds.width - width);
                    const maxTop = Math.max(minTop, bounds.bottom - height);

                    let left = Math.max(0, Math.min(rect.left, maxLeft));
                    let top = Math.max(minTop, Math.min(rect.top, maxTop));

                    winEl.style.left = Math.round(left) + 'px';
                    winEl.style.top = Math.round(top) + 'px';
                });
            });
        },

        // Inject shared window & tab manager CSS styles
        injectStyles: function() {
            if (document.getElementById('himsWindowManagerStyles')) return;

            const style = document.createElement('style');
            style.id = 'himsWindowManagerStyles';
            style.textContent = `
                /* Window Tab Bar */
                .hims-window-tab-bar {
                    display: flex;
                    align-items: center;
                    gap: 4px;
                    padding: 3px 8px 0 8px;
                    background: #dbeafe;
                    border-bottom: 2px solid #2563eb;
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                    font-size: 13px;
                    min-height: 28px;
                    box-sizing: border-box;
                    overflow-x: auto;
                    overflow-y: hidden;
                    user-select: none;
                    z-index: 1020;
                    position: relative;
                    flex-shrink: 0;
                }
                .hims-window-tab {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 4px 10px;
                    background: #bfdbfe;
                    border: 1px solid #93c5fd;
                    border-bottom: none;
                    border-radius: 4px 4px 0 0;
                    cursor: pointer;
                    color: #1e3a8a;
                    font-weight: 500;
                    font-size: 12.5px;
                    transition: all 0.15s ease;
                    white-space: nowrap;
                    max-width: 240px;
                }
                .hims-window-tab:hover {
                    background: #e0f2fe;
                    color: #0369a1;
                }
                .hims-window-tab.active {
                    background: #ffffff;
                    color: #1e40af;
                    font-weight: bold;
                    border-color: #2563eb;
                    border-bottom: 2px solid #ffffff;
                    margin-bottom: -2px;
                    box-shadow: 0 -2px 4px rgba(0,0,0,0.06);
                }
                .hims-window-tab.minimized {
                    opacity: 0.65;
                    font-style: italic;
                    background: #cbd5e1;
                }
                .hims-window-tab .tab-title {
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .hims-window-tab .tab-close {
                    margin-left: 4px;
                    padding: 0 4px;
                    border-radius: 50%;
                    font-size: 12px;
                    line-height: 14px;
                    color: #64748b;
                    cursor: pointer;
                }
                .hims-window-tab .tab-close:hover {
                    background: #fee2e2;
                    color: #dc2626;
                }

                /* Window Controls */
                .window-controls {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                }
                .win-btn {
                    width: 22px;
                    height: 18px;
                    border: 1px solid #94a3b8;
                    background: #f1f5f9;
                    border-radius: 3px;
                    font-size: 11px;
                    line-height: 14px;
                    font-weight: bold;
                    color: #334155;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    padding: 0;
                    transition: all 0.15s ease;
                }
                .win-btn:hover {
                    background: #cbd5e1;
                    color: #0f172a;
                }
                .win-btn-close:hover {
                    background: #dc2626;
                    border-color: #b91c1c;
                    color: #ffffff;
                }

                /* Resizers */
                .hims-resizer {
                    position: absolute;
                    z-index: 100;
                }
                .hims-resizer-r { right: 0; top: 0; width: 6px; height: 100%; cursor: e-resize; }
                .hims-resizer-b { bottom: 0; left: 0; width: 100%; height: 6px; cursor: s-resize; }
                .hims-resizer-l { left: 0; top: 0; width: 6px; height: 100%; cursor: w-resize; }
                .hims-resizer-t { top: 0; left: 0; width: 100%; height: 6px; cursor: n-resize; }
                .hims-resizer-br { right: 0; bottom: 0; width: 12px; height: 12px; cursor: se-resize; }
                .hims-resizer-bl { left: 0; bottom: 0; width: 12px; height: 12px; cursor: sw-resize; }
                .hims-resizer-tr { right: 0; top: 0; width: 12px; height: 12px; cursor: ne-resize; }
                .hims-resizer-tl { left: 0; top: 0; width: 12px; height: 12px; cursor: nw-resize; }

                /* Desktop window styling */
                .hims-desktop-window {
                    position: fixed !important;
                    pointer-events: auto !important;
                    box-sizing: border-box !important;
                    margin: 0 !important;
                    transform: none !important;
                    bottom: auto !important;
                    right: auto !important;
                    box-shadow: 0 10px 30px rgba(0,0,0,0.3) !important;
                    border: 1px solid #c0d8f0 !important;
                    border-radius: 8px !important;
                    overflow: hidden !important;
                    background: var(--form-bg, #e6f0fa) !important;
                }

                /* Outdoor Patient Forms, Search & OPD Reports - Clean Header with No Window Controls */
                #registrationWindow .window-controls,
                #registrationWindow .controls,
                #registrationWindow .win-btn,
                #revisitWindow .window-controls,
                #revisitWindow .controls,
                #revisitWindow .win-btn,
                #editRegistrationWindow .window-controls,
                #editRegistrationWindow .controls,
                #editRegistrationWindow .win-btn,
                #deathRegistrationWindow .window-controls,
                #deathRegistrationWindow .controls,
                #deathRegistrationWindow .win-btn,
                #searchWindow .window-controls,
                #searchWindow .controls,
                #searchWindow .win-btn,
                #patientDetailReportWindow .window-controls,
                #patientDetailReportWindow .controls,
                #patientDetailReportWindow .win-btn,
                #unitWiseReportWindow .window-controls,
                #unitWiseReportWindow .controls,
                #unitWiseReportWindow .win-btn,
                #departmentWiseReportWindow .window-controls,
                #departmentWiseReportWindow .controls,
                #departmentWiseReportWindow .win-btn,
                #newOldWiseReportWindow .window-controls,
                #newOldWiseReportWindow .controls,
                #newOldWiseReportWindow .win-btn,
                #maleFemaleWiseReportWindow .window-controls,
                #maleFemaleWiseReportWindow .controls,
                #maleFemaleWiseReportWindow .win-btn,
                #areaWiseReportWindow .window-controls,
                #areaWiseReportWindow .controls,
                #areaWiseReportWindow .win-btn,
                #timeWiseReportWindow .window-controls,
                #timeWiseReportWindow .controls,
                #timeWiseReportWindow .win-btn,
                #mlcReportWindow .window-controls,
                #mlcReportWindow .controls,
                #mlcReportWindow .win-btn,
                #patientDeathReportWindow .window-controls,
                #patientDeathReportWindow .controls,
                #patientDeathReportWindow .win-btn,
                #statisticsWindow .window-controls,
                #statisticsWindow .controls,
                #statisticsWindow .win-btn {
                    display: none !important;
                }
            `;
            document.head.appendChild(style);
        }
    };

    // Auto-init on DOMContentLoaded
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => HimsWindowManager.init());
    } else {
        HimsWindowManager.init();
    }

    window.HimsWindowManager = HimsWindowManager;

})(window);
