// CESYUM Web Backend - Separated from Desktop App
// Handles web API endpoints, authentication, analytics
// Communicates with desktop app via HTTP (DesktopBridge)

require('dotenv').config();

const http = require('http');
const url = require('url');
const jwt = require('jsonwebtoken');
const { pool } = require('./db');
const { DesktopBridge } = require('./src/services/DesktopBridge');
const { AuthService } = require('./src/services/AuthService');
const { AnalyticsService } = require('./src/services/AnalyticsService');
const { UserSettingsManager } = require('./src/services/UserSettingsManager');

class WebBackendApplication {
  constructor() {
    this.authService = null;
    this.userSettingsManager = null;
    this.desktopBridge = null;
    this.server = null;
    this.isRunning = false;

    // Configuration
    this.config = {
      port: process.env.WEB_BACKEND_PORT || process.env.CLI_API_PORT || 8082,
      desktopApiUrl: process.env.DESKTOP_API_URL || 'http://localhost:8083',
      jwtSecret: process.env.JWT_SECRET || '04HRZ6ItbSOvnHL1Kgo7bqah3AyBmKB3WbXuGekNd9c=',
      corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',')
    };

    console.log('\nCESYUM Web Backend Application');
    console.log('=================================');
    console.log(`Port: ${this.config.port}`);
    console.log(`Desktop API: ${this.config.desktopApiUrl}`);
  }

  /**
   * Initialize all services
   */
  async initialize() {
    try {
      console.log('\nInitializing web backend components...');

      // 1. Initialize Desktop Bridge (HTTP client to desktop API)
      console.log('Setting up Desktop API bridge...');
      this.desktopBridge = new DesktopBridge(this.config.desktopApiUrl);

      // 2. Initialize authentication service
      console.log('Setting up authentication service...');
      this.authService = new AuthService();

      // 3. Initialize user settings manager
      console.log('Setting up user settings manager...');
      this.userSettingsManager = new UserSettingsManager();

      // 4. Test database connection
      console.log('Testing database connection...');
      await pool.query('SELECT NOW()');
      console.log('Database connection successful');

      console.log('Web backend components initialized successfully');

    } catch (error) {
      console.error('Failed to initialize web backend:', error);
      throw error;
    }
  }

  /**
   * Start the HTTP server
   */
  async start() {
    if (this.isRunning) {
      console.log('Web backend is already running');
      return;
    }

    try {
      console.log('\nStarting CESYUM Web Backend...');

      // Create HTTP server
      this.server = http.createServer((req, res) => {
        this.handleRequest(req, res);
      });

      // Start listening
      await new Promise((resolve, reject) => {
        this.server.listen(this.config.port, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      this.isRunning = true;

      console.log('\nCESYUM Web Backend is now running!');
      console.log('====================================');
      console.log(`API available at: http://51.45.16.239:${this.config.port}`);
      console.log(`Desktop API bridge: ${this.config.desktopApiUrl}`);
      console.log(`Database: Connected to ${pool.options.database}`);
      console.log('');

      // Check desktop availability
      const desktopAvailable = await this.desktopBridge.isAvailable();
      if (desktopAvailable) {
        console.log('✓ Desktop API is reachable');
      } else {
        console.log('⚠ Desktop API not available (this is OK - some features will be limited)');
      }

      console.log('\nReady to accept requests');

    } catch (error) {
      console.error('Failed to start web backend:', error);
      throw error;
    }
  }

  /**
   * Stop the server
   */
  async stop() {
    if (!this.isRunning) {
      return;
    }

    console.log('\nShutting down web backend...');

    try {
      // Close HTTP server
      if (this.server) {
        await new Promise((resolve) => {
          this.server.close(resolve);
        });
      }

      // Close database pool
      await pool.end();

      this.isRunning = false;
      console.log('Web backend stopped successfully');

    } catch (error) {
      console.error('Error during shutdown:', error);
    }
  }

  /**
   * Main request handler
   */
  async handleRequest(req, res) {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;
    const query = parsedUrl.query;

    // Add CORS headers
    this.addCorsHeaders(req, res);

    // Handle preflight
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    try {
      // Health check
      if (pathname === '/health') {
        return this.sendJSON(res, 200, {
          status: 'ok',
          timestamp: new Date().toISOString(),
          desktopAvailable: await this.desktopBridge.isAvailable()
        });
      }

      // Route to endpoint handlers
      if (pathname.startsWith('/api/web/')) {
        await this.handleWebApiRequest(req, res, pathname, query);
      } else {
        this.send404(res, 'Endpoint not found');
      }

    } catch (error) {
      console.error('[Web Backend] Request error:', error);
      this.send500(res, error.message);
    }
  }

  /**
   * Handle /api/web/* endpoints
   */
  async handleWebApiRequest(req, res, pathname, query) {
    // Extract user ID from JWT (for authenticated endpoints)
    let userId = null;
    try {
      if (req.headers.authorization) {
        userId = this.extractUserIdFromToken(req);
      }
    } catch (error) {
      // Continue - some endpoints don't require auth
    }

    switch (pathname) {
      // ===== STATUS ENDPOINT =====
      case '/api/web/status':
        this.sendJSON(res, 200, {
          success: true,
          backend: 'web-backend.js',
          version: '1.0.0',
          desktop: await this.desktopBridge.isAvailable()
        });
        break;

      // ===== ANALYTICS ENDPOINTS (Pure PostgreSQL - No Desktop Dependency) =====
      case '/api/web/analytics/clients':
        await this.handleAnalyticsClients(req, res, query, userId);
        break;

      case '/api/web/analytics/processes':
        await this.handleAnalyticsProcesses(req, res, query, userId);
        break;

      case '/api/web/analytics/productivity':
        await this.handleAnalyticsProductivity(req, res, query, userId);
        break;

      case '/api/web/analytics/avg-time':
        await this.handleAnalyticsAvgTime(req, res, query, userId);
        break;

      case '/api/web/analytics/yoy-comparison':
        await this.handleAnalyticsYoY(req, res, query, userId);
        break;

      case '/api/web/analytics/team':
        await this.handleAnalyticsTeam(req, res, query, userId);
        break;

      case '/api/web/analytics/team-heatmap':
        await this.handleAnalyticsTeamHeatmap(req, res, query, userId);
        break;

      case '/api/web/teams':
        await this.handleTeams(req, res, userId);
        break;

      case '/api/web/analytics/cabinet':
        await this.handleAnalyticsCabinet(req, res, query, userId);
        break;

      case '/api/web/analytics/workload':
        await this.handleAnalyticsWorkload(req, res, query, userId);
        break;

      case '/api/web/analytics/timesheets':
        await this.handleAnalyticsTimesheets(req, res, query, userId);
        break;

      // ===== AUTHENTICATION ENDPOINTS =====
      case '/api/web/login':
        await this.handleLogin(req, res);
        break;

      case '/api/web/logout':
        await this.handleLogout(req, res);
        break;

      case '/api/web/user':
        await this.handleGetUser(req, res, userId);
        break;

      case '/api/web/sync-login':
        await this.handleSyncLogin(req, res);
        break;

      // ===== TIMESTAMP MANAGEMENT ENDPOINTS (PostgreSQL) =====
      case '/api/timestamps/batch-update':
        await this.handleTimestampBatchUpdate(req, res, userId);
        break;

      case '/api/timestamps/replace-batch':
        await this.handleTimestampReplaceBatch(req, res, userId);
        break;

      case '/api/timestamps/history':
        await this.handleTimestampHistory(req, res, pathname, userId);
        break;

      // ===== SYNC WORKFLOW ENDPOINTS (Desktop Bridge) =====
      case '/api/web/sync/process':
        await this.handleSyncProcess(req, res, userId);
        break;

      case '/api/web/sync/upload-validated':
        await this.handleSyncUploadValidated(req, res, userId);
        break;

      case '/api/web/sync/batch-status':
        await this.handleSyncBatchStatus(req, res, userId);
        break;

      case '/api/web/sync/validation-status':
        await this.handleSyncValidationStatus(req, res, query, userId);
        break;

      case '/api/web/sync/save-edits':
        await this.handleSyncSaveEdits(req, res, userId);
        break;

      case '/api/web/sync/load-edits':
        await this.handleSyncLoadEdits(req, res, query, userId);
        break;

      case '/api/web/sync/has-edits':
        await this.handleSyncHasEdits(req, res, query, userId);
        break;

      case '/api/web/sync/discard-edits':
        await this.handleSyncDiscardEdits(req, res, query, userId);
        break;

      case '/api/web/sync/apply-edits':
        await this.handleSyncApplyEdits(req, res, userId);
        break;

      // ===== ACTIVITY ENDPOINTS (Desktop Bridge) =====
      case '/api/web/activity/today':
        await this.handleActivityToday(req, res, userId);
        break;

      case '/api/web/activity/recent':
        await this.handleActivityRecent(req, res, query, userId);
        break;

      case '/api/web/activity/status':
        await this.handleActivityStatus(req, res, userId);
        break;

      case '/api/web/activity/current':
        await this.handleActivityCurrent(req, res, userId);
        break;

      // ===== PURE POSTGRESQL ENDPOINTS =====
      case '/api/timestamps/stats/reassignments':
        await this.handleTimestampsReassignments(req, res, userId);
        break;

      case '/api/web/settings/domains/presets':
        await this.handleSettingsDomainsPresets(req, res, userId);
        break;

      case '/api/web/notifications/preferences':
        if (req.method === 'GET') {
          await this.handleNotificationsPreferencesGet(req, res, userId);
        } else if (req.method === 'POST') {
          await this.handleNotificationsPreferencesPost(req, res, userId);
        }
        break;

      // ===== CLIENT ENDPOINTS (Desktop Bridge) =====
      case '/status':
        await this.handleStatus(req, res, userId);
        break;

      case '/clients':
        if (req.method === 'GET') {
          await this.handleGetClients(req, res, query, userId);
        } else if (req.method === 'POST') {
          await this.handleCreateClient(req, res, userId);
        }
        break;

      case '/clients/stats':
        await this.handleClientStats(req, res, userId);
        break;

      case '/clients/refresh':
        await this.handleRefreshClients(req, res, userId);
        break;

      case '/api/web/clients':
        await this.handleWebClients(req, res, userId);
        break;

      // ===== EDIT ENDPOINTS (Desktop Bridge) =====
      case '/api/timestamps/edit-log':
        if (req.method === 'POST') {
          await this.handleEditTimestampLog(req, res, userId);
        } else {
          this.send400(res, 'Only POST method supported');
        }
        break;

      case '/api/timestamps/duration-adjustment':
        if (req.method === 'POST') {
          await this.handleDurationAdjustment(req, res, userId);
        } else {
          this.send400(res, 'Only POST method supported');
        }
        break;

      // ===== CONFIG ENDPOINTS (Desktop Bridge) =====
      case '/api/web/config/idle':
      case '/api/web/config/display':
      case '/api/web/config/tracking':
        const configType = pathname.split('/').pop();
        if (req.method === 'GET') {
          await this.handleGetConfig(req, res, userId, configType);
        } else if (req.method === 'PATCH') {
          await this.handleUpdateConfig(req, res, userId, configType);
        } else {
          this.send400(res, 'Only GET and PATCH methods supported');
        }
        break;

      // ===== NOTIFICATION ENDPOINTS (Desktop Bridge) =====
      case '/api/web/notifications/status':
        await this.handleNotificationStatus(req, res, userId);
        break;

      case '/api/web/notifications/recent':
        await this.handleNotificationRecent(req, res, userId);
        break;

      case '/api/web/notifications/dismiss':
        if (req.method === 'POST') {
          await this.handleNotificationDismiss(req, res, userId);
        } else {
          this.send400(res, 'Only POST method supported');
        }
        break;

      // ===== TRACKING ENDPOINTS (Desktop Bridge) =====
      case '/api/web/tracking/toggle':
        if (req.method === 'POST') {
          await this.handleTrackingToggle(req, res, userId);
        } else {
          this.send400(res, 'Only POST method supported');
        }
        break;

      case '/api/web/tracking/status':
        if (req.method === 'GET') {
          await this.handleTrackingStatus(req, res, userId);
        } else {
          this.send400(res, 'Only GET method supported');
        }
        break;

      // ===== SETTINGS ENDPOINTS =====
      case '/api/web/settings':
        if (req.method === 'GET') {
          await this.handleGetSettings(req, res, userId);
        } else if (req.method === 'PATCH') {
          await this.handleUpdateSettings(req, res, userId);
        } else {
          this.send400(res, 'Only GET and PATCH methods supported');
        }
        break;

      case '/api/web/settings/domains/add':
        if (req.method === 'POST') {
          await this.handleAddDomains(req, res);
        } else {
          this.send400(res, 'Only POST method supported');
        }
        break;

      case '/api/web/settings/domains/remove':
        if (req.method === 'POST') {
          await this.handleRemoveDomains(req, res);
        } else {
          this.send400(res, 'Only POST method supported');
        }
        break;

      default:
        this.send404(res, `Endpoint not yet migrated: ${pathname}`);
    }
  }

  // ===== ANALYTICS ENDPOINT HANDLERS =====

  async handleAnalyticsClients(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate, periodType } = query;
    console.log('[Analytics/Clients] Request:', { startDate, endDate, periodType, userId });

    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getClientTimeBreakdown(startDate, endDate, periodType || 'month');

    console.log('[Analytics/Clients] Response:', response.length, 'clients');
    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsProcesses(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate, periodType } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getTimeByProcess(startDate, endDate, periodType || 'month');

    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsProductivity(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate, periodType } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getProductivityMetrics(startDate, endDate, periodType || 'month');

    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsAvgTime(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getAvgTimePerClient(startDate, endDate);

    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsYoY(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getYoYComparison(startDate, endDate);

    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsTeam(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate, periodType, teamId } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getTeamTimeBreakdown(startDate, endDate, periodType || 'month', teamId);

    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsTeamHeatmap(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { date, teamId, timezone } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getTeamActivityHeatmap(date, teamId, timezone);

    this.sendJSON(res, 200, response);
  }

  async handleTeams(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getAvailableTeams();

    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsCabinet(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate, periodType } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getCabinetProfitability(startDate, endDate, periodType || 'month');

    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsWorkload(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate, teamId } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getCollaboratorWorkload(startDate, endDate, teamId);

    this.sendJSON(res, 200, response);
  }

  async handleAnalyticsTimesheets(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    const { startDate, endDate, minDuration, aggregated } = query;
    const analyticsService = new AnalyticsService(pool, userId);
    const response = await analyticsService.getUserTimesheets(
      startDate,
      endDate,
      minDuration ? parseInt(minDuration) : null,
      aggregated === 'true'
    );

    this.sendJSON(res, 200, response);
  }

  // ===== AUTHENTICATION ENDPOINT HANDLERS =====

  async handleLogin(req, res) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    try {
      const body = await this.getRequestBody(req);
      const { email, password } = body;

      console.log('[Auth/Login] Attempt for:', email);

      const authResult = await this.authService.authenticate(email, password);

      if (authResult) {
        console.log('[Auth/Login] Success for user:', authResult.user.userId);

        // NOTE: We DON'T call SessionManager here (that's desktop-only)
        // Web backend only returns JWT token for stateless auth

        this.sendJSON(res, 200, {
          success: true,
          user: authResult.user,
          token: authResult.token
        });
      } else {
        this.send401(res, 'Email ou mot de passe incorrect');
      }
    } catch (error) {
      console.error('[Auth/Login] Error:', error);
      this.send401(res, error.message);
    }
  }

  async handleLogout(req, res) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    try {
      // For web backend, logout is stateless (just tell client to discard token)
      // Desktop session logout is handled separately if needed

      console.log('[Auth/Logout] User logged out');

      this.sendJSON(res, 200, {
        success: true,
        message: 'Logged out successfully'
      });
    } catch (error) {
      console.error('[Auth/Logout] Error:', error);
      this.send500(res, error.message);
    }
  }

  async handleGetUser(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      // Get current user from AuthService
      const user = await this.authService.getCurrentUser();

      if (user) {
        this.sendJSON(res, 200, {
          success: true,
          user
        });
      } else {
        this.send401(res, 'User not found');
      }
    } catch (error) {
      console.error('[Auth/GetUser] Error:', error);
      this.send500(res, error.message);
    }
  }

  async handleSyncLogin(req, res) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    try {
      const body = await this.getRequestBody(req);
      const { token } = body;

      if (!token) {
        return this.send400(res, 'Token required');
      }

      // Verify JWT token
      const decoded = jwt.verify(token, this.config.jwtSecret);
      console.log('[Auth/SyncLogin] Token verified for user:', decoded.userId);

      // Optionally: Notify desktop to start tracking session
      // This is where we'd use DesktopBridge to sync with desktop
      try {
        const desktopStatus = await this.desktopBridge.getStatus();
        if (desktopStatus.success && desktopStatus.status.running) {
          console.log('[Auth/SyncLogin] Desktop app is running');
          // Could call desktop API to sync session here in the future
        }
      } catch (error) {
        // Desktop not available - that's OK for web-only users
        console.log('[Auth/SyncLogin] Desktop not available (OK for web-only)');
      }

      this.sendJSON(res, 200, {
        success: true,
        message: 'Backend session synced',
        desktopAvailable: await this.desktopBridge.isAvailable()
      });
    } catch (error) {
      console.error('[Auth/SyncLogin] Error:', error);
      this.send401(res, 'Invalid or expired token');
    }
  }

  // ===== TIMESTAMP MANAGEMENT ENDPOINT HANDLERS =====

  async handleTimestampBatchUpdate(req, res, userId) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const body = await this.getRequestBody(req);
      const { updates } = body;

      if (!updates || !Array.isArray(updates) || updates.length === 0) {
        return this.send400(res, 'Invalid updates array');
      }

      // Validate user owns these timestamps
      const timestampIds = updates.map(u => u.timestamp_id).filter(Boolean);
      if (timestampIds.length === 0) {
        return this.send400(res, 'No valid timestamp IDs provided');
      }

      const validation = await pool.query(
        'SELECT timestamp_id FROM timestamps WHERE timestamp_id = ANY($1) AND user_id = $2',
        [timestampIds, userId]
      );

      if (validation.rows.length !== timestampIds.length) {
        return this.sendJSON(res, 403, { error: 'Unauthorized: User does not own all timestamps' });
      }

      // Perform batch update with transaction
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        for (const update of updates) {
          // Training data quality: If possible_learning is explicitly set, use it
          // Otherwise, detect client reassignments and mark as not suitable for learning
          let possibleLearning = update.possible_learning;

          if (possibleLearning === undefined && update.client_id !== undefined) {
            // Check if client_id is being changed (user correcting wrong match)
            const currentState = await client.query(
              'SELECT client_id FROM timestamps WHERE timestamp_id = $1',
              [update.timestamp_id]
            );

            if (currentState.rows.length > 0) {
              const current = currentState.rows[0];
              // If client is being reassigned, mark as not suitable for learning
              if (current.client_id !== null && current.client_id !== update.client_id) {
                possibleLearning = false;
              }
            }
          }

          await client.query(`
            UPDATE timestamps
            SET
              client_id = COALESCE($1, client_id),
              start_time = COALESCE($2, start_time),
              end_time = COALESCE($3, end_time),
              duration = COALESCE($4, duration),
              match_method = COALESCE($5, match_method),
              metadata = COALESCE($6, metadata),
              possible_learning = COALESCE($7, possible_learning),
              updated_at = NOW()
            WHERE timestamp_id = $8
          `, [
            update.client_id,
            update.start_time,
            update.end_time,
            update.duration,
            update.match_method,
            update.metadata ? JSON.stringify(update.metadata) : null,
            possibleLearning,
            update.timestamp_id
          ]);
        }

        await client.query('COMMIT');
        console.log(`[Timestamps/BatchUpdate] Updated ${updates.length} timestamps for user ${userId}`);
        this.sendJSON(res, 200, { success: true, updated: updates.length });
      } catch (error) {
        await client.query('ROLLBACK');
        console.error('[Timestamps/BatchUpdate] Batch update failed:', error);
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('[Timestamps/BatchUpdate] Error:', error);
      this.send500(res, error.message);
    }
  }

  async handleTimestampReplaceBatch(req, res, userId) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const body = await this.getRequestBody(req);
      const { deleteIds, insertTimestamp } = body;

      if (!deleteIds || !Array.isArray(deleteIds) || deleteIds.length === 0) {
        return this.send400(res, 'Invalid deleteIds array');
      }

      if (!insertTimestamp) {
        return this.send400(res, 'Missing insertTimestamp');
      }

      // Validate user owns timestamps to be deleted
      const validation = await pool.query(
        'SELECT timestamp_id FROM timestamps WHERE timestamp_id = ANY($1) AND user_id = $2',
        [deleteIds, userId]
      );

      if (validation.rows.length !== deleteIds.length) {
        return this.sendJSON(res, 403, { error: 'Unauthorized: User does not own all timestamps' });
      }

      // Perform replace operation with transaction
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        // Delete originals
        await client.query(
          'DELETE FROM timestamps WHERE timestamp_id = ANY($1) AND user_id = $2',
          [deleteIds, userId]
        );

        // Insert replacement
        const insertResult = await client.query(`
          INSERT INTO timestamps (
            type, client_id, user_id, process_name,
            start_time, end_time, duration, active,
            match_confidence, match_method, metadata
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          RETURNING timestamp_id
        `, [
          insertTimestamp.type || 'active',
          insertTimestamp.client_id,
          userId,
          insertTimestamp.process_name,
          insertTimestamp.start_time,
          insertTimestamp.end_time,
          insertTimestamp.duration,
          insertTimestamp.active !== undefined ? insertTimestamp.active : true,
          insertTimestamp.match_confidence,
          insertTimestamp.match_method,
          insertTimestamp.metadata ? JSON.stringify(insertTimestamp.metadata) : null
        ]);

        await client.query('COMMIT');
        console.log(`[Timestamps/ReplaceBatch] Replaced ${deleteIds.length} timestamps with 1 merged timestamp for user ${userId}`);
        this.sendJSON(res, 200, {
          success: true,
          deleted: deleteIds.length,
          inserted: 1,
          new_timestamp_id: insertResult.rows[0].timestamp_id
        });
      } catch (error) {
        await client.query('ROLLBACK');
        console.error('[Timestamps/ReplaceBatch] Replace batch failed:', error);
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('[Timestamps/ReplaceBatch] Error:', error);
      this.send500(res, error.message);
    }
  }

  async handleTimestampHistory(req, res, pathname, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      // Extract timestamp_id from path (e.g., /api/timestamps/history/1234567890)
      const pathParts = pathname.split('/');
      const timestampId = pathParts[pathParts.length - 1];

      if (!timestampId || timestampId === 'history') {
        return this.send400(res, 'timestamp_id is required');
      }

      const result = await pool.query(`
        SELECT
          reassignment_id,
          reassignment_type,
          reassigned_at,
          reason,
          from_client_id, from_client_name, from_confidence, from_type,
          to_client_id, to_client_name, to_confidence, to_type,
          metadata
        FROM timestamp_reassignments
        WHERE timestamp_id = $1
        ORDER BY reassigned_at ASC
      `, [timestampId]);

      console.log(`[Timestamps/History] Retrieved ${result.rows.length} reassignment history entries for timestamp ${timestampId}`);
      this.sendJSON(res, 200, { history: result.rows });
    } catch (error) {
      console.error('[Timestamps/History] Error fetching reassignment history:', error);
      this.send500(res, error.message);
    }
  }

  // ===== SYNC WORKFLOW ENDPOINT HANDLERS (Desktop Bridge) =====

  async handleSyncProcess(req, res, userId) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const body = await this.getRequestBody(req);
      const { startDate, endDate } = body;

      console.log(`[Sync/Process] Request for user ${userId}, dates: ${startDate} - ${endDate}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncProcess(userId, startDate, endDate);

      console.log(`[Sync/Process] Success: ${result.timestamps?.length || 0} timestamps`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/Process] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running. Please start the desktop application.');
      }
      this.send500(res, error.message);
    }
  }

  async handleSyncUploadValidated(req, res, userId) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const body = await this.getRequestBody(req);
      const { batchId, dates } = body;

      if (!batchId || !dates || !Array.isArray(dates)) {
        return this.send400(res, 'batchId and dates array required');
      }

      console.log(`[Sync/Upload] Request for user ${userId}, batch ${batchId}, ${dates.length} dates`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncUpload(userId, batchId, dates);

      console.log(`[Sync/Upload] Success: uploaded ${result.uploadedDays} days`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/Upload] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleSyncBatchStatus(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Sync/BatchStatus] Request for user ${userId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncBatchStatus(userId);

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/BatchStatus] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleSyncValidationStatus(req, res, query, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const { dates } = query;

      if (!dates) {
        return this.send400(res, 'dates parameter required (comma-separated)');
      }

      const datesArray = dates.split(',').map(d => d.trim());

      console.log(`[Sync/ValidationStatus] Request for user ${userId}, ${datesArray.length} dates`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncValidationStatus(userId, datesArray);

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/ValidationStatus] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleSyncSaveEdits(req, res, userId) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const body = await this.getRequestBody(req);
      const { batchId, edits } = body;

      if (!batchId || !edits) {
        return this.send400(res, 'batchId and edits required');
      }

      console.log(`[Sync/SaveEdits] Request for user ${userId}, batch ${batchId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncEditsSave(userId, batchId, edits);

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/SaveEdits] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleSyncLoadEdits(req, res, query, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const { editBatchId } = query;

      if (!editBatchId) {
        return this.send400(res, 'editBatchId parameter required');
      }

      console.log(`[Sync/LoadEdits] Request for user ${userId}, batch ${editBatchId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncEditsLoad(userId, editBatchId);

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/LoadEdits] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleSyncHasEdits(req, res, query, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const { batchId } = query;

      if (!batchId) {
        return this.send400(res, 'batchId parameter required');
      }

      console.log(`[Sync/HasEdits] Request for user ${userId}, batch ${batchId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncEditsHas(userId, batchId);

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/HasEdits] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleSyncDiscardEdits(req, res, query, userId) {
    if (req.method !== 'DELETE') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const { editBatchId } = query;

      if (!editBatchId) {
        return this.send400(res, 'editBatchId parameter required');
      }

      console.log(`[Sync/DiscardEdits] Request for user ${userId}, batch ${editBatchId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncEditsDiscard(userId, editBatchId);

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/DiscardEdits] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleSyncApplyEdits(req, res, userId) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const body = await this.getRequestBody(req);
      const { editBatchId, dates } = body;

      if (!editBatchId || !dates || !Array.isArray(dates)) {
        return this.send400(res, 'editBatchId and dates array required');
      }

      console.log(`[Sync/ApplyEdits] Request for user ${userId}, batch ${editBatchId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.syncEditsApply(userId, editBatchId, dates);

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Sync/ApplyEdits] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  // ===== ACTIVITY ENDPOINT HANDLERS =====

  async handleActivityToday(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Activity/Today] Request for user ${userId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.activityToday();

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Activity/Today] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleActivityRecent(req, res, query, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const days = parseInt(query.days) || 7;
      console.log(`[Activity/Recent] Request for user ${userId}, days=${days}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.activityRecent(days);

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Activity/Recent] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleActivityStatus(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Activity/Status] Request for user ${userId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.activityStatus();

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Activity/Status] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleActivityCurrent(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Activity/Current] Request for user ${userId}`);

      // Call desktop API via DesktopBridge
      const result = await this.desktopBridge.activityCurrent();

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Activity/Current] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  // ===== PURE POSTGRESQL ENDPOINT HANDLERS =====

  async handleTimestampsReassignments(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Timestamps/Reassignments] Request for user ${userId}`);

      // Query reassignments from database (pure PostgreSQL)
      const query = `
        SELECT
          r.reassignment_id,
          r.timestamp_id,
          r.original_client_id,
          r.new_client_id,
          c1.client_name as original_client_name,
          c2.client_name as new_client_name,
          r.reason,
          r.reassigned_at,
          r.reassigned_by_user_id
        FROM timestamp_reassignments r
        LEFT JOIN clients c1 ON r.original_client_id = c1.client_id
        LEFT JOIN clients c2 ON r.new_client_id = c2.client_id
        WHERE r.reassigned_by_user_id = $1
        ORDER BY r.reassigned_at DESC
        LIMIT 100
      `;

      const result = await pool.query(query, [userId]);

      console.log(`[Timestamps/Reassignments] Found ${result.rows.length} reassignments`);
      this.sendJSON(res, 200, {
        reassignments: result.rows,
        total: result.rows.length
      });
    } catch (error) {
      console.error('[Timestamps/Reassignments] Error:', error);
      this.send500(res, error.message);
    }
  }

  async handleSettingsDomainsPresets(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Settings/DomainsPresets] Request for user ${userId}`);

      // Return static preset domain mappings
      const presets = {
        communication: [
          { domain: 'slack.com', name: 'Slack' },
          { domain: 'teams.microsoft.com', name: 'Microsoft Teams' },
          { domain: 'mail.google.com', name: 'Gmail' },
          { domain: 'outlook.office.com', name: 'Outlook' }
        ],
        development: [
          { domain: 'github.com', name: 'GitHub' },
          { domain: 'stackoverflow.com', name: 'Stack Overflow' },
          { domain: 'gitlab.com', name: 'GitLab' },
          { domain: 'bitbucket.org', name: 'Bitbucket' }
        ],
        productivity: [
          { domain: 'trello.com', name: 'Trello' },
          { domain: 'asana.com', name: 'Asana' },
          { domain: 'notion.so', name: 'Notion' },
          { domain: 'docs.google.com', name: 'Google Docs' }
        ],
        design: [
          { domain: 'figma.com', name: 'Figma' },
          { domain: 'canva.com', name: 'Canva' },
          { domain: 'adobe.com', name: 'Adobe' }
        ]
      };

      console.log(`[Settings/DomainsPresets] Returning ${Object.keys(presets).length} categories`);
      this.sendJSON(res, 200, presets);
    } catch (error) {
      console.error('[Settings/DomainsPresets] Error:', error);
      this.send500(res, error.message);
    }
  }

  async handleNotificationsPreferencesGet(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Notifications/Preferences/GET] Request for user ${userId}`);

      // Query notification preferences from database
      const query = `
        SELECT
          preference_id,
          user_id,
          preference_type,
          enabled,
          threshold_seconds,
          delivery_method,
          created_at,
          updated_at
        FROM notification_preferences
        WHERE user_id = $1
        ORDER BY preference_type
      `;

      const result = await pool.query(query, [userId]);

      console.log(`[Notifications/Preferences/GET] Found ${result.rows.length} preferences`);
      this.sendJSON(res, 200, {
        preferences: result.rows
      });
    } catch (error) {
      console.error('[Notifications/Preferences/GET] Error:', error);
      this.send500(res, error.message);
    }
  }

  async handleNotificationsPreferencesPost(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const body = await this.parseBody(req);
      console.log(`[Notifications/Preferences/POST] Request for user ${userId}:`, body);

      const { preferenceType, enabled, thresholdSeconds, deliveryMethod } = body;

      if (!preferenceType) {
        return this.send400(res, 'preferenceType is required');
      }

      // Upsert notification preference
      const query = `
        INSERT INTO notification_preferences (
          user_id,
          preference_type,
          enabled,
          threshold_seconds,
          delivery_method,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, NOW())
        ON CONFLICT (user_id, preference_type)
        DO UPDATE SET
          enabled = EXCLUDED.enabled,
          threshold_seconds = EXCLUDED.threshold_seconds,
          delivery_method = EXCLUDED.delivery_method,
          updated_at = NOW()
        RETURNING *
      `;

      const result = await pool.query(query, [
        userId,
        preferenceType,
        enabled !== undefined ? enabled : true,
        thresholdSeconds || 60,
        deliveryMethod || 'in-app'
      ]);

      console.log(`[Notifications/Preferences/POST] Saved preference:`, result.rows[0]);
      this.sendJSON(res, 200, {
        success: true,
        preference: result.rows[0]
      });
    } catch (error) {
      console.error('[Notifications/Preferences/POST] Error:', error);
      this.send500(res, error.message);
    }
  }

  // ===== CLIENT ENDPOINT HANDLERS (Desktop Bridge) =====

  async handleStatus(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    try {
      console.log(`[Status] Request from user ${userId || 'anonymous'}`);

      // Call desktop API for status
      const result = await this.desktopBridge.getDesktopStatus();

      this.sendJSON(res, 200, result.status);
    } catch (error) {
      console.error('[Status] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleGetClients(req, res, query, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const searchTerm = query.search || null;
      console.log(`[Clients/GET] Request for user ${userId}, search: ${searchTerm}`);

      // Call desktop API for cached clients
      const result = await this.desktopBridge.getDesktopClients(searchTerm);

      this.sendJSON(res, 200, result.clients);
    } catch (error) {
      console.error('[Clients/GET] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleCreateClient(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      const body = await this.parseBody(req);
      console.log(`[Clients/POST] Create client for user ${userId}:`, body);

      // Call desktop API to create client
      const result = await this.desktopBridge.createDesktopClient(body);

      this.sendJSON(res, 201, result.client);
    } catch (error) {
      console.error('[Clients/POST] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleClientStats(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Clients/Stats] Request for user ${userId}`);

      // Call desktop API for client stats
      const result = await this.desktopBridge.getClientStats();

      this.sendJSON(res, 200, {
        stats: result.stats,
        users: result.users
      });
    } catch (error) {
      console.error('[Clients/Stats] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleRefreshClients(req, res, userId) {
    if (req.method !== 'POST') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Clients/Refresh] Request for user ${userId}`);

      // Call desktop API to refresh cache
      const result = await this.desktopBridge.refreshClientCache();

      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Clients/Refresh] Error:', error);
      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }
      this.send500(res, error.message);
    }
  }

  async handleWebClients(req, res, userId) {
    if (req.method !== 'GET') {
      return this.send400(res, 'Method not allowed');
    }

    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Web/Clients] Request for user ${userId}`);

      // Query database for user's clients
      const query = `
        SELECT
          client_id,
          client_name,
          industry,
          contact_count,
          created_at,
          updated_at
        FROM clients
        WHERE user_id = $1
        ORDER BY client_name
      `;

      const result = await pool.query(query, [userId]);

      console.log(`[Web/Clients] Found ${result.rows.length} clients`);
      this.sendJSON(res, 200, result.rows);
    } catch (error) {
      console.error('[Web/Clients] Error:', error);
      this.send500(res, error.message);
    }
  }

  // ===== EDIT ENDPOINT HANDLERS (Desktop Bridge) =====

  async handleEditTimestampLog(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Edit/TimestampLog] Request for user ${userId}`);

      const { timestamp_id, client_id, client_name, category } = await this.getRequestBody(req);

      if (!timestamp_id) {
        return this.send400(res, 'timestamp_id is required');
      }

      // Call Desktop API to edit the log file
      const editData = {
        timestamp_id,
        client_id,
        client_name,
        category,
        userId
      };

      const result = await this.desktopBridge.editTimestampLog(editData);

      console.log(`[Edit/TimestampLog] Successfully edited timestamp ${timestamp_id}`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Edit/TimestampLog] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  async handleDurationAdjustment(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Edit/DurationAdjustment] Request for user ${userId}`);

      const { batchId, blockId, clientId, clientName, durationDeltaMs, reason, timestamps, gapFillingOperations, blockStartMs, blockEndMs } = await this.getRequestBody(req);

      // Validation
      if (!batchId || !blockId || clientId === undefined || durationDeltaMs === undefined) {
        return this.send400(res, 'Missing required fields: batchId, blockId, clientId, durationDeltaMs');
      }

      console.log(`[Edit/DurationAdjustment] clientId=${clientId}, delta=${durationDeltaMs}ms, timestamps=${timestamps?.length}`);

      // Call Desktop API to save adjustment
      const adjustmentData = {
        batchId,
        blockId,
        clientId,
        clientName,
        durationDeltaMs,
        reason,
        timestamps,
        gapFillingOperations,
        blockStartMs,
        blockEndMs,
        userId
      };

      const result = await this.desktopBridge.saveDurationAdjustment(adjustmentData);

      console.log(`[Edit/DurationAdjustment] Successfully saved adjustment: ${result.editFile}`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Edit/DurationAdjustment] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  // ===== CONFIG ENDPOINT HANDLERS (Desktop Bridge) =====

  async handleGetConfig(req, res, userId, configType) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Config/${configType}] GET request for user ${userId}`);

      const result = await this.desktopBridge.getConfig(configType);

      console.log(`[Config/${configType}] Config retrieved successfully`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error(`[Config/${configType}] Error:`, error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  async handleUpdateConfig(req, res, userId, configType) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Config/${configType}] PATCH request for user ${userId}`);

      const updates = await this.getRequestBody(req);

      const result = await this.desktopBridge.updateConfig(configType, updates);

      console.log(`[Config/${configType}] Config updated successfully`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error(`[Config/${configType}] Error:`, error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  // ===== NOTIFICATION ENDPOINT HANDLERS (Desktop Bridge) =====

  async handleNotificationStatus(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Notifications/Status] Request for user ${userId}`);

      const result = await this.desktopBridge.getNotificationStatus(userId);

      console.log(`[Notifications/Status] Status retrieved successfully`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Notifications/Status] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  async handleNotificationRecent(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Notifications/Recent] Request for user ${userId}`);

      const result = await this.desktopBridge.getRecentNotifications(userId);

      console.log(`[Notifications/Recent] Notifications retrieved successfully`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Notifications/Recent] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  async handleNotificationDismiss(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Notifications/Dismiss] Request for user ${userId}`);

      const body = await this.getRequestBody(req);
      const { notificationId } = JSON.parse(body);

      if (!notificationId) {
        return this.send400(res, 'notificationId is required');
      }

      const result = await this.desktopBridge.dismissNotification(userId, notificationId);

      console.log(`[Notifications/Dismiss] Notification dismissed successfully`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Notifications/Dismiss] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  // ===== TRACKING ENDPOINT HANDLERS (Desktop Bridge) =====

  async handleTrackingToggle(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Tracking/Toggle] Request for user ${userId}`);

      const body = await this.getRequestBody(req);
      const { enabled } = JSON.parse(body);

      if (typeof enabled !== 'boolean') {
        return this.send400(res, 'enabled must be a boolean');
      }

      const result = await this.desktopBridge.toggleTracking(userId, enabled);

      console.log(`[Tracking/Toggle] Tracking ${enabled ? 'enabled' : 'disabled'} successfully`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Tracking/Toggle] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  async handleTrackingStatus(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Tracking/Status] Request for user ${userId}`);

      const result = await this.desktopBridge.trackingStatus();

      console.log(`[Tracking/Status] Status: enabled=${result.tracking_enabled}, active=${result.tracking_active}`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Tracking/Status] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  // ===== SETTINGS ENDPOINT HANDLERS (Desktop Bridge) =====

  async handleGetSettings(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Settings/GET] Request for user ${userId}`);

      const result = await this.desktopBridge.getUserSettings(userId);

      console.log(`[Settings/GET] Settings retrieved successfully`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Settings/GET] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  async handleUpdateSettings(req, res, userId) {
    if (!userId) {
      return this.send401(res, 'Valid authentication token required');
    }

    try {
      console.log(`[Settings/PATCH] Request for user ${userId}`);

      const settingsUpdate = await this.getRequestBody(req);

      const result = await this.desktopBridge.updateUserSettings(userId, settingsUpdate);

      console.log(`[Settings/PATCH] Settings updated successfully`);
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Settings/PATCH] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  /**
   * POST /api/web/settings/domains/add
   * Proxy request to desktop API to add domains
   */
  async handleAddDomains(req, res) {
    try {
      console.log('[Settings/Domains/Add] Proxying request to desktop API');

      const body = await this.getRequestBody(req);
      const authHeader = req.headers.authorization;

      // Forward to desktop API
      const result = await this.desktopBridge.request(
        '/api/desktop/settings/domains/add',
        'POST',
        body,
        { Authorization: authHeader }
      );

      console.log('[Settings/Domains/Add] Successfully added domains');
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Settings/Domains/Add] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  /**
   * POST /api/web/settings/domains/remove
   * Proxy request to desktop API to remove domains
   */
  async handleRemoveDomains(req, res) {
    try {
      console.log('[Settings/Domains/Remove] Proxying request to desktop API');

      const body = await this.getRequestBody(req);
      const authHeader = req.headers.authorization;

      // Forward to desktop API
      const result = await this.desktopBridge.request(
        '/api/desktop/settings/domains/remove',
        'POST',
        body,
        { Authorization: authHeader }
      );

      console.log('[Settings/Domains/Remove] Successfully removed domains');
      this.sendJSON(res, 200, result);
    } catch (error) {
      console.error('[Settings/Domains/Remove] Error:', error);

      if (error.message.includes('Desktop app not running')) {
        return this.send503(res, 'Desktop app is not running');
      }

      this.send500(res, error.message);
    }
  }

  /**
   * Add CORS headers
   */
  addCorsHeaders(req, res) {
    const origin = req.headers.origin;

    if (this.config.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  /**
   * Extract user ID from JWT token
   */
  extractUserIdFromToken(req) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new Error('Missing or invalid authorization header');
    }

    const token = authHeader.substring(7);
    const decoded = jwt.verify(token, this.config.jwtSecret);
    return decoded.userId;
  }

  /**
   * Get request body
   */
  async getRequestBody(req) {
    return new Promise((resolve, reject) => {
      let body = '';
      req.on('data', chunk => body += chunk.toString());
      req.on('end', () => {
        try {
          resolve(body ? JSON.parse(body) : {});
        } catch (error) {
          reject(new Error('Invalid JSON in request body'));
        }
      });
      req.on('error', reject);
    });
  }

  /**
   * Response helpers
   */
  sendJSON(res, statusCode, data) {
    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  }

  send400(res, message) {
    this.sendJSON(res, 400, { success: false, error: message });
  }

  send401(res, message) {
    this.sendJSON(res, 401, { success: false, error: message });
  }

  send404(res, message) {
    this.sendJSON(res, 404, { success: false, error: message });
  }

  send500(res, message) {
    this.sendJSON(res, 500, { success: false, error: message });
  }

  /**
   * Setup graceful shutdown
   */
  setupGracefulShutdown() {
    const shutdownHandler = async (signal) => {
      console.log(`\nReceived ${signal} signal`);
      await this.stop();
      process.exit(0);
    };

    process.on('SIGINT', shutdownHandler);
    process.on('SIGTERM', shutdownHandler);

    process.on('uncaughtException', async (error) => {
      console.error('Uncaught Exception:', error);
      await this.stop();
      process.exit(1);
    });

    process.on('unhandledRejection', async (reason, promise) => {
      console.error('Unhandled Rejection at:', promise, 'reason:', reason);
      await this.stop();
      process.exit(1);
    });
  }
}

// Main execution
async function main() {
  const app = new WebBackendApplication();

  try {
    await app.initialize();
    await app.start();
    app.setupGracefulShutdown();

  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  main();
}

module.exports = { WebBackendApplication };
