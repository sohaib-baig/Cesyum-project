import { useState, useEffect } from 'react';

/**
 * Custom hook to manage shared date range selection across analytics pages
 * Persists selection in localStorage so it's maintained across page navigation
 */
export function useDateRange() {
  const [dateRange, setDateRangeState] = useState(() => {
    // Initialize from localStorage if available
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cesyum_date_range');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch (e) {
          console.error('Failed to parse saved date range:', e);
        }
      }
    }

    // Default to current week
    return {
      periodId: 'week',
      periodLabel: 'Cette Semaine',
      startDate: null,
      endDate: null,
      periodType: 'day'
    };
  });

  // Save to localStorage whenever it changes
  const setDateRange = (newRange) => {
    setDateRangeState(newRange);
    if (typeof window !== 'undefined') {
      localStorage.setItem('cesyum_date_range', JSON.stringify(newRange));
    }
  };

  return [dateRange, setDateRange];
}
