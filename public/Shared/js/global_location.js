// Global L1/L2 Location Filter temporarily disabled.
// Preserves window.HIMSLocation API as a safe no-op without injecting UI dropdowns or headers.
(function (window) {
    'use strict';
    window.HIMSLocation = {
        init: function () {},
        getLocationFilter: function () { return 'ALL'; },
        getLocationId: function () { return null; },
        isAllLocations: function () { return true; },
        canSwitchLocation: function () { return false; },
        switchLocation: function () { return Promise.resolve({ success: false, disabled: true }); }
    };
})(window);
