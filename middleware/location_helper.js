/**
 * Centralized Location Helper for HIMS Location 1 (REAL) & Location 2 (DUMMY) Architecture
 * Reuses existing users.user_loc ('Location 1' / 'Location 2') without creating any parallel location system.
 */

const LOCATION_REAL = 1;
const LOCATION_DUMMY = 2;

function normalizeLocationInput(rawLoc) {
    if (rawLoc === null || rawLoc === undefined) return null;
    if (typeof rawLoc === 'number') {
        if (rawLoc === 1) return { locationId: 1, userLoc: 'Location 1', locationEnv: 'REAL' };
        if (rawLoc === 2) return { locationId: 2, userLoc: 'Location 2', locationEnv: 'DUMMY' };
        return null;
    }
    const norm = String(rawLoc).trim().toLowerCase();
    if (!norm) return null;
    if (norm === 'location 1' || norm === '1' || norm === 'loc 1' || norm === 'loc1' || norm === 'real' || norm === 'l1') {
        return { locationId: 1, userLoc: 'Location 1', locationEnv: 'REAL' };
    }
    if (norm === 'location 2' || norm === '2' || norm === 'loc 2' || norm === 'loc2' || norm === 'dummy' || norm === 'simulation' || norm === 'l2') {
        return { locationId: 2, userLoc: 'Location 2', locationEnv: 'DUMMY' };
    }
    return null;
}

function normalizeLocationFilter(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'number') {
        if (raw === 0) return { scope: 'ALL', locationId: null, userLoc: 'ALL', locationEnv: 'ALL', dbActiveValue: 0 };
        if (raw === 1) return { scope: '1', locationId: 1, userLoc: 'Location 1', locationEnv: 'REAL', dbActiveValue: 1 };
        if (raw === 2) return { scope: '2', locationId: 2, userLoc: 'Location 2', locationEnv: 'DUMMY', dbActiveValue: 2 };
        return null;
    }
    const norm = String(raw).trim().toLowerCase();
    if (!norm) return null;
    if (norm === 'all' || norm === '0' || norm === 'all locations' || norm === 'all_locations' || norm === 'combined') {
        return { scope: 'ALL', locationId: null, userLoc: 'ALL', locationEnv: 'ALL', dbActiveValue: 0 };
    }
    const concrete = normalizeLocationInput(norm);
    if (concrete) {
        return {
            scope: String(concrete.locationId),
            locationId: concrete.locationId,
            userLoc: concrete.userLoc,
            locationEnv: concrete.locationEnv,
            dbActiveValue: concrete.locationId
        };
    }
    return null;
}

/**
 * Authoritatively resolves a DB user's active operating location.
 * - 'Location 1' (or location_id = 1) => Location 1 (REAL)
 * - 'Location 2' (or location_id = 2) => Location 2 (DUMMY)
 * - Legacy pre-location accounts with NULL or descriptive room labels operate safely in Location 1 (REAL)
 *   without overwriting their DB user_loc label unless updated in Admin.
 */
function resolveUserLocation(dbUser = {}) {
    const byId = normalizeLocationInput(dbUser.location_id);
    if (byId) return { ...byId, isExplicitLocation: true };

    const byStr = normalizeLocationInput(dbUser.user_loc);
    if (byStr) return { ...byStr, isExplicitLocation: true };

    return {
        locationId: LOCATION_REAL,
        userLoc: 'Location 1',
        locationEnv: 'REAL',
        isExplicitLocation: false
    };
}

function getLocationLabel(locationId) {
    if (Number(locationId) === LOCATION_DUMMY) return 'Location 2 (DUMMY)';
    if (Number(locationId) === LOCATION_REAL) return 'Location 1 (REAL)';
    return 'Legacy / Unassigned';
}

function getReqLocationId(req) {
    if (req && req.user && (req.user.locationId === 1 || req.user.locationId === 2)) {
        return req.user.locationId;
    }
    return LOCATION_REAL;
}

function isAllLocationMode(req) {
    return Boolean(req && req.user && req.user.canViewAllLocations && String(req.user.locationFilter || '').toUpperCase() === 'ALL');
}

function resolveWriteLocationId(req, parentLocationId = null) {
    if (!req || !req.user || !req.user.canViewAllLocations) {
        return getReqLocationId(req);
    }
    const filter = String(req.user.locationFilter || '').toUpperCase();
    if (filter === '1') return LOCATION_REAL;
    if (filter === '2') return LOCATION_DUMMY;
    if (Number(parentLocationId) === LOCATION_DUMMY) return LOCATION_DUMMY;
    if (Number(parentLocationId) === LOCATION_REAL) return LOCATION_REAL;
    return Number(req.user.assignedLocationId) === LOCATION_DUMMY ? LOCATION_DUMMY : LOCATION_REAL;
}

function getLocCondition(req, alias = '') {
    if (isAllLocationMode(req)) {
        return { sql: '1=1', params: [] };
    }
    const col = alias ? `${alias}.location_id` : 'location_id';
    return {
        sql: `${col} = ?`,
        params: [getReqLocationId(req)]
    };
}

/**
 * Returns SQL filter clause and parameter array for operational queries.
 * When authorized admin is in ALL LOCATIONS mode, returns empty clause to show L1 + L2 together.
 */
function sqlLocWhere(req, alias = '') {
    if (isAllLocationMode(req)) {
        return {
            clause: '',
            params: []
        };
    }
    const col = alias ? `${alias}.location_id` : 'location_id';
    return {
        clause: ` AND ${col} = ?`,
        params: [getReqLocationId(req)]
    };
}

/**
 * Builds SQL location filter for Reports & Dashboards.
 * Ordinary single-location users never see cross-location records.
 * Authorized multi-location admins respect explicit requestedScope OR default to session locationFilter ('ALL' / '1' / '2').
 */
function buildReportLocationFilter(req, alias = '', requestedScope = null) {
    const col = alias ? `${alias}.location_id` : 'location_id';
    const userLocId = getReqLocationId(req);
    const scope = String(requestedScope || '').trim().toUpperCase();

    const canCombine = Boolean(req && req.user && req.user.canViewAllLocations);
    if (!canCombine) {
        return {
            clause: ` AND ${col} = ?`,
            params: [userLocId],
            effectiveScope: userLocId === LOCATION_DUMMY ? 'LOCATION_2' : 'LOCATION_1',
            locationId: userLocId
        };
    }

    if (scope === 'ALL') {
        return {
            clause: '',
            params: [],
            effectiveScope: 'ALL',
            locationId: null
        };
    }
    if (scope === 'SIMULATION' || scope === 'DUMMY' || scope === '2' || scope === 'LOCATION_2') {
        return {
            clause: ` AND ${col} = ?`,
            params: [LOCATION_DUMMY],
            effectiveScope: 'LOCATION_2',
            locationId: LOCATION_DUMMY
        };
    }
    if (scope === 'REAL' || scope === '1' || scope === 'LOCATION_1') {
        return {
            clause: ` AND ${col} = ?`,
            params: [LOCATION_REAL],
            effectiveScope: 'LOCATION_1',
            locationId: LOCATION_REAL
        };
    }

    if (isAllLocationMode(req)) {
        return {
            clause: '',
            params: [],
            effectiveScope: 'ALL',
            locationId: null
        };
    }

    return {
        clause: ` AND ${col} = ?`,
        params: [userLocId],
        effectiveScope: userLocId === LOCATION_DUMMY ? 'LOCATION_2' : 'LOCATION_1',
        locationId: userLocId
    };
}

/**
 * Reads an optional requested location filter header/query/cookie (validated ONLY for authorized multi-location switchers).
 */
function extractRequestedLocationFilter(req, opts = {}) {
    if (!req) return null;
    const { includeCookie = true } = opts;
    if (req.headers) {
        const hdr = req.headers['x-hims-location'];
        const parsedHdr = normalizeLocationFilter(hdr);
        if (parsedHdr) return parsedHdr;
    }
    if (req.query && (req.query.hims_location || req.query.location_scope)) {
        const parsedQuery = normalizeLocationFilter(req.query.hims_location || req.query.location_scope);
        if (parsedQuery) return parsedQuery;
    }
    if (includeCookie && req.headers && req.headers.cookie) {
        const cookies = String(req.headers.cookie).split(';');
        for (const c of cookies) {
            const idx = c.indexOf('=');
            if (idx > 0) {
                const k = c.slice(0, idx).trim();
                const v = c.slice(idx + 1).trim();
                if (k === 'hims_active_loc' && v) {
                    const parsedCookie = normalizeLocationFilter(decodeURIComponent(v));
                    if (parsedCookie) return parsedCookie;
                }
            }
        }
    }
    return null;
}

function extractRequestedLocation(req, opts = {}) {
    const parsed = extractRequestedLocationFilter(req, opts);
    if (parsed && (parsed.locationId === 1 || parsed.locationId === 2)) {
        return { locationId: parsed.locationId, userLoc: parsed.userLoc, locationEnv: parsed.locationEnv };
    }
    return null;
}

/**
 * Validates that a target entity belongs to the caller's authorized Location scope.
 * Authorized multi-location admins in ALL LOCATIONS mode may access L1 or L2 records while preserving their original location_id.
 */
function isSameLocationRecord(req, recordLocationId) {
    if (isAllLocationMode(req)) {
        return true;
    }
    const callerLoc = (req && req.user && !req.user.canViewAllLocations && req.user.assignedLocationId)
        ? req.user.assignedLocationId
        : getReqLocationId(req);
    if (recordLocationId === null || recordLocationId === undefined || recordLocationId === '') {
        return false;
    }
    return Number(recordLocationId) === Number(callerLoc);
}

module.exports = {
    LOCATION_REAL,
    LOCATION_DUMMY,
    normalizeLocationInput,
    normalizeLocationFilter,
    resolveUserLocation,
    extractRequestedLocation,
    extractRequestedLocationFilter,
    getLocationLabel,
    getReqLocationId,
    isAllLocationMode,
    resolveWriteLocationId,
    getLocCondition,
    sqlLocWhere,
    buildReportLocationFilter,
    isSameLocationRecord
};
