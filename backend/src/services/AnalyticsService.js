// src/services/AnalyticsService.js
/**
 * AnalyticsService - Isolated analytics module
 *
 * KEY PRINCIPLES:
 * - ONLY queries the database (PostgreSQL) for data
 * - Does NOT read from local cache, files, or sync state
 * - Does NOT communicate with other services (SyncTriggerManager, ClientService, etc.)
 * - Respects Row-Level Security (RLS) automatically via app.user_id context
 * - Portable: Same code works on local PostgreSQL and AWS RDS + Lambda
 *
 * All analytics logic is self-contained in this class.
 */

class AnalyticsService {
  /**
   * @param {Pool} dbConnection - PostgreSQL connection pool
   * @param {number} userId - Current authenticated user ID
   */
  constructor(dbConnection, userId) {
    this.db = dbConnection;
    this.userId = userId;
    this.userGrades = null;  // Cached after first query
  }

  /**
   * Set the RLS context for the current user
   * Must be called before any query to enforce grade-based access
   */
  async setUserContext() {
    // Note: SET commands don't support parameterized queries in PostgreSQL
    // We sanitize the userId (which should be a number) to prevent SQL injection
    const sanitizedUserId = parseInt(this.userId, 10);
    if (isNaN(sanitizedUserId)) {
      throw new Error('Invalid user ID');
    }
    await this.db.query(`SET LOCAL app.user_id = '${sanitizedUserId}'`);
  }

  /**
   * Get the current user's grades from database
   * Returns array of grades (e.g., ['collaborateur', 'manager'])
   * Cached to avoid repeated queries
   */
  async getUserGrades() {
    if (this.userGrades) {
      return this.userGrades;
    }

    const result = await this.db.query(
      'SELECT grades FROM users WHERE user_id = $1',
      [this.userId]
    );

    if (result.rows.length === 0) {
      throw new Error('User not found');
    }

    this.userGrades = result.rows[0].grades;
    return this.userGrades;
  }

  // ===================================
  // ANALYTICS FUNCTIONS
  // ===================================

  /**
   * Get time breakdown by client
   * Returns hours worked per client with billable/non-billable split
   *
   * @param {string} startDate - ISO date string (e.g., '2025-01-01')
   * @param {string} endDate - ISO date string (e.g., '2025-12-31')
   * @param {string} periodType - 'day', 'week', 'month', 'quarter', 'year'
   * @returns {Array} Client time breakdown with periods
   */
  async getClientTimeBreakdown(startDate, endDate, periodType = 'month') {
    await this.setUserContext();

    // Query database for all timestamps in date range for this specific user
    const result = await this.db.query(`
      SELECT
        timestamp_id,
        client_id,
        client_name,
        user_id,
        user_name,
        process_name,
        start_time,
        end_time,
        duration,
        metadata,
        budget_hours,
        budget_amount,
        hourly_rate,
        year_num,
        month_num,
        week_num,
        quarter_num
      FROM analytics_timestamps_enriched
      WHERE user_id = $1
        AND start_time >= $2::timestamptz
        AND start_time < $3::timestamptz
        AND type = 'active'
      ORDER BY client_id, start_time
    `, [this.userId, startDate, endDate]);

    // Calculate breakdown in JavaScript
    return this.calculateClientBreakdown(result.rows, periodType);
  }

  /**
   * Calculate client time breakdown from raw timestamps
   * Pure function - can be unit tested without database
   */
  calculateClientBreakdown(timestamps, periodType) {
    const breakdown = {};

    for (const ts of timestamps) {
      const clientId = ts.client_id || 'unassigned';
      const clientName = ts.client_name || 'Temps administratif';

      // Initialize client if not exists
      if (!breakdown[clientId]) {
        breakdown[clientId] = {
          client_id: clientId,
          client_name: clientName,
          total_hours: 0,
          billable_hours: 0,
          non_billable_hours: 0,
          timestamp_count: 0,
          budget_hours: ts.budget_hours,
          budget_amount: ts.budget_amount,
          hourly_rate: ts.hourly_rate,
          periods: {}
        };
      }

      // Calculate hours
      const hours = ts.duration / (1000 * 60 * 60);
      const isBillable = ts.metadata?.billable !== false;  // Default to billable

      breakdown[clientId].total_hours += hours;
      breakdown[clientId].timestamp_count++;

      if (isBillable) {
        breakdown[clientId].billable_hours += hours;
      } else {
        breakdown[clientId].non_billable_hours += hours;
      }

      // Group by period
      const periodKey = this.getPeriodKey(ts.start_time, periodType);
      if (!breakdown[clientId].periods[periodKey]) {
        breakdown[clientId].periods[periodKey] = {
          period: periodKey,
          hours: 0,
          billable_hours: 0,
          non_billable_hours: 0,
          timestamp_count: 0
        };
      }

      breakdown[clientId].periods[periodKey].hours += hours;
      breakdown[clientId].periods[periodKey].timestamp_count++;
      if (isBillable) {
        breakdown[clientId].periods[periodKey].billable_hours += hours;
      } else {
        breakdown[clientId].periods[periodKey].non_billable_hours += hours;
      }
    }

    // Convert to array and calculate percentages
    return Object.values(breakdown).map(client => {
      // Calculate budget percentage
      if (client.budget_hours) {
        client.budget_percentage = (client.total_hours / client.budget_hours) * 100;
      }

      // Calculate billable percentage
      if (client.total_hours > 0) {
        client.billable_percentage = (client.billable_hours / client.total_hours) * 100;
      }

      // Calculate estimated revenue
      if (client.hourly_rate) {
        client.estimated_revenue = client.billable_hours * client.hourly_rate;
      }

      // Calculate average session time
      if (client.timestamp_count > 0) {
        client.avg_session_minutes = (client.total_hours * 60) / client.timestamp_count;
      }

      // Convert periods object to sorted array
      client.periods = Object.values(client.periods).sort((a, b) =>
        a.period.localeCompare(b.period)
      );

      return client;
    }).sort((a, b) => b.total_hours - a.total_hours);  // Sort by total hours desc
  }

  /**
   * Get time breakdown by process/application category
   *
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @param {string} periodType - 'day', 'week', 'month', 'quarter', 'year'
   * @returns {Array} Process category breakdown
   */
  async getTimeByProcess(startDate, endDate, periodType = 'month') {
    await this.setUserContext();

    const result = await this.db.query(`
      SELECT
        process_name,
        metadata,
        duration,
        start_time,
        year_num,
        month_num,
        week_num,
        quarter_num
      FROM analytics_timestamps_enriched
      WHERE user_id = $1
        AND start_time >= $2::timestamptz
        AND start_time < $3::timestamptz
        AND type = 'active'
      ORDER BY start_time
    `, [this.userId, startDate, endDate]);

    return this.calculateProcessBreakdown(result.rows, periodType);
  }

  /**
   * Calculate process category breakdown from raw timestamps
   */
  calculateProcessBreakdown(timestamps, periodType) {
    const breakdown = {};
    let totalHours = 0;

    for (const ts of timestamps) {
      const category = this.categorizeProcess(ts.process_name, ts.metadata);
      const hours = ts.duration / (1000 * 60 * 60);
      totalHours += hours;

      // Initialize category if not exists
      if (!breakdown[category]) {
        breakdown[category] = {
          category,
          total_hours: 0,
          timestamp_count: 0,
          percentage: 0,
          periods: {}
        };
      }

      breakdown[category].total_hours += hours;
      breakdown[category].timestamp_count++;

      // Group by period
      const periodKey = this.getPeriodKey(ts.start_time, periodType);
      if (!breakdown[category].periods[periodKey]) {
        breakdown[category].periods[periodKey] = {
          period: periodKey,
          hours: 0,
          timestamp_count: 0
        };
      }

      breakdown[category].periods[periodKey].hours += hours;
      breakdown[category].periods[periodKey].timestamp_count++;
    }

    // Calculate percentages
    const result = Object.values(breakdown).map(cat => {
      cat.percentage = totalHours > 0 ? (cat.total_hours / totalHours) * 100 : 0;
      cat.periods = Object.values(cat.periods).sort((a, b) =>
        a.period.localeCompare(b.period)
      );
      return cat;
    });

    return result.sort((a, b) => b.total_hours - a.total_hours);
  }

  /**
   * Categorize process name into analytics category
   * Maps to user-friendly French category names based on recognized process types
   * Uses metadata category if available, otherwise auto-detects
   */
  categorizeProcess(processName, metadata) {
    // Use metadata category if available
    if (metadata?.category) {
      return metadata.category;
    }

    const nameLower = processName.toLowerCase();

    // Logiciels Comptables - Accounting Software (Quadratus, Cegid, Sage, ACD, EBP, Isacompta, Ciel)
    if (nameLower.includes('quadra') || nameLower.includes('qnet') ||
        nameLower.includes('cegid') || nameLower.includes('sage') ||
        nameLower.includes('acd') || nameLower.includes('ebp') ||
        nameLower.includes('isa') || nameLower.includes('ciel') ||
        nameLower.includes('quickbooks') || nameLower.includes('xero') ||
        nameLower.includes('myob') || nameLower.includes('silae')) {
      return 'Logiciels Comptables';
    }

    // Suite Office - Microsoft Office & LibreOffice (Excel, Word, PowerPoint, Calc, Writer, Impress)
    if (nameLower.includes('excel') || nameLower.includes('calc') ||
        nameLower.includes('word') || nameLower.includes('writer') ||
        nameLower.includes('powerpoint') || nameLower.includes('impress') ||
        (nameLower.includes('libreoffice') && !nameLower.includes('browser'))) {
      return 'Suite Office';
    }

    // Outlook - Email management
    if (nameLower.includes('outlook') || nameLower.includes('thunderbird') ||
        nameLower.includes('protonmail')) {
      return 'Outlook';
    }

    // PDF - Document review
    if (nameLower.includes('pdf') || nameLower.includes('acrobat') ||
        nameLower.includes('foxit') || nameLower.includes('preview')) {
      return 'Révision PDF';
    }

    // Temps Administratif - Teams for calls/meetings
    if (nameLower.includes('teams') || nameLower.includes('zoom') ||
        nameLower.includes('skype') || nameLower.includes('meet') ||
        nameLower.includes('webex') || nameLower.includes('gotomeeting')) {
      return 'Temps Administratif';
    }

    // Navigation Web - Browsers (check domain in metadata for more specific categorization)
    if (nameLower.includes('chrome') || nameLower.includes('firefox') ||
        nameLower.includes('edge') || nameLower.includes('safari') ||
        nameLower.includes('opera') || nameLower.includes('brave')) {
      if (metadata?.domain) {
        return this.categorizeBrowserDomain(metadata.domain);
      }
      return 'Navigation Web';
    }

    return 'Autres';
  }

  /**
   * Categorize browser activity by domain
   * Maps domains to user-friendly French category names
   */
  categorizeBrowserDomain(domain) {
    const domainLower = domain.toLowerCase();

    // Outlook - Email domains
    if (domainLower.includes('gmail.com') || domainLower.includes('outlook.com') ||
        domainLower.includes('outlook.live.com') || domainLower.includes('mail.google.com') ||
        domainLower.includes('webmail') || domainLower.includes('roundcube') ||
        domainLower.includes('zimbra') || domainLower.includes('mail.yahoo.com')) {
      return 'Outlook';
    }

    // Temps Administratif - Communication/meeting domains
    if (domainLower.includes('teams.microsoft.com') || domainLower.includes('zoom.us') ||
        domainLower.includes('meet.google.com') || domainLower.includes('slack.com') ||
        domainLower.includes('discord.com') || domainLower.includes('webex.com')) {
      return 'Temps Administratif';
    }

    // Logiciels Comptables - Accounting software web portals
    if (domainLower.includes('cegid.com') || domainLower.includes('cegid.fr') ||
        domainLower.includes('sage.com') || domainLower.includes('sage.fr') ||
        domainLower.includes('quadratus.fr') || domainLower.includes('silae.fr') ||
        domainLower.includes('ebp.com') || domainLower.includes('isacompta.com')) {
      return 'Logiciels Comptables';
    }

    // Suite Office - Online office suites
    if (domainLower.includes('docs.google.com') || domainLower.includes('sheets.google.com') ||
        domainLower.includes('excel.office.com') || domainLower.includes('onedrive.live.com') ||
        domainLower.includes('sharepoint.com')) {
      return 'Suite Office';
    }

    // Révision PDF / Administrative - Government and administrative domains
    if (domainLower.includes('impots.gouv.fr') || domainLower.includes('net-entreprises.fr') ||
        domainLower.includes('urssaf.fr') || domainLower.includes('service-public.fr') ||
        domainLower.includes('infogreffe.fr') || domainLower.includes('societe.com')) {
      return 'Temps Administratif';
    }

    return 'Navigation Web';  // Uncategorized browser activity
  }

  /**
   * Get productivity metrics (billable vs non-billable time)
   *
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @param {string} periodType - 'day', 'week', 'month', 'quarter', 'year'
   * @returns {Object} Productivity metrics with period breakdown
   */
  async getProductivityMetrics(startDate, endDate, periodType = 'month') {
    await this.setUserContext();

    console.log('[AnalyticsService.getProductivityMetrics] Query params:', { startDate, endDate, periodType, userId: this.userId });

    const result = await this.db.query(`
      SELECT
        duration,
        metadata,
        type,
        start_time,
        year_num,
        month_num,
        week_num,
        quarter_num
      FROM analytics_timestamps_enriched
      WHERE user_id = $1
        AND start_time >= $2::timestamptz
        AND start_time < $3::timestamptz
      ORDER BY start_time
    `, [this.userId, startDate, endDate]);

    console.log('[AnalyticsService.getProductivityMetrics] Query returned:', result.rows.length, 'timestamps');
    if (result.rows.length > 0) {
      console.log('[AnalyticsService.getProductivityMetrics] First timestamp:', result.rows[0].start_time);
      console.log('[AnalyticsService.getProductivityMetrics] Last timestamp:', result.rows[result.rows.length - 1].start_time);
    }

    return this.calculateProductivityMetrics(result.rows, periodType);
  }

  /**
   * Calculate productivity metrics from raw timestamps
   */
  calculateProductivityMetrics(timestamps, periodType) {
    let totalHours = 0;
    let billableHours = 0;
    let nonBillableHours = 0;
    let activeHours = 0;
    let idleHours = 0;
    let timestampCount = 0;
    const periods = {};

    for (const ts of timestamps) {
      const hours = ts.duration / (1000 * 60 * 60);
      const isBillable = ts.metadata?.billable !== false;

      totalHours += hours;
      timestampCount++;

      if (ts.type === 'active') {
        activeHours += hours;
        if (isBillable) {
          billableHours += hours;
        } else {
          nonBillableHours += hours;
        }
      } else {
        idleHours += hours;
      }

      // Group by period
      const periodKey = this.getPeriodKey(ts.start_time, periodType);
      if (!periods[periodKey]) {
        periods[periodKey] = {
          period: periodKey,
          total_hours: 0,
          billable_hours: 0,
          non_billable_hours: 0,
          active_hours: 0,
          idle_hours: 0
        };
      }

      periods[periodKey].total_hours += hours;
      if (ts.type === 'active') {
        periods[periodKey].active_hours += hours;
        if (isBillable) {
          periods[periodKey].billable_hours += hours;
        } else {
          periods[periodKey].non_billable_hours += hours;
        }
      } else {
        periods[periodKey].idle_hours += hours;
      }
    }

    return {
      total_hours: totalHours,
      billable_hours: billableHours,
      non_billable_hours: nonBillableHours,
      active_hours: activeHours,
      idle_hours: idleHours,
      timestamp_count: timestampCount,
      billable_percentage: activeHours > 0 ? (billableHours / activeHours) * 100 : 0,
      active_percentage: totalHours > 0 ? (activeHours / totalHours) * 100 : 0,
      periods: Object.values(periods).sort((a, b) => a.period.localeCompare(b.period))
    };
  }

  /**
   * Get average time per client
   *
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @returns {Array} Average time statistics per client
   */
  async getAvgTimePerClient(startDate, endDate) {
    await this.setUserContext();

    const result = await this.db.query(`
      SELECT
        client_id,
        client_name,
        duration,
        budget_hours,
        budget_amount,
        hourly_rate
      FROM analytics_timestamps_enriched
      WHERE user_id = $1
        AND start_time >= $2::timestamptz
        AND start_time < $3::timestamptz
        AND type = 'active'
        AND client_id IS NOT NULL
      ORDER BY client_id
    `, [this.userId, startDate, endDate]);

    return this.calculateAvgTimePerClient(result.rows);
  }

  /**
   * Calculate average time statistics per client
   */
  calculateAvgTimePerClient(timestamps) {
    const clientStats = {};

    for (const ts of timestamps) {
      const clientId = ts.client_id;
      const hours = ts.duration / (1000 * 60 * 60);

      if (!clientStats[clientId]) {
        clientStats[clientId] = {
          client_id: clientId,
          client_name: ts.client_name,
          total_hours: 0,
          session_count: 0,
          sessions: [],
          budget_hours: ts.budget_hours,
          budget_amount: ts.budget_amount,
          hourly_rate: ts.hourly_rate
        };
      }

      clientStats[clientId].total_hours += hours;
      clientStats[clientId].session_count++;
      clientStats[clientId].sessions.push(hours);
    }

    // Calculate statistics
    return Object.values(clientStats).map(client => {
      client.avg_hours_per_session = client.total_hours / client.session_count;
      client.min_session_hours = Math.min(...client.sessions);
      client.max_session_hours = Math.max(...client.sessions);

      // Calculate median
      const sorted = client.sessions.slice().sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      client.median_session_hours = sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];

      // Budget comparison
      if (client.budget_hours) {
        client.budget_used_percentage = (client.total_hours / client.budget_hours) * 100;
        client.budget_remaining_hours = client.budget_hours - client.total_hours;
      }

      // Remove sessions array from output
      delete client.sessions;

      return client;
    }).sort((a, b) => b.avg_hours_per_session - a.avg_hours_per_session);
  }

  /**
   * Get year-over-year comparison
   * Compares current period to same period last year
   *
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @returns {Object} Year-over-year comparison metrics
   */
  async getYoYComparison(startDate, endDate) {
    await this.setUserContext();

    // Calculate previous year dates
    const start = new Date(startDate);
    const end = new Date(endDate);
    const prevYearStart = new Date(start);
    prevYearStart.setFullYear(start.getFullYear() - 1);
    const prevYearEnd = new Date(end);
    prevYearEnd.setFullYear(end.getFullYear() - 1);

    // Query current year and previous year
    const [currentResult, prevResult] = await Promise.all([
      this.db.query(`
        SELECT client_id, client_name, duration, metadata
        FROM analytics_timestamps_enriched
        WHERE user_id = $1
          AND start_time >= $2::timestamptz
          AND start_time < $3::timestamptz
          AND type = 'active'
      `, [this.userId, startDate, endDate]),
      this.db.query(`
        SELECT client_id, client_name, duration, metadata
        FROM analytics_timestamps_enriched
        WHERE user_id = $1
          AND start_time >= $2::timestamptz
          AND start_time < $3::timestamptz
          AND type = 'active'
      `, [this.userId, prevYearStart.toISOString(), prevYearEnd.toISOString()])
    ]);

    return this.calculateYoYComparison(currentResult.rows, prevResult.rows);
  }

  /**
   * Calculate year-over-year comparison metrics
   */
  calculateYoYComparison(currentTimestamps, prevTimestamps) {
    const current = this.aggregateByClient(currentTimestamps);
    const previous = this.aggregateByClient(prevTimestamps);

    const comparison = [];
    const allClientIds = new Set([...Object.keys(current), ...Object.keys(previous)]);

    for (const clientId of allClientIds) {
      const curr = current[clientId] || { total_hours: 0, billable_hours: 0, client_name: 'Unknown' };
      const prev = previous[clientId] || { total_hours: 0, billable_hours: 0, client_name: curr.client_name };

      const delta_hours = curr.total_hours - prev.total_hours;
      const delta_percentage = prev.total_hours > 0
        ? ((delta_hours / prev.total_hours) * 100)
        : (curr.total_hours > 0 ? 100 : 0);

      comparison.push({
        client_id: clientId,
        client_name: curr.client_name || prev.client_name,
        current_hours: curr.total_hours,
        previous_hours: prev.total_hours,
        delta_hours,
        delta_percentage,
        trend: delta_hours > 0 ? 'up' : delta_hours < 0 ? 'down' : 'stable'
      });
    }

    return comparison.sort((a, b) => Math.abs(b.delta_hours) - Math.abs(a.delta_hours));
  }

  /**
   * Helper: Aggregate timestamps by client
   */
  aggregateByClient(timestamps) {
    const aggregated = {};

    for (const ts of timestamps) {
      const clientId = ts.client_id || 'unassigned';
      const hours = ts.duration / (1000 * 60 * 60);
      const isBillable = ts.metadata?.billable !== false;

      if (!aggregated[clientId]) {
        aggregated[clientId] = {
          client_name: ts.client_name,
          total_hours: 0,
          billable_hours: 0
        };
      }

      aggregated[clientId].total_hours += hours;
      if (isBillable) {
        aggregated[clientId].billable_hours += hours;
      }
    }

    return aggregated;
  }

  // ===================================
  // GRADE-SPECIFIC ANALYTICS (Manager/Senior/Associé only)
  // ===================================

  /**
   * Get team time breakdown (Manager/Senior/Associé only)
   * Shows time breakdown by team member
   *
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @param {string} periodType - 'day', 'week', 'month', 'quarter', 'year'
   * @returns {Array} Team member time breakdown
   */
  async getTeamTimeBreakdown(startDate, endDate, periodType = 'month', teamId = null) {
    await this.setUserContext();
    const grades = await this.getUserGrades();

    // Only users with manager, senior, or associe grades can view team analytics
    const hasElevatedGrade = grades.includes('manager') ||
                            grades.includes('senior') ||
                            grades.includes('associe');

    if (!hasElevatedGrade) {
      throw new Error('Access denied: Team analytics requires manager, senior, or associé grade');
    }

    const isAssocie = grades.includes('associe');

    // Determine which team to filter by
    let effectiveTeamId = teamId;

    // If no teamId provided and user is manager/senior (not associé), filter by their own team
    if (!effectiveTeamId && !isAssocie) {
      const userResult = await this.db.query(`
        SELECT team_id FROM users WHERE user_id = $1
      `, [this.userId]);

      if (userResult.rows.length > 0 && userResult.rows[0].team_id) {
        effectiveTeamId = userResult.rows[0].team_id;
      }
    }

    // Build query with optional team filter
    let query = `
      SELECT
        user_id,
        user_name,
        user_grades,
        user_team_id,
        client_id,
        client_name,
        duration,
        metadata,
        start_time,
        year_num,
        month_num,
        week_num,
        quarter_num
      FROM analytics_timestamps_enriched
      WHERE start_time >= $1::timestamptz
        AND start_time < $2::timestamptz
        AND type = 'active'
    `;

    const params = [startDate, endDate];

    // Add team filter if effectiveTeamId is determined
    if (effectiveTeamId) {
      query += ` AND user_team_id = $3`;
      params.push(parseInt(effectiveTeamId));
    }

    query += ` ORDER BY user_id, start_time`;

    const result = await this.db.query(query, params);

    return this.calculateTeamBreakdown(result.rows, periodType);
  }

  /**
   * Calculate team breakdown from raw timestamps
   */
  calculateTeamBreakdown(timestamps, periodType) {
    const breakdown = {};

    for (const ts of timestamps) {
      const userId = ts.user_id;
      const hours = ts.duration / (1000 * 60 * 60);
      const isBillable = ts.metadata?.billable !== false;

      if (!breakdown[userId]) {
        breakdown[userId] = {
          user_id: userId,
          user_name: ts.user_name,
          user_grades: ts.user_grades,  // Now array instead of single role
          user_team_id: ts.user_team_id,
          total_hours: 0,
          billable_hours: 0,
          non_billable_hours: 0,
          client_count: new Set(),
          timestamp_count: 0,
          periods: {},
          clients: {}
        };
      }

      breakdown[userId].total_hours += hours;
      breakdown[userId].timestamp_count++;
      if (isBillable) {
        breakdown[userId].billable_hours += hours;
      } else {
        breakdown[userId].non_billable_hours += hours;
      }

      if (ts.client_id) {
        breakdown[userId].client_count.add(ts.client_id);

        // Track per-client hours for each user
        if (!breakdown[userId].clients[ts.client_id]) {
          breakdown[userId].clients[ts.client_id] = {
            client_id: ts.client_id,
            client_name: ts.client_name,
            hours: 0
          };
        }
        breakdown[userId].clients[ts.client_id].hours += hours;
      }

      // Group by period
      const periodKey = this.getPeriodKey(ts.start_time, periodType);
      if (!breakdown[userId].periods[periodKey]) {
        breakdown[userId].periods[periodKey] = {
          period: periodKey,
          hours: 0,
          billable_hours: 0
        };
      }
      breakdown[userId].periods[periodKey].hours += hours;
      if (isBillable) {
        breakdown[userId].periods[periodKey].billable_hours += hours;
      }
    }

    // Format output
    return Object.values(breakdown).map(user => {
      user.client_count = user.client_count.size;
      user.billable_percentage = user.total_hours > 0
        ? (user.billable_hours / user.total_hours) * 100
        : 0;
      user.avg_hours_per_client = user.client_count > 0
        ? user.total_hours / user.client_count
        : 0;
      user.periods = Object.values(user.periods).sort((a, b) =>
        a.period.localeCompare(b.period)
      );
      user.clients = Object.values(user.clients).sort((a, b) => b.hours - a.hours);
      return user;
    }).sort((a, b) => b.total_hours - a.total_hours);
  }

  /**
   * Get team activity heatmap - hourly activity visualization for a single day
   * Shows active/idle time per team member broken down by hour of day
   *
   * @param {string} date - ISO date string (YYYY-MM-DD) - single day only
   * @param {number|null} teamId - Team ID filter (for associés)
   * @returns {Array} Team members with hourly activity breakdown
   */
  async getTeamActivityHeatmap(date, teamId = null, timezone = 'Europe/Paris') {
    await this.setUserContext();
    const grades = await this.getUserGrades();

    // Only users with manager, senior, or associe grades can view team analytics
    const hasElevatedGrade = grades.includes('manager') ||
                             grades.includes('senior') ||
                             grades.includes('associe');
    if (!hasElevatedGrade) {
      throw new Error('Access denied: Team analytics require manager, senior, or associé grade');
    }

    // Validate timezone (basic security check)
    const validTimezones = [
      'Europe/Paris', 'Europe/London', 'America/New_York', 'America/Los_Angeles',
      'Asia/Tokyo', 'Asia/Shanghai', 'Australia/Sydney', 'America/Chicago',
      'America/Denver', 'UTC'
    ];
    if (!validTimezones.includes(timezone)) {
      timezone = 'Europe/Paris'; // Default fallback
    }

    // Calculate start and end of the specified day
    const startDate = date; // Start of day (00:00:00)
    // Add 1 day using UTC to avoid timezone conversion issues
    const [year, month, day] = date.split('-').map(Number);
    const nextDay = new Date(Date.UTC(year, month - 1, day + 1)); // month is 0-indexed
    const endDateStr = nextDay.toISOString().split('T')[0];

    // Build WHERE clause for team filtering
    let whereClause = 'WHERE ate.start_time >= $1::timestamptz AND ate.start_time < $2::timestamptz AND ate.type = \'active\'';
    const params = [startDate, endDateStr];

    if (teamId) {
      // Associé viewing specific team
      params.push(teamId);
      whereClause += ` AND ate.user_team_id = $${params.length}`;
    } else if (!grades.includes('associe')) {
      // Manager/Senior viewing their own team
      params.push(this.userId);
      whereClause += ` AND ate.user_team_id = (SELECT team_id FROM users WHERE user_id = $${params.length})`;
    }

    // Query with hour grouping done directly in SQL - simpler and timezone-safe
    // Timestamps are stored in UTC, extract hours in user's selected timezone for display
    // This ensures activity shows at the correct local time (e.g., 8 AM Paris shows as hour 8)
    const result = await this.db.query(`
      SELECT
        ate.user_id,
        ate.user_name,
        EXTRACT(HOUR FROM ate.start_time AT TIME ZONE $${params.length + 1})::INTEGER as hour,
        SUM(CASE WHEN ate.type = 'active' THEN ate.duration ELSE 0 END) as active_duration_ms,
        SUM(CASE WHEN ate.type = 'idle' THEN ate.duration ELSE 0 END) as idle_duration_ms,
        COUNT(*) as timestamp_count
      FROM analytics_timestamps_enriched ate
      ${whereClause}
      GROUP BY ate.user_id, ate.user_name, EXTRACT(HOUR FROM ate.start_time AT TIME ZONE $${params.length + 1})::INTEGER
      ORDER BY ate.user_name, hour
    `, [...params, timezone]);

    // Group by user
    const userMap = {};

    for (const row of result.rows) {
      const userId = row.user_id;
      if (!userMap[userId]) {
        userMap[userId] = {
          user_id: userId,
          user_name: row.user_name,
          total_hours: 0,
          hourly_data: {} // hour -> { active_ms, idle_ms, count }
        };
      }

      const hour = parseInt(row.hour);
      const activeDurationMs = parseInt(row.active_duration_ms) || 0;
      const idleDurationMs = parseInt(row.idle_duration_ms) || 0;

      userMap[userId].hourly_data[hour] = {
        active_ms: activeDurationMs,
        idle_ms: idleDurationMs,
        count: parseInt(row.timestamp_count)
      };

      // Don't add to total yet - we'll recalculate after capping
    }

    // Convert hourly_data to hourly_activity array
    const users = Object.values(userMap).map(user => {
      const hourly_activity = [];
      let totalActiveMinutes = 0;

      // Create entries for all hours that have data
      for (let hour = 0; hour < 24; hour++) {
        if (user.hourly_data[hour]) {
          // Cap at 60 minutes per hour - if multiple timestamps overlap in same hour,
          // the sum can exceed 60 mins, but an hour can only have max 60 mins of activity
          const activeMinutes = Math.min(60, Math.round(user.hourly_data[hour].active_ms / (1000 * 60)));
          const idleMinutes = Math.min(60, Math.round(user.hourly_data[hour].idle_ms / (1000 * 60)));

          totalActiveMinutes += activeMinutes;

          hourly_activity.push({
            hour,
            active_minutes: activeMinutes,
            idle_minutes: idleMinutes,
            timestamp_count: user.hourly_data[hour].count
          });
        }
      }

      return {
        user_id: user.user_id,
        user_name: user.user_name,
        total_hours: totalActiveMinutes / 60, // Convert capped minutes to hours
        hourly_activity
      };
    });

    return users.sort((a, b) => a.user_name.localeCompare(b.user_name));
  }

  /**
   * Get cabinet-wide profitability (Associé only)
   * Calculates revenue, costs (if available from Silae), and profit
   *
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @param {string} periodType - 'day', 'week', 'month', 'quarter', 'year'
   * @returns {Object} Cabinet profitability metrics
   */
  async getCabinetProfitability(startDate, endDate, periodType = 'month') {
    await this.setUserContext();
    const grades = await this.getUserGrades();

    // Only users with associe grade can view cabinet-wide profitability
    if (!grades.includes('associe')) {
      throw new Error('Access denied: Cabinet profitability requires associé grade');
    }

    const result = await this.db.query(`
      SELECT
        ate.user_id,
        ate.user_name,
        ate.user_grades,
        ate.user_team_id,
        t.name as user_team_name,
        ate.client_id,
        ate.client_name,
        ate.duration,
        ate.metadata,
        ate.hourly_rate,
        ate.start_time,
        ate.year_num,
        ate.month_num,
        ate.week_num,
        ate.quarter_num
      FROM analytics_timestamps_enriched ate
      LEFT JOIN teams t ON ate.user_team_id = t.team_id
      WHERE ate.start_time >= $1::timestamptz
        AND ate.start_time < $2::timestamptz
        AND ate.type = 'active'
      ORDER BY ate.start_time
    `, [startDate, endDate]);

    return this.calculateCabinetProfitability(result.rows, periodType);
  }

  /**
   * Calculate cabinet profitability metrics
   */
  calculateCabinetProfitability(timestamps, periodType) {
    let totalRevenue = 0;
    let totalBillableHours = 0;
    let totalNonBillableHours = 0;
    const periods = {};
    const userBreakdown = {};
    const clientBreakdown = {};

    for (const ts of timestamps) {
      const hours = ts.duration / (1000 * 60 * 60);
      const isBillable = ts.metadata?.billable !== false;
      const revenue = isBillable && ts.hourly_rate ? hours * ts.hourly_rate : 0;

      totalRevenue += revenue;

      if (isBillable) {
        totalBillableHours += hours;
      } else {
        totalNonBillableHours += hours;
      }

      // User breakdown
      const userId = ts.user_id;
      if (!userBreakdown[userId]) {
        userBreakdown[userId] = {
          user_id: userId,
          user_name: ts.user_name,
          user_grades: ts.user_grades,
          user_team_id: ts.user_team_id,
          user_team_name: ts.user_team_name,
          revenue: 0,
          billable_hours: 0,
          non_billable_hours: 0
        };
      }
      userBreakdown[userId].revenue += revenue;
      if (isBillable) {
        userBreakdown[userId].billable_hours += hours;
      } else {
        userBreakdown[userId].non_billable_hours += hours;
      }

      // Client breakdown
      const clientId = ts.client_id || 'unassigned';
      if (!clientBreakdown[clientId]) {
        clientBreakdown[clientId] = {
          client_id: clientId,
          client_name: ts.client_name || 'Temps administratif',
          revenue: 0,
          hours: 0
        };
      }
      clientBreakdown[clientId].revenue += revenue;
      clientBreakdown[clientId].hours += hours;

      // Period breakdown
      const periodKey = this.getPeriodKey(ts.start_time, periodType);
      if (!periods[periodKey]) {
        periods[periodKey] = {
          period: periodKey,
          revenue: 0,
          billable_hours: 0,
          non_billable_hours: 0,
          total_hours: 0
        };
      }
      periods[periodKey].revenue += revenue;
      periods[periodKey].total_hours += hours;
      if (isBillable) {
        periods[periodKey].billable_hours += hours;
      } else {
        periods[periodKey].non_billable_hours += hours;
      }
    }

    // Calculate averages and percentages
    const totalHours = totalBillableHours + totalNonBillableHours;
    const avgHourlyRate = totalBillableHours > 0 ? totalRevenue / totalBillableHours : 0;
    const billablePercentage = totalHours > 0 ? (totalBillableHours / totalHours) * 100 : 0;

    // Sort breakdowns
    const topClients = Object.values(clientBreakdown)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);  // Top 10

    const bottomClients = Object.values(clientBreakdown)
      .filter(c => c.revenue > 0)
      .sort((a, b) => a.revenue - b.revenue)
      .slice(0, 10);  // Bottom 10 (least profitable)

    return {
      total_revenue: totalRevenue,
      total_billable_hours: totalBillableHours,
      total_non_billable_hours: totalNonBillableHours,
      total_hours: totalHours,
      avg_hourly_rate: avgHourlyRate,
      billable_percentage: billablePercentage,

      // Placeholder for cost data (requires Silae integration)
      total_salary_cost: null,  // To be integrated with Silae API
      profit: null,  // Revenue - Costs (when costs available)
      profit_margin: null,  // (Profit / Revenue) * 100

      user_breakdown: Object.values(userBreakdown).sort((a, b) => b.revenue - a.revenue),
      top_clients: topClients,
      bottom_clients: bottomClients,
      periods: Object.values(periods).sort((a, b) => a.period.localeCompare(b.period))
    };
  }

  /**
   * Get collaborator workload analysis (Manager/Senior/Associé only)
   * Shows capacity planning and workload distribution
   *
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @returns {Array} Workload analysis per collaborator
   */
  async getCollaboratorWorkload(startDate, endDate, teamId = null) {
    await this.setUserContext();
    const grades = await this.getUserGrades();

    const hasElevatedGrade = grades.includes('manager') ||
                            grades.includes('senior') ||
                            grades.includes('associe');

    if (!hasElevatedGrade) {
      throw new Error('Access denied: Workload analysis requires manager, senior, or associé grade');
    }

    const isAssocie = grades.includes('associe');

    // Determine which team to filter by
    let effectiveTeamId = teamId;

    // If no teamId provided and user is manager/senior (not associé), filter by their own team
    if (!effectiveTeamId && !isAssocie) {
      const userResult = await this.db.query(`
        SELECT team_id FROM users WHERE user_id = $1
      `, [this.userId]);

      if (userResult.rows.length > 0 && userResult.rows[0].team_id) {
        effectiveTeamId = userResult.rows[0].team_id;
      }
    }

    // Build query with optional team filter
    let query = `
      SELECT
        user_id,
        user_name,
        user_grades,
        user_team_id,
        duration,
        date,
        year_num,
        month_num,
        week_num
      FROM analytics_timestamps_enriched
      WHERE start_time >= $1::timestamptz
        AND start_time < $2::timestamptz
        AND type = 'active'
    `;

    const params = [startDate, endDate];

    // Add team filter if effectiveTeamId is determined
    if (effectiveTeamId) {
      query += ` AND user_team_id = $3`;
      params.push(parseInt(effectiveTeamId));
    }

    query += ` ORDER BY user_id, date`;

    const result = await this.db.query(query, params);

    return this.calculateWorkload(result.rows, startDate, endDate);
  }

  /**
   * Calculate workload distribution
   */
  calculateWorkload(timestamps, startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const totalDays = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
    const totalWeeks = Math.ceil(totalDays / 7);

    const userWorkload = {};

    for (const ts of timestamps) {
      const userId = ts.user_id;
      const hours = ts.duration / (1000 * 60 * 60);

      if (!userWorkload[userId]) {
        userWorkload[userId] = {
          user_id: userId,
          user_name: ts.user_name,
          user_grades: ts.user_grades,
          total_hours: 0,
          working_days: new Set(),
          weeks: {}
        };
      }

      userWorkload[userId].total_hours += hours;
      userWorkload[userId].working_days.add(ts.date);

      // Track weekly hours
      const weekKey = `${ts.year_num}-W${String(ts.week_num).padStart(2, '0')}`;
      if (!userWorkload[userId].weeks[weekKey]) {
        userWorkload[userId].weeks[weekKey] = 0;
      }
      userWorkload[userId].weeks[weekKey] += hours;
    }

    // Calculate workload metrics
    return Object.values(userWorkload).map(user => {
      const workingDaysCount = user.working_days.size;
      const avgHoursPerDay = workingDaysCount > 0 ? user.total_hours / workingDaysCount : 0;
      const avgHoursPerWeek = totalWeeks > 0 ? user.total_hours / totalWeeks : 0;

      // Standard work hours in France: 35h/week, 7h/day
      const standardWeeklyHours = 35;
      const standardDailyHours = 7;
      const utilizationRate = (avgHoursPerWeek / standardWeeklyHours) * 100;

      // Weekly variance
      const weeklyHours = Object.values(user.weeks);
      const maxWeeklyHours = Math.max(...weeklyHours, 0);
      const minWeeklyHours = Math.min(...weeklyHours, 0);

      return {
        user_id: user.user_id,
        user_name: user.user_name,
        user_grades: user.user_grades,
        total_hours: user.total_hours,
        working_days_count: workingDaysCount,
        avg_hours_per_day: avgHoursPerDay,
        avg_hours_per_week: avgHoursPerWeek,
        utilization_rate: utilizationRate,
        workload_status: utilizationRate > 110 ? 'overloaded' :
                        utilizationRate > 90 ? 'full' :
                        utilizationRate > 70 ? 'normal' : 'underutilized',
        max_weekly_hours: maxWeeklyHours,
        min_weekly_hours: minWeeklyHours,
        weekly_variance: maxWeeklyHours - minWeeklyHours
      };
    }).sort((a, b) => b.utilization_rate - a.utilization_rate);
  }

  /**
   * Get user timesheets - individual timestamps for timesheet view
   * Returns raw timestamps for the logged-in user only
   *
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @returns {Array} Array of timestamps with client and process info
   */
  async getUserTimesheets(startDate, endDate, minDurationSeconds = null) {
    await this.setUserContext();

    const result = await this.db.query(`
      SELECT
        timestamp_id,
        user_id,
        client_id,
        client_name,
        process_name,
        type,
        start_time,
        end_time,
        duration,
        metadata,
        date
      FROM analytics_timestamps_enriched
      WHERE user_id = $1
        AND start_time >= $2::timestamptz
        AND start_time < $3::timestamptz
        AND type IN ('active', 'idle')
      ORDER BY start_time
    `, [this.userId, startDate, endDate]);

    // Convert rows to timestamp objects
    const timestamps = result.rows.map(row => {
      // The 'date' column from the view is a DATE in Paris timezone
      // We need to extract it as YYYY-MM-DD string
      // PostgreSQL returns it as a Date object, which JavaScript interprets in local timezone
      // To get the actual date value, we need to format it correctly
      let dateStr;
      if (row.date instanceof Date) {
        // The date is already a Date object from PostgreSQL
        // Format it to YYYY-MM-DD using the date's own year/month/day values
        // Use local methods since PostgreSQL already gave us the correct date
        const year = row.date.getFullYear();
        const month = String(row.date.getMonth() + 1).padStart(2, '0');
        const day = String(row.date.getDate()).padStart(2, '0');
        dateStr = `${year}-${month}-${day}`;
      } else {
        // Fallback: parse as string
        dateStr = String(row.date).split('T')[0];
      }

      return {
        id: row.timestamp_id,
        user_id: row.user_id,
        client_id: row.client_id,
        client_name: row.client_name || null,  // Let frontend determine label based on type
        process_type: row.process_name || 'unknown',
        process_name: row.process_name || 'unknown',
        type: row.type,
        start_time: row.start_time,
        end_time: row.end_time,
        duration: row.duration,
        duration_hours: row.duration / (1000 * 60 * 60),
        billable: row.metadata?.billable !== false,
        date: dateStr,
        metadata: row.metadata
      };
    });

    // Merge consecutive timestamps for the same client/process within 5 minutes
    const merged = [];
    const MERGE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes in milliseconds

    // Use the minDuration from parameter (in seconds), convert to milliseconds
    // Default to 60 seconds (1 minute) if not provided
    const MIN_DURATION_MS = (minDurationSeconds !== null && minDurationSeconds !== undefined)
      ? parseInt(minDurationSeconds) * 1000
      : 60 * 1000;

    for (let i = 0; i < timestamps.length; i++) {
      const current = timestamps[i];

      // Check if we can merge with the last merged timestamp
      if (merged.length > 0) {
        const last = merged[merged.length - 1];
        const timeSinceLastEnd = new Date(current.start_time) - new Date(last.end_time);

        // Merge if: same client, same process, and within 5 minutes
        if (last.client_id === current.client_id &&
            last.process_type === current.process_type &&
            timeSinceLastEnd <= MERGE_THRESHOLD_MS &&
            timeSinceLastEnd >= 0) { // Only merge forward, not overlapping

          // Extend the last timestamp
          last.end_time = current.end_time;
          last.duration = new Date(last.end_time) - new Date(last.start_time);
          last.duration_hours = last.duration / (1000 * 60 * 60);
          // Keep the original start timestamp's ID
          continue;
        }
      }

      // If we can't merge, add as new timestamp
      merged.push({ ...current });
    }

    // Filter out merged timestamps that are still shorter than the minimum duration
    const filtered = merged.filter(ts => ts.duration >= MIN_DURATION_MS);

    return filtered;
  }

  // ===================================
  // UTILITY FUNCTIONS
  // ===================================

  /**
   * Get period key for grouping timestamps
   * @param {string|Date} timestamp - ISO timestamp or Date object
   * @param {string} periodType - 'day', 'week', 'month', 'quarter', 'year'
   * @returns {string} Period key (e.g., '2025-10', '2025-Q4', '2025-W42')
   */
  getPeriodKey(timestamp, periodType) {
    const date = new Date(timestamp);

    switch (periodType) {
      case 'day':
        return date.toISOString().split('T')[0]; // "2025-10-16"
      case 'week':
        return `${date.getFullYear()}-W${String(this.getWeekNumber(date)).padStart(2, '0')}`;
      case 'month':
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      case 'quarter':
        return `${date.getFullYear()}-Q${Math.floor(date.getMonth() / 3) + 1}`;
      case 'year':
        return String(date.getFullYear());
      default:
        return date.toISOString().split('T')[0];
    }
  }

  /**
   * Get ISO week number
   * @param {Date} date
   * @returns {number} Week number (1-53)
   */
  getWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  }

  /**
   * Validate date range
   * @param {string} startDate - ISO date string
   * @param {string} endDate - ISO date string
   * @throws {Error} If dates are invalid
   */
  validateDateRange(startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (isNaN(start.getTime())) {
      throw new Error(`Invalid start date: ${startDate}`);
    }

    if (isNaN(end.getTime())) {
      throw new Error(`Invalid end date: ${endDate}`);
    }

    if (start >= end) {
      throw new Error('Start date must be before end date');
    }

    return true;
  }

  /**
   * Get available teams for the user's cabinet
   * @returns {Array} List of teams with team_id and name
   */
  async getAvailableTeams() {
    await this.setUserContext();
    const grades = await this.getUserGrades();

    // Only users with manager, senior, or associe grades can view teams
    const hasElevatedGrade = grades.includes('manager') ||
                            grades.includes('senior') ||
                            grades.includes('associe');

    if (!hasElevatedGrade) {
      throw new Error('Access denied: Team list requires manager, senior, or associé grade');
    }

    // Get the user's cabinet_id
    const userResult = await this.db.query(`
      SELECT cabinet_id FROM users WHERE user_id = $1
    `, [this.userId]);

    if (userResult.rows.length === 0) {
      throw new Error('User not found');
    }

    const cabinetId = userResult.rows[0].cabinet_id;

    // Get all teams for this cabinet
    const teamsResult = await this.db.query(`
      SELECT team_id, name
      FROM teams
      WHERE cabinet_id = $1
      ORDER BY name
    `, [cabinetId]);

    return teamsResult.rows;
  }
}

module.exports = { AnalyticsService };
