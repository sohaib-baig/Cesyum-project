// DesktopBridge - HTTP Client for calling Desktop API from Web Backend
// Provides clean abstraction layer for web backend to request data from desktop app
// Handles connection failures gracefully (desktop app might not be running)

const http = require('http');
const https = require('https');

class DesktopBridge {
  constructor(desktopUrl = null) {
    // Use environment variable or default to localhost
    this.baseUrl = desktopUrl || process.env.DESKTOP_API_URL || 'http://localhost:8083';
    this.timeout = parseInt(process.env.DESKTOP_API_TIMEOUT) || 10000; // 10 seconds

    console.log(`[DesktopBridge] Initialized with URL: ${this.baseUrl}`);
  }

  /**
   * Make HTTP request to Desktop API
   * @private
   */
  async _request(method, path, body = null, queryParams = {}) {
    return new Promise((resolve, reject) => {
      const url = new URL(path, this.baseUrl);

      // Add query parameters
      Object.keys(queryParams).forEach(key => {
        if (queryParams[key] !== null && queryParams[key] !== undefined) {
          url.searchParams.append(key, queryParams[key]);
        }
      });

      const protocol = url.protocol === 'https:' ? https : http;

      const options = {
        method,
        timeout: this.timeout,
        headers: {
          'Content-Type': 'application/json'
        }
      };

      const req = protocol.request(url, options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);

            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(parsed);
            } else {
              reject(new Error(parsed.error || `Desktop API error: ${res.statusCode}`));
            }
          } catch (error) {
            reject(new Error(`Failed to parse Desktop API response: ${error.message}`));
          }
        });
      });

      req.on('error', (error) => {
        if (error.code === 'ECONNREFUSED') {
          reject(new Error('Desktop app not running or not reachable'));
        } else if (error.code === 'ETIMEDOUT') {
          reject(new Error('Desktop API request timeout'));
        } else {
          reject(new Error(`Desktop API request failed: ${error.message}`));
        }
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Desktop API request timeout'));
      });

      if (body) {
        req.write(JSON.stringify(body));
      }

      req.end();
    });
  }

  /**
   * GET /api/desktop/status
   * Check if desktop app is running and get status
   */
  async getStatus() {
    try {
      return await this._request('GET', '/api/desktop/status');
    } catch (error) {
      return {
        success: false,
        status: {
          running: false,
          tracking: false,
          error: error.message
        }
      };
    }
  }

  /**
   * GET /api/desktop/timestamps?startDate=X&endDate=Y&minDuration=Z
   * Get timestamps from desktop log files for date range
   */
  async getTimestamps(startDate, endDate, minDuration = 0) {
    return await this._request('GET', '/api/desktop/timestamps', null, {
      startDate,
      endDate,
      minDuration
    });
  }

  /**
   * GET /api/desktop/clients
   * Get client cache from desktop ClientService
   */
  async getClients() {
    return await this._request('GET', '/api/desktop/clients');
  }

  /**
   * GET /api/desktop/activity/current
   * Get current real-time tracking state
   */
  async getCurrentActivity() {
    return await this._request('GET', '/api/desktop/activity/current');
  }

  /**
   * POST /api/desktop/tracking/toggle
   * Start or stop desktop tracking
   */
  async toggleTracking(enabled) {
    return await this._request('POST', '/api/desktop/tracking/toggle', { enabled });
  }

  /**
   * POST /api/desktop/edits/save
   * Save edit overlay to desktop log files
   */
  async saveEdits(batchId, userId, edits) {
    return await this._request('POST', '/api/desktop/edits/save', {
      batchId,
      userId,
      edits
    });
  }

  /**
   * GET /api/desktop/edits/load?batchId=X&userId=Y
   * Load edit overlay from desktop log files
   */
  async loadEdits(batchId, userId) {
    return await this._request('GET', '/api/desktop/edits/load', null, {
      batchId,
      userId
    });
  }

  /**
   * GET /api/desktop/config/:type
   * Get configuration from desktop (idle, display, tracking)
   */
  async getConfig(configType) {
    return await this._request('GET', `/api/desktop/config/${configType}`);
  }

  /**
   * PATCH /api/desktop/config/:type
   * Update configuration on desktop
   */
  async updateConfig(configType, config) {
    return await this._request('PATCH', `/api/desktop/config/${configType}`, { config });
  }

  /**
   * GET /api/desktop/batch/:batchId
   * Get specific batch data from desktop sync logs
   */
  async getBatch(batchId) {
    return await this._request('GET', `/api/desktop/batch/${batchId}`);
  }

  // ===== ACTIVITY METHODS =====

  /**
   * GET /api/desktop/activity/today
   * Get today's activity from log files
   * @returns {Promise<Object>} Today's activity summary
   */
  async activityToday() {
    return await this._request('GET', '/api/desktop/activity/today');
  }

  /**
   * GET /api/desktop/activity/recent?days=N
   * Get activity for the last N days
   * @param {number} days - Number of days to look back (default: 7)
   * @returns {Promise<Array>} Array of daily activity summaries
   */
  async activityRecent(days = 7) {
    return await this._request('GET', '/api/desktop/activity/recent', null, {
      days: days.toString()
    });
  }

  /**
   * GET /api/desktop/activity/status
   * Get current tracking status from log files
   * @returns {Promise<Object>} Current tracking status
   */
  async activityStatus() {
    return await this._request('GET', '/api/desktop/activity/status');
  }

  /**
   * GET /api/desktop/activity/current
   * Get current real-time activity from SessionManager
   * @returns {Promise<Object>} Current activity details
   */
  async activityCurrent() {
    return await this._request('GET', '/api/desktop/activity/current');
  }

  // ===== CLIENT METHODS =====

  /**
   * GET /api/desktop/status
   * Get desktop status (auth, tracking, clients loaded)
   * @returns {Promise<Object>} Desktop status
   */
  async getDesktopStatus() {
    return await this._request('GET', '/api/desktop/status');
  }

  /**
   * GET /api/desktop/clients?search=term
   * Get clients from desktop cache
   * @param {string|null} searchTerm - Optional search term
   * @returns {Promise<Object>} { success, clients, count }
   */
  async getDesktopClients(searchTerm = null) {
    return await this._request('GET', '/api/desktop/clients', null, {
      search: searchTerm
    });
  }

  /**
   * POST /api/desktop/clients
   * Create new client via desktop
   * @param {Object} clientData - Client data
   * @returns {Promise<Object>} { success, client }
   */
  async createDesktopClient(clientData) {
    return await this._request('POST', '/api/desktop/clients', clientData);
  }

  /**
   * GET /api/desktop/clients/stats
   * Get client statistics
   * @returns {Promise<Object>} { success, stats, users }
   */
  async getClientStats() {
    return await this._request('GET', '/api/desktop/clients/stats');
  }

  /**
   * POST /api/desktop/clients/refresh
   * Invalidate client cache
   * @returns {Promise<Object>} { success, message }
   */
  async refreshClientCache() {
    return await this._request('POST', '/api/desktop/clients/refresh');
  }

  // ===== EDIT METHODS =====

  /**
   * POST /api/desktop/timestamps/edit-log
   * Edit timestamp in log file (reassignment via notification)
   * @param {Object} editData - Edit data
   * @param {string|number} editData.timestamp_id - Timestamp ID
   * @param {number|null} editData.client_id - Client ID (or null for idle, 0 for administrative)
   * @param {string|null} editData.client_name - Client name
   * @param {string} editData.category - Category: 'break', 'administrative', or client assignment
   * @param {number} editData.userId - User ID making the edit
   * @returns {Promise<Object>} { success }
   */
  async editTimestampLog(editData) {
    return await this._request('POST', '/api/desktop/timestamps/edit-log', editData);
  }

  /**
   * POST /api/desktop/timestamps/duration-adjustment
   * Save duration adjustment to edit overlay file
   * @param {Object} adjustmentData - Adjustment data
   * @param {string} adjustmentData.batchId - Batch ID
   * @param {string} adjustmentData.blockId - Block ID
   * @param {number} adjustmentData.clientId - Client ID
   * @param {string} adjustmentData.clientName - Client name
   * @param {number} adjustmentData.durationDeltaMs - Duration change in milliseconds
   * @param {string} adjustmentData.reason - Reason for adjustment
   * @param {Array} adjustmentData.timestamps - Affected timestamps
   * @param {Array} adjustmentData.gapFillingOperations - Gap filling operations (optional)
   * @param {number} adjustmentData.blockStartMs - Block start time in ms (optional)
   * @param {number} adjustmentData.blockEndMs - Block end time in ms (optional)
   * @param {number} adjustmentData.userId - User ID making the adjustment
   * @returns {Promise<Object>} { success, adjustment, editFile, distributionPreview }
   */
  async saveDurationAdjustment(adjustmentData) {
    return await this._request('POST', '/api/desktop/timestamps/duration-adjustment', adjustmentData);
  }

  // ===== NOTIFICATION METHODS =====

  /**
   * GET /api/desktop/notifications/status?userId=X
   * Get notification status for user
   * @param {number} userId - User ID
   * @returns {Promise<Object>} { success, ...status }
   */
  async getNotificationStatus(userId) {
    return await this._request('GET', '/api/desktop/notifications/status', null, { userId });
  }

  /**
   * GET /api/desktop/notifications/recent?userId=X
   * Get recent notifications for user
   * @param {number} userId - User ID
   * @returns {Promise<Object>} { success, notifications }
   */
  async getRecentNotifications(userId) {
    return await this._request('GET', '/api/desktop/notifications/recent', null, { userId });
  }

  /**
   * POST /api/desktop/notifications/dismiss
   * Dismiss notification
   * @param {number} userId - User ID
   * @param {string} notificationId - Notification ID
   * @returns {Promise<Object>} { success, message }
   */
  async dismissNotification(userId, notificationId) {
    return await this._request('POST', '/api/desktop/notifications/dismiss', { userId, notificationId });
  }

  // ===== TRACKING METHODS =====

  /**
   * POST /api/desktop/tracking/toggle
   * Toggle tracking on/off
   * @param {number} userId - User ID
   * @param {boolean} enabled - Enable or disable tracking
   * @returns {Promise<Object>} { success, tracking_enabled, tracking_active, message }
   */
  async toggleTracking(userId, enabled) {
    return await this._request('POST', '/api/desktop/tracking/toggle', { userId, enabled });
  }

  /**
   * GET /api/desktop/tracking/status
   * Get current tracking status (enabled and active state)
   * @returns {Promise<Object>} { success, tracking_enabled, tracking_active, message }
   */
  async trackingStatus() {
    return await this._request('GET', '/api/desktop/tracking/status');
  }

  // ===== SETTINGS METHODS =====

  /**
   * GET /api/desktop/settings?userId=X
   * Get user settings from config files + database
   * @param {number} userId - User ID
   * @returns {Promise<Object>} { success: true, settings: {...} }
   */
  async getUserSettings(userId) {
    return await this._request('GET', '/api/desktop/settings', null, { userId });
  }

  /**
   * PATCH /api/desktop/settings
   * Update user settings and broadcast to extensions if needed
   * @param {number} userId - User ID
   * @param {Object} settingsUpdate - Partial settings object to update
   * @returns {Promise<Object>} { success: true, settings: {...}, requiresReload: false, broadcasted: boolean }
   */
  async updateUserSettings(userId, settingsUpdate) {
    return await this._request('PATCH', '/api/desktop/settings', {
      userId,
      settingsUpdate
    });
  }

  // ===== SYNC WORKFLOW METHODS =====

  /**
   * POST /api/desktop/sync/process
   * Trigger sync processing for date range
   * @param {number} userId - User ID
   * @param {string} startDate - Start date (YYYY-MM-DD)
   * @param {string} endDate - End date (YYYY-MM-DD)
   * @returns {Promise<Object>} { batchId, timestamps, stats }
   */
  async syncProcess(userId, startDate, endDate) {
    return await this._request('POST', '/api/desktop/sync/process', {
      userId,
      startDate,
      endDate
    });
  }

  /**
   * POST /api/desktop/sync/upload
   * Upload validated batch to database
   * @param {number} userId - User ID
   * @param {string} batchId - Batch ID to upload
   * @param {Array<string>} dates - Dates to upload
   * @returns {Promise<Object>} { uploadedDays, batchId }
   */
  async syncUpload(userId, batchId, dates) {
    return await this._request('POST', '/api/desktop/sync/upload', {
      userId,
      batchId,
      dates
    });
  }

  /**
   * GET /api/desktop/sync/batch-status?userId=X
   * Get batch validation status for user
   * @param {number} userId - User ID
   * @returns {Promise<Object>} { hasPendingBatch, batchId, timestamps, validationStatus }
   */
  async syncBatchStatus(userId) {
    return await this._request('GET', '/api/desktop/sync/batch-status', null, { userId });
  }

  /**
   * GET /api/desktop/sync/validation-status?userId=X&dates=...
   * Get validation status for specific dates
   * @param {number} userId - User ID
   * @param {Array<string>} dates - Dates to check
   * @returns {Promise<Object>} { validationStatus }
   */
  async syncValidationStatus(userId, dates) {
    return await this._request('GET', '/api/desktop/sync/validation-status', null, {
      userId,
      dates: dates.join(',')
    });
  }

  // ===== EDIT STATE METHODS =====

  /**
   * POST /api/desktop/sync/edits/save
   * Save edit overlay for batch
   * @param {number} userId - User ID
   * @param {string} batchId - Batch ID
   * @param {Array} edits - Edit data
   * @returns {Promise<Object>} { success, editFile, meta }
   */
  async syncEditsSave(userId, batchId, edits) {
    return await this._request('POST', '/api/desktop/sync/edits/save', {
      userId,
      batchId,
      edits
    });
  }

  /**
   * GET /api/desktop/sync/edits/load?userId=X&editBatchId=Y
   * Load edit overlay for batch
   * @param {number} userId - User ID
   * @param {string} editBatchId - Edit batch ID
   * @returns {Promise<Object>} { editData }
   */
  async syncEditsLoad(userId, editBatchId) {
    return await this._request('GET', '/api/desktop/sync/edits/load', null, {
      userId,
      editBatchId
    });
  }

  /**
   * GET /api/desktop/sync/edits/has?userId=X&batchId=Y
   * Check if edits exist for batch
   * @param {number} userId - User ID
   * @param {string} batchId - Batch ID
   * @returns {Promise<Object>} { hasEdits, editBatchId, savedAt }
   */
  async syncEditsHas(userId, batchId) {
    return await this._request('GET', '/api/desktop/sync/edits/has', null, {
      userId,
      batchId
    });
  }

  /**
   * DELETE /api/desktop/sync/edits/discard?userId=X&editBatchId=Y
   * Discard edit overlay for batch
   * @param {number} userId - User ID
   * @param {string} editBatchId - Edit batch ID
   * @returns {Promise<Object>} { success, editBatchId }
   */
  async syncEditsDiscard(userId, editBatchId) {
    return await this._request('DELETE', '/api/desktop/sync/edits/discard', null, {
      userId,
      editBatchId
    });
  }

  /**
   * POST /api/desktop/sync/edits/apply
   * Apply edits and upload to database
   * @param {number} userId - User ID
   * @param {string} editBatchId - Edit batch ID
   * @param {Array<string>} dates - Dates to apply
   * @returns {Promise<Object>} { success, updatedCount, newTimestampId }
   */
  async syncEditsApply(userId, editBatchId, dates) {
    return await this._request('POST', '/api/desktop/sync/edits/apply', {
      userId,
      editBatchId,
      dates
    });
  }

  /**
   * Check if desktop is available
   * Returns true if desktop API is reachable, false otherwise
   */
  async isAvailable() {
    try {
      const status = await this.getStatus();
      return status.success && status.status.running;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get connection info (for debugging/monitoring)
   */
  getConnectionInfo() {
    return {
      baseUrl: this.baseUrl,
      timeout: this.timeout
    };
  }
}

module.exports = { DesktopBridge };
