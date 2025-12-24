// lib/settings.js
// Utility functions for managing user settings

/**
 * Get user settings from localStorage
 * @returns {Object} User settings object
 */
export function getSettings() {
  if (typeof window === 'undefined') return getDefaultSettings();

  try {
    const savedSettings = localStorage.getItem('cesyum_settings');
    if (savedSettings) {
      return JSON.parse(savedSettings);
    }
  } catch (error) {
    console.error('[Settings] Error loading settings:', error);
  }

  return getDefaultSettings();
}

/**
 * Get default settings
 * @returns {Object} Default settings object
 */
export function getDefaultSettings() {
  return {
    timezone: 'Europe/Paris',
    dateFormat: 'DD/MM/YYYY',
    timeFormat: '24h',
    language: 'fr',
    minTimestampDuration: 60, // Minimum timestamp duration in seconds (default: 60s = 1 minute)
  };
}

/**
 * Save user settings to localStorage
 * @param {Object} settings - Settings object to save
 */
export function saveSettings(settings) {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem('cesyum_settings', JSON.stringify(settings));
  } catch (error) {
    console.error('[Settings] Error saving settings:', error);
  }
}

/**
 * Get the user's preferred timezone
 * @returns {string} Timezone string (e.g., 'Europe/Paris')
 */
export function getUserTimezone() {
  const settings = getSettings();
  return settings.timezone || 'Europe/Paris';
}

/**
 * Format date according to user settings
 * @param {Date|string} date - Date to format
 * @returns {string} Formatted date string
 */
export function formatDate(date) {
  const settings = getSettings();
  const dateObj = date instanceof Date ? date : new Date(date);

  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();

  switch (settings.dateFormat) {
    case 'MM/DD/YYYY':
      return `${month}/${day}/${year}`;
    case 'YYYY-MM-DD':
      return `${year}-${month}-${day}`;
    case 'DD/MM/YYYY':
    default:
      return `${day}/${month}/${year}`;
  }
}

/**
 * Format time according to user settings
 * @param {Date|string} time - Time to format
 * @returns {string} Formatted time string
 */
export function formatTime(time) {
  const settings = getSettings();
  const timeObj = time instanceof Date ? time : new Date(time);

  const hours = timeObj.getHours();
  const minutes = String(timeObj.getMinutes()).padStart(2, '0');

  if (settings.timeFormat === '12h') {
    const period = hours >= 12 ? 'PM' : 'AM';
    const hours12 = hours % 12 || 12;
    return `${hours12}:${minutes} ${period}`;
  }

  // 24h format (default)
  return `${String(hours).padStart(2, '0')}:${minutes}`;
}

/**
 * Get the minimum timestamp duration threshold (in seconds)
 * @returns {number} Minimum duration in seconds
 */
export function getMinTimestampDuration() {
  const settings = getSettings();
  return settings.minTimestampDuration || 60; // Default: 60 seconds
}
