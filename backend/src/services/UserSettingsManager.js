// UserSettingsManager.js
// Manages user-specific settings with database persistence and in-memory caching

const { pool } = require('../../db');
const fs = require('fs');
const path = require('path');

class UserSettingsManager {
  constructor() {
    // In-memory cache for user settings
    this.userSettingsCache = new Map();

    // Default settings structure
    this.defaultSettings = {
      tracking: {
        enabled: true, // NEW: User-controlled tracking state
        idleThresholdSeconds: 60,
        gracePeriodSeconds: 5,
        blockAggregationMinutes: 15
      },
      domains: {
        excluded: [],
        intensive: [],
        administrative: []
      },
      validation: {
        confidenceThreshold: 0.50,
        clientPriorityThresholdMinutes: 7.5
      },
      display: {
        timezone: 'Europe/Paris',
        dateFormat: 'DD/MM/YYYY',
        timeFormat: '24h',
        language: 'fr',
        minTimestampDuration: 60
      }
    };

    // Load default config files
    this.loadDefaultConfigs();
  }

  /**
   * Load default configuration values from config files
   */
  loadDefaultConfigs() {
    try {
      // Load idle detection config
      const idleConfig = this.loadConfigFile('idle_detection.json');
      if (idleConfig) {
        this.defaultSettings.tracking.idleThresholdSeconds = idleConfig.timestampPauseThresholdSeconds || 60;
      }

      // Load timestamp collection config
      const timestampConfig = this.loadConfigFile('timestamp_collection.json');
      if (timestampConfig) {
        this.defaultSettings.tracking.gracePeriodSeconds = Math.floor((timestampConfig.gracePeriodMs || 5000) / 1000);
      }

      // Load display aggregation config
      const displayConfig = this.loadConfigFile('display.json');
      if (displayConfig) {
        this.defaultSettings.tracking.blockAggregationMinutes = displayConfig.minimalAssignmentMinutes || 15;
        this.defaultSettings.validation.clientPriorityThresholdMinutes = displayConfig.clientPriorityThresholdMinutes || 7.5;
      }

      // Load sync validation config
      const syncValidationConfig = this.loadConfigFile('sync_validation.json');
      if (syncValidationConfig) {
        this.defaultSettings.validation.confidenceThreshold = syncValidationConfig.minimumConfidenceThreshold || 0.50;
      }

      console.log('[UserSettingsManager] Loaded default configs from files');
    } catch (error) {
      console.error('[UserSettingsManager] Error loading default configs:', error);
    }
  }

  /**
   * Load a config file from the config directory
   * @param {string} filename - Config file name
   * @returns {Object|null} Parsed config or null if error
   */
  loadConfigFile(filename) {
    try {
      const configPath = path.join(__dirname, '../../config', filename);
      if (fs.existsSync(configPath)) {
        const content = fs.readFileSync(configPath, 'utf8');
        return JSON.parse(content);
      }
    } catch (error) {
      console.error(`[UserSettingsManager] Error loading ${filename}:`, error);
    }
    return null;
  }

  /**
   * Get user settings from config files (NO database storage)
   * @param {number} userId - User ID (for future extensibility, currently unused)
   * @returns {Promise<Object>} User settings object loaded from config files
   */
  async getUserSettings(userId) {
    // All settings come from config files, no database queries
    // Domain lists will be managed separately via domain management API
    return this.defaultSettings;
  }

  /**
   * Merge user settings with defaults
   * @param {Object} userSettings - User-specific settings
   * @returns {Object} Merged settings
   */
  mergeWithDefaults(userSettings) {
    return {
      tracking: {
        ...this.defaultSettings.tracking,
        ...(userSettings.tracking || {})
      },
      domains: {
        ...this.defaultSettings.domains,
        ...(userSettings.domains || {})
      },
      validation: {
        ...this.defaultSettings.validation,
        ...(userSettings.validation || {})
      },
      display: {
        ...this.defaultSettings.display,
        ...(userSettings.display || {})
      }
    };
  }

  /**
   * Update user settings in database and cache
   * @param {number} userId - User ID
   * @param {Object} settingsUpdate - Settings to update (partial or full)
   * @returns {Promise<Object>} Updated settings
   */
  async updateUserSettings(userId, settingsUpdate) {
    if (!userId) {
      throw new Error('User ID is required');
    }

    try {
      // Get current settings
      const currentSettings = await this.getUserSettings(userId);

      // Merge with updates (deep merge)
      const updatedSettings = {
        tracking: {
          ...currentSettings.tracking,
          ...(settingsUpdate.tracking || {})
        },
        domains: {
          ...currentSettings.domains,
          ...(settingsUpdate.domains || {})
        },
        validation: {
          ...currentSettings.validation,
          ...(settingsUpdate.validation || {})
        },
        display: {
          ...currentSettings.display,
          ...(settingsUpdate.display || {})
        }
      };

      // Update database
      await pool.query(
        'UPDATE users SET settings = $1, updated_at = NOW() WHERE user_id = $2',
        [JSON.stringify(updatedSettings), userId]
      );

      // Update cache
      this.userSettingsCache.set(userId, updatedSettings);

      console.log(`[UserSettingsManager] Updated settings for user ${userId}`);

      return updatedSettings;
    } catch (error) {
      console.error('[UserSettingsManager] Error updating user settings:', error);
      throw error;
    }
  }

  /**
   * Add a domain to a user's domain list
   * @param {number} userId - User ID
   * @param {string} listType - 'excluded', 'intensive', or 'administrative'
   * @param {string|string[]} domains - Domain(s) to add
   * @returns {Promise<string[]>} Updated domain list
   */
  async addDomains(userId, listType, domains) {
    const domainsArray = Array.isArray(domains) ? domains : [domains];
    const settings = await this.getUserSettings(userId);

    if (!settings.domains[listType]) {
      throw new Error(`Invalid domain list type: ${listType}`);
    }

    // Add domains (avoid duplicates)
    const currentDomains = settings.domains[listType] || [];
    const updatedDomains = [...new Set([...currentDomains, ...domainsArray])];

    await this.updateUserSettings(userId, {
      domains: {
        ...settings.domains,
        [listType]: updatedDomains
      }
    });

    return updatedDomains;
  }

  /**
   * Remove a domain from a user's domain list
   * @param {number} userId - User ID
   * @param {string} listType - 'excluded', 'intensive', or 'administrative'
   * @param {string|string[]} domains - Domain(s) to remove
   * @returns {Promise<string[]>} Updated domain list
   */
  async removeDomains(userId, listType, domains) {
    const domainsArray = Array.isArray(domains) ? domains : [domains];
    const settings = await this.getUserSettings(userId);

    if (!settings.domains[listType]) {
      throw new Error(`Invalid domain list type: ${listType}`);
    }

    // Remove domains
    const currentDomains = settings.domains[listType] || [];
    const updatedDomains = currentDomains.filter(d => !domainsArray.includes(d));

    await this.updateUserSettings(userId, {
      domains: {
        ...settings.domains,
        [listType]: updatedDomains
      }
    });

    return updatedDomains;
  }

  /**
   * Clear settings cache for a user (force reload from DB on next access)
   * @param {number} userId - User ID (optional, clears all if not provided)
   */
  clearCache(userId = null) {
    if (userId) {
      this.userSettingsCache.delete(userId);
      console.log(`[UserSettingsManager] Cleared cache for user ${userId}`);
    } else {
      this.userSettingsCache.clear();
      console.log('[UserSettingsManager] Cleared all settings cache');
    }
  }

  /**
   * Get idle threshold for a user (in seconds)
   * @param {number} userId - User ID
   * @returns {Promise<number>} Idle threshold in seconds
   */
  async getIdleThreshold(userId) {
    const settings = await this.getUserSettings(userId);
    return settings.tracking.idleThresholdSeconds;
  }

  /**
   * Get grace period for a user (in milliseconds)
   * @param {number} userId - User ID
   * @returns {Promise<number>} Grace period in milliseconds
   */
  async getGracePeriod(userId) {
    const settings = await this.getUserSettings(userId);
    return settings.tracking.gracePeriodSeconds * 1000; // Convert to ms
  }

  /**
   * Get confidence threshold for a user
   * @param {number} userId - User ID
   * @returns {Promise<number>} Confidence threshold (0.0 - 1.0)
   */
  async getConfidenceThreshold(userId) {
    const settings = await this.getUserSettings(userId);
    return settings.validation.confidenceThreshold;
  }

  /**
   * Get domain lists for a user (merged with defaults)
   * @param {number} userId - User ID
   * @param {Array} defaultExcluded - Default excluded domains from app config
   * @param {Array} defaultIntensive - Default intensive domains from app config
   * @returns {Promise<Object>} Domain lists object
   */
  async getDomainLists(userId, defaultExcluded = [], defaultIntensive = []) {
    const settings = await this.getUserSettings(userId);

    return {
      excluded: [...new Set([...defaultExcluded, ...(settings.domains.excluded || [])])],
      intensive: [...new Set([...defaultIntensive, ...(settings.domains.intensive || [])])],
      administrative: settings.domains.administrative || []
    };
  }

  /**
   * Get tracking enabled state from config file
   * @param {number} userId - User ID (unused, tracking is global)
   * @returns {Promise<boolean>} Whether tracking is enabled
   */
  async getTrackingEnabled(userId) {
    try {
      const trackingConfig = this.loadConfigFile('tracking_preferences.json');
      if (trackingConfig && trackingConfig.tracking) {
        console.log(`[UserSettingsManager] Tracking enabled state from file: ${trackingConfig.tracking.enabled}`);
        return trackingConfig.tracking.enabled !== false;
      }
      console.log('[UserSettingsManager] No tracking config found, defaulting to enabled');
      return true; // Default to enabled
    } catch (error) {
      console.error('[UserSettingsManager] Error reading tracking config:', error);
      return true; // Default to enabled on error
    }
  }

  /**
   * Set tracking enabled state in config file
   * @param {number} userId - User ID (unused, tracking is global)
   * @param {boolean} enabled - Whether tracking should be enabled
   * @returns {Promise<boolean>} Updated tracking state
   */
  async setTrackingEnabled(userId, enabled) {
    console.log(`[UserSettingsManager] Setting tracking enabled to ${enabled}`);

    try {
      const configPath = path.join(__dirname, '../../config/tracking_preferences.json');

      // Read current config
      let currentConfig = { tracking: { enabled: true } };
      if (fs.existsSync(configPath)) {
        const configData = fs.readFileSync(configPath, 'utf8');
        currentConfig = JSON.parse(configData);
      }

      // Update tracking enabled
      currentConfig.tracking.enabled = enabled;

      // Write back to file
      fs.writeFileSync(configPath, JSON.stringify(currentConfig, null, 2), 'utf8');

      console.log(`[UserSettingsManager] Tracking state updated successfully in config file: ${enabled}`);
      return enabled;
    } catch (error) {
      console.error('[UserSettingsManager] Error writing tracking config:', error);
      throw error;
    }
  }
}

module.exports = { UserSettingsManager };
