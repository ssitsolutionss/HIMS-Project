/**
 * Global Date Formatting Script
 * Ensures all date pickers display DD/MM/YYYY format while maintaining YYYY-MM-DD internally.
 * Uses Flatpickr and handles both static and dynamically added inputs.
 * Injects a global custom CSS style to make the date picker compact and modern.
 */

// ===============================================================
// GLOBAL DEVELOPMENT MODE OVERRIDE (CENTRAL BYPASS)
// ===============================================================
(function() {
    // Check if the backend injected the DEV_MODE cookie
    const isDevMode = document.cookie.split('; ').find(row => row.startsWith('DEV_MODE=true'));
    
    if (isDevMode) {
        console.warn("🔧 HIMS DEVELOPMENT MODE ACTIVE: Bypassing frontend permission checks.");
        
        // Intercept localStorage centrally so ANY module that calls getItem('himsUser') 
        // gets a god-mode user object, overriding any stale cache.
        const originalGetItem = localStorage.getItem;
        
        localStorage.getItem = function(key) {
            const val = originalGetItem.call(this, key);
            
            if (key === 'himsUser' && val) {
                try {
                    let user = JSON.parse(val);
                    // Inject God-Mode permissions dynamically in-memory without breaking the real saved cache permanently
                    user.role = 'admin';
                    user.permissions = [
                        'admin', 'ris', 'lis', 'ot', 'opd', 'ipd', 'emr', 'billing', 'pharmacy', 'reports'
                    ];
                    return JSON.stringify(user);
                } catch(e) {
                    console.error("DEV_MODE: Error parsing himsUser from localStorage", e);
                }
            }
            return val;
        };
    }
})();


(function injectCompactDatePickerStyles() {
    if (document.getElementById('hims-compact-datepicker-style')) return;
    const style = document.createElement('style');
    style.id = 'hims-compact-datepicker-style';
    style.innerHTML = `
        /* Global HIMS Compact Date Picker Styling */
        .flatpickr-calendar {
            width: 240px !important;
            padding: 0 !important;
            font-size: 13px !important;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15) !important;
            border-radius: 8px !important;
            border: 1px solid #e0e0e0 !important;
        }
        .flatpickr-innerContainer {
            padding-bottom: 5px;
        }
        .flatpickr-months {
            height: 40px !important;
            padding: 5px !important;
            background: #f8f9fa !important;
            border-radius: 8px 8px 0 0 !important;
        }
        .flatpickr-month {
            height: 30px !important;
        }
        .flatpickr-current-month {
            font-size: 14px !important;
            padding-top: 5px !important;
        }
        .flatpickr-weekdays {
            height: 24px !important;
            background: #f8f9fa !important;
        }
        span.flatpickr-weekday {
            font-size: 11px !important;
            font-weight: 600 !important;
            color: #666 !important;
        }
        .flatpickr-days {
            width: 240px !important;
        }
        .dayContainer {
            width: 240px !important;
            min-width: 240px !important;
            max-width: 240px !important;
            padding: 5px !important;
            box-sizing: border-box !important;
        }
        .flatpickr-day {
            max-width: 30px !important;
            height: 30px !important;
            line-height: 30px !important;
            margin: 1px !important;
            border-radius: 4px !important;
            font-size: 12px !important;
        }
        .flatpickr-day.selected, .flatpickr-day.startRange, .flatpickr-day.endRange, .flatpickr-day.selected.inRange, .flatpickr-day.startRange.inRange, .flatpickr-day.endRange.inRange, .flatpickr-day.selected:focus, .flatpickr-day.startRange:focus, .flatpickr-day.endRange:focus, .flatpickr-day.selected:hover, .flatpickr-day.startRange:hover, .flatpickr-day.endRange:hover, .flatpickr-day.selected.prevMonthDay, .flatpickr-day.startRange.prevMonthDay, .flatpickr-day.endRange.prevMonthDay, .flatpickr-day.selected.nextMonthDay, .flatpickr-day.startRange.nextMonthDay, .flatpickr-day.endRange.nextMonthDay {
            background: #3498db !important;
            border-color: #3498db !important;
            color: white !important;
        }
        .flatpickr-day.today {
            border-color: #e74c3c !important;
        }
        .flatpickr-day:hover {
            background: #f1f2f6 !important;
        }
        .flatpickr-today-btn {
            display: block;
            width: calc(100% - 20px);
            margin: 0 10px 10px 10px;
            padding: 6px;
            background: #3498db;
            color: white;
            border: none;
            border-radius: 4px;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            text-align: center;
            transition: background 0.2s;
        }
        .flatpickr-today-btn:hover {
            background: #2980b9;
        }
        /* Ensure the input itself has a calendar icon appearance natively or via background */
        input.flatpickr-input[type="text"]:not(.no-calendar-icon) {
            background-image: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="%23555" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>');
            background-repeat: no-repeat;
            background-position: right 8px center;
            padding-right: 28px;
        }

        /* Report & toolbar compact date inputs - snug fit, removes empty space */
        .opd-report-toolbar input.flatpickr-input,
        .pdr-toolbar input.flatpickr-input,
        .opd-report-toolbar input[type="text"],
        .pdr-toolbar input[type="text"],
        div[style*="background: #2563eb"] input.flatpickr-input,
        div[style*="background:#2563eb"] input.flatpickr-input,
        div[style*="background: #2563eb"] input[type="text"],
        div[style*="background:#2563eb"] input[type="text"] {
            width: 95px !important;
            max-width: 95px !important;
            min-width: 95px !important;
            height: 26px !important;
            min-height: 26px !important;
            padding: 0 4px !important;
            text-align: center !important;
            font-size: 11.5px !important;
            background-image: none !important;
            box-sizing: border-box !important;
        }
    `;
    document.head.appendChild(style);
})();

// ===============================================================
// CENTRALIZED GLOBAL DATE UTILITIES (DD-MM-YYYY STANDARD)
// ===============================================================

/**
 * Validates whether a date string is a genuine calendar date.
 * Rejects non-existent dates like 31-02-2026 or 2026-02-30.
 * Supports DD-MM-YYYY, YYYY-MM-DD, DD/MM/YYYY, YYYY/MM/DD.
 */
function validateDate(dateString) {
    if (!dateString) return false;
    const str = String(dateString).trim();

    let day, month, year;
    let match;

    if ((match = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/))) {
        // DD-MM-YYYY or DD/MM/YYYY
        day = parseInt(match[1], 10);
        month = parseInt(match[2], 10);
        year = parseInt(match[3], 10);
    } else if ((match = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/))) {
        // YYYY-MM-DD or YYYY/MM/DD
        year = parseInt(match[1], 10);
        month = parseInt(match[2], 10);
        day = parseInt(match[3], 10);
    } else {
        return false;
    }

    if (month < 1 || month > 12) return false;
    if (day < 1 || day > 31) return false;

    // Days in month check (including leap year)
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
    const daysInMonth = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

    if (day > daysInMonth[month - 1]) return false;
    return true;
}

/**
 * Formats any date input into the strict user-facing DD-MM-YYYY format.
 * Returns '--' or fallback for empty/invalid inputs.
 */
function formatDate(dateInput) {
    if (!dateInput) return '--';

    // If input is an ISO string or contains YYYY-MM-DD
    const str = String(dateInput).trim();
    const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
        const y = isoMatch[1];
        const m = String(isoMatch[2]).padStart(2, '0');
        const d = String(isoMatch[3]).padStart(2, '0');
        if (!validateDate(`${y}-${m}-${d}`)) return 'INVALID DATE';
        return `${d}-${m}-${y}`;
    }

    // If input is 3 parts (e.g. DD-MM-YYYY, DD/MM/YYYY, or MM/DD/YYYY)
    const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmyMatch) {
        let p1 = parseInt(dmyMatch[1], 10);
        let p2 = parseInt(dmyMatch[2], 10);
        const y = dmyMatch[3];

        let d, m;
        // If p1 > 12 and p2 <= 12, definitely DD-MM-YYYY
        // If p1 <= 12 and p2 > 12, it is MM/DD/YYYY (e.g. 10/15/2026)
        if (p1 <= 12 && p2 > 12) {
            m = String(p1).padStart(2, '0');
            d = String(p2).padStart(2, '0');
        } else {
            // Default HIMS standard DD-MM-YYYY
            d = String(p1).padStart(2, '0');
            m = String(p2).padStart(2, '0');
        }

        if (!validateDate(`${d}-${m}-${y}`)) return 'INVALID DATE';
        return `${d}-${m}-${y}`;
    }

    // Try Date object
    const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (!isNaN(dt.getTime())) {
        const d = String(dt.getDate()).padStart(2, '0');
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const y = dt.getFullYear();
        return `${d}-${m}-${y}`;
    }

    return str;
}

/**
 * Parses a supported date string into a Date object or standard YYYY-MM-DD.
 * Interprets ambiguous formats strictly with day first (DD-MM-YYYY).
 */
function parseDate(dateString) {
    if (!dateString) return null;
    const str = String(dateString).trim();

    // Check DD-MM-YYYY or DD/MM/YYYY
    const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmyMatch) {
        const day = parseInt(dmyMatch[1], 10);
        const month = parseInt(dmyMatch[2], 10);
        const year = parseInt(dmyMatch[3], 10);
        if (!validateDate(`${day}-${month}-${year}`)) return null;
        return new Date(year, month - 1, day);
    }

    // Check YYYY-MM-DD
    const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
        const year = parseInt(isoMatch[1], 10);
        const month = parseInt(isoMatch[2], 10);
        const day = parseInt(isoMatch[3], 10);
        if (!validateDate(`${year}-${month}-${day}`)) return null;
        return new Date(year, month - 1, day);
    }

    const dt = new Date(dateString);
    return isNaN(dt.getTime()) ? null : dt;
}

/**
 * Formats a date-time value preserving the time portion and standardizing the date to DD-MM-YYYY.
 */
function formatDateTime(dateTimeInput, timeStr = '') {
    if (!dateTimeInput) return '--';

    let datePart = '';
    let timePart = timeStr;

    const str = String(dateTimeInput).trim();
    if (str.includes('T')) {
        const parts = str.split('T');
        datePart = parts[0];
        timePart = timePart || (parts[1] ? parts[1].split('.')[0] : '');
    } else if (str.includes(' ')) {
        const parts = str.split(' ');
        datePart = parts[0];
        timePart = timePart || parts.slice(1).join(' ');
    } else {
        datePart = str;
    }

    const formattedDate = formatDate(datePart);
    return timePart ? `${formattedDate} ${timePart}`.trim() : formattedDate;
}

/**
 * Returns today's local hospital date (avoiding UTC offset bugs).
 * Defaults to YYYY-MM-DD for APIs/input values. Pass format='DD-MM-YYYY' for display.
 */
function getTodayLocalDate(outputFormat = 'YYYY-MM-DD') {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return outputFormat === 'DD-MM-YYYY' ? `${day}-${month}-${year}` : `${year}-${month}-${day}`;
}

// Centralized GlobalDateUtils namespace
window.GlobalDateUtils = {
    formatDate,
    parseDate,
    formatDateTime,
    getTodayLocalDate,
    validateDate,
    FLATPICKR_CONFIG: {
        dateFormat: "Y-m-d",
        altInput: true,
        altFormat: "d-m-Y",
        allowInput: true
    }
};

// Backwards-compatibility aliases for all modules
window.formatDate = formatDate;
window.parseDate = parseDate;
window.formatDateTime = formatDateTime;
window.getTodayLocalDate = getTodayLocalDate;
window.validateDate = validateDate;

window.formatGlobalDate = function(dateInput) {
    if (!dateInput) return '';
    return formatDate(dateInput);
};
window.formatDisplayDate = function(dateInput) {
    return formatDate(dateInput);
};
window.formatDisplayDateTime = function(dateStr, timeStr = '') {
    return formatDateTime(dateStr, timeStr);
};
window.formatDateStr = function(dateInput) {
    return formatDate(dateInput);
};

document.addEventListener('DOMContentLoaded', function() {
    if (typeof flatpickr === 'undefined') {
        console.warn('Flatpickr is not loaded. Date formatting will fall back to browser default.');
        return;
    }

    const todayStr = getTodayLocalDate('YYYY-MM-DD');

    // Function to apply Flatpickr to a specific input
    function applyGlobalDateFormat(input) {
        // Skip if already flatpickr-ized
        if (input._flatpickr) return;

        // Skip non-date inputs just in case
        if (input.type !== 'date' && !input.classList.contains('flatpickr-input')) return;

        // Determine if it should default to today ("where appropriate")
        let shouldDefaultToToday = false;
        
        // Only set default if it's empty
        if (!input.value) {
            const id = (input.id || '').toLowerCase();
            const name = (input.name || '').toLowerCase();
            
            // Avoid defaulting DOB to today as it forces users to clear it
            const isDob = id.includes('dob') || name.includes('dob') || id.includes('date_of_birth') || id.includes('birth');
            
            if (!isDob) {
                shouldDefaultToToday = true;
            }
        }

        if (shouldDefaultToToday) {
            input.value = todayStr;
        }

        const fpInstance = flatpickr(input, {
            dateFormat: "Y-m-d",      // Backend format
            altInput: true,           // Creates a secondary visible text input
            altFormat: "d-m-Y",       // User display format: DD-MM-YYYY
            allowInput: true,         // Allow manual typing
            onReady: function(selectedDates, dateStr, instance) {
                // Copy styles/attributes from original input to altInput if present
                if (instance.altInput && instance.element) {
                    if (instance.element.style.width) instance.altInput.style.width = instance.element.style.width;
                    if (instance.element.style.maxWidth) instance.altInput.style.maxWidth = instance.element.style.maxWidth;
                    if (instance.element.style.minWidth) instance.altInput.style.minWidth = instance.element.style.minWidth;
                    if (instance.element.style.height) instance.altInput.style.height = instance.element.style.height;
                    if (instance.element.style.textAlign) instance.altInput.style.textAlign = instance.element.style.textAlign;
                    if (instance.element.style.fontSize) instance.altInput.style.fontSize = instance.element.style.fontSize;
                    if (instance.element.style.padding) instance.altInput.style.padding = instance.element.style.padding;

                    // If inside a report toolbar, enforce compact styling directly
                    if (instance.element.closest('.opd-report-toolbar, .pdr-toolbar, div[style*="background: #2563eb"], div[style*="background:#2563eb"]') ||
                        (instance.element.id && (instance.element.id.endsWith('_from_date') || instance.element.id.endsWith('_to_date')))) {
                        instance.altInput.style.width = '95px';
                        instance.altInput.style.maxWidth = '95px';
                        instance.altInput.style.minWidth = '95px';
                        instance.altInput.style.height = '26px';
                        instance.altInput.style.minHeight = '26px';
                        instance.altInput.style.padding = '0 4px';
                        instance.altInput.style.textAlign = 'center';
                        instance.altInput.style.fontSize = '11.5px';
                        instance.altInput.style.backgroundImage = 'none';
                    }
                }

                // Append custom "Today" button
                const todayBtn = document.createElement("button");
                todayBtn.className = "flatpickr-today-btn";
                todayBtn.innerText = "Today";
                todayBtn.type = "button";
                todayBtn.addEventListener("click", function() {
                    instance.setDate(new Date());
                    instance.close();
                    // trigger change event just in case some reports listen to it
                    if (instance.element) {
                        const evt = new Event('change', { bubbles: true });
                        instance.element.dispatchEvent(evt);
                    }
                });
                instance.calendarContainer.appendChild(todayBtn);
            }
        });

        // Also ensure immediately after init that altInput has compact styling
        if (fpInstance && fpInstance.altInput) {
            if (input.style.width) fpInstance.altInput.style.width = input.style.width;
            if (input.style.height) fpInstance.altInput.style.height = input.style.height;
            if (input.style.textAlign) fpInstance.altInput.style.textAlign = input.style.textAlign;
            if (input.closest('.opd-report-toolbar, .pdr-toolbar, div[style*="background: #2563eb"], div[style*="background:#2563eb"]') ||
                (input.id && (input.id.endsWith('_from_date') || input.id.endsWith('_to_date')))) {
                fpInstance.altInput.style.width = '95px';
                fpInstance.altInput.style.maxWidth = '95px';
                fpInstance.altInput.style.minWidth = '95px';
                fpInstance.altInput.style.height = '26px';
                fpInstance.altInput.style.minHeight = '26px';
                fpInstance.altInput.style.padding = '0 4px';
                fpInstance.altInput.style.textAlign = 'center';
                fpInstance.altInput.style.fontSize = '11.5px';
                fpInstance.altInput.style.backgroundImage = 'none';
            }
        }
    }

    // 1. Initialize all existing date inputs on page load
    document.querySelectorAll('input[type="date"]').forEach(applyGlobalDateFormat);

    // 2. Setup MutationObserver to catch dynamically added date inputs (e.g. Bulk Entry)
    const observer = new MutationObserver(function(mutations) {
        mutations.forEach(function(mutation) {
            mutation.addedNodes.forEach(function(node) {
                // If the added node is an element
                if (node.nodeType === 1) {
                    // Check if the node itself is a date input
                    if (node.tagName === 'INPUT' && node.type === 'date') {
                        applyGlobalDateFormat(node);
                    }
                    // Check if the node contains date inputs (e.g. a new table row)
                    if (node.querySelectorAll) {
                        const inputs = node.querySelectorAll('input[type="date"]');
                        inputs.forEach(applyGlobalDateFormat);
                    }
                }
            });
        });
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });
});

// Ensure HIMS Global Page State Manager is active across all modules
(function ensureHimsStateManagerLoaded() {
    if (typeof window.HimsPageStateManager === 'undefined') {
        const script = document.createElement('script');
        script.src = '/Shared/js/hims_state_manager.js';
        script.async = false;
        document.head.appendChild(script);
    }
})();

