import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth } from './AuthContext';

const LocationContext = createContext(null);

function normalizeFilter(val, canSwitch, assignedId) {
  const s = String(val ?? '').trim().toUpperCase();
  if (canSwitch) {
    if (s === 'ALL' || s === '0' || s === 'ALL LOCATIONS') return 'ALL';
    if (s === '2' || s === 'LOCATION 2' || s === 'DUMMY' || s === 'SIMULATION' || s === 'L2') return '2';
    if (s === '1' || s === 'LOCATION 1' || s === 'REAL' || s === 'L1') return '1';
    return 'ALL';
  }
  return Number(assignedId) === 2 ? '2' : '1';
}

export function LocationProvider({ children }) {
  const { user, setUser } = useAuth();
  const canSwitch = Boolean(user?.canSwitchLocation || user?.canViewAllLocations || user?.isAdmin);
  const assignedId = Number(user?.assigned_location_id ?? user?.location_id ?? 1) === 2 ? 2 : 1;

  const [locationFilter, setLocationFilterState] = useState(() =>
    normalizeFilter(user?.location_filter ?? user?.user_loc, canSwitch, assignedId)
  );

  useEffect(() => {
    setLocationFilterState(
      normalizeFilter(user?.location_filter ?? user?.user_loc, canSwitch, assignedId)
    );
  }, [user, canSwitch, assignedId]);

  const setLocationFilter = useCallback(
    (nextVal) => {
      const normalized = normalizeFilter(nextVal, canSwitch, assignedId);
      setLocationFilterState(normalized);
      if (user) {
        const updated = {
          ...user,
          location_filter: normalized,
          is_all_locations: normalized === 'ALL',
          location_id: normalized === '2' ? 2 : 1,
          user_loc: normalized === 'ALL' ? 'ALL' : normalized === '2' ? 'Location 2' : 'Location 1'
        };
        localStorage.setItem('himsUser', JSON.stringify(updated));
        setUser(updated);
      }
    },
    [canSwitch, assignedId, user, setUser]
  );

  const label =
    locationFilter === 'ALL'
      ? 'ALL LOCATIONS (L1 + L2)'
      : locationFilter === '2'
        ? 'L2 – DUMMY / SIMULATION'
        : 'L1 – REAL HOSPITAL';

  return (
    <LocationContext.Provider
      value={{ locationFilter, setLocationFilter, canSwitch, assignedId, label }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocationScope() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocationScope must be used inside LocationProvider');
  return ctx;
}
