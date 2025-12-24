/**
 * DisplayAggregationService - Client-Side Version
 *
 * Aggregates granular timestamps into fixed display blocks for the calendar view.
 * This is a browser-compatible ES6 module port of the backend DisplayAggregationService.
 *
 * Architecture:
 * - Receives granular timestamps from backend (Phase 2.7 filtered)
 * - Groups into fixed time intervals (e.g., 15-minute blocks)
 * - Preserves all underlying timestamps in metadata._underlyingTimestamps
 * - Returns blocks ready for calendar display
 */

export class DisplayAggregationService {
  /**
   * Aggregate timestamps into fixed display blocks
   *
   * @param {Array} timestamps - Granular timestamps from backend
   * @param {Object} config - Display configuration from config/display.json
   * @param {string} timezone - User's timezone (e.g., 'Europe/Paris')
   * @returns {Array} Aggregated time blocks for display
   */
  aggregateTimestamps(timestamps, config, timezone = 'Europe/Paris') {
    if (!timestamps || timestamps.length === 0) {
      return [];
    }

    // Store timezone for use in block creation
    this.timezone = timezone;

    // Find time range
    const startTimes = timestamps.map(ts => new Date(ts.start_time).getTime());
    const endTimes = timestamps.map(ts => new Date(ts.end_time).getTime());
    const earliestTime = Math.min(...startTimes);
    const latestTime = Math.max(...endTimes);

    // Create fixed time blocks
    const blocks = this.createTimeBlocks(
      earliestTime,
      latestTime,
      config.minimalAssignmentMinutes
    );

    // Aggregate timestamps into blocks
    let aggregatedBlocks = blocks.map(block => {
      return this.aggregateBlock(block, timestamps, config);
    }).filter(block => block.hasActivity); // Filter out empty blocks

    // Apply concatenation if enabled
    if (config.enableConcatenation) {
      aggregatedBlocks = this.concatenateBlocks(aggregatedBlocks, config);
    }

    // Transform to frontend display format
    return aggregatedBlocks.map(block => this.transformToDisplayFormat(block));
  }

  /**
   * Create fixed time blocks (e.g., 8:00-8:15, 8:15-8:30)
   */
  createTimeBlocks(startTime, endTime, blockSizeMinutes) {
    const blocks = [];
    const blockSizeMs = blockSizeMinutes * 60 * 1000;

    // Align to hour boundaries
    const startDate = new Date(startTime);
    startDate.setMinutes(0, 0, 0);
    let currentBlockStart = startDate.getTime();

    // Align to block boundaries within the hour
    const minutesIntoHour = new Date(startTime).getMinutes();
    const blockOffset = Math.floor(minutesIntoHour / blockSizeMinutes) * blockSizeMinutes;
    currentBlockStart += blockOffset * 60 * 1000;

    // Go back one block to catch any early timestamps
    currentBlockStart -= blockSizeMs;

    // Create blocks until we pass the end time
    while (currentBlockStart < endTime + blockSizeMs) {
      const blockEnd = currentBlockStart + blockSizeMs;

      blocks.push({
        blockStart: new Date(currentBlockStart).toISOString(),
        blockEnd: new Date(blockEnd).toISOString(),
        blockStartMs: currentBlockStart,
        blockEndMs: blockEnd
      });

      currentBlockStart = blockEnd;
    }

    return blocks;
  }

  /**
   * Aggregate all timestamps within a single time block
   */
  aggregateBlock(block, allTimestamps, config) {
    // Find timestamps that overlap with this block
    const overlappingTimestamps = allTimestamps.filter(ts => {
      const tsStart = new Date(ts.start_time).getTime();
      const tsEnd = new Date(ts.end_time).getTime();
      return tsStart < block.blockEndMs && tsEnd > block.blockStartMs;
    });

    if (overlappingTimestamps.length === 0) {
      return { ...block, hasActivity: false };
    }

    // Categorize and calculate durations
    const stats = {
      totalClient: 0,
      totalAdministrative: 0,
      totalIdle: 0,
      clientBreakdown: {}
    };

    overlappingTimestamps.forEach(ts => {
      const tsStart = Math.max(new Date(ts.start_time).getTime(), block.blockStartMs);
      const tsEnd = Math.min(new Date(ts.end_time).getTime(), block.blockEndMs);
      const overlapDuration = Math.max(0, tsEnd - tsStart);

      const category = this.categorizeTimestamp(ts);

      if (category === 'client') {
        stats.totalClient += overlapDuration;

        const clientId = ts.client_id;
        if (!stats.clientBreakdown[clientId]) {
          stats.clientBreakdown[clientId] = {
            client_id: clientId,
            client_name: ts.client_name,
            duration: 0,
            confidence: ts.match_confidence || ts.confidence || 0,
            timestamps: []
          };
        }

        stats.clientBreakdown[clientId].duration += overlapDuration;
        stats.clientBreakdown[clientId].timestamps.push(ts);
      } else if (category === 'administrative') {
        stats.totalAdministrative += overlapDuration;
      } else if (category === 'idle') {
        stats.totalIdle += overlapDuration;
      }
    });

    // Determine winner
    const winner = this.calculateBlockWinner(stats, config);

    // Calculate true times and other activity
    const trueTimesAndOtherActivity = this.calculateTrueTimesAndOtherActivity(
      winner,
      overlappingTimestamps,
      block
    );

    // Determine _source marker (database vs logs)
    const hasLogsSource = overlappingTimestamps.some(ts => ts._source === 'logs');
    const blockSource = hasLogsSource ? 'logs' : 'database';

    return {
      ...block,
      hasActivity: true,
      displayType: winner.type,
      displayClient: winner.client,
      needsReview: winner.needsReview,
      reviewReason: winner.reviewReason,
      underlyingTimestamps: overlappingTimestamps,
      stats,
      trueStartTime: trueTimesAndOtherActivity.trueStartTime,
      trueEndTime: trueTimesAndOtherActivity.trueEndTime,
      trueDuration: trueTimesAndOtherActivity.trueDuration,
      otherActivityDuration: trueTimesAndOtherActivity.otherActivityDuration,
      otherActivityBreakdown: trueTimesAndOtherActivity.breakdown,
      _source: blockSource
    };
  }

  /**
   * Categorize timestamp (TYPE-FIRST approach)
   */
  categorizeTimestamp(ts) {
    if (ts.type === 'idle') {
      return 'idle';
    }
    if (ts.client_id && ts.client_id > 0) {
      return 'client';
    }
    return 'administrative';
  }

  /**
   * Calculate which client/type wins for display
   */
  calculateBlockWinner(stats, config) {
    const thresholdMs = config.clientPriorityThresholdMinutes * 60 * 1000;

    const eligibleClients = Object.values(stats.clientBreakdown)
      .filter(client => client.duration >= thresholdMs);

    // No eligible clients - choose winner based on duration
    if (eligibleClients.length === 0) {
      // Compare durations: administrative vs idle
      // Winner is whichever has more time
      if (stats.totalAdministrative > stats.totalIdle) {
        return { type: 'administrative', client: null, needsReview: false, reviewReason: null };
      }
      // Idle time wins if it has more duration (or equal)
      return { type: 'idle', client: null, needsReview: false, reviewReason: null };
    }

    if (eligibleClients.length === 1) {
      const winner = eligibleClients[0];
      return {
        type: 'client',
        client: {
          client_id: winner.client_id,
          client_name: winner.client_name,
          confidence: winner.confidence,
          totalDuration: winner.duration
        },
        needsReview: false,
        reviewReason: null
      };
    }

    // Multiple clients - use weighted scoring
    const scoredClients = eligibleClients.map(client => ({
      ...client,
      score: this.calculateWeightedScore(
        client.duration / (60 * 1000),
        client.confidence,
        config
      )
    }));

    scoredClients.sort((a, b) => b.score - a.score);

    const winner = scoredClients[0];
    const runnerUp = scoredClients[1];

    const scoreDiff = Math.abs(winner.score - runnerUp.score);
    const needsReview = scoreDiff <= (config.confidenceReviewThreshold * 100);

    return {
      type: 'client',
      client: {
        client_id: winner.client_id,
        client_name: winner.client_name,
        confidence: winner.confidence,
        totalDuration: winner.duration
      },
      needsReview,
      reviewReason: needsReview
        ? `Multiple clients with similar scores: ${winner.client_name} (${winner.score.toFixed(1)}) vs ${runnerUp.client_name} (${runnerUp.score.toFixed(1)})`
        : null
    };
  }

  /**
   * Calculate weighted score
   */
  calculateWeightedScore(durationMinutes, confidence, config) {
    return (durationMinutes * config.weightDuration) +
           (confidence * 100 * config.weightConfidence);
  }

  /**
   * Concatenate consecutive blocks
   */
  concatenateBlocks(blocks, config) {
    if (!blocks || blocks.length === 0) {
      return blocks;
    }

    const maxGapMs = config.concatenationGapSeconds * 1000;
    const concatenated = [];
    const sortedBlocks = [...blocks].sort((a, b) => a.blockStartMs - b.blockStartMs);

    let currentMerged = null;

    for (const block of sortedBlocks) {
      if (!currentMerged) {
        currentMerged = { ...block };
        continue;
      }

      const gap = block.blockStartMs - currentMerged.blockEndMs;
      const sameType = this.blocksHaveSameType(currentMerged, block);
      const sameClient = this.blocksHaveSameClient(currentMerged, block);
      const sameSource = this.blocksHaveSameSource(currentMerged, block);
      const withinGap = gap <= maxGapMs;

      const currentDate = new Date(currentMerged.blockStart).toISOString().split('T')[0];
      const nextDate = new Date(block.blockStart).toISOString().split('T')[0];
      const sameDay = currentDate === nextDate;

      if (sameDay && withinGap && sameType && sameSource && (currentMerged.displayType !== 'client' || sameClient)) {
        currentMerged = this.mergeBlocks(currentMerged, block);
      } else {
        concatenated.push(currentMerged);
        currentMerged = { ...block };
      }
    }

    if (currentMerged) {
      concatenated.push(currentMerged);
    }

    return concatenated;
  }

  blocksHaveSameType(block1, block2) {
    return block1.displayType === block2.displayType;
  }

  blocksHaveSameClient(block1, block2) {
    const client1Id = block1.displayClient?.client_id;
    const client2Id = block2.displayClient?.client_id;
    if (!client1Id && !client2Id) return true;
    if (!client1Id || !client2Id) return false;
    return client1Id === client2Id;
  }

  blocksHaveSameSource(block1, block2) {
    const source1 = block1._source || 'unknown';
    const source2 = block2._source || 'unknown';
    return source1 === source2;
  }

  /**
   * Merge two blocks
   */
  mergeBlocks(block1, block2) {
    const allTimestamps = [
      ...(block1.underlyingTimestamps || []),
      ...(block2.underlyingTimestamps || [])
    ];

    // Deduplicate by timestamp_id
    const uniqueTimestampsMap = new Map();
    allTimestamps.forEach(ts => {
      uniqueTimestampsMap.set(ts.timestamp_id, ts);
    });
    const mergedTimestamps = Array.from(uniqueTimestampsMap.values());

    const mergedStats = this.mergeStats(block1.stats, block2.stats);

    const mergedBlock = {
      blockStart: block1.blockStart,
      blockEnd: block2.blockEnd,
      blockStartMs: block1.blockStartMs,
      blockEndMs: block2.blockEndMs
    };

    const tempConfig = {
      weightDuration: 0.7,
      weightConfidence: 0.3,
      clientPriorityThresholdMinutes: 0,
      confidenceReviewThreshold: 0.2
    };

    const winner = this.calculateBlockWinner(mergedStats, tempConfig);
    const trueTimesAndOtherActivity = this.calculateTrueTimesAndOtherActivity(
      winner,
      mergedTimestamps,
      mergedBlock
    );

    return {
      blockStart: block1.blockStart,
      blockEnd: block2.blockEnd,
      blockStartMs: block1.blockStartMs,
      blockEndMs: block2.blockEndMs,
      hasActivity: true,
      displayType: winner.type,
      displayClient: winner.client,
      needsReview: block1.needsReview || block2.needsReview,
      reviewReason: block1.reviewReason || block2.reviewReason,
      underlyingTimestamps: mergedTimestamps,
      stats: mergedStats,
      _source: block1._source,
      trueStartTime: trueTimesAndOtherActivity.trueStartTime,
      trueEndTime: trueTimesAndOtherActivity.trueEndTime,
      trueDuration: trueTimesAndOtherActivity.trueDuration,
      otherActivityDuration: trueTimesAndOtherActivity.otherActivityDuration,
      otherActivityBreakdown: trueTimesAndOtherActivity.breakdown
    };
  }

  /**
   * Merge statistics from two blocks
   */
  mergeStats(stats1, stats2) {
    const merged = {
      totalClient: (stats1.totalClient || 0) + (stats2.totalClient || 0),
      totalAdministrative: (stats1.totalAdministrative || 0) + (stats2.totalAdministrative || 0),
      totalIdle: (stats1.totalIdle || 0) + (stats2.totalIdle || 0),
      clientBreakdown: {}
    };

    const allClientIds = new Set([
      ...Object.keys(stats1.clientBreakdown || {}),
      ...Object.keys(stats2.clientBreakdown || {})
    ]);

    for (const clientId of allClientIds) {
      const client1 = stats1.clientBreakdown?.[clientId];
      const client2 = stats2.clientBreakdown?.[clientId];

      if (client1 && client2) {
        merged.clientBreakdown[clientId] = {
          client_id: client1.client_id,
          client_name: client1.client_name,
          duration: client1.duration + client2.duration,
          confidence: Math.max(client1.confidence, client2.confidence),
          timestamps: [...client1.timestamps, ...client2.timestamps]
        };
      } else {
        merged.clientBreakdown[clientId] = client1 || client2;
      }
    }

    return merged;
  }

  /**
   * Calculate true start/end times and other activity
   */
  calculateTrueTimesAndOtherActivity(winner, overlappingTimestamps, block) {
    const result = {
      trueStartTime: null,
      trueEndTime: null,
      trueDuration: 0,
      otherActivityDuration: 0,
      breakdown: {
        administrative: 0,
        idle: 0,
        otherClients: 0
      }
    };

    let winningTimestamps = [];

    if (winner.type === 'client') {
      winningTimestamps = overlappingTimestamps.filter(ts =>
        ts.client_id === winner.client.client_id
      );
    } else if (winner.type === 'administrative') {
      winningTimestamps = overlappingTimestamps.filter(ts =>
        ts.type !== 'idle' && (!ts.client_id || ts.client_id <= 0 || ts.is_administrative)
      );
    } else if (winner.type === 'idle') {
      winningTimestamps = overlappingTimestamps.filter(ts =>
        ts.type === 'idle'
      );
    }

    if (winningTimestamps.length > 0) {
      let earliestStart = Infinity;
      let latestEnd = -Infinity;
      let totalWinningDuration = 0;

      winningTimestamps.forEach(ts => {
        const tsStart = new Date(ts.start_time).getTime();
        const tsEnd = new Date(ts.end_time).getTime();
        const overlapStart = Math.max(tsStart, block.blockStartMs);
        const overlapEnd = Math.min(tsEnd, block.blockEndMs);

        if (overlapEnd > overlapStart) {
          earliestStart = Math.min(earliestStart, tsStart);
          latestEnd = Math.max(latestEnd, tsEnd);
          totalWinningDuration += (overlapEnd - overlapStart);
        }
      });

      if (earliestStart !== Infinity) {
        result.trueStartTime = new Date(earliestStart).toISOString();
        result.trueEndTime = new Date(latestEnd).toISOString();
        result.trueDuration = totalWinningDuration;
      } else {
        result.trueStartTime = block.blockStart;
        result.trueEndTime = block.blockEnd;
        result.trueDuration = 0;
      }
    } else {
      result.trueStartTime = block.blockStart;
      result.trueEndTime = block.blockEnd;
      result.trueDuration = block.blockEndMs - block.blockStartMs;
    }

    // Calculate other activity
    const losingTimestamps = overlappingTimestamps.filter(ts => {
      if (winner.type === 'client') {
        return ts.client_id !== winner.client.client_id;
      } else if (winner.type === 'administrative') {
        return !(ts.client_id === 0 || ts.client_id === null || ts.is_administrative);
      } else if (winner.type === 'idle') {
        return ts.type !== 'idle';
      }
      return false;
    });

    losingTimestamps.forEach(ts => {
      const tsStart = Math.max(new Date(ts.start_time).getTime(), block.blockStartMs);
      const tsEnd = Math.min(new Date(ts.end_time).getTime(), block.blockEndMs);
      const overlapDuration = Math.max(0, tsEnd - tsStart);

      result.otherActivityDuration += overlapDuration;

      if (ts.type === 'idle') {
        result.breakdown.idle += overlapDuration;
      } else if (ts.client_id === 0 || ts.client_id === null || ts.is_administrative) {
        result.breakdown.administrative += overlapDuration;
      } else {
        result.breakdown.otherClients += overlapDuration;
      }
    });

    return result;
  }

  /**
   * Transform aggregated block to frontend display format
   * Maps internal block structure to format expected by page.jsx
   */
  transformToDisplayFormat(block) {
    // Calculate display properties
    const startHour = new Date(block.trueStartTime || block.blockStart).getHours() +
                     new Date(block.trueStartTime || block.blockStart).getMinutes() / 60;
    const duration_ms = new Date(block.trueEndTime).getTime() - new Date(block.trueStartTime).getTime();
    const duration_hours = duration_ms / (1000 * 60 * 60);

    // Determine client info
    let client_name = null;
    let client_id = null;

    if (block.displayType === 'client' && block.displayClient) {
      client_name = block.displayClient.client_name;
      client_id = block.displayClient.client_id;
    } else if (block.displayType === 'administrative') {
      client_name = 'Aucun client suivi';
      client_id = 0;
    } else if (block.displayType === 'idle') {
      client_name = 'Temps inactif';
      client_id = null;
    }

    // Extract date from block start time in user's timezone
    const blockStartDate = new Date(block.blockStart);
    const blockDate = blockStartDate.toLocaleString('en-CA', {
      timeZone: this.timezone || 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).split(',')[0]; // Returns YYYY-MM-DD format

    return {
      // Display identifiers
      id: `block_${block.blockStartMs}`,
      timestamp_id: `block_${block.blockStartMs}`, // For compatibility

      // Client info
      client: client_name,
      client_name,
      client_id,

      // Date properties (CRITICAL for calendar display - in user's timezone)
      date: blockDate,
      tsDateStr: blockDate,

      // Time properties
      start: startHour,
      duration: duration_hours,
      duration_hours,
      start_time: block.blockStart,
      end_time: block.blockEnd,

      // True activity times
      true_start_time: block.trueStartTime,
      true_end_time: block.trueEndTime,
      true_duration: block.trueDuration,

      // Other activity
      other_activity_duration: block.otherActivityDuration,
      other_activity_breakdown: block.otherActivityBreakdown,

      // Display type and client (CRITICAL for live analytics)
      displayType: block.displayType,
      displayClient: block.displayClient,

      // Source and editability
      _source: block._source,
      _editable: block._source === 'logs',

      // Metadata with underlying timestamps
      metadata: {
        _underlyingTimestamps: block.underlyingTimestamps,
        blockStart: block.blockStart,
        blockEnd: block.blockEnd,
        displayType: block.displayType,
        displayClient: block.displayClient,
        needsReview: block.needsReview,
        reviewReason: block.reviewReason,
        stats: block.stats
      },

      // Review flags
      needsReview: block.needsReview,
      reviewReason: block.reviewReason
    };
  }
}

/**
 * Load display configuration (default values if not available)
 */
export function getDefaultDisplayConfig() {
  return {
    minimalAssignmentMinutes: 15,
    clientPriorityThresholdMinutes: 7.5,
    weightDuration: 0.7,
    weightConfidence: 0.3,
    confidenceReviewThreshold: 0.2,
    enableConcatenation: true,
    concatenationGapSeconds: 180,
    categoryPriority: {
      client: 0.5,
      administrative: 0.3,
      idle: 0.2
    }
  };
}
