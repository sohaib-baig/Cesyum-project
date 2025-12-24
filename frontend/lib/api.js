import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || process.env.API_URL || 'http://localhost:8082';

console.log('[API] Using API_URL:', API_URL);

// Create axios instance with default config
const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('cesyum_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Unauthorized - clear token and redirect to login
      localStorage.removeItem('cesyum_token');
      localStorage.removeItem('cesyum_user');

      // Only redirect if not already on login page (prevent infinite loop)
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// Helper to parse PostgreSQL array strings
const parsePostgresArray = (pgArray) => {
  if (Array.isArray(pgArray)) return pgArray;
  if (typeof pgArray !== 'string') return [];
  // PostgreSQL arrays come as "{item1,item2}" - remove braces and split
  return pgArray.replace(/[{}]/g, '').split(',').filter(Boolean);
};

// API methods
export const authAPI = {
  login: async (email, password) => {
    try {
      const response = await api.post('/api/web/login', { email, password });
      if (response.data.success && response.data.token) {
        // Parse grades array if it's a PostgreSQL array string
        const user = {
          ...response.data.user,
          grades: parsePostgresArray(response.data.user.grades)
        };
        localStorage.setItem('cesyum_token', response.data.token);
        localStorage.setItem('cesyum_user', JSON.stringify(user));

        // Automatically sync backend session with web login
        try {
          const syncResponse = await api.post('/api/web/sync-login', {});
          console.log('[AUTH] Backend session synced:', syncResponse.data.message);
        } catch (syncError) {
          // Log error but don't fail login if backend sync fails
          console.warn('[AUTH] Backend session sync failed (non-critical):', syncError.message);
        }

        return { ...response.data, user };
      } else {
        throw new Error(response.data.error || 'Login failed');
      }
    } catch (error) {
      if (error.response?.data?.error) {
        throw new Error(error.response.data.error);
      }
      throw error;
    }
  },

  logout: async () => {
    try {
      // IMPORTANT: Call backend BEFORE clearing localStorage
      // (so the Authorization header still contains the token)
      await api.post('/api/web/logout');
      console.log('[AUTH] Backend logout successful');
    } catch (error) {
      // Non-critical: Continue with logout even if backend fails
      console.warn('[AUTH] Backend logout failed (continuing anyway):', error.message);
    } finally {
      // Clear browser localStorage (do this even if backend call fails)
      localStorage.removeItem('cesyum_token');
      localStorage.removeItem('cesyum_user');

      // Redirect to login
      window.location.href = '/login';
    }
  },

  getCurrentUser: () => {
    // Check if running in browser (not SSR)
    if (typeof window === 'undefined') return null;

    const userStr = localStorage.getItem('cesyum_user');
    return userStr ? JSON.parse(userStr) : null;
  },

  isAuthenticated: () => {
    // Check if running in browser (not SSR)
    if (typeof window === 'undefined') return false;

    return !!localStorage.getItem('cesyum_token');
  },
};

export const analyticsAPI = {
  getClientTimeBreakdown: async (startDate, endDate, periodType = 'month') => {
    const response = await api.get('/api/web/analytics/clients', {
      params: { startDate, endDate, periodType }
    });
    return response.data;
  },

  getTimeByProcess: async (startDate, endDate, periodType = 'month') => {
    const response = await api.get('/api/web/analytics/processes', {
      params: { startDate, endDate, periodType }
    });
    return response.data;
  },

  getProductivityMetrics: async (startDate, endDate, periodType = 'month') => {
    const response = await api.get('/api/web/analytics/productivity', {
      params: { startDate, endDate, periodType }
    });
    return response.data;
  },

  getAvgTimePerClient: async (startDate, endDate) => {
    const response = await api.get('/api/web/analytics/avg-time', {
      params: { startDate, endDate }
    });
    return response.data;
  },

  getYoYComparison: async (startDate, endDate) => {
    const response = await api.get('/api/web/analytics/yoy-comparison', {
      params: { startDate, endDate }
    });
    return response.data;
  },

  getTeamTimeBreakdown: async (startDate, endDate, periodType = 'month', teamId = null) => {
    const params = { startDate, endDate, periodType };
    if (teamId) {
      params.teamId = teamId;
    }
    const response = await api.get('/api/web/analytics/team', { params });
    return response.data;
  },

  getTeamActivityHeatmap: async (date, teamId = null, timezone = null) => {
    const params = { date };
    if (teamId) {
      params.teamId = teamId;
    }
    if (timezone) {
      params.timezone = timezone;
    }
    const response = await api.get('/api/web/analytics/team-heatmap', { params });
    return response.data;
  },

  getAvailableTeams: async () => {
    const response = await api.get('/api/web/teams');
    return response.data;
  },

  getCabinetProfitability: async (startDate, endDate, periodType = 'month') => {
    const response = await api.get('/api/web/analytics/cabinet', {
      params: { startDate, endDate, periodType }
    });
    return response.data;
  },

  getCollaboratorWorkload: async (startDate, endDate, teamId = null) => {
    const params = { startDate, endDate };
    if (teamId) {
      params.teamId = teamId;
    }
    const response = await api.get('/api/web/analytics/workload', { params });
    return response.data;
  },

  getUserTimesheets: async (startDate, endDate, minDuration = null, aggregated = true) => {
    const params = {
      startDate,
      endDate,
      aggregated: aggregated ? 'true' : 'false'
    };
    if (minDuration !== null) {
      params.minDuration = minDuration;
    }
    const response = await api.get('/api/web/analytics/timesheets', { params });
    return response.data;
  },
};

export const syncAPI = {
  triggerProcessing: async (startDate, endDate) => {
    const response = await api.post('/api/web/sync/process', { startDate, endDate });
    return response.data;
  },

  uploadValidatedBatch: async (batchId, dates) => {
    const response = await api.post('/api/web/sync/upload-validated', { batchId, dates });
    return response.data;
  },

  getBatchStatus: async () => {
    const response = await api.get('/api/web/sync/batch-status');
    return response.data;
  },

  getValidationStatus: async (dates) => {
    const datesStr = Array.isArray(dates) ? dates.join(',') : dates;
    const response = await api.get('/api/web/sync/validation-status', {
      params: { dates: datesStr }
    });
    return response.data;
  },

  // Edit state management
  saveEdits: async (batchId, edits) => {
    const response = await api.post('/api/web/sync/save-edits', { batchId, edits });
    return response.data;
  },

  loadEdits: async (editBatchId) => {
    const response = await api.get('/api/web/sync/load-edits', {
      params: { editBatchId }
    });
    return response.data;
  },

  hasEdits: async (batchId) => {
    const response = await api.get('/api/web/sync/has-edits', {
      params: { batchId }
    });
    return response.data;
  },

  discardEdits: async (editBatchId) => {
    const response = await api.delete('/api/web/sync/discard-edits', {
      params: { editBatchId }
    });
    return response.data;
  },

  applyEdits: async (editBatchId, dates) => {
    const response = await api.post('/api/web/sync/apply-edits', { editBatchId, dates });
    return response.data;
  },
};

export const settingsAPI = {
  // Get user settings
  getSettings: async () => {
    const response = await api.get('/api/web/settings');
    return response.data;
  },

  // Update user settings (partial update)
  updateSettings: async (settingsUpdate) => {
    const response = await api.patch('/api/web/settings', settingsUpdate);
    return response.data;
  },

  // Get preset domain lists
  getPresets: async () => {
    const response = await api.get('/api/web/settings/domains/presets');
    return response.data;
  },

  // Add domains to a list (excluded, intensive, or administrative)
  addDomains: async (listType, domains) => {
    const response = await api.post('/api/web/settings/domains/add', {
      listType,
      domains: Array.isArray(domains) ? domains : [domains]
    });
    return response.data;
  },

  // Remove domains from a list
  removeDomains: async (listType, domains) => {
    const response = await api.post('/api/web/settings/domains/remove', {
      listType,
      domains: Array.isArray(domains) ? domains : [domains]
    });
    return response.data;
  },
};

export const timestampsAPI = {
  // Batch update timestamps (for client reassignment)
  batchUpdate: async (updates) => {
    const response = await api.post('/api/timestamps/batch-update', { updates });
    return response.data;
  },

  // Replace batch of timestamps with single merged timestamp (for time adjustments)
  replaceBatch: async (deleteIds, insertTimestamp) => {
    const response = await api.post('/api/timestamps/replace-batch', {
      deleteIds,
      insertTimestamp
    });
    return response.data;
  },

  // Edit timestamp directly in log file (for idle time quick edits)
  editLog: async (timestamp_id, { client_id, client_name, category }) => {
    console.log('[API] editLog called with:', { timestamp_id, client_id, client_name, category });
    console.log('[API] Base URL:', api.defaults.baseURL);
    console.log('[API] Full URL will be:', `${api.defaults.baseURL}/api/timestamps/edit-log`);

    const response = await api.post('/api/timestamps/edit-log', {
      timestamp_id,
      client_id,
      client_name,
      category
    });
    return response.data;
  },

  // Save duration adjustment for bulk time editing
  saveDurationAdjustment: async ({ batchId, blockId, clientId, clientName, durationDeltaMs, reason, timestamps }) => {
    console.log('[API] saveDurationAdjustment called:', { batchId, blockId, clientId, durationDeltaMs });

    const response = await api.post('/api/timestamps/duration-adjustment', {
      batchId,
      blockId,
      clientId,
      clientName,
      durationDeltaMs,
      reason: reason || 'user_bulk_adjustment',
      timestamps
    });
    return response.data;
  },
};

export const activityAPI = {
  // Get today's activity summary
  getTodayActivity: async () => {
    const response = await api.get('/api/web/activity/today');
    return response.data;
  },

  // Get recent activity (last N days)
  getRecentActivity: async (days = 7) => {
    const response = await api.get('/api/web/activity/recent', {
      params: { days }
    });
    return response.data;
  },

  // Get current tracking status
  getCurrentStatus: async () => {
    const response = await api.get('/api/web/activity/status');
    return response.data;
  },

  // Get current activity (real-time process and client info)
  getCurrentActivity: async () => {
    const response = await api.get('/api/web/activity/current');
    return response.data;
  },
};

export const notificationAPI = {
  // Get current notification status
  getStatus: async () => {
    const response = await api.get('/api/web/notifications/status');
    return response.data;
  },

  // Get recent notifications (last 24 hours)
  getRecent: async () => {
    const response = await api.get('/api/web/notifications/recent');
    return response.data;
  },

  // Dismiss a notification
  dismiss: async (notificationId) => {
    const response = await api.post('/api/web/notifications/dismiss', {
      notificationId
    });
    return response.data;
  },

  // Get notification preferences
  getPreferences: async () => {
    const response = await api.get('/api/web/notifications/preferences');
    return response.data;
  },

  // Update notification preferences
  updatePreferences: async (preferences) => {
    const response = await api.post('/api/web/notifications/preferences', preferences);
    return response.data;
  },
};

export const configAPI = {
  // Get idle detection config
  getIdleConfig: async () => {
    const response = await api.get('/api/web/config/idle');
    return response.data;
  },

  // Update idle detection config
  updateIdleConfig: async (config) => {
    const response = await api.patch('/api/web/config/idle', config);
    return response.data;
  },

  // Get display aggregation config
  getDisplayConfig: async () => {
    const response = await api.get('/api/web/config/display');
    return response.data;
  },

  // Update display aggregation config
  updateDisplayConfig: async (config) => {
    const response = await api.patch('/api/web/config/display', config);
    return response.data;
  },
};

export const trackingAPI = {
  // Get tracking status
  getStatus: async () => {
    const response = await api.get('/api/web/tracking/status');
    return response.data;
  },

  // Toggle tracking on/off
  toggle: async (enabled) => {
    const response = await api.post('/api/web/tracking/toggle', { enabled });
    return response.data;
  },
};

export const clientsAPI = {
  // Get all accessible clients for current user
  getAccessibleClients: async () => {
    const response = await api.get('/api/web/clients');
    return response.data;
  },
};

export default api;
