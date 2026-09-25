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
    `;
    document.head.appendChild(style);
})();

document.addEventListener('DOMContentLoaded', function() {
    if (typeof flatpickr === 'undefined') {
        console.warn('Flatpickr is not loaded. Date formatting will fall back to browser default.');
        return;
    }

    const todayStr = new Date().toISOString().split('T')[0];

    // Function to apply Flatpickr to a specific input
    function applyGlobalDateFormat(input) {
        // Skip if already flatpickr-ized
        if (input._flatpickr) return;

        // Skip non-date inputs just in case
        if (input.type !== 'date' && !input.classList.contains('flatpickr-input')) return;

        // Determine if it should default to today ("where appropriate")
        // We set default unless it's explicitly marked not to, or if it's a DOB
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

        flatpickr(input, {
            dateFormat: "Y-m-d",      // Backend format
            altInput: true,           // Creates a secondary visible text input
            altFormat: "d/m/Y",       // User display format: DD/MM/YYYY
            allowInput: true,         // Allow manual typing
            onReady: function(selectedDates, dateStr, instance) {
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
