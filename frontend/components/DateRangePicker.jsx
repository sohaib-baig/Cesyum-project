'use client';

import { useState, useRef, useEffect } from 'react';

/**
 * DateRangePicker Component
 *
 * A flexible date range selector with:
 * - Preset period dropdown (Cette Semaine, Ce Mois, Ce Trimestre, Cette Année)
 * - Custom date range picker with calendar inputs
 * - Automatic period type detection for analytics API
 * - Persists selection across pages using localStorage
 *
 * @param {Object} props
 * @param {Function} props.onChange - Callback(startDate, endDate, periodType, displayLabel)
 * @param {string} props.defaultPeriod - Default period ('week', 'month', 'quarter', 'year')
 */
export default function DateRangePicker({ onChange, defaultPeriod = 'quarter' }) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState(null);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const dropdownRef = useRef(null);
  const hasInitialized = useRef(false);

  // Preset periods
  const presets = [
    { id: 'week', label: 'Cette Semaine' },
    { id: 'month', label: 'Ce Mois' },
    { id: 'quarter', label: 'Ce Trimestre' },
    { id: 'year', label: 'Cette Année' },
  ];

  // Helper function to format date as YYYY-MM-DD in local timezone
  const formatDateLocal = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Calculate date range for preset periods
  const getPresetDates = (preset) => {
    const today = new Date();
    let startDate, endDate;

    switch (preset) {
      case 'week': {
        // Get Monday of current week
        const day = today.getDay();
        const diff = day === 0 ? -6 : 1 - day; // Sunday = 0, adjust to Monday
        startDate = new Date(today);
        startDate.setDate(today.getDate() + diff);
        startDate.setHours(0, 0, 0, 0);

        // Get Sunday of current week + 1 day for exclusive upper bound
        endDate = new Date(startDate);
        endDate.setDate(startDate.getDate() + 7); // Monday + 7 days = next Monday (exclusive)
        endDate.setHours(0, 0, 0, 0);
        break;
      }
      case 'month': {
        // First day of current month
        startDate = new Date(today.getFullYear(), today.getMonth(), 1);
        // First day of next month (exclusive upper bound)
        endDate = new Date(today.getFullYear(), today.getMonth() + 1, 1);
        endDate.setHours(0, 0, 0, 0);
        break;
      }
      case 'quarter': {
        // Get current quarter (Q1: Jan-Mar, Q2: Apr-Jun, Q3: Jul-Sep, Q4: Oct-Dec)
        const currentQuarter = Math.floor(today.getMonth() / 3);
        startDate = new Date(today.getFullYear(), currentQuarter * 3, 1);
        // First day of next quarter (exclusive upper bound)
        endDate = new Date(today.getFullYear(), (currentQuarter + 1) * 3, 1);
        endDate.setHours(0, 0, 0, 0);
        break;
      }
      case 'year': {
        // January 1st of current year
        startDate = new Date(today.getFullYear(), 0, 1);
        // January 1st of next year (exclusive upper bound)
        endDate = new Date(today.getFullYear() + 1, 0, 1);
        endDate.setHours(0, 0, 0, 0);
        break;
      }
      default:
        startDate = new Date(today.getFullYear(), today.getMonth() - 3, 1);
        endDate = today;
    }

    return {
      startDate: formatDateLocal(startDate),
      endDate: formatDateLocal(endDate),
      periodType: preset === 'week' ? 'day' : preset === 'month' ? 'week' : 'month'
    };
  };

  // Handle preset selection
  const handlePresetSelect = (preset) => {
    const { startDate, endDate, periodType } = getPresetDates(preset.id);
    setSelectedPeriod(preset);
    setCustomStart('');
    setCustomEnd('');
    setIsOpen(false);

    // Save to localStorage for persistence across pages
    if (typeof window !== 'undefined') {
      localStorage.setItem('cesyum_date_range', JSON.stringify({
        periodId: preset.id,
        periodLabel: preset.label,
        startDate,
        endDate,
        periodType,
        isCustom: false
      }));
    }

    if (onChange) {
      onChange(startDate, endDate, periodType, preset.label);
    }
  };

  // Handle custom date range
  const handleCustomRange = () => {
    if (!customStart || !customEnd) return;

    const start = new Date(customStart);
    const end = new Date(customEnd);

    // Calculate period type based on date range
    const daysDiff = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
    let periodType;
    if (daysDiff <= 14) periodType = 'day';
    else if (daysDiff <= 90) periodType = 'week';
    else periodType = 'month';

    const displayLabel = `${formatDate(start)} - ${formatDate(end)}`;
    setSelectedPeriod({ label: 'Période personnalisée' });
    setIsOpen(false);

    // Save to localStorage for persistence across pages
    if (typeof window !== 'undefined') {
      localStorage.setItem('cesyum_date_range', JSON.stringify({
        periodId: 'custom',
        periodLabel: displayLabel,
        startDate: customStart,
        endDate: customEnd,
        periodType,
        isCustom: true,
        customStart,
        customEnd
      }));
    }

    if (onChange) {
      onChange(customStart, customEnd, periodType, displayLabel);
    }
  };

  // Format date for display
  const formatDate = (date) => {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(date);
  };

  // Get current display label
  const getDisplayLabel = () => {
    if (selectedPeriod) {
      if (selectedPeriod.label === 'Période personnalisée' && customStart && customEnd) {
        return `${formatDate(new Date(customStart))} - ${formatDate(new Date(customEnd))}`;
      }
      return selectedPeriod.label;
    }
    return 'Sélectionner une période';
  };

  // Initialize with saved period from localStorage or default period on mount
  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    // Try to restore from localStorage first
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cesyum_date_range');
      if (saved) {
        try {
          const savedRange = JSON.parse(saved);

          // For custom ranges, restore the custom dates
          if (savedRange.isCustom && savedRange.customStart && savedRange.customEnd) {
            setCustomStart(savedRange.customStart);
            setCustomEnd(savedRange.customEnd);
            setSelectedPeriod({ label: 'Période personnalisée' });

            if (onChange) {
              onChange(savedRange.startDate, savedRange.endDate, savedRange.periodType, savedRange.periodLabel);
            }
            return;
          }

          // For preset periods, find the matching preset
          const savedPreset = presets.find(p => p.id === savedRange.periodId);
          if (savedPreset) {
            // Recalculate dates to ensure they're current
            const { startDate, endDate, periodType } = getPresetDates(savedPreset.id);
            setSelectedPeriod(savedPreset);

            if (onChange) {
              onChange(startDate, endDate, periodType, savedPreset.label);
            }
            return;
          }
        } catch (e) {
          console.error('Failed to restore saved date range:', e);
        }
      }
    }

    // Fallback to default period if no saved value or restore failed
    const defaultPreset = presets.find(p => p.id === defaultPeriod);
    if (defaultPreset && onChange) {
      const { startDate, endDate, periodType } = getPresetDates(defaultPreset.id);
      setSelectedPeriod(defaultPreset);
      // Trigger onChange callback to load initial data
      onChange(startDate, endDate, periodType, defaultPreset.label);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700"
      >
        <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        <span>{getDisplayLabel()}</span>
        <svg
          className={`w-4 h-4 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 bg-white rounded-lg shadow-lg border border-gray-200 z-50">
          {/* Preset Options */}
          <div className="p-3 border-b border-gray-200">
            <div className="text-xs font-semibold text-gray-500 uppercase mb-2">Périodes prédéfinies</div>
            <div className="space-y-1">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => handlePresetSelect(preset)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                    selectedPeriod?.id === preset.id
                      ? 'bg-primary text-white'
                      : 'hover:bg-gray-100 text-gray-700'
                  }`}
                >
                  <span className="font-medium">{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Date Range */}
          <div className="p-3">
            <div className="text-xs font-semibold text-gray-500 uppercase mb-2">Période personnalisée</div>
            <div className="space-y-2">
              <div>
                <label className="block text-xs text-gray-600 mb-1">Date de début</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">Date de fin</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  min={customStart}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                />
              </div>
              <button
                onClick={handleCustomRange}
                disabled={!customStart || !customEnd}
                className={`w-full px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  customStart && customEnd
                    ? 'bg-primary text-white hover:bg-primary-dark'
                    : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                }`}
              >
                Appliquer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
