'use client';

import { useEffect, useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { authAPI, analyticsAPI, syncAPI, timestampsAPI } from '@/lib/api';
import { getUserTimezone, getMinTimestampDuration } from '@/lib/settings';
import Sidebar from '@/components/Sidebar';
import UserMenu from '@/components/UserMenu';
import { useSidebar } from '@/contexts/SidebarContext';
import { DisplayAggregationService, getDefaultDisplayConfig } from '@/lib/aggregation';
import DurationAdjustmentModal from '@/components/cesyumtime/DurationAdjustmentModal';

export default function TimesheetsPage() {
  const router = useRouter();
  const { isExpanded } = useSidebar();
  const [user, setUser] = useState(null);
  const [viewMode, setViewMode] = useState('Semaine');
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [currentWeek, setCurrentWeek] = useState(new Date());
  const [timesheets, setTimesheets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Operating mode: 'view' (database only) or 'edit' (logs + greyed database)
  const [operatingMode, setOperatingMode] = useState('view'); // 'view' | 'edit'

  // Batch validation state (for EDIT mode)
  const [currentBatch, setCurrentBatch] = useState(null); // { batchId, timestamps, validationStatus }
  const [savedEditBatchId, setSavedEditBatchId] = useState(null); // Edit batch ID for apply-to-database
  const [timestampSource, setTimestampSource] = useState('database'); // 'database' or 'logs'

  // Granular timestamps state (NEW - for client-side aggregation)
  const [granularTimestamps, setGranularTimestamps] = useState([]); // Raw timestamps from backend
  const [aggregatedBlocks, setAggregatedBlocks] = useState([]); // Aggregated display blocks

  // Hover expansion state: track which block is being hovered for accordion effect
  const [hoveredBlock, setHoveredBlock] = useState(null); // { dayIndex, timeSlotIndex, blockIndex }

  // Locked expansion state: track blocks that are locked in expanded state (click to lock/unlock)
  const [lockedBlocks, setLockedBlocks] = useState(new Set()); // Set of 'dayIndex-timeSlotIndex-blockIndex' strings

  // Info bubble state: track bubble to show in portal
  const [infoBubble, setInfoBubble] = useState(null); // { block, position: { x, y }, dayIndex }

  // Timeout ref for hover persistence (prevents bubble from disappearing during transition)
  const hoverTimeoutRef = useRef(null);

  // Detail panel state: for viewing and editing underlying timestamps
  const [detailPanelOpen, setDetailPanelOpen] = useState(false);
  const [detailPanelFullscreen, setDetailPanelFullscreen] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState(null); // Full block data
  const [displayTimestamps, setDisplayTimestamps] = useState([]); // Readonly timestamps for viewing

  // Collapsible state for timestamp list
  const [timestampsExpanded, setTimestampsExpanded] = useState(false); // Default: collapsed

  // Highlighted timestamp for timeline click-to-scroll
  const [highlightedTimestampIndex, setHighlightedTimestampIndex] = useState(null);
  const timestampRefs = useRef({}); // Refs for each timestamp card for scrolling

  const timelineRef = useRef(null); // Ref to timeline container for coordinate calculations

  // Pending duration adjustments (before saving to backend)
  const [pendingDurationAdjustments, setPendingDurationAdjustments] = useState([]); // Array of { blockId, clientId, durationDeltaMs, distributionPlan }

  // Duration adjustment modal state
  const [durationModalOpen, setDurationModalOpen] = useState(false);
  const [durationModalData, setDurationModalData] = useState(null); // { client, currentDuration, timestampCount, blockId }

  // Get user's preferred timezone (default: Europe/Paris)
  const userTimezone = getUserTimezone();

  // Helper function to get breakdown of other clients
  // Moved here to be available before useMemo
  const getOtherClientsBreakdown = (timestamps, winner, blockStartMs, blockEndMs) => {
    if (!timestamps || timestamps.length === 0) return [];

    // Group other client timestamps by client_id
    const clientMap = {};

    timestamps.forEach(ts => {
      // Determine if this timestamp is a "losing" timestamp using same logic as recalculateBlockAnalytics
      let isLosingTimestamp = false;

      if (winner.type === 'client') {
        // If winner is a client, exclude that specific client
        isLosingTimestamp = ts.client_id !== winner.client?.client_id;
      } else if (winner.type === 'administrative') {
        // If winner is administrative, exclude administrative timestamps
        isLosingTimestamp = !(ts.client_id === 0 || ts.client_id === null || ts.is_administrative);
      } else if (winner.type === 'idle') {
        // If winner is idle, exclude idle timestamps
        isLosingTimestamp = ts.type !== 'idle';
      }

      // Only include client timestamps (not administrative or idle) in the breakdown
      if (!isLosingTimestamp ||
          ts.type === 'idle' ||
          ts.client_id === 0 ||
          ts.client_id === null ||
          ts.is_administrative) {
        return;
      }

      // Calculate overlap duration
      const tsStart = Math.max(new Date(ts.start_time).getTime(), blockStartMs);
      const tsEnd = Math.min(new Date(ts.end_time).getTime(), blockEndMs);
      const duration = Math.max(0, tsEnd - tsStart);

      if (duration > 0) {
        if (!clientMap[ts.client_id]) {
          clientMap[ts.client_id] = {
            client_id: ts.client_id,
            client_name: ts.client_name || 'Client inconnu',
            duration: 0
          };
        }
        clientMap[ts.client_id].duration += duration;
      }
    });

    // Convert to array and sort by duration (descending)
    return Object.values(clientMap).sort((a, b) => b.duration - a.duration);
  };

  // Get ALL clients breakdown (including winner) for Detail Panel cards
  const getAllClientsBreakdown = (timestamps, winner, blockStartMs, blockEndMs) => {
    if (!timestamps || timestamps.length === 0) return [];

    // Group all client timestamps by client_id
    const clientMap = {};

    timestamps.forEach(ts => {
      // Only include client timestamps (not administrative or idle)
      if (ts.type === 'idle' ||
          ts.client_id === 0 ||
          ts.client_id === null ||
          ts.is_administrative) {
        return;
      }

      // Calculate overlap duration
      const tsStart = Math.max(new Date(ts.start_time).getTime(), blockStartMs);
      const tsEnd = Math.min(new Date(ts.end_time).getTime(), blockEndMs);
      const duration = Math.max(0, tsEnd - tsStart);

      if (duration > 0) {
        if (!clientMap[ts.client_id]) {
          clientMap[ts.client_id] = {
            client_id: ts.client_id,
            client_name: ts.client_name || 'Client inconnu',
            duration: 0,
            isWinner: winner?.type === 'client' && ts.client_id === winner?.client?.client_id
          };
        }
        clientMap[ts.client_id].duration += duration;
      }
    });

    // Convert to array and sort by duration (descending)
    return Object.values(clientMap).sort((a, b) => b.duration - a.duration);
  };

  // Get activity type breakdown for Detail Panel cards
  const getActivityTypeBreakdown = (timestamps, blockStartMs, blockEndMs) => {
    if (!timestamps || timestamps.length === 0) {
      return { clientTime: 0, adminTime: 0, idleTime: 0 };
    }

    let clientTime = 0;
    let adminTime = 0;
    let idleTime = 0;

    timestamps.forEach(ts => {
      // Calculate overlap duration
      const tsStart = Math.max(new Date(ts.start_time).getTime(), blockStartMs);
      const tsEnd = Math.min(new Date(ts.end_time).getTime(), blockEndMs);
      const duration = Math.max(0, tsEnd - tsStart);

      if (duration > 0) {
        if (ts.type === 'idle') {
          idleTime += duration;
        } else if (ts.client_id === 0 || ts.client_id === null || ts.is_administrative) {
          adminTime += duration;
        } else if (ts.client_id > 0) {
          clientTime += duration;
        }
      }
    });

    return { clientTime, adminTime, idleTime };
  };

  // Calculate duration adjustment distribution across timestamps
  // Returns distribution plan or error object
  // NOW WITH OVERLAP PREVENTION: Uses gap-filling strategy when extending timestamps
  const calculateDurationAdjustment = (timestamps, blockId, clientId, durationDeltaMs, blockStartMs, blockEndMs) => {
    // Filter timestamps for this client within block boundaries
    const clientTimestamps = timestamps.filter(ts => {
      if (ts.client_id !== clientId) return false;

      const tsStart = new Date(ts.start_time).getTime();
      const tsEnd = new Date(ts.end_time).getTime();

      // Only include timestamps FULLY within block
      return tsStart >= blockStartMs && tsEnd <= blockEndMs;
    });

    if (clientTimestamps.length === 0) {
      return { error: 'Aucun horodatage trouvé pour ce client dans ce bloc' };
    }

    // Validate adjustment doesn't create negative durations
    const minDuration = Math.min(...clientTimestamps.map(ts => ts.duration));
    const maxRemoval = -(minDuration - 1000); // Keep at least 1 second

    if (durationDeltaMs < maxRemoval) {
      return {
        error: `Impossible de retirer ${formatDuration(Math.abs(durationDeltaMs))}. Retrait maximum : ${formatDuration(Math.abs(maxRemoval))}`,
        maxRemoval
      };
    }

    // === OVERLAP PREVENTION FOR TIME ADDITION ===
    let gapFillingOperations = [];
    let availableGapTime = 0;
    let cappedDelta = durationDeltaMs;

    if (durationDeltaMs > 0) {
      // Sort timestamps by start_time for gap analysis
      const allTimestampsSorted = [...timestamps]
        .map(ts => ({
          ...ts,
          startMs: new Date(ts.start_time).getTime(),
          endMs: new Date(ts.end_time).getTime()
        }))
        .sort((a, b) => a.startMs - b.startMs);

      // For each client timestamp, check if extending would cause overlap
      const sortedClientTimestamps = [...clientTimestamps]
        .map(ts => ({
          ...ts,
          startMs: new Date(ts.start_time).getTime(),
          endMs: new Date(ts.end_time).getTime()
        }))
        .sort((a, b) => a.startMs - b.startMs);

      // Find next timestamp after each client timestamp
      const overlapRisks = [];
      sortedClientTimestamps.forEach(clientTs => {
        const nextTs = allTimestampsSorted.find(ts =>
          ts.startMs > clientTs.endMs && ts.startMs <= blockEndMs
        );

        if (nextTs) {
          const gapToNext = nextTs.startMs - clientTs.endMs;
          overlapRisks.push({
            timestamp: clientTs,
            nextTimestamp: nextTs,
            gapToNext
          });
        }
      });

      // Calculate per-timestamp increase to check if gaps are sufficient
      // Account for remainder distribution - some timestamps get baseDelta + 1
      const count = clientTimestamps.length;
      const baseDelta = Math.floor(durationDeltaMs / count);
      const maxDeltaPerTimestamp = baseDelta + 1; // Maximum increase any single timestamp will receive

      // If ANY gap is too small to accommodate the increase, use gap-filling strategy
      const hasOverlapRisk = overlapRisks.some(risk => risk.gapToNext < maxDeltaPerTimestamp);

      if (hasOverlapRisk) {
        // Calculate available gaps in this block
        const gaps = calculateBlockGaps(timestamps, blockStartMs, blockEndMs);
        availableGapTime = gaps.reduce((sum, gap) => sum + gap.duration, 0);

        console.log('[calculateDurationAdjustment] Overlap risk detected. Available gaps:', gaps.map(g => ({
          start: new Date(g.start).toISOString(),
          end: new Date(g.end).toISOString(),
          duration: g.duration / 1000 + 's'
        })));

        // Cap delta to available gap time
        if (durationDeltaMs > availableGapTime) {
          // User requested more time than available
          return {
            error: `Impossible d'ajouter ${formatDuration(durationDeltaMs)}. Temps non-répertorié disponible : ${formatDuration(availableGapTime)}`,
            availableGapTime,
            gaps
          };
        }

        // Prepare gap-filling operations: CREATE NEW TIMESTAMPS in gaps
        // This prevents overlaps by filling non-repertoried time instead of extending existing timestamps
        const gapsToFill = [...gaps].sort((a, b) => a.start - b.start);
        let remainingDelta = durationDeltaMs;

        gapsToFill.forEach(gap => {
          if (remainingDelta <= 0) return;

          const fillAmount = Math.min(gap.duration, remainingDelta);
          const gapStartMs = gap.start;
          const gapEndMs = gap.start + fillAmount;

          // Generate local timestamp ID (same method as backend Timestamp.generateLocalId())
          const timestamp_id = Date.now() + Math.random();

          // Create NEW timestamp object for this gap
          const newTimestamp = {
            timestamp_id,
            client_id: clientId,
            user_id: user?.user_id || null,
            type: 'active',
            process_name: 'GAP_FILL',
            start_time: new Date(gapStartMs).toISOString(),
            end_time: new Date(gapEndMs).toISOString(),
            duration: fillAmount,
            active: false,
            match_method: 'gap_fill_adjustment',
            match_confidence: 0.75, // Reasonable confidence for user-initiated adjustment
            possible_learning: false, // Synthetic timestamp, not suitable for ML training
            metadata: {
              gapFillInfo: {
                reason: 'duration_adjustment',
                parentBlockId: blockId,
                originalClientId: clientId,
                createdAt: new Date().toISOString(),
                createdBy: user?.user_id || null
              }
            },
            _isGapFill: true, // Frontend flag for visual styling
            _durationAdjusted: true
          };

          gapFillingOperations.push({
            gapStartMs,
            gapEndMs,
            fillDurationMs: fillAmount,
            originalGap: gap,
            newTimestamp
          });

          remainingDelta -= fillAmount;
        });

        // When gap-filling is used, delta goes into NEW timestamps, NOT existing ones
        cappedDelta = 0; // Don't modify existing timestamps
      }
    }

    // Calculate distribution (using capped delta if gap-filling)
    // When gap-filling is used (cappedDelta = 0), existing timestamps are NOT modified
    // When gap-filling is NOT used, distribute delta across existing timestamps
    const count = clientTimestamps.length;
    const baseDelta = Math.floor(cappedDelta / count);
    const remainder = cappedDelta % count;

    // Build distribution plan
    const distributionPlan = {};
    const affectedTimestampIds = [];

    // Only create distribution plan if NOT gap-filling
    if (cappedDelta !== 0) {
      // Sort by start_time - earliest timestamps get remainder
      const sortedTimestamps = [...clientTimestamps].sort((a, b) =>
        new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
      );

      sortedTimestamps.forEach((ts, index) => {
        // First |remainder| timestamps get baseDelta ± 1
        const delta = (index < Math.abs(remainder))
          ? (cappedDelta > 0 ? baseDelta + 1 : baseDelta - 1)
          : baseDelta;

        distributionPlan[ts.timestamp_id] = {
          oldDuration: ts.duration,
          newDuration: ts.duration + delta,
          delta
        };

        affectedTimestampIds.push(ts.timestamp_id);
      });
    }

    return {
      blockId,
      clientId,
      durationDeltaMs: cappedDelta,
      originalDeltaRequested: durationDeltaMs,
      affectedTimestampIds,
      distributionPlan,
      timestamps: clientTimestamps, // Include for API call
      // Gap-filling metadata
      gapFillingUsed: gapFillingOperations.length > 0,
      gapFillingOperations,
      availableGapTime: availableGapTime || null
    };
  };

  /**
   * Calculate non-repertoried time gaps within a timeblock
   * Returns array of gap segments where NO timestamp exists (not even idle)
   *
   * @param {Array} timestamps - Timestamps to analyze
   * @param {number} blockStartMs - Block start time in milliseconds
   * @param {number} blockEndMs - Block end time in milliseconds
   * @returns {Array} - Array of gap segments: [{ start, end, duration }]
   */
  const calculateBlockGaps = (timestamps, blockStartMs, blockEndMs) => {
    if (!timestamps || timestamps.length === 0) {
      // Entire block is a gap
      return [{
        start: blockStartMs,
        end: blockEndMs,
        duration: blockEndMs - blockStartMs
      }];
    }

    // Filter timestamps that overlap with this block
    const overlappingTimestamps = timestamps.filter(ts => {
      const tsStart = new Date(ts.start_time).getTime();
      const tsEnd = new Date(ts.end_time).getTime();
      return tsEnd > blockStartMs && tsStart < blockEndMs;
    });

    if (overlappingTimestamps.length === 0) {
      // No timestamps in block - entire block is a gap
      return [{
        start: blockStartMs,
        end: blockEndMs,
        duration: blockEndMs - blockStartMs
      }];
    }

    // Sort timestamps by start time
    const sortedTimestamps = overlappingTimestamps
      .map(ts => ({
        start: Math.max(new Date(ts.start_time).getTime(), blockStartMs),
        end: Math.min(new Date(ts.end_time).getTime(), blockEndMs)
      }))
      .sort((a, b) => a.start - b.start);

    // Find gaps between timestamps
    const gaps = [];
    let currentPos = blockStartMs;

    sortedTimestamps.forEach(ts => {
      // Gap before this timestamp?
      if (ts.start > currentPos) {
        gaps.push({
          start: currentPos,
          end: ts.start,
          duration: ts.start - currentPos
        });
      }
      // Move position forward (handle overlaps by taking max)
      currentPos = Math.max(currentPos, ts.end);
    });

    // Gap after last timestamp?
    if (currentPos < blockEndMs) {
      gaps.push({
        start: currentPos,
        end: blockEndMs,
        duration: blockEndMs - currentPos
      });
    }

    return gaps;
  };

  // Recalculate block analytics from current editing timestamps
  // Mirrors logic from DisplayAggregationService.calculateTrueTimesAndOtherActivity()
  // Moved here to be available before useMemo
  const recalculateBlockAnalytics = (editingTimestamps, selectedBlock) => {
    if (!editingTimestamps || !selectedBlock) {
      return {
        trueDuration: 0,
        otherActivityBreakdown: { administrative: 0, idle: 0, otherClients: 0 },
        displayType: 'idle',
        winner: null
      };
    }

    // Use start_time/end_time (top-level) not blockStart/blockEnd (which are in metadata)
    const blockStartMs = new Date(selectedBlock.start_time).getTime();
    const blockEndMs = new Date(selectedBlock.end_time).getTime();

    // Filter timestamps that overlap with this block
    const overlappingTimestamps = editingTimestamps.filter(ts => {
      const tsStart = new Date(ts.start_time).getTime();
      const tsEnd = new Date(ts.end_time).getTime();
      return tsEnd > blockStartMs && tsStart < blockEndMs;
    });

    // DEBUG: Log timestamp types and client info
    console.log('[recalculateBlockAnalytics] Overlapping timestamps:', overlappingTimestamps.map(ts => ({
      type: ts.type,
      client_id: ts.client_id,
      client_name: ts.client_name,
      is_administrative: ts.is_administrative,
      duration: (new Date(ts.end_time) - new Date(ts.start_time)) / 1000 + 's'
    })));

    if (overlappingTimestamps.length === 0) {
      return {
        trueDuration: 0,
        otherActivityBreakdown: { administrative: 0, idle: 0, otherClients: 0 },
        displayType: 'idle',
        winner: null
      };
    }

    // STEP 1: Create time segments with priority-based assignment
    // This handles OVERLAPPING timestamps by assigning each millisecond to only ONE category
    // Priority: client (highest confidence) > administrative > idle
    const segments = [];

    // Collect all time points (start and end of each timestamp, clamped to block)
    const timePoints = new Set([blockStartMs, blockEndMs]);
    overlappingTimestamps.forEach(ts => {
      const tsStart = Math.max(new Date(ts.start_time).getTime(), blockStartMs);
      const tsEnd = Math.min(new Date(ts.end_time).getTime(), blockEndMs);
      if (tsStart < tsEnd) {
        timePoints.add(tsStart);
        timePoints.add(tsEnd);
      }
    });

    const sortedTimePoints = Array.from(timePoints).sort((a, b) => a - b);

    // For each segment between time points, determine which category owns it
    for (let i = 0; i < sortedTimePoints.length - 1; i++) {
      const segmentStart = sortedTimePoints[i];
      const segmentEnd = sortedTimePoints[i + 1];
      const segmentDuration = segmentEnd - segmentStart;

      if (segmentDuration <= 0) continue;

      // Find all timestamps that cover this segment
      const coveringTimestamps = overlappingTimestamps.filter(ts => {
        const tsStart = Math.max(new Date(ts.start_time).getTime(), blockStartMs);
        const tsEnd = Math.min(new Date(ts.end_time).getTime(), blockEndMs);
        return tsStart <= segmentStart && tsEnd >= segmentEnd;
      });

      if (coveringTimestamps.length === 0) {
        // Gap in coverage - treat as idle (shouldn't happen if block bounds are correct)
        segments.push({ start: segmentStart, end: segmentEnd, duration: segmentDuration, category: 'idle', clientId: null, clientName: null });
      } else {
        // Priority assignment using configurable weights from display.json
        // Default: client 0.5, administrative 0.3, idle 0.2
        const categoryPriority = getDefaultDisplayConfig().categoryPriority || {
          client: 0.5,
          administrative: 0.3,
          idle: 0.2
        };

        let assignedCategory = 'idle';
        let assignedClientId = null;
        let assignedClientName = null;
        let highestScore = categoryPriority.idle || 0.2;

        coveringTimestamps.forEach(ts => {
          const category = ts.type === 'idle' ? 'idle' :
                          (ts.client_id > 0 ? 'client' : 'administrative');
          const confidence = ts.match_confidence || ts.confidence || 0;

          // Calculate score: base category priority + confidence bonus for clients
          let score = categoryPriority[category] || 0;
          if (category === 'client') {
            // Add confidence as a tie-breaker for multiple clients (scaled to be smaller than category priority)
            score += confidence * 0.1;
          }

          if (score > highestScore) {
            highestScore = score;
            assignedCategory = category;
            if (category === 'client') {
              assignedClientId = ts.client_id;
              assignedClientName = ts.client_name;
            } else {
              assignedClientId = null;
              assignedClientName = null;
            }
          }
        });

        segments.push({
          start: segmentStart,
          end: segmentEnd,
          duration: segmentDuration,
          category: assignedCategory,
          clientId: assignedClientId,
          clientName: assignedClientName
        });
      }
    }

    // STEP 2: Aggregate segments by category (no more double-counting!)
    const categories = {
      idle: { totalDuration: 0, type: 'idle' },
      administrative: { totalDuration: 0, type: 'administrative' },
      clients: {} // { client_id: { client_id, client_name, totalDuration } }
    };

    segments.forEach(seg => {
      if (seg.category === 'idle') {
        categories.idle.totalDuration += seg.duration;
      } else if (seg.category === 'administrative') {
        categories.administrative.totalDuration += seg.duration;
      } else if (seg.category === 'client' && seg.clientId > 0) {
        if (!categories.clients[seg.clientId]) {
          categories.clients[seg.clientId] = {
            client_id: seg.clientId,
            client_name: seg.clientName,
            totalDuration: 0
          };
        }
        categories.clients[seg.clientId].totalDuration += seg.duration;
      }
    });

    // STEP 3: Determine winner (category with MAX duration, excluding idle)
    // FIXED: Idle time should NEVER be the main activity - it's tracked separately
    let winner = null;
    let maxDuration = 0;

    // Check administrative first (ignore idle - we want productive time)
    if (categories.administrative.totalDuration > maxDuration) {
      maxDuration = categories.administrative.totalDuration;
      winner = { type: 'administrative', client: null };
    }

    // Check all clients (these are productive activities)
    Object.values(categories.clients).forEach(clientData => {
      if (clientData.totalDuration > maxDuration) {
        maxDuration = clientData.totalDuration;
        winner = {
          type: 'client',
          client: {
            client_id: clientData.client_id,
            client_name: clientData.client_name
          }
        };
      }
    });

    // Only use idle as winner if there's NO productive time at all
    if (!winner || maxDuration === 0) {
      winner = { type: 'idle', client: null };
    }

    // DEBUG: Log categories and winner (with overlap adjustment)
    const totalCategorizedTime = categories.idle.totalDuration + categories.administrative.totalDuration +
      Object.values(categories.clients).reduce((sum, c) => sum + c.totalDuration, 0);
    console.log('[recalculateBlockAnalytics] Categories (overlap-adjusted):', {
      idle: categories.idle.totalDuration / 1000 + 's',
      administrative: categories.administrative.totalDuration / 1000 + 's',
      clients: Object.fromEntries(
        Object.entries(categories.clients).map(([, data]) => [
          data.client_name,
          data.totalDuration / 1000 + 's'
        ])
      ),
      totalCategorizedTime: totalCategorizedTime / 1000 + 's',
      blockDuration: (blockEndMs - blockStartMs) / 1000 + 's'
    });
    console.log('[recalculateBlockAnalytics] Winner:', winner.type, winner.client?.client_name, maxDuration / 1000 + 's');

    // STEP 4: Calculate trueDuration (winning category's total time)
    const trueDuration = maxDuration;

    // STEP 5: Calculate otherActivityBreakdown (all NON-winning time from segments)
    const result = {
      trueDuration,
      otherActivityBreakdown: {
        administrative: 0,
        idle: 0,
        otherClients: 0
      },
      displayType: winner.type,
      winner
    };

    // Use segments for breakdown (no double-counting)
    segments.forEach(seg => {
      let isLosing = false;

      if (winner.type === 'idle') {
        isLosing = seg.category !== 'idle';
      } else if (winner.type === 'administrative') {
        isLosing = seg.category !== 'administrative';
      } else if (winner.type === 'client') {
        isLosing = seg.category !== 'client' || seg.clientId !== winner.client?.client_id;
      }

      if (isLosing) {
        if (seg.category === 'idle') {
          result.otherActivityBreakdown.idle += seg.duration;
        } else if (seg.category === 'administrative') {
          result.otherActivityBreakdown.administrative += seg.duration;
        } else if (seg.category === 'client') {
          result.otherActivityBreakdown.otherClients += seg.duration;
        }
      }
    });

    // STEP 6: Calculate gap time (time not covered by ANY timestamp)
    const blockTotalDuration = blockEndMs - blockStartMs;
    const coveredTime = totalCategorizedTime;
    const gapTime = Math.max(0, blockTotalDuration - coveredTime);

    result.gapTime = gapTime;

    // DEBUG: Log final result
    const totalAnalyticsTime = result.trueDuration + result.otherActivityBreakdown.administrative +
      result.otherActivityBreakdown.idle + result.otherActivityBreakdown.otherClients;
    console.log('[recalculateBlockAnalytics] Result:', {
      displayType: result.displayType,
      trueDuration: result.trueDuration / 1000 + 's',
      otherActivityBreakdown: {
        administrative: result.otherActivityBreakdown.administrative / 1000 + 's',
        idle: result.otherActivityBreakdown.idle / 1000 + 's',
        otherClients: result.otherActivityBreakdown.otherClients / 1000 + 's'
      },
      gapTime: result.gapTime / 1000 + 's',
      totalAnalyticsTime: totalAnalyticsTime / 1000 + 's',
      blockDuration: (blockEndMs - blockStartMs) / 1000 + 's'
    });

    return result;
  };

  // Live analytics calculation - mirrors backend analytics display
  const liveAnalytics = useMemo(() => {
    if (!selectedBlock || !displayTimestamps || displayTimestamps.length === 0) {
      return null;
    }

    // Apply pending duration adjustments before calculating analytics
    let timestampsForAnalytics = displayTimestamps;
    if (pendingDurationAdjustments.length > 0) {
      const blockId = `${selectedBlock.start_time}_${selectedBlock.end_time}`;
      const blockAdjustments = pendingDurationAdjustments.filter(adj => adj.blockId === blockId);

      if (blockAdjustments.length > 0) {
        // Build adjustment map
        const adjustmentMap = new Map();
        blockAdjustments.forEach(adj => {
          Object.entries(adj.distributionPlan).forEach(([tsId, plan]) => {
            adjustmentMap.set(parseFloat(tsId), plan.delta);
          });
        });

        // Apply adjustments
        timestampsForAnalytics = displayTimestamps.map(ts => {
          const delta = adjustmentMap.get(ts.timestamp_id);
          if (!delta) return ts;

          return {
            ...ts,
            duration: ts.duration + delta,
            end_time: new Date(new Date(ts.end_time).getTime() + delta).toISOString()
          };
        });
      }
    }

    return recalculateBlockAnalytics(timestampsForAnalytics, selectedBlock);
  }, [displayTimestamps, selectedBlock, pendingDurationAdjustments]);

  // Helper to get hour in user's timezone from UTC timestamp
  const getHourInTimezone = (utcDateString, timezone) => {
    try {
      const date = new Date(utcDateString);
      // Use Intl.DateTimeFormat for reliable timezone conversion
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: 'numeric',
        minute: 'numeric',
        hour12: false
      });

      const parts = formatter.formatToParts(date);
      const hour = parseInt(parts.find(p => p.type === 'hour')?.value || '0');
      const minute = parseInt(parts.find(p => p.type === 'minute')?.value || '0');

      return hour + (minute / 60);
    } catch (error) {
      console.error('[Timesheets] Error converting timezone:', error);
      // Fallback to local time
      const date = new Date(utcDateString);
      return date.getHours() + date.getMinutes() / 60;
    }
  };

  // Helper to format date in local timezone (for API requests)
  const formatDateLocal = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Helper to get UTC timestamp for a specific local time in a timezone
  const getUTCTimeForLocalTime = (dateStr, hour, minute, second, ms, timezone) => {
    // Parse the date string (format: YYYY-MM-DD)
    const [year, month, day] = dateStr.split('-').map(Number);

    // Start with a UTC date
    let utcDate = Date.UTC(year, month - 1, day, hour, minute, second, ms);

    // Get how this UTC time appears in the target timezone
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });

    const parts = formatter.formatToParts(new Date(utcDate));
    const tzYear = parseInt(parts.find(p => p.type === 'year').value);
    const tzMonth = parseInt(parts.find(p => p.type === 'month').value);
    const tzDay = parseInt(parts.find(p => p.type === 'day').value);
    const tzHour = parseInt(parts.find(p => p.type === 'hour').value);
    const tzMinute = parseInt(parts.find(p => p.type === 'minute').value);
    const tzSecond = parseInt(parts.find(p => p.type === 'second').value);

    // Calculate the offset: how much do we need to adjust?
    const tzAsUTC = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMinute, tzSecond);
    const offset = utcDate - tzAsUTC;

    // Apply the offset to get the correct UTC time
    return utcDate + offset;
  };

  // Helper to get proper display name based on block/timestamp type
  const getDisplayName = (item) => {
    if (!item) return 'Aucun client suivi';
    if (item.type === 'idle') {
      return 'Temps inactif';
    } else if (item.type === 'administrative') {
      return 'Aucun client suivi';
    } else {
      return item.client || item.client_name || 'Aucun client suivi';
    }
  };

  // Load timesheets data for week
  const loadWeekTimesheets = async (weekDate) => {
    try {
      setLoading(true);
      setError(null);

      const start = new Date(weekDate);
      start.setDate(start.getDate() - start.getDay() + 1); // Monday
      start.setHours(0, 0, 0, 0);

      const end = new Date(start);
      end.setDate(end.getDate() + 7); // Next Monday (exclusive)
      end.setHours(0, 0, 0, 0);

      const startDate = formatDateLocal(start);
      const endDate = formatDateLocal(end);

      // Get minimum duration from settings (in seconds)
      const minDurationSeconds = getMinTimestampDuration();

      console.log('[Timesheets] Fetching data for week:', { startDate, endDate, minDurationSeconds });
      const data = await analyticsAPI.getUserTimesheets(
        startDate,
        endDate,
        minDurationSeconds,
        true // Always use aggregated display
      );

      console.log('═══════════════════════════════════════════════════════════════');
      console.log('[TIMESHEETS LOADED] Received', data.length, 'blocks from backend');
      console.log('═══════════════════════════════════════════════════════════════');

      // Group by date for summary
      const dateGroups = {};
      data.forEach(block => {
        const date = block.date || block.tsDateStr;
        if (!dateGroups[date]) {
          dateGroups[date] = [];
        }
        dateGroups[date].push(block);
      });

      Object.keys(dateGroups).sort().forEach(date => {
        const blocks = dateGroups[date];
        console.log(`\n[${date}] ${blocks.length} blocks`);
        blocks.forEach((block, idx) => {
          console.log(`  [${idx + 1}] ${block.client_name || block.client || '(no client)'} - ${block.displayType || block.type || 'unknown'}`);
          console.log(`      client_id: ${block.client_id}, Duration: ${(block.duration_hours || 0).toFixed(2)}h`);
          console.log(`      Source: ${block._source || 'unknown'}, Editable: ${block._editable || false}`);
          console.log(`      Underlying timestamps: ${block.metadata?._underlyingTimestamps?.length || 0}`);
        });
      });
      console.log('═══════════════════════════════════════════════════════════════\n');

      setTimesheets(data);
    } catch (err) {
      console.error('[Timesheets] Error loading week:', err);
      setError(err.message || 'Erreur lors du chargement des données');
    } finally {
      setLoading(false);
    }
  };

  // Load timesheets data for month
  const loadMonthTimesheets = async (monthDate) => {
    try {
      setLoading(true);
      setError(null);

      // First day of month
      const start = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
      start.setHours(0, 0, 0, 0);

      // First day of next month
      const end = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1);
      end.setHours(0, 0, 0, 0);

      const startDate = formatDateLocal(start);
      const endDate = formatDateLocal(end);

      // Get minimum duration from settings (in seconds)
      const minDurationSeconds = getMinTimestampDuration();

      const data = await analyticsAPI.getUserTimesheets(
        startDate,
        endDate,
        minDurationSeconds,
        true // Always use aggregated display
      );
      setTimesheets(data);
    } catch (err) {
      console.error('[Timesheets] Error loading month:', err);
      setError(err.message || 'Erreur lors du chargement des données');
    } finally {
      setLoading(false);
    }
  };

  // Edit mode handlers
  const handleLoadFromLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      console.log('[Timesheets] Triggering processing pipeline...');

      // Get date range based on current view
      let startDate, endDate;
      if (viewMode === 'Semaine') {
        const start = new Date(currentWeek);
        console.log('[Timesheets] DEBUG - currentWeek:', currentWeek);
        console.log('[Timesheets] DEBUG - start before calc:', start);
        // Get the Monday of the current week (not next week)
        // getDay() returns 0 for Sunday, 1 for Monday, etc.
        const dayOfWeek = start.getDay();
        const daysToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek; // If Sunday, go back 6 days
        start.setDate(start.getDate() + daysToMonday);
        start.setHours(0, 0, 0, 0);
        const end = new Date(start);
        end.setDate(end.getDate() + 6); // 6 days after Monday = Sunday
        console.log('[Timesheets] DEBUG - start after calc:', start);
        console.log('[Timesheets] DEBUG - end after calc:', end);
        startDate = formatDateLocal(start);
        endDate = formatDateLocal(end);
        console.log('[Timesheets] DEBUG - startDate string:', startDate);
        console.log('[Timesheets] DEBUG - endDate string:', endDate);
      } else {
        const start = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
        const end = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
        startDate = formatDateLocal(start);
        endDate = formatDateLocal(end);
      }

      // STEP 1: Load GRANULAR timestamps from backend
      console.log('[Timesheets] DEBUG - Calling syncAPI.triggerProcessing with:', { startDate, endDate });
      const result = await syncAPI.triggerProcessing(startDate, endDate);

      console.log('[Timesheets] Received granular timestamps from backend:', result.stats);
      console.log('[Timesheets] Sample granular timestamp:', result.timestamps[0]);

      // Store granular timestamps
      setGranularTimestamps(result.timestamps);

      // STEP 2: Aggregate client-side for display
      console.log('[Timesheets] Aggregating timestamps client-side...');

      // Get user's timezone setting
      let userTimezone = 'Europe/Paris'; // Default
      try {
        const savedSettings = localStorage.getItem('cesyum_settings');
        if (savedSettings) {
          const settings = JSON.parse(savedSettings);
          userTimezone = settings.timezone || 'Europe/Paris';
        }
      } catch (error) {
        console.warn('[Timesheets] Failed to load timezone setting:', error);
      }

      const aggregator = new DisplayAggregationService();
      const displayConfig = getDefaultDisplayConfig();
      const blocks = aggregator.aggregateTimestamps(result.timestamps, displayConfig, userTimezone);

      console.log('[Timesheets] Client-side aggregation complete:', {
        granularCount: result.timestamps.length,
        blockCount: blocks.length
      });
      console.log('[Timesheets] Sample aggregated block:', blocks[0]);
      console.log('[Timesheets] Sample block underlying timestamps (checking client_name):', blocks[0]?.metadata?._underlyingTimestamps?.slice(0, 5).map(ts => ({
        client_id: ts.client_id,
        client_name: ts.client_name,
        type: ts.type,
        start_time: ts.start_time?.substring(11, 19)
      })));

      // Store aggregated blocks
      setAggregatedBlocks(blocks);

      // Set display blocks (for calendar rendering)
      setTimesheets(blocks);
      setTimestampSource('logs');

      // Update batch state with BOTH granular and aggregated data
      setCurrentBatch({
        batchId: result.batchId,
        granularTimestamps: result.timestamps,  // Raw data
        aggregatedBlocks: blocks,               // Display data
        stats: result.stats
      });

      alert(`Chargé! ${result.stats.total} timestamps granulaires → ${blocks.length} blocs affichés`);
    } catch (error) {
      console.error('[Timesheets] Error loading from logs:', error);
      setError('Erreur lors du traitement des timestamps: ' + (error.message || 'Erreur inconnue'));
      alert('Erreur lors du traitement des timestamps. Voir la console pour plus de détails.');
    } finally {
      setLoading(false);
    }
  };

  const handleValidateAll = async () => {
    if (!currentBatch || !currentBatch.batchId) {
      alert('Aucun batch en cours. Chargez d\'abord les timestamps depuis les logs.');
      return;
    }

    // Get all dates that can be validated (use granular timestamps for date extraction)
    const timestampsForDates = currentBatch.granularTimestamps || currentBatch.timestamps || [];
    const allDates = [...new Set(timestampsForDates.map(ts => ts.date || new Date(ts.start_time).toISOString().split('T')[0]).filter(Boolean))];
    console.log('[Timesheets] All dates from batch:', allDates);
    console.log('[Timesheets] Validation status:', currentBatch.validationStatus);

    if (allDates.length === 0) {
      alert('Aucune date trouvée dans les timestamps.');
      return;
    }

    // Confirm upload
    const confirmed = confirm(
      `Uploader ${allDates.length} journée(s) vers la base de données?\n\n` +
      `Dates concernées:\n${allDates.join(', ')}\n\n` +
      `Les timestamps déjà présents seront automatiquement ignorés (pas de doublons).`
    );
    if (!confirmed) return;

    try {
      const result = await syncAPI.uploadValidatedBatch(currentBatch.batchId, allDates);

      const totalUploaded = Object.values(result.uploadedDays).reduce((sum, day) => sum + day.count, 0);
      alert(`✓ Succès! ${totalUploaded} timestamps uploadés vers la base de données`);

      // Clear batch and reload database timestamps
      setCurrentBatch(null);
      setTimestampSource('database');
      if (viewMode === 'Semaine') {
        loadWeekTimesheets(currentWeek);
      } else {
        loadMonthTimesheets(currentMonth);
      }
    } catch (error) {
      console.error('[Timesheets] Error validating all:', error);
      alert('Erreur lors de la validation: ' + (error.message || 'Erreur inconnue'));
    }
  };


  useEffect(() => {
    const userData = authAPI.getCurrentUser();
    if (!userData) {
      router.push('/login');
      return;
    }
    setUser(userData);

    if (viewMode === 'Semaine') {
      loadWeekTimesheets(currentWeek);
    } else {
      loadMonthTimesheets(currentMonth);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // Reload when week/month changes OR when in VIEW mode
  // Don't auto-reload in EDIT mode to preserve batch state
  useEffect(() => {
    if (user && operatingMode === 'view') {
      if (viewMode === 'Semaine') {
        loadWeekTimesheets(currentWeek);
      } else if (viewMode === 'Mois') {
        loadMonthTimesheets(currentMonth);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentWeek, currentMonth, viewMode, user, operatingMode]);

  // Auto-load logs when entering EDIT mode
  useEffect(() => {
    if (user && operatingMode === 'edit' && timestampSource === 'database') {
      console.log('[Timesheets] Entered EDIT mode - auto-loading logs...');
      handleLoadFromLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operatingMode, user]);

  // Cleanup hover timeout on unmount
  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);


  // Handle opening detail panel to view underlying timestamps
  const handleViewDetails = () => {
    if (!hoveredBlock || !hoveredBlock.block) return;

    const block = hoveredBlock.block;

    // Check if block has underlying timestamps
    if (!block.metadata || !block.metadata._underlyingTimestamps) {
      console.warn('[Timesheets] Block has no underlying timestamps');
      return;
    }

    // Set selected block and clone timestamps for viewing
    setSelectedBlock(block);

    // Merge consecutive timestamps for cleaner viewing experience
    const rawTimestamps = JSON.parse(JSON.stringify(block.metadata._underlyingTimestamps));

    // Clear console and add very visible marker
    console.clear();
    console.log('%c┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓', 'color: #00ff00; font-weight: bold; font-size: 14px;');
    console.log('%c┃     REASSIGNMENT HISTORY - TIMEBLOCK DETAILS OPENED        ┃', 'color: #00ff00; font-weight: bold; font-size: 14px;');
    console.log('%c┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛', 'color: #00ff00; font-weight: bold; font-size: 14px;');
    console.log('\n');
    console.log('╔═══════════════════════════════════════════════════════════════╗');
    console.log('║           EDIT MODE OPENED - REASSIGNMENT HISTORY             ║');
    console.log('╚═══════════════════════════════════════════════════════════════╝');
    console.log('\n[BLOCK OVERVIEW]');
    console.log(`   Display: "${block.client_name || 'No client'}" (ID: ${block.client_id})`);
    console.log(`   Type: ${block.displayType}`);
    console.log(`   Duration: ${block.true_duration ? (block.true_duration / 1000 / 60).toFixed(1) : '?'} minutes`);
    console.log(`   Time: ${new Date(block.start_time).toLocaleTimeString()} → ${new Date(block.end_time).toLocaleTimeString()}`);
    console.log(`\n[UNDERLYING TIMESTAMPS] Total: ${rawTimestamps.length}\n`);

    rawTimestamps.forEach((ts, idx) => {
      const durationMinutes = ((new Date(ts.end_time) - new Date(ts.start_time)) / 1000 / 60).toFixed(1);
      const confidence = (ts.match_confidence || ts.confidence || 0);
      const confidencePercent = (confidence * 100).toFixed(0);

      console.log(`┌─ Timestamp [${idx + 1}/${rawTimestamps.length}] ───────────────────────────────────────┐`);
      console.log(`│ ID: ${ts.timestamp_id}`);
      console.log(`│ Duration: ${durationMinutes} min (${new Date(ts.start_time).toLocaleTimeString()} → ${new Date(ts.end_time).toLocaleTimeString()})`);
      console.log(`│`);
      console.log(`│ CLIENT ASSIGNMENT:`);
      console.log(`│    client_id: ${ts.client_id !== null && ts.client_id !== undefined ? ts.client_id : 'NULL'}`);
      console.log(`│    client_name: "${ts.client_name || '(none)'}"`);
      console.log(`│    confidence: ${confidencePercent}% (${confidence.toFixed(3)})`);
      console.log(`│    type: ${ts.type}`);
      console.log(`│    is_administrative: ${ts.is_administrative || false}`);
      console.log(`│`);

      // Reassignment history section
      // Detect reassignment by either explicit count OR manual edit indicators
      const hasExplicitReassignment = ts.reassignment_count && ts.reassignment_count > 0;
      const hasManualEditIndicators = ts.match_method === 'manual_edit' && ts.edited_via === 'notification';
      const isReassigned = hasExplicitReassignment || hasManualEditIndicators;

      if (isReassigned) {
        console.log(`│ REASSIGNMENT HISTORY:`);

        if (hasExplicitReassignment) {
          console.log(`│    Status: REASSIGNED ${ts.reassignment_count} time(s)`);
        } else {
          console.log(`│    Status: REASSIGNED (legacy format - count not tracked)`);
        }

        console.log(`│    Last reassigned: ${ts.last_reassigned_at || ts.edited_at ? new Date(ts.last_reassigned_at || ts.edited_at).toLocaleString() : 'unknown'}`);
        console.log(`│    Reassigned by (user_id): ${ts.last_reassigned_by || 'unknown'}`);
        console.log(`│`);

        // Check for new array-based history first
        if (ts.metadata?.reassignmentHistory && Array.isArray(ts.metadata.reassignmentHistory)) {
          console.log(`│    COMPLETE CHANGE HISTORY (${ts.metadata.reassignmentHistory.length} change(s)):`);
          console.log(`│`);

          ts.metadata.reassignmentHistory.forEach((change, changeIdx) => {
            const before = change.beforeState;
            const after = change.afterState;
            const durationMin = before.duration ? (before.duration / 1000 / 60).toFixed(1) : '?';

            console.log(`│    ═══ CHANGE #${change.changeNumber} ═══`);
            console.log(`│    When: ${new Date(change.reassignedAt).toLocaleString()}`);
            console.log(`│    By: User ${change.reassignedBy}`);
            console.log(`│    Reason: ${change.reason || 'not specified'}`);
            console.log(`│    Category: ${change.category || 'not specified'}`);
            console.log(`│    Duration: ${durationMin} minutes`);
            console.log(`│`);
            console.log(`│    BEFORE:`);
            console.log(`│       type: ${before.type}`);
            console.log(`│       client_id: ${before.client_id !== null && before.client_id !== undefined ? before.client_id : 'NULL'}`);
            console.log(`│       client_name: "${before.client_name || '(none)'}"`);
            console.log(`│       is_administrative: ${before.is_administrative || false}`);
            console.log(`│       confidence: ${((before.match_confidence || 0) * 100).toFixed(0)}%`);
            console.log(`│`);
            console.log(`│    AFTER:`);
            console.log(`│       type: ${after.type}`);
            console.log(`│       client_id: ${after.client_id !== null && after.client_id !== undefined ? after.client_id : 'NULL'}`);
            console.log(`│       client_name: "${after.client_name || '(none)'}"`);
            console.log(`│       is_administrative: ${after.is_administrative || false}`);
            console.log(`│       confidence: ${((after.match_confidence || 0) * 100).toFixed(0)}%`);

            if (changeIdx < ts.metadata.reassignmentHistory.length - 1) {
              console.log(`│`);
            }
          });

        // Fallback to legacy single reassignmentInfo
        } else if (ts.metadata?.reassignmentInfo) {
          console.log(`│    REASSIGNMENT INFO (legacy single entry):`);
          console.log(`│    Reason: ${ts.metadata.reassignmentInfo.reason || 'not specified'}`);
          console.log(`│    Category: ${ts.metadata.reassignmentInfo.category || 'not specified'}`);

          // Show BEFORE and AFTER states if available
          if (ts.metadata.reassignmentInfo.beforeState && ts.metadata.reassignmentInfo.afterState) {
            const before = ts.metadata.reassignmentInfo.beforeState;
            const after = ts.metadata.reassignmentInfo.afterState;

            console.log(`│`);
            console.log(`│    BEFORE REASSIGNMENT:`);
            console.log(`│       type: ${before.type}`);
            console.log(`│       client_id: ${before.client_id !== null && before.client_id !== undefined ? before.client_id : 'NULL'}`);
            console.log(`│       client_name: "${before.client_name || '(none)'}"`);
            console.log(`│       is_administrative: ${before.is_administrative || false}`);
            console.log(`│       confidence: ${((before.match_confidence || 0) * 100).toFixed(0)}%`);
            console.log(`│`);
            console.log(`│    AFTER REASSIGNMENT:`);
            console.log(`│       type: ${after.type}`);
            console.log(`│       client_id: ${after.client_id !== null && after.client_id !== undefined ? after.client_id : 'NULL'}`);
            console.log(`│       client_name: "${after.client_name || '(none)'}"`);
            console.log(`│       is_administrative: ${after.is_administrative || false}`);
            console.log(`│       confidence: ${((after.match_confidence || 0) * 100).toFixed(0)}%`);
          }

          if (ts.metadata.reassignmentInfo.reassignedAt) {
            console.log(`│    Timestamp: ${new Date(ts.metadata.reassignmentInfo.reassignedAt).toLocaleString()}`);
          }
        }

        // Check for administrative marking (original client before marking as admin)
        if (ts.metadata?.administrativeMarking) {
          console.log(`│`);
          console.log(`│ ADMINISTRATIVE MARKING:`);
          console.log(`│    Original client_id: ${ts.metadata.administrativeMarking.originalClientId}`);
          console.log(`│    Original confidence: ${ts.metadata.administrativeMarking.originalConfidence}`);
          console.log(`│    Marked at: ${new Date(ts.metadata.administrativeMarking.markedAt).toLocaleString()}`);
        }
        console.log(`│`);
      } else {
        console.log(`│ REASSIGNMENT HISTORY: None (original assignment)`);
        console.log(`│`);
      }

      // Match method info
      if (ts.match_method) {
        console.log(`│ Match method: ${ts.match_method}`);
      }
      if (ts.edited_via) {
        console.log(`│ Edited via: ${ts.edited_via}`);
      }
      if (ts.edited_at) {
        console.log(`│ Edited at: ${new Date(ts.edited_at).toLocaleString()}`);
      }

      console.log(`└──────────────────────────────────────────────────────────────┘\n`);
    });

    const mergedTimestamps = mergeConsecutiveTimestamps(rawTimestamps);
    console.log(`\n[MERGED FOR DISPLAY] Total: ${mergedTimestamps.length}\n`);
    mergedTimestamps.forEach((ts, idx) => {
      const durationMinutes = ((new Date(ts.end_time) - new Date(ts.start_time)) / 1000 / 60).toFixed(1);
      console.log(`  [${idx + 1}] client_id: ${ts.client_id}, client_name: "${ts.client_name || '(none)'}", duration: ${durationMinutes}min, merged: ${ts._mergedCount || 1} timestamp(s)`);
    });
    console.log('\n╚═══════════════════════════════════════════════════════════════╝\n');

    setDisplayTimestamps(mergedTimestamps);

    // Open panel and close hover bubble
    setDetailPanelOpen(true);
    setDetailPanelFullscreen(false);
    setHoveredBlock(null);

    console.log('[Timesheets] Detail panel opened for block:', {
      client: block.client_name || 'Administrative',
      start: block.start_time,
      end: block.end_time,
      timestampCount: block.metadata._underlyingTimestamps.length,
      mergedCount: mergedTimestamps.length,
      displayType: block.displayType,
      type: block.type,
      true_duration: block.true_duration,
      other_activity_breakdown: block.other_activity_breakdown
    });
  };

  // Helper function to merge consecutive timestamps for cleaner editing
  const mergeConsecutiveTimestamps = (timestamps) => {
    if (!timestamps || timestamps.length === 0) return [];

    // Sort by confidence DESC (highest first), then by start_time ASC
    const sortedByConfidence = [...timestamps].sort((a, b) => {
      const confA = a.match_confidence || a.confidence || 0;
      const confB = b.match_confidence || b.confidence || 0;
      // Sort DESC (highest confidence first)
      if (confB !== confA) return confB - confA;
      // Then by start_time ASC for chronological order
      return new Date(a.start_time).getTime() - new Date(b.start_time).getTime();
    });

    // Re-sort by start_time for merging (keeping confidence info)
    const sorted = [...sortedByConfidence].sort((a, b) =>
      new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
    );

    const merged = [];
    let currentGroup = null;

    sorted.forEach((ts, idx) => {
      if (!currentGroup) {
        // Start new group - initialize metadata structure
        currentGroup = {
          ...ts,
          _mergedCount: 1,
          metadata: ts.metadata ? { ...ts.metadata } : {}
        };
        return;
      }

      // Check if this timestamp can be merged with current group
      const currentEndMs = new Date(currentGroup.end_time).getTime();
      const tsStartMs = new Date(ts.start_time).getTime();
      const gap = tsStartMs - currentEndMs;

      const sameClient = (currentGroup.client_id || 0) === (ts.client_id || 0);
      const sameType = currentGroup.type === ts.type;
      const sameAdminStatus = (currentGroup.is_administrative || false) === (ts.is_administrative || false);
      const smallGap = gap <= 5000; // 5 seconds or less

      if (sameClient && sameType && sameAdminStatus && smallGap) {
        // Merge into current group - extend end_time and update duration
        currentGroup.end_time = ts.end_time;
        currentGroup.duration = new Date(currentGroup.end_time).getTime() -
                                new Date(currentGroup.start_time).getTime();
        currentGroup._mergedCount = (currentGroup._mergedCount || 1) + 1;

        // Keep highest confidence (max)
        const currentConf = currentGroup.match_confidence || currentGroup.confidence || 0;
        const tsConf = ts.match_confidence || ts.confidence || 0;
        if (tsConf > currentConf) {
          if (ts.match_confidence) currentGroup.match_confidence = ts.match_confidence;
          if (ts.confidence) currentGroup.confidence = ts.confidence;
        }

        // Merge process types (comma-separated unique with Set deduplication)
        if (ts.process_type && ts.process_type !== currentGroup.process_type) {
          const processSet = new Set([
            ...(currentGroup.process_type || '').split(',').map(p => p.trim()).filter(Boolean),
            ...(ts.process_type || '').split(',').map(p => p.trim()).filter(Boolean)
          ]);
          currentGroup.process_type = Array.from(processSet).join(', ');
        }

        // MERGE SEARCHABLE STRINGS (deduplicated, highest confidence first)
        if (!currentGroup.metadata) currentGroup.metadata = {};
        const mergedStrings = new Set();

        // Add from highest confidence timestamp first (use sortedByConfidence order)
        // Since we're merging ts into currentGroup, prioritize currentGroup if it has higher confidence
        const orderedForMerge = currentConf >= tsConf
          ? [currentGroup, ts]
          : [ts, currentGroup];

        orderedForMerge.forEach(timestamp => {
          (timestamp.metadata?.searchableStrings || []).forEach(str => {
            if (str && typeof str === 'string') {
              mergedStrings.add(str.trim());
            }
          });
        });
        currentGroup.metadata.searchableStrings = Array.from(mergedStrings);

        // MERGE EXTRACTED DATA (deduplicated arrays)
        const mergedExtracted = {};
        orderedForMerge.forEach(timestamp => {
          const extracted = timestamp.metadata?.extractedData || {};
          Object.keys(extracted).forEach(key => {
            if (!mergedExtracted[key]) mergedExtracted[key] = new Set();
            (extracted[key] || []).forEach(val => {
              if (val !== null && val !== undefined) {
                const cleanVal = (typeof val === 'string') ? val.trim() : val;
                if (cleanVal !== '') {
                  mergedExtracted[key].add(cleanVal);
                }
              }
            });
          });
        });
        // Convert Sets back to Arrays
        currentGroup.metadata.extractedData = Object.fromEntries(
          Object.entries(mergedExtracted).map(([k, v]) => [k, Array.from(v)])
        );

        // Preserve other metadata fields from highest confidence timestamp
        ['domain', 'url', 'title', 'fileName', 'filePath', 'networkPath'].forEach(field => {
          if (ts.metadata?.[field] && !currentGroup.metadata[field]) {
            currentGroup.metadata[field] = ts.metadata[field];
          }
        });
      } else {
        // Cannot merge - save current group and start new one
        merged.push(currentGroup);
        currentGroup = {
          ...ts,
          _mergedCount: 1,
          metadata: ts.metadata ? { ...ts.metadata } : {}
        };
      }
    });

    // Don't forget the last group
    if (currentGroup) {
      merged.push(currentGroup);
    }

    console.log(`[Timesheets] Merged ${timestamps.length} timestamps into ${merged.length} groups`);
    return merged;
  };

  // Handle closing detail panel
  const handleCloseDetailPanel = () => {
    setDetailPanelOpen(false);
    setDetailPanelFullscreen(false);
    setSelectedBlock(null);
    setDisplayTimestamps([]);
  };

  // Toggle fullscreen mode for detail panel
  const handleToggleFullscreen = () => {
    setDetailPanelFullscreen(!detailPanelFullscreen);
  };

  // Get current block index and navigation state
  const getCurrentBlockIndex = () => {
    if (!selectedBlock || !timesheets || timesheets.length === 0) return -1;
    return timesheets.findIndex(block =>
      block.start_time === selectedBlock.start_time &&
      block.end_time === selectedBlock.end_time &&
      (block.client_id || 0) === (selectedBlock.client_id || 0)
    );
  };

  const canNavigatePrev = () => {
    const currentIndex = getCurrentBlockIndex();
    return currentIndex > 0;
  };

  const canNavigateNext = () => {
    const currentIndex = getCurrentBlockIndex();
    return currentIndex >= 0 && currentIndex < timesheets.length - 1;
  };

  // Navigate to previous/next block
  const handleNavigateBlock = (direction) => {
    if (!selectedBlock || !timesheets || timesheets.length === 0) return;

    // Find current block index in timesheets array
    const currentIndex = getCurrentBlockIndex();

    if (currentIndex === -1) {
      console.warn('[Navigation] Could not find current block in timesheets');
      return;
    }

    // Calculate next index
    const nextIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;

    // Check boundaries - if at edge, navigate to next/previous week
    if (nextIndex < 0) {
      // At beginning of week - go to previous week
      console.log('[Navigation] At beginning of week, navigating to previous week...');
      handleCloseDetailPanel();
      goToPreviousWeek();
      alert('Navigation vers la semaine précédente. Ouvrez le dernier bloc de cette semaine pour continuer.');
      return;
    }

    if (nextIndex >= timesheets.length) {
      // At end of week - go to next week
      console.log('[Navigation] At end of week, navigating to next week...');
      handleCloseDetailPanel();
      goToNextWeek();
      alert('Navigation vers la semaine suivante. Ouvrez le premier bloc de cette semaine pour continuer.');
      return;
    }

    const nextBlock = timesheets[nextIndex];

    // Check if next block has underlying timestamps
    if (!nextBlock.metadata || !nextBlock.metadata._underlyingTimestamps) {
      console.warn('[Navigation] Next block has no underlying timestamps');
      // Try to skip to the next block that has timestamps
      const step = direction === 'next' ? 1 : -1;
      for (let i = nextIndex + step; i >= 0 && i < timesheets.length; i += step) {
        const candidateBlock = timesheets[i];
        if (candidateBlock.metadata && candidateBlock.metadata._underlyingTimestamps) {
          // Found a valid block, navigate to it
          // Determine panel mode based on block source
          const isReadOnly = candidateBlock._source === 'database';
          setDetailPanelMode(isReadOnly ? 'readonly' : 'editable');

          setSelectedBlock(candidateBlock);

          // Merge consecutive timestamps for cleaner editing
          const rawTimestamps = JSON.parse(JSON.stringify(candidateBlock.metadata._underlyingTimestamps));
          const mergedTimestamps = mergeConsecutiveTimestamps(rawTimestamps);
          setEditingTimestamps(mergedTimestamps);

          setHasUnsavedChanges(false);
          setSelectedIndices(new Set());
          setHistory([mergedTimestamps]);
          setHistoryIndex(0);
          return;
        }
      }
      // No valid block found in current week
      if (direction === 'next') {
        handleCloseDetailPanel();
        goToNextWeek();
        alert('Aucun bloc avec horodatages dans cette semaine. Navigation vers la semaine suivante.');
      } else {
        handleCloseDetailPanel();
        goToPreviousWeek();
        alert('Aucun bloc avec horodatages dans cette semaine. Navigation vers la semaine précédente.');
      }
      return;
    }

    // Update to new block
    setSelectedBlock(nextBlock);

    // Merge consecutive timestamps for cleaner viewing
    const rawTimestamps = JSON.parse(JSON.stringify(nextBlock.metadata._underlyingTimestamps));
    const mergedTimestamps = mergeConsecutiveTimestamps(rawTimestamps);
    setDisplayTimestamps(mergedTimestamps);

    console.log('[Navigation] Navigated to block:', {
      direction,
      client: nextBlock.client_name || 'Administrative',
      start: nextBlock.start_time,
      timestampCount: nextBlock.metadata._underlyingTimestamps.length
    });
  };

  // === TIMESTAMP EDITING HANDLERS ===
  // === TIMELINE CLICK-TO-SCROLL HANDLER ===

  const handleTimelineTimestampClick = (index) => {
    // Auto-expand collapsible section if it's collapsed
    if (!timestampsExpanded) {
      setTimestampsExpanded(true);
    }

    // Highlight the timestamp
    setHighlightedTimestampIndex(index);

    // Scroll to the corresponding timestamp card
    const timestampElement = timestampRefs.current[index];
    if (timestampElement) {
      // Small delay to allow expansion animation to complete before scrolling
      setTimeout(() => {
        timestampElement.scrollIntoView({
          behavior: 'smooth',
          block: 'center'
        });
      }, timestampsExpanded ? 0 : 300); // Only delay if expanding
    }

    // Clear highlight after animation
    setTimeout(() => {
      setHighlightedTimestampIndex(null);
    }, 2000);
  };

  // Handle client card click to open duration adjustment modal
  const handleClientCardClick = (client) => {
    if (operatingMode !== 'edit') return; // Only allow in edit mode

    const blockId = `${selectedBlock.start_time}_${selectedBlock.end_time}`;
    const blockStartMs = new Date(selectedBlock.start_time).getTime();
    const blockEndMs = new Date(selectedBlock.end_time).getTime();

    // Filter timestamps for this client
    const clientTimestamps = displayTimestamps.filter(ts => {
      if (ts.client_id !== client.client_id) return false;
      const tsStart = new Date(ts.start_time).getTime();
      const tsEnd = new Date(ts.end_time).getTime();
      return tsStart >= blockStartMs && tsEnd <= blockEndMs;
    });

    setDurationModalData({
      client,
      currentDuration: client.duration,
      timestampCount: clientTimestamps.length,
      blockId,
      blockStartMs,
      blockEndMs
    });
    setDurationModalOpen(true);
  };

  // Handle duration adjustment confirmation from modal
  const handleDurationAdjustmentConfirm = async (adjustment) => {
    const { clientId, clientName, durationDeltaMs, blockId } = adjustment;

    // Get block boundaries from durationModalData
    const { blockStartMs, blockEndMs } = durationModalData;

    // Calculate distribution plan
    const distributionResult = calculateDurationAdjustment(
      displayTimestamps,
      blockId,
      clientId,
      durationDeltaMs,
      blockStartMs,
      blockEndMs
    );

    if (distributionResult.error) {
      console.error('[DurationAdjustment] Error:', distributionResult.error);
      // TODO: Show error toast
      return;
    }

    // Batch validation before API call
    if (!currentBatch || !currentBatch.batchId) {
      console.error('[DurationAdjustment] No active batch found', {
        hasCurrentBatch: !!currentBatch,
        batchId: currentBatch?.batchId,
        currentBatchKeys: currentBatch ? Object.keys(currentBatch) : []
      });
      // TODO: Show error toast - "Aucun lot actif. Veuillez traiter les données d'abord."
      return;
    }

    // Debug logging for API call
    console.log('[DurationAdjustment] API Call Debug:', {
      batchId: currentBatch.batchId,
      blockId,
      clientId,
      clientName,
      durationDeltaMs,
      timestampsCount: distributionResult.timestamps?.length,
      hasCurrentBatch: !!currentBatch,
      distributionResultKeys: Object.keys(distributionResult),
      gapFillingUsed: distributionResult.gapFillingUsed || false,
      gapOperationsCount: distributionResult.gapFillingOperations?.length || 0,
      affectedTimestampIds: distributionResult.affectedTimestampIds?.length || 0
    });

    try {
      // Call API to save adjustment
      const data = await timestampsAPI.saveDurationAdjustment({
        batchId: currentBatch.batchId,
        blockId,
        clientId,
        clientName,
        durationDeltaMs,
        reason: 'user_bulk_adjustment',
        timestamps: distributionResult.timestamps,
        // NEW: Pass gap-filling operations with full timestamp objects
        gapFillingOperations: distributionResult.gapFillingOperations || [],
        // NEW: Pass block boundaries for backend validation
        blockStartMs,
        blockEndMs
      });

      // Add to pending adjustments for immediate UI update
      setPendingDurationAdjustments(prev => [
        ...prev,
        {
          blockId,
          clientId,
          durationDeltaMs,
          distributionPlan: data.distributionPreview || {},
          gapFillingOperations: distributionResult.gapFillingOperations || [],
          gapFillingUsed: distributionResult.gapFillingUsed || false
        }
      ]);

      console.log('[DurationAdjustment] Saved successfully:', data);
      // TODO: Show success toast
    } catch (error) {
      console.error('[DurationAdjustment] Failed to save:', {
        errorMessage: error.message,
        errorName: error.name,
        errorStack: error.stack,
        isAxiosError: error.isAxiosError,
        axiosResponse: error.response ? {
          status: error.response.status,
          statusText: error.response.statusText,
          data: error.response.data
        } : null,
        axiosRequest: error.request ? {
          url: error.request.url,
          method: error.request.method
        } : null,
        config: error.config ? {
          url: error.config.url,
          method: error.config.method,
          data: error.config.data
        } : null
      });
      // TODO: Show error toast
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-gray-600">Chargement...</div>
      </div>
    );
  }

  // === HELPER FUNCTIONS ===

  // Format duration in milliseconds to "Xh Ymin" format
  const formatDuration = (durationMs, options = {}) => {
    const { alwaysShowSeconds = false, showSecondsWhenSmall = false } = options;

    const totalSeconds = Math.floor(durationMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    // Always show min + sec (for timestamp details)
    if (alwaysShowSeconds) {
      if (hours > 0) {
        return `${hours}h ${minutes}min ${seconds}s`;
      } else if (minutes > 0) {
        return `${minutes}min ${seconds}s`;
      } else {
        return `${seconds}s`;
      }
    }

    // Show seconds only when < 1 minute (for main panels/hover boxes)
    if (showSecondsWhenSmall && minutes === 0 && hours === 0) {
      return `${seconds}s`;
    }

    // Default: minutes/hours only
    const totalMinutes = Math.round(durationMs / 60000);
    const roundedHours = Math.floor(totalMinutes / 60);
    const roundedMinutes = totalMinutes % 60;

    if (roundedHours === 0) {
      return `${roundedMinutes}min`;
    } else if (roundedMinutes === 0) {
      return `${roundedHours}h`;
    } else {
      return `${roundedHours}h ${roundedMinutes}min`;
    }
  };

  // Format time with user's configured timezone (from settings)
  const formatTime = (date, includeSeconds = true) => {
    // Get user's timezone preference from localStorage
    let userTimezone = 'Europe/Paris'; // Default fallback
    try {
      const savedSettings = localStorage.getItem('cesyum_settings');
      if (savedSettings) {
        const settings = JSON.parse(savedSettings);
        userTimezone = settings.timezone || 'Europe/Paris';
      }
    } catch (error) {
      console.warn('[Timesheets] Failed to load timezone setting:', error);
    }

    const options = {
      timeZone: userTimezone,
      hour: '2-digit',
      minute: '2-digit',
      ...(includeSeconds && { second: '2-digit' })
    };
    return date.toLocaleString('fr-FR', options);
  };

  // Get day-boundary adjusted timestamp for display
  // Returns: { displayStart, displayEnd, displayDuration, crossesPreviousDay, crossesNextDay, isOriginalFull }
  const getDayBoundaryAdjustedTimestamp = (ts, blockDate) => {
    const originalStart = new Date(ts.start_time);
    const originalEnd = new Date(ts.end_time);

    // Get user's configured timezone
    let userTimezone = 'Europe/Paris';
    try {
      const savedSettings = localStorage.getItem('cesyum_settings');
      if (savedSettings) {
        const settings = JSON.parse(savedSettings);
        userTimezone = settings.timezone || 'Europe/Paris';
      }
    } catch (error) {
      console.warn('[Timesheets] Failed to load timezone setting:', error);
    }

    // SIMPLE APPROACH: Work entirely in the user's timezone
    // Convert the original timestamps to the user's timezone date/time components
    const getDateComponents = (date) => {
      const str = date.toLocaleString('en-US', {
        timeZone: userTimezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      });
      // Format: "MM/DD/YYYY, HH:mm:ss"
      const parts = str.split(', ');
      const [month, day, year] = parts[0].split('/');
      const [hour, minute, second] = parts[1].split(':');
      return { year, month, day, hour, minute, second };
    };

    const startComponents = getDateComponents(originalStart);
    const endComponents = getDateComponents(originalEnd);

    // IMPORTANT: Pad month and day to ensure proper YYYY-MM-DD format
    const startDate = `${startComponents.year}-${startComponents.month.padStart(2, '0')}-${startComponents.day.padStart(2, '0')}`;
    const endDate = `${endComponents.year}-${endComponents.month.padStart(2, '0')}-${endComponents.day.padStart(2, '0')}`;

    // Get the block's date for day boundary calculations
    const blockDateStr = typeof blockDate === 'string'
      ? blockDate.split('T')[0]
      : ts.date || startDate; // Use timestamp's start date if no block date

    const [blockYear, blockMonth, blockDay] = blockDateStr.split('-');
    const normalizedBlockDate = `${blockYear}-${blockMonth.padStart(2, '0')}-${blockDay.padStart(2, '0')}`;

    // Calculate day boundaries (midnight to midnight) in the user's timezone
    // SIMPLER APPROACH: Just construct the midnight/end times and let the clamping logic handle it

    // Create Date objects representing midnight and end-of-day
    // Parse as UTC by adding 'Z', which gives us a baseline
    const dayStartUTC = new Date(`${blockYear}-${blockMonth}-${blockDay}T00:00:00.000Z`);
    const dayEndUTC = new Date(`${blockYear}-${blockMonth}-${blockDay}T23:59:59.999Z`);

    // Get UTC timestamp for a specific local time in the user's timezone
    // CORRECT IMPLEMENTATION: Use Date string parsing with timezone
    const getUTCTimeForLocalMidnight = (year, month, day, hour, minute, second, ms, timezone) => {
      // Create an ISO-like string representing the LOCAL time in the target timezone
      const localTimeStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;

      // Parse this string as if it were in the target timezone
      // We use toLocaleString to get the UTC offset, then construct the UTC time
      const testDate = new Date(localTimeStr + 'Z'); // Parse as UTC first
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      });

      // Find what time in the target timezone equals our desired local time
      // We need to find the UTC time that, when converted to the timezone, gives us the desired local time

      // Start with a date in UTC
      let utcDate = Date.UTC(parseInt(year), parseInt(month) - 1, parseInt(day), hour, minute, second, ms);

      // Get how this UTC time appears in the target timezone
      const parts = formatter.formatToParts(new Date(utcDate));
      const tzYear = parseInt(parts.find(p => p.type === 'year').value);
      const tzMonth = parseInt(parts.find(p => p.type === 'month').value);
      const tzDay = parseInt(parts.find(p => p.type === 'day').value);
      const tzHour = parseInt(parts.find(p => p.type === 'hour').value);
      const tzMinute = parseInt(parts.find(p => p.type === 'minute').value);
      const tzSecond = parseInt(parts.find(p => p.type === 'second').value);

      // Calculate the offset: how much do we need to adjust?
      const tzAsUTC = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMinute, tzSecond);
      const offset = utcDate - tzAsUTC;

      // Apply the offset to get the correct UTC time
      return new Date(utcDate + offset);
    };

    const dayStart = getUTCTimeForLocalMidnight(blockYear, blockMonth, blockDay, 0, 0, 0, 0, userTimezone);
    const dayEnd = getUTCTimeForLocalMidnight(blockYear, blockMonth, blockDay, 23, 59, 59, 999, userTimezone);

    // DEBUG: ALWAYS log to understand what's happening
    console.log('[getDayBoundaryAdjustedTimestamp] ═══ DEBUG START ═══');
    console.log('  Original timestamp:', {
      startISO: originalStart.toISOString(),
      endISO: originalEnd.toISOString(),
      startMs: originalStart.getTime(),
      endMs: originalEnd.getTime()
    });
    console.log('  Day boundaries:', {
      dayStartISO: dayStart.toISOString(),
      dayEndISO: dayEnd.toISOString(),
      dayStartMs: dayStart.getTime(),
      dayEndMs: dayEnd.getTime(),
      blockDateStr: normalizedBlockDate,
      userTimezone
    });
    console.log('  Comparisons:', {
      'originalStart < dayStart': originalStart.getTime() < dayStart.getTime(),
      'originalEnd > dayEnd': originalEnd.getTime() > dayEnd.getTime(),
      'diff (originalStart - dayStart) seconds': (originalStart.getTime() - dayStart.getTime()) / 1000,
      'diff (originalEnd - dayEnd) seconds': (originalEnd.getTime() - dayEnd.getTime()) / 1000
    });

    // CORRECT CROSS-DAY DETECTION: Check if timestamp crosses midnight boundaries
    // This must happen AFTER dayStart/dayEnd are calculated in the user's timezone
    const crossesPreviousDay = originalStart.getTime() < dayStart.getTime();
    const crossesNextDay = originalEnd.getTime() > dayEnd.getTime();

    console.log('  Cross-day flags:', { crossesPreviousDay, crossesNextDay });
    console.log('[getDayBoundaryAdjustedTimestamp] ═══ DEBUG END ═══');

    // CRITICAL: Check if timestamp overlaps the viewing day at all
    // If timestamp is completely BEFORE or AFTER the viewing day, clamping will produce negative duration
    if (originalEnd.getTime() < dayStart.getTime()) {
      // Timestamp is completely BEFORE viewing day
      return {
        displayStart: originalStart,
        displayEnd: originalEnd,
        displayDuration: 0, // Zero duration since it's not visible on this day
        crossesPreviousDay: true,
        crossesNextDay: false,
        isOriginalFull: false,
        originalStart,
        originalEnd,
        _outsideViewingDay: 'before'
      };
    }

    if (originalStart.getTime() > dayEnd.getTime()) {
      // Timestamp is completely AFTER viewing day
      return {
        displayStart: originalStart,
        displayEnd: originalEnd,
        displayDuration: 0, // Zero duration since it's not visible on this day
        crossesPreviousDay: false,
        crossesNextDay: true,
        isOriginalFull: false,
        originalStart,
        originalEnd,
        _outsideViewingDay: 'after'
      };
    }

    // Timestamp overlaps the viewing day - apply clamping
    const displayStart = new Date(Math.max(originalStart.getTime(), dayStart.getTime()));
    const displayEnd = new Date(Math.min(originalEnd.getTime(), dayEnd.getTime()));

    // Calculate duration ONLY for the portion within this day
    const displayDuration = displayEnd.getTime() - displayStart.getTime();
    const isOriginalFull = !crossesPreviousDay && !crossesNextDay;

    return {
      displayStart,
      displayEnd,
      displayDuration,
      crossesPreviousDay,
      crossesNextDay,
      isOriginalFull,
      originalStart,
      originalEnd
    };
  };

  // === WEEK VIEW HELPERS ===
  const getWeekDates = () => {
    const start = new Date(currentWeek);
    // Get Monday of the current week
    // getDay() returns 0 for Sunday, 1 for Monday, etc.
    // For Sunday (0), we want to go back 6 days to get Monday
    const dayOfWeek = start.getDay();
    const daysToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    start.setDate(start.getDate() + daysToMonday);
    start.setHours(0, 0, 0, 0);

    const dates = [];
    for (let i = 0; i < 7; i++) { // Monday to Sunday (full week)
      const date = new Date(start);
      date.setDate(date.getDate() + i); // Add i days to the date copy
      dates.push(date);
    }
    return dates;
  };

  const goToPreviousWeek = () => {
    const newDate = new Date(currentWeek);
    newDate.setDate(newDate.getDate() - 7);
    setCurrentWeek(newDate);
  };

  const goToNextWeek = () => {
    const newDate = new Date(currentWeek);
    newDate.setDate(newDate.getDate() + 7);
    setCurrentWeek(newDate);
  };

  // Calculate dynamic time range based on actual data (earliest to latest in 15min blocks)
  // IMPORTANT: Must consider CLAMPED blocks (blocks after day-boundary processing)
  const calculateTimeRange = () => {
    if (!timesheets || timesheets.length === 0) {
      // Default to 8am-8pm if no data
      return { startHour: 8, endHour: 20 };
    }

    let earliestHour = 24;
    let latestHour = 0;

    // Process blocks for each day in the week to get their clamped positions
    const weekDatesForCalc = getWeekDates();
    weekDatesForCalc.forEach(date => {
      const dayBlocks = getTimeBlocksForDay(date);
      dayBlocks.forEach(block => {
        // block.start and block.duration are already clamped to day boundaries
        const blockEnd = block.start + block.duration;
        earliestHour = Math.min(earliestHour, Math.floor(block.start));
        latestHour = Math.max(latestHour, Math.ceil(blockEnd));
      });
    });

    // Clamp to valid day boundaries (0-24)
    earliestHour = Math.max(0, earliestHour);
    latestHour = Math.min(24, latestHour);

    // Add 1 hour padding on each side for better visibility, respecting day boundaries
    earliestHour = Math.max(0, earliestHour - 1);
    // Ensure we can show up to 23:59 by allowing endHour to be 24 (exclusive)
    latestHour = Math.min(24, latestHour + 1);

    return { startHour: earliestHour, endHour: latestHour };
  };

  const getTimeBlocksForDay = (date) => {
    // Backend already groups by Paris timezone in the 'date' field
    // We need to match the calendar day (local browser) with the backend's Paris date
    // Convert the calendar date to what it would be in Paris timezone
    const dateStr = formatDateLocal(date);

    console.log('[Timesheets] Looking for blocks on:', dateStr);

    const blocks = timesheets
      .filter(ts => {
        // Show timestamp if it overlaps with this calendar day
        // A timestamp should appear on a day if:
        // 1. It starts on this day (ts.date === dateStr), OR
        // 2. It ends on this day (end_time falls within this day), OR
        // 3. It spans across this day (starts before, ends after)

        const tsStartDate = typeof ts.date === 'string' ? ts.date : ts.date;

        // Get end date of timestamp in user timezone
        const tsEndDate = new Date(ts.end_time).toLocaleDateString('en-CA', { timeZone: userTimezone });

        // Check if timestamp overlaps with this calendar day
        const startsOnThisDay = tsStartDate === dateStr;
        const endsOnThisDay = tsEndDate === dateStr;
        const spansThisDay = tsStartDate < dateStr && tsEndDate > dateStr;

        const matches = startsOnThisDay || endsOnThisDay || spansThisDay;

        if (timesheets.length > 0 && date.getDay() === 1) { // Debug Monday only
          console.log('[Timesheets] Comparing:', {
            tsStartDate,
            tsEndDate,
            dateStr,
            startsOnThisDay,
            endsOnThisDay,
            spansThisDay,
            matches,
            ts
          });
        }

        return matches;
      })
      .map(ts => {
        // Calculate viewing day's midnight in UTC (for the user's timezone)
        const viewingDayMidnightUTC = getUTCTimeForLocalTime(dateStr, 0, 0, 0, 0, userTimezone);
        const viewingDayEndUTC = getUTCTimeForLocalTime(dateStr, 23, 59, 59, 999, userTimezone);

        // Get timestamp start and end in milliseconds
        const tsStartMs = new Date(ts.start_time).getTime();
        const tsEndMs = new Date(ts.end_time).getTime();

        // Calculate hours from viewing day's midnight (can be negative for previous day)
        const startHourRelative = (tsStartMs - viewingDayMidnightUTC) / (1000 * 60 * 60);
        const endHourRelative = (tsEndMs - viewingDayMidnightUTC) / (1000 * 60 * 60);

        // Clamp to day boundaries [0, 24]
        const clampedStartHour = Math.max(0, Math.min(24, startHourRelative));
        const clampedEndHour = Math.max(0, Math.min(24, endHourRelative));
        const clampedDuration = clampedEndHour - clampedStartHour;

        // Debug logging for cross-day timestamps
        if (startHourRelative < 0 || endHourRelative > 24) {
          console.log('[Timesheets] Clamped cross-day timestamp:', {
            dateStr,
            client: ts.client_name,
            original: {
              start: ts.start_time,
              end: ts.end_time,
              startHour: startHourRelative.toFixed(2),
              endHour: endHourRelative.toFixed(2),
              duration: ts.duration_hours
            },
            clamped: {
              startHour: clampedStartHour.toFixed(2),
              endHour: clampedEndHour.toFixed(2),
              duration: clampedDuration.toFixed(2)
            }
          });
        }

        // Clean, minimal color scheme - matching monthly view aesthetic
        let bgColor, hoverBgColor, textColor;

        if (!ts.billable) {
          // Non-billable: Subtle gray
          bgColor = 'bg-gray-100';
          hoverBgColor = 'bg-gray-200';
          textColor = 'text-gray-700';
        } else {
          // Billable: Clean, soft colors
          const clientHash = (ts.client_name || '').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
          const colorSchemes = [
            { bg: 'bg-blue-50', hover: 'bg-blue-100', text: 'text-blue-900' },
            { bg: 'bg-indigo-50', hover: 'bg-indigo-100', text: 'text-indigo-900' },
            { bg: 'bg-teal-50', hover: 'bg-teal-100', text: 'text-teal-900' },
            { bg: 'bg-cyan-50', hover: 'bg-cyan-100', text: 'text-cyan-900' },
            { bg: 'bg-purple-50', hover: 'bg-purple-100', text: 'text-purple-900' },
          ];
          const scheme = colorSchemes[clientHash % colorSchemes.length];
          bgColor = scheme.bg;
          hoverBgColor = scheme.hover;
          textColor = scheme.text;
        }

        return {
          id: ts.id,
          client: ts.client_name,
          client_id: ts.client_id,
          process: ts.process_type,
          start: clampedStartHour,
          duration: clampedDuration,
          start_time: ts.start_time,
          end_time: ts.end_time,
          // NEW: True times and other activity
          true_start_time: ts.true_start_time,
          true_end_time: ts.true_end_time,
          true_duration: ts.true_duration,
          other_activity_duration: ts.other_activity_duration,
          other_activity_breakdown: ts.other_activity_breakdown,
          _source: ts._source,
          bgColor,
          hoverBgColor,
          textColor,
          billable: ts.billable,
          metadata: ts.metadata,
          // CRITICAL: Preserve display properties for live analytics
          displayType: ts.displayType,
          displayClient: ts.displayClient
        };
      })
      .sort((a, b) => a.start - b.start); // Sort by start time

    // Detect overlaps and add column information
    const processedBlocks = [];
    blocks.forEach((block) => {
      // Find overlapping blocks that have already been processed
      const overlapping = processedBlocks.filter(pb => {
        const pbEnd = pb.start + pb.duration;
        const blockEnd = block.start + block.duration;
        return (block.start < pbEnd && blockEnd > pb.start);
      });

      // Assign column based on overlaps
      const usedColumns = overlapping.map(pb => pb.column || 0);
      let column = 0;
      while (usedColumns.includes(column)) {
        column++;
      }

      processedBlocks.push({
        ...block,
        column,
        totalColumns: Math.max(column + 1, ...overlapping.map(pb => pb.totalColumns || 1))
      });
    });

    // Update totalColumns for all overlapping blocks
    processedBlocks.forEach((block) => {
      const overlapping = processedBlocks.filter(pb => {
        const pbEnd = pb.start + pb.duration;
        const blockEnd = block.start + block.duration;
        return (block.start < pbEnd && blockEnd > pb.start);
      });
      const maxColumns = Math.max(...overlapping.map(pb => pb.totalColumns || 1));
      block.totalColumns = maxColumns;
    });

    return processedBlocks;
  };

  const getDayTotal = (date) => {
    // Backend already groups by Paris timezone in the 'date' field
    const dateStr = formatDateLocal(date);
    return timesheets
      .filter(ts => {
        const tsDateStr = typeof ts.date === 'string' ? ts.date : ts.date;
        return tsDateStr === dateStr;
      })
      .reduce((sum, ts) => sum + ts.duration_hours, 0);
  };

  // Calculate time range and slots AFTER getTimeBlocksForDay is defined
  const { startHour, endHour } = calculateTimeRange();
  // Create time slot labels (endHour is exclusive, so we show startHour to endHour-1)
  const timeSlots = Array.from(
    { length: endHour - startHour },
    (_, i) => `${(startHour + i)}h00`
  );

  // === MONTH VIEW HELPERS ===
  const getMonthDates = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    // Get first day of month
    const firstDay = new Date(year, month, 1);
    const firstDayOfWeek = firstDay.getDay(); // 0 = Sunday

    // Adjust to Monday as first day
    const startDate = new Date(firstDay);
    startDate.setDate(startDate.getDate() - (firstDayOfWeek === 0 ? 6 : firstDayOfWeek - 1));

    // Generate 5 weeks (35 days) to cover any month
    const dates = [];
    for (let i = 0; i < 35; i++) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + i);
      dates.push(date);
    }

    return dates;
  };

  const goToPreviousMonth = () => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() - 1);
    setCurrentMonth(newDate);
  };

  const goToNextMonth = () => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() + 1);
    setCurrentMonth(newDate);
  };

  const getMonthDayClients = (date) => {
    // Use local date formatting to avoid timezone shifts
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const dateStr = `${year}-${month}-${day}`;
    const dayTimesheets = timesheets.filter(ts => ts.date === dateStr);

    // Group by client and sum hours
    const clientHours = {};
    dayTimesheets.forEach(ts => {
      const client = getDisplayName(ts);
      if (!clientHours[client]) {
        clientHours[client] = 0;
      }
      clientHours[client] += ts.duration_hours;
    });

    return Object.entries(clientHours)
      .sort((a, b) => b[1] - a[1]) // Sort by hours descending
      .slice(0, 3); // Show top 3 clients
  };

  const formatDate = (date) => {
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
  };

  const getDayName = (date) => {
    const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    return days[date.getDay()];
  };

  const getMonthName = (date) => {
    const months = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
                    'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    return months[date.getMonth()];
  };

  const weekTotal = timesheets.reduce((sum, ts) => sum + ts.duration_hours, 0);
  const weekDates = viewMode === 'Semaine' ? getWeekDates() : [];
  const monthDates = viewMode === 'Mois' ? getMonthDates() : [];
  const weekStart = weekDates[0];
  const weekEnd = weekDates[6]; // Sunday (last day of week)

  return (
    <div className="min-h-screen bg-gray-50 flex">
      <Sidebar />

      <div
        className={`flex-1 overflow-y-auto overflow-x-hidden relative z-50 ${isExpanded ? 'ml-64' : 'ml-16'}`}
        style={{
          transition: 'margin-left 400ms cubic-bezier(0.4, 0.0, 0.2, 1)',
          willChange: 'margin-left',
          transform: 'translateZ(0)',
          backfaceVisibility: 'hidden'
        }}
      >
        {/* Header */}
        <header className="bg-white border-b border-gray-200 sticky top-0 z-[60]">
          <div className="px-8 py-4">
            <div className="flex items-center justify-between h-8">
              <h1 className="text-xl font-bold text-gray-900">Feuille de temps</h1>
              <UserMenu />
            </div>

            {/* Controls */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                {/* Operating Mode Toggle */}
                <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-lg">
                  <button
                    onClick={() => {
                      setOperatingMode('view');
                      setCurrentBatch(null); // Clear batch when switching to view
                      setTimestampSource('database');
                    }}
                    className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                      operatingMode === 'view'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Vue
                  </button>
                  <button
                    onClick={() => setOperatingMode('edit')}
                    className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                      operatingMode === 'edit'
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Édition
                  </button>
                </div>

                {/* Time Period Toggle (Week/Month) */}
                <div className="flex items-center gap-2">
                  {['Semaine', 'Mois'].map((mode) => (
                    <button
                      key={mode}
                      onClick={() => setViewMode(mode)}
                      className={`px-4 py-2 rounded-lg text-sm transition-colors ${
                        viewMode === mode
                          ? 'bg-gray-900 text-white'
                          : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Date Navigation */}
              <div className="flex items-center gap-4">
                <button
                  onClick={viewMode === 'Semaine' ? goToPreviousWeek : goToPreviousMonth}
                  disabled={loading}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>

                <div className="text-sm font-medium text-gray-900">
                  {viewMode === 'Semaine' ? (
                    `${formatDate(weekStart)} au ${formatDate(weekEnd)}`
                  ) : (
                    `${getMonthName(currentMonth)} ${currentMonth.getFullYear()}`
                  )}
                </div>

                <button
                  onClick={viewMode === 'Semaine' ? goToNextWeek : goToNextMonth}
                  disabled={loading}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>

              {/* Mode Indicator Banner */}
              {operatingMode === 'edit' && (
                <div className="bg-blue-50 border-l-4 border-blue-500 p-4 rounded-r-lg mb-4">
                  <div className="flex items-start">
                    <div className="flex-shrink-0">
                      <svg className="h-5 w-5 text-blue-700" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div className="ml-3">
                      <p className="text-sm font-semibold text-blue-900">MODE ÉDITION</p>
                      <p className="text-xs text-blue-700 mt-1">
                        • Blocs <span className="opacity-40 font-semibold">grisés</span> = déjà synchronisés dans la base de données (lecture seule)
                      </p>
                      <p className="text-xs text-blue-700">
                        • Blocs <span className="font-semibold">colorés</span> = nouveaux depuis les logs (peuvent être uploadés)
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Action Buttons - Only visible in EDIT mode */}
              {operatingMode === 'edit' && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleValidateAll}
                    disabled={loading || timestampSource !== 'logs' || !currentBatch}
                    className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    title={timestampSource !== 'logs' ? 'Chargez d\'abord depuis logs' : 'Uploader les timestamps traités vers la base de données'}
                  >
                  Uploader vers BD
                </button>
                {timestampSource === 'logs' && currentBatch && (
                  <button
                    onClick={() => {
                      setCurrentBatch(null);
                      setTimestampSource('database');
                    }}
                    className="px-4 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition-colors text-sm font-medium"
                    title="Annuler le batch et revenir à la vue base de données"
                  >
                    Annuler
                  </button>
                )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Batch Processing Indicator */}
        {timestampSource === 'logs' && currentBatch && (
          <div className="bg-blue-50 border-b border-blue-200 px-8 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 text-blue-800">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <span className="font-semibold">Batch chargé depuis logs</span>
                </div>
                <span className="text-sm text-blue-700">
                  • Batch: {currentBatch.batchId?.substring(0, 8)} • {currentBatch.timestamps?.length || 0} timestamps
                </span>
              </div>
              <span className="text-sm text-blue-700">
                Prêt à uploader vers la base de données
              </span>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className={`p-8 transition-all duration-300 ${
          detailPanelOpen && !detailPanelFullscreen
            ? 'w-[40%] opacity-50 pointer-events-none'
            : detailPanelOpen && detailPanelFullscreen
            ? 'hidden'
            : 'w-full'
        }`}>
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <div className="flex items-center gap-2 text-red-800">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="font-medium">{error}</span>
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="text-center">
                <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary mb-4"></div>
                <p className="text-gray-600">Chargement des données...</p>
              </div>
            </div>
          ) : viewMode === 'Semaine' ? (
            // WEEK VIEW
            (() => {
              // Hour height is always constant - we handle expansion through block positioning
              const getExpandedHourHeight = (hourIndex) => {
                return 64; // Fixed height
              };

              return (
                <>
                <div className="bg-white rounded-lg shadow overflow-visible">
                <div className="flex">
                  {/* Time column */}
                  <div className="w-20 flex-shrink-0 border-r border-gray-200">
                    <div className="h-12 border-b border-gray-200"></div>
                    {timeSlots.map((time, index) => {
                      const hourHeight = getExpandedHourHeight(index);

                      return (
                        <div
                          key={index}
                          className="border-b border-gray-200 flex items-start justify-center pt-1 text-xs text-gray-500 transition-all duration-300"
                          style={{ height: `${hourHeight}px` }}
                        >
                          {time}
                        </div>
                      );
                    })}
                  </div>

                  {/* Days columns */}
                  {weekDates.map((date, dayIndex) => {
                    const dayBlocks = getTimeBlocksForDay(date);

                    return (
                      <div key={dayIndex} className="flex-1 border-r border-gray-200 last:border-r-0">
                        {/* Day header */}
                        <div className="h-12 border-b border-gray-200 flex flex-col items-center justify-center bg-gray-50 relative group">
                          <div className="text-sm font-medium text-gray-900">{getDayName(date)}</div>
                          <div className="text-xs text-gray-500">{formatDate(date)}</div>
                        </div>

                        {/* Time grid */}
                        <div className="relative overflow-visible">
                          {/* Hour lines */}
                          {timeSlots.map((_, hourIndex) => {
                            const hourHeight = getExpandedHourHeight(hourIndex);

                            return (
                              <div
                                key={hourIndex}
                                className="border-b border-gray-100 transition-all duration-300"
                                style={{ height: `${hourHeight}px` }}
                              ></div>
                            );
                          })}

                          {/* Time blocks */}
                          <div className="absolute inset-0 pointer-events-none overflow-visible">
                            {dayBlocks.map((block, blockIndex) => {
                              // Base height calculation - will scale based on hover
                              const basePixelsPerHour = 64;

                              // Check if this block is being hovered OR is locked in expanded state
                              const blockKey = `${dayIndex}-${blockIndex}`;
                              const isBlockLocked = lockedBlocks.has(blockKey);
                              const isThisBlockHovered = (hoveredBlock?.dayIndex === dayIndex &&
                                hoveredBlock?.blockIndex === blockIndex) || isBlockLocked;
                              const blockStartHour = Math.floor(block.start - startHour);
                              const blockEndHour = Math.floor((block.start + block.duration - startHour));

                              // Calculate top offset: sum of all expanded hour heights BEFORE this block starts
                              let topOffset = 0;

                              // Add expanded hour heights for all COMPLETE hours BEFORE this block's starting hour
                              const blockStartHourIndex = Math.floor(block.start - startHour);
                              for (let h = 0; h < blockStartHourIndex; h++) {
                                topOffset += getExpandedHourHeight(h);
                              }

                              // Add the fractional part of the block's starting hour
                              // E.g., if block starts at 16:15 (16.25), add 0.25 * hourHeight for hour 16
                              const blockStartFraction = (block.start - startHour) % 1;
                              topOffset += blockStartFraction * getExpandedHourHeight(blockStartHourIndex);

                              // IMPORTANT: If this block starts AFTER the hovered/locked block ends, add extra offset
                              // This pushes down blocks that come after the expanded block
                              // Check both hovered blocks and locked blocks
                              dayBlocks.forEach((otherBlock, otherBlockIndex) => {
                                const otherBlockKey = `${dayIndex}-${otherBlockIndex}`;
                                const isOtherBlockExpanded = (hoveredBlock?.dayIndex === dayIndex && hoveredBlock?.blockIndex === otherBlockIndex) || lockedBlocks.has(otherBlockKey);

                                if (isOtherBlockExpanded && otherBlockIndex !== blockIndex) {
                                  // Check if this other block has multiple activities
                                  let otherHasMultiple = false;
                                  if (otherBlock.other_activity_breakdown) {
                                    const breakdown = otherBlock.other_activity_breakdown;
                                    const activityCount = (breakdown.administrative > 0 ? 1 : 0) + (breakdown.idle > 0 ? 1 : 0) + (breakdown.otherClients > 0 ? 1 : 0);
                                    otherHasMultiple = activityCount > 0;
                                  }

                                  if (otherHasMultiple) {
                                    const otherBlockEnd = otherBlock.start + otherBlock.duration;

                                    // If this block starts after the expanded block ends, push it down
                                    if (block.start >= otherBlockEnd) {
                                      // Calculate expansion of expanded block
                                      let activityCount = 1;
                                      if (otherBlock.other_activity_breakdown) {
                                        if (otherBlock.other_activity_breakdown.administrative > 0) activityCount++;
                                        if (otherBlock.other_activity_breakdown.idle > 0) activityCount++;
                                        if (otherBlock.other_activity_breakdown.otherClients > 0) activityCount++;
                                      }
                                      const extraHeight = activityCount > 1 ? (activityCount - 1) * 28 + 12 : 0;
                                      topOffset += extraHeight;
                                    }
                                  }
                                }
                              });

                              // Calculate height: sum up each hour's contribution
                              let height = 0;
                              const blockStartHourFraction = (block.start - startHour) % 1; // Fraction past the hour
                              const blockEndHourFraction = ((block.start + block.duration) - startHour) % 1;

                              for (let h = blockStartHour; h <= blockEndHour; h++) {
                                const hourSize = getExpandedHourHeight(h);

                                if (blockStartHour === blockEndHour) {
                                  // Block entirely within one hour
                                  height += block.duration * hourSize;
                                } else if (h === blockStartHour) {
                                  // First partial hour
                                  height += (1 - blockStartHourFraction) * hourSize;
                                } else if (h === blockEndHour) {
                                  // Last partial hour
                                  height += blockEndHourFraction * hourSize;
                                } else {
                                  // Full hour in between
                                  height += hourSize;
                                }
                              }

                              // Calculate horizontal position for overlapping blocks
                              const totalColumns = block.totalColumns || 1;
                              const column = block.column || 0;
                              const widthPercent = 100 / totalColumns;
                              const leftPercent = (column * widthPercent);

                              const hours = Math.floor(block.duration);
                              const minutes = Math.round((block.duration - hours) * 60);
                              const durationText = hours > 0 ? `${hours}h${minutes > 0 ? minutes.toString().padStart(2, '0') : ''}` : `${minutes}min`;

                              // Helper function to get proper display name based on block type
                              const getBlockDisplayName = (blk) => {
                                if (blk.type === 'idle') {
                                  return 'Temps inactif';
                                } else if (blk.type === 'administrative') {
                                  return 'Aucun client suivi';
                                } else {
                                  return blk.client || 'Aucun client suivi';
                                }
                              };

                              // Calculate all activities in this block (from underlying timestamps or breakdown)
                              const calculateAllActivities = () => {
                                const activities = [];

                                // Primary activity (winner) - use type field to determine proper label
                                let primaryName;
                                if (block.type === 'idle') {
                                  primaryName = 'Temps inactif';
                                } else if (block.type === 'administrative') {
                                  primaryName = 'Aucun client suivi';
                                } else {
                                  primaryName = block.client || 'Aucun client suivi';
                                }
                                const primaryDuration = block.true_duration || (block.duration * 60 * 1000);
                                activities.push({
                                  name: primaryName,
                                  duration: primaryDuration,
                                  isPrimary: true,
                                  type: block.type || (block.client ? 'client' : 'administrative')
                                });

                                // Add other activities if present
                                if (block.other_activity_breakdown) {
                                  if (block.other_activity_breakdown.administrative > 0) {
                                    activities.push({
                                      name: 'Aucun client suivi',
                                      duration: block.other_activity_breakdown.administrative,
                                      isPrimary: false,
                                      type: 'administrative'
                                    });
                                  }
                                  if (block.other_activity_breakdown.idle > 0) {
                                    activities.push({
                                      name: 'Temps inactif',
                                      duration: block.other_activity_breakdown.idle,
                                      isPrimary: false,
                                      type: 'idle'
                                    });
                                  }
                                  if (block.other_activity_breakdown.otherClients > 0) {
                                    activities.push({
                                      name: 'Autres clients',
                                      duration: block.other_activity_breakdown.otherClients,
                                      isPrimary: false,
                                      type: 'client'
                                    });
                                  }
                                }

                                // Sort by duration (descending)
                                return activities.sort((a, b) => b.duration - a.duration);
                              };

                              const allActivities = calculateAllActivities();
                              const hasMultipleActivities = allActivities.length > 1;

                              // Add extra height when expanded to accommodate stacked activities
                              // Each additional activity needs ~28px (text line + padding + spacing + bg)
                              // Plus additional bottom padding buffer to prevent clipping
                              const extraHeightWhenExpanded = isThisBlockHovered && hasMultipleActivities
                                ? (allActivities.length - 1) * 28 + 12 // 28px per activity + 12px bottom buffer
                                : 0;

                              // Enforce minimum height for readability
                              const actualHeight = Math.max(height + extraHeightWhenExpanded, 20); // Minimum 20px height

                              // Dynamic padding based on width - more space = more padding
                              // For full width blocks (100%), use more padding. For narrow blocks, use minimal padding.
                              const blockWidth = widthPercent;
                              let horizontalPadding = '0.5'; // Default: px-0.5 (2px)
                              let textPadding = '0.5'; // Default: px-0.5

                              if (blockWidth >= 80) {
                                // Wide blocks (>80% width) - comfortable padding
                                horizontalPadding = '2'; // px-2 (8px)
                                textPadding = '0';
                              } else if (blockWidth >= 50) {
                                // Medium blocks (50-80% width) - moderate padding
                                horizontalPadding = '1'; // px-1 (4px)
                                textPadding = '0';
                              } else if (blockWidth >= 33) {
                                // Narrower blocks (33-50% width) - minimal padding
                                horizontalPadding = '0.5'; // px-0.5 (2px)
                                textPadding = '0.5';
                              } else {
                                // Very narrow blocks (<33% width) - almost no padding
                                horizontalPadding = '0'; // px-0 (0px)
                                textPadding = '0.5';
                              }

                              // Determine if block should be greyed out (database block in EDIT mode)
                              const isGreyedOut = operatingMode === 'edit' && block._source === 'database';
                              const blockOpacity = isGreyedOut ? 'opacity-40' : 'opacity-100';
                              const blockCursor = isGreyedOut ? 'cursor-not-allowed' : 'cursor-pointer';

                              // Check if this block is the currently selected block in detail panel
                              const isSelectedBlock = detailPanelOpen && selectedBlock &&
                                selectedBlock.start === block.start &&
                                selectedBlock.end === block.end &&
                                (selectedBlock.client_id || 0) === (block.client_id || 0);

                              return (
                                <div
                                  key={blockIndex}
                                  className={`absolute pointer-events-auto ${blockCursor} transition-all duration-300 group hover:z-50 hover:isolate`}
                                  style={{
                                    top: `${topOffset}px`,
                                    height: `${actualHeight}px`,
                                    minHeight: '20px',
                                    left: `${leftPercent}%`,
                                    width: `${widthPercent}%`,
                                    zIndex: isSelectedBlock ? 20 : 10,
                                  }}
                                  title={isGreyedOut ? 'Déjà synchronisé dans la base de données (lecture seule)' : (hasMultipleActivities ? 'Cliquer pour verrouiller/déverrouiller' : '')}
                                  onClick={(e) => {
                                    // Prevent interaction with greyed blocks (database-synced in EDIT mode)
                                    if (isGreyedOut) {
                                      e.stopPropagation();
                                      return;
                                    }

                                    // Only handle click if block has multiple activities
                                    if (hasMultipleActivities) {
                                      e.stopPropagation();
                                      const newLockedBlocks = new Set(lockedBlocks);
                                      if (newLockedBlocks.has(blockKey)) {
                                        newLockedBlocks.delete(blockKey);
                                      } else {
                                        newLockedBlocks.add(blockKey);
                                      }
                                      setLockedBlocks(newLockedBlocks);
                                    }
                                  }}
                                  onMouseEnter={(e) => {
                                    // Prevent hover for greyed blocks (database-synced in EDIT mode)
                                    if (isGreyedOut) return;

                                    // Don't set hover if block is locked
                                    if (isBlockLocked) return;

                                    // Clear any pending timeout when entering a block
                                    if (hoverTimeoutRef.current) {
                                      clearTimeout(hoverTimeoutRef.current);
                                      hoverTimeoutRef.current = null;
                                    }
                                    // Use mouse position for tooltip placement
                                    setHoveredBlock({
                                      dayIndex,
                                      blockIndex,
                                      blockStart: block.start,
                                      block: block,
                                      position: { x: e.clientX, y: e.clientY },
                                      hasMultipleActivities
                                    });
                                  }}
                                  onMouseMove={(e) => {
                                    // Update tooltip position as mouse moves within block
                                    if (isGreyedOut || isBlockLocked) return;

                                    setHoveredBlock(prev => {
                                      if (!prev || prev.dayIndex !== dayIndex || prev.blockIndex !== blockIndex) {
                                        return prev;
                                      }
                                      return {
                                        ...prev,
                                        position: { x: e.clientX, y: e.clientY }
                                      };
                                    });
                                  }}
                                  onMouseLeave={() => {
                                    // Don't clear hover if block is locked
                                    if (isBlockLocked) return;

                                    // Delay clearing the hover state to allow transition to bubble
                                    hoverTimeoutRef.current = setTimeout(() => {
                                      setHoveredBlock(null);
                                    }, 150); // 150ms delay
                                  }}
                                >
                                  {/* Main block - clean minimal style */}
                                  <div className={`h-full ${block.bgColor} ${blockOpacity} group-hover:${block.hoverBgColor} border-t-2 border-b-2 ${isGreyedOut ? 'border-gray-400' : 'border-gray-300'} group-hover:border-gray-400 transition-all duration-200 rounded-sm ${isThisBlockHovered ? 'overflow-visible' : 'overflow-hidden'} relative group-hover:shadow-lg z-10 ${isSelectedBlock ? 'ring-4 ring-blue-500 ring-offset-0' : ''}`}>
                                    {/* Review flag indicator (top-right corner) */}
                                    {block.metadata?._needsReview && (
                                      <div className="absolute top-1 right-1 z-10" title={block.metadata._reviewReason || 'Nécessite révision'}>
                                        <svg className="w-3 h-3 text-yellow-600" fill="currentColor" viewBox="0 0 20 20">
                                          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                                        </svg>
                                      </div>
                                    )}

                                    {/* Always show primary client name at top - anchored position */}
                                    <div className={`px-${horizontalPadding} py-0.5 ${isThisBlockHovered ? 'overflow-visible' : 'overflow-hidden'}`}>
                                      {/* Primary client name - ALWAYS in same position */}
                                      <div className={`text-xs font-semibold ${block.textColor} truncate leading-tight px-${textPadding} flex items-center gap-1`} title={getBlockDisplayName(block)}>
                                        <span className="truncate">{getBlockDisplayName(block)}</span>
                                        {!isThisBlockHovered && hasMultipleActivities && (
                                          <span className="text-xs opacity-70 flex-shrink-0 font-normal">
                                            (et {allActivities.length - 1} autre{allActivities.length - 1 > 1 ? 's' : ''})
                                          </span>
                                        )}
                                        {isThisBlockHovered && (
                                          <span className="ml-1 flex-shrink-0 font-medium text-xs">
                                            {formatDuration(allActivities[0].duration, { showSecondsWhenSmall: true }).replace('min', 'm').replace('s', 's')}
                                          </span>
                                        )}
                                      </div>

                                      {/* Expanded activities - only show when hovered */}
                                      {isThisBlockHovered && hasMultipleActivities && (
                                        <div className="mt-1 space-y-0.5">
                                          {allActivities.slice(1).map((activity, idx) => {
                                            return (
                                              <div
                                                key={idx}
                                                className={`flex items-center justify-between text-xs font-normal text-gray-700 px-${textPadding} py-0.5 bg-white bg-opacity-70 rounded`}
                                              >
                                                <span className="truncate">{activity.name}</span>
                                                <span className="ml-2 flex-shrink-0 font-medium">{formatDuration(activity.duration, { showSecondsWhenSmall: true }).replace('min', 'm').replace('s', 's')}</span>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}

                                      {/* Duration - only show when NOT hovered and block is tall enough */}
                                      {!isThisBlockHovered && height >= 36 && (
                                        <div className={`text-xs font-medium ${block.textColor} opacity-70 leading-tight px-${textPadding} mt-auto`}>
                                          {durationText}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Weekly summary */}
              <div className="mt-6 bg-white rounded-lg shadow p-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Résumé de la semaine</h3>
                <div className="grid grid-cols-7 gap-4">
                  {weekDates.map((date, index) => {
                    const totalHours = getDayTotal(date);

                    return (
                      <div key={index} className="text-center">
                        <div className="text-sm text-gray-600">{getDayName(date)}</div>
                        <div className="text-2xl font-bold text-gray-900">{totalHours.toFixed(1)}h</div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-4 pt-4 border-t border-gray-200 flex justify-between items-center">
                  <span className="text-sm font-medium text-gray-700">Total semaine:</span>
                  <span className="text-xl font-bold text-primary">
                    {weekTotal.toFixed(1)}h
                  </span>
                </div>
              </div>

              {/* Info bubble - rendered LAST so it's always on top */}
              {hoveredBlock && hoveredBlock.block && (() => {
                // Calculate optimal position to keep bubble in viewport
                const bubbleWidth = 288; // w-72 = 288px
                const bubbleHeight = 600; // Approximate max height
                const viewportHeight = window.innerHeight;
                const viewportWidth = window.innerWidth;
                const offset = 16; // Offset from mouse cursor
                const margin = 12; // Margin from viewport edges

                // Mouse position from hover event
                const mouseX = hoveredBlock.position.x;
                const mouseY = hoveredBlock.position.y;

                // Horizontal positioning: prefer right of cursor, but flip to left if too close to right edge
                let leftPos = mouseX + offset;
                if (leftPos + bubbleWidth > viewportWidth - margin) {
                  // Not enough space on right, show on left of cursor
                  leftPos = mouseX - bubbleWidth - offset;
                  // If still off-screen, clamp to margin
                  if (leftPos < margin) {
                    leftPos = margin;
                  }
                }

                // Vertical positioning: align with cursor, but adjust if it goes off screen
                let topPos = mouseY;

                // If bubble would go off bottom of viewport, shift it up
                if (topPos + bubbleHeight > viewportHeight - margin) {
                  topPos = Math.max(margin, viewportHeight - bubbleHeight - margin);
                }

                // If bubble would go off top of viewport, shift it down
                if (topPos < margin) {
                  topPos = margin;
                }

                return (
                  <div
                    className="fixed z-[9999] w-72 pointer-events-auto"
                    style={{
                      left: `${leftPos}px`,
                      top: `${topPos}px`,
                    }}
                    onMouseEnter={() => {
                      // Cancel any pending timeout when entering the bubble
                      if (hoverTimeoutRef.current) {
                        clearTimeout(hoverTimeoutRef.current);
                        hoverTimeoutRef.current = null;
                      }
                    }}
                    onMouseLeave={() => {
                      // Clear hovered block when leaving the bubble
                      setHoveredBlock(null);
                    }}
                  >
                    <div className="bg-white rounded-lg shadow-2xl border border-gray-200 p-4">
                    {/* Client header */}
                    <div className="mb-3 pb-3 border-b border-gray-200">
                      <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Client</div>
                      <div className="text-base font-bold text-gray-900">{getDisplayName(hoveredBlock.block)}</div>
                    </div>

                    {/* Block Times (Grid Boundaries) */}
                    {hoveredBlock.block.start_time && hoveredBlock.block.end_time && (
                      <div className="mb-3">
                        <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Plage horaire (bloc)</div>
                        <div className="flex items-center justify-between text-xs text-gray-600">
                          <span>Début: {new Date(hoveredBlock.block.start_time).toLocaleString('fr-FR', {
                            timeZone: userTimezone,
                            hour: '2-digit',
                            minute: '2-digit'
                          })}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-gray-600 mt-1">
                          <span>Fin: {new Date(hoveredBlock.block.end_time).toLocaleString('fr-FR', {
                            timeZone: userTimezone,
                            hour: '2-digit',
                            minute: '2-digit'
                          })}</span>
                        </div>
                      </div>
                    )}

                    {/* True Times (Actual Activity on Winning Client) */}
                    {hoveredBlock.block.true_start_time && hoveredBlock.block.true_end_time && hoveredBlock.block.true_duration > 0 && (
                      <div className="mb-3 bg-blue-50 rounded-lg p-2">
                        <div className="text-xs font-medium text-blue-700 uppercase tracking-wide mb-2">
                          {hoveredBlock.block.type === 'client' && hoveredBlock.block.client
                            ? `Activité réelle sur ${hoveredBlock.block.client}`
                            : 'Activité réelle'}
                        </div>
                        <div className="flex items-center justify-between text-xs text-blue-900">
                          <span>Début: {new Date(hoveredBlock.block.true_start_time).toLocaleString('fr-FR', {
                            timeZone: userTimezone,
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit'
                          })}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-blue-900 mt-1">
                          <span>Fin: {new Date(hoveredBlock.block.true_end_time).toLocaleString('fr-FR', {
                            timeZone: userTimezone,
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit'
                          })}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs font-semibold text-blue-900 mt-2 pt-2 border-t border-blue-200">
                          <span>Durée d'activité:</span>
                          <span>{formatDuration(hoveredBlock.block.true_duration, { showSecondsWhenSmall: true })}</span>
                        </div>
                      </div>
                    )}

                    {/* Other Activity Duration (excluding idle) */}
                    {hoveredBlock.block.other_activity_breakdown &&
                     (hoveredBlock.block.other_activity_breakdown.administrative > 0 ||
                      hoveredBlock.block.other_activity_breakdown.otherClients > 0) && (
                      <div className="mb-3 bg-purple-50 rounded-lg p-2">
                        <div className="text-xs font-medium text-purple-700 uppercase tracking-wide mb-2">Autres activités</div>
                        <div className="flex items-center justify-between text-xs text-purple-900">
                          <span>Durée totale</span>
                          <span className="font-semibold">
                            {formatDuration(
                              ((hoveredBlock.block.other_activity_breakdown.administrative || 0) +
                               (hoveredBlock.block.other_activity_breakdown.otherClients || 0)),
                              { showSecondsWhenSmall: true }
                            )}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1">
                          {hoveredBlock.block.other_activity_breakdown.administrative > 0 && (
                            <div className="flex items-center justify-between text-xs text-purple-800">
                              <span className="text-gray-600">• Administratif:</span>
                              <span>{formatDuration(hoveredBlock.block.other_activity_breakdown.administrative, { showSecondsWhenSmall: true })}</span>
                            </div>
                          )}
                          {hoveredBlock.block.other_activity_breakdown.otherClients > 0 && (
                            <div className="flex items-center justify-between text-xs text-purple-800">
                              <span className="text-gray-600">• Autres clients:</span>
                              <span>{formatDuration(hoveredBlock.block.other_activity_breakdown.otherClients, { showSecondsWhenSmall: true })}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Idle Time and Gap Time (separate sections) */}
                    {(() => {
                      // Calculate gap time on-the-fly
                      const blockDurationMs = (new Date(hoveredBlock.block.end_time).getTime() - new Date(hoveredBlock.block.start_time).getTime());
                      const trueDurationMs = hoveredBlock.block.true_duration || (hoveredBlock.block.duration * 60 * 1000);
                      const otherActivitiesMs = (hoveredBlock.block.other_activity_breakdown?.administrative || 0) +
                                                 (hoveredBlock.block.other_activity_breakdown?.idle || 0) +
                                                 (hoveredBlock.block.other_activity_breakdown?.otherClients || 0);
                      const coveredTimeMs = trueDurationMs + otherActivitiesMs;
                      const gapTimeMs = Math.max(0, blockDurationMs - coveredTimeMs);

                      const hasIdleTime = hoveredBlock.block.other_activity_breakdown && hoveredBlock.block.other_activity_breakdown.idle > 0;
                      const hasGapTime = gapTimeMs > 0;

                      if (!hasIdleTime && !hasGapTime) return null;

                      return (
                        <div className="mb-3 bg-amber-50 rounded-lg p-2 space-y-2">
                          <div className="text-xs font-medium text-amber-700 uppercase tracking-wide">Temps sans activité</div>

                          {hasIdleTime && (
                            <div className="flex items-center justify-between text-xs text-amber-900">
                              <span>Temps inactif détecté</span>
                              <span className="font-semibold">{formatDuration(hoveredBlock.block.other_activity_breakdown.idle, { showSecondsWhenSmall: true })}</span>
                            </div>
                          )}

                          {hasGapTime && (
                            <div className="flex items-center justify-between text-xs text-gray-600">
                              <span>Temps sans données</span>
                              <span className="font-semibold">{formatDuration(gapTimeMs, { showSecondsWhenSmall: true })}</span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Processes detected */}
                    <div className="mb-3">
                      <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Processus détectés</div>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-blue-100 text-blue-800">
                          {hoveredBlock.block.process || 'N/A'}
                        </span>
                      </div>
                    </div>

                    {/* Billable and Non-billable Duration */}
                    <div className="mb-3 space-y-2">
                      {/* Billable duration (actual activity on this client/task) */}
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">
                          {hoveredBlock.block.billable ? 'Durée facturable' : 'Durée d\'activité'}
                        </span>
                        <span className={`font-semibold ${
                          hoveredBlock.block.billable ? 'text-emerald-700' : 'text-gray-900'
                        }`}>
                          {formatDuration(hoveredBlock.block.true_duration || (hoveredBlock.block.duration * 60 * 1000), { showSecondsWhenSmall: true })}
                        </span>
                      </div>

                      {/* Non-billable duration (other activities in this block) */}
                      {hoveredBlock.block.other_activity_duration > 0 && (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-gray-600">Durée non facturable</span>
                          <span className="font-semibold text-gray-600">
                            {formatDuration(hoveredBlock.block.other_activity_duration, { showSecondsWhenSmall: true })}
                          </span>
                        </div>
                      )}

                      {/* Billable badge */}
                      <div className="pt-2 border-t border-gray-100">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          hoveredBlock.block.billable
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-gray-100 text-gray-700'
                        }`}>
                          {hoveredBlock.block.billable ? '✓ Facturable' : 'Non facturable'}
                        </span>
                      </div>
                    </div>

                      {/* Action button */}
                      <button
                        onClick={handleViewDetails}
                        className="w-full px-4 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800 transition-colors shadow-sm"
                      >
                        Voir les détails
                      </button>
                    </div>
                  </div>
                );
              })()}
              </>
            );
          })()
        ) : (
            // MONTH VIEW
            <>
              <div className="bg-white rounded-lg shadow overflow-hidden">
                {/* Day headers */}
                <div className="grid grid-cols-7 border-b border-gray-200">
                  {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((day) => (
                    <div key={day} className="p-2 text-center text-xs font-semibold text-gray-600 bg-gray-50">
                      {day}
                    </div>
                  ))}
                </div>

                {/* Calendar grid */}
                <div className="grid grid-cols-7">
                  {monthDates.map((date, index) => {
                    const isCurrentMonth = date.getMonth() === currentMonth.getMonth();
                    const dayTotal = getDayTotal(date);
                    const topClients = getMonthDayClients(date);
                    const isToday = date.toDateString() === new Date().toDateString();

                    return (
                      <div
                        key={index}
                        className={`min-h-[100px] border-r border-b border-gray-200 p-2 ${
                          !isCurrentMonth ? 'bg-gray-50' : 'bg-white'
                        } ${isToday ? 'ring-2 ring-primary ring-inset' : ''}`}
                      >
                        {/* Date */}
                        <div className={`text-xs font-medium mb-1 ${
                          !isCurrentMonth ? 'text-gray-400' : 'text-gray-900'
                        }`}>
                          {date.getDate()}
                        </div>

                        {/* Total hours */}
                        {dayTotal > 0 && (
                          <div className="text-xs font-semibold text-primary mb-1">
                            {dayTotal.toFixed(1)}h
                          </div>
                        )}

                        {/* Top clients */}
                        <div className="space-y-1">
                          {topClients.map(([client, hours], idx) => (
                            <div
                              key={idx}
                              className="text-[10px] text-gray-600 truncate bg-blue-50 px-1 py-0.5 rounded block"
                              title={`${client}: ${hours.toFixed(1)}h`}
                            >
                              {client}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Monthly summary */}
              <div className="mt-6 bg-white rounded-lg shadow p-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Résumé du mois</h3>
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-gray-700">Total mois:</span>
                  <span className="text-2xl font-bold text-primary">
                    {weekTotal.toFixed(1)}h
                  </span>
                </div>
              </div>
            </>
          )}
        </main>

        {/* Detail Panel - Slide-out editor for viewing/editing underlying timestamps */}
        {detailPanelOpen && selectedBlock && (
          <div
            className={`fixed top-0 bottom-0 bg-white shadow-2xl z-[9000] overflow-y-auto transition-all duration-300 ${
              detailPanelFullscreen
                ? 'left-0 right-0 w-full'
                : 'right-0 w-[60%]'
            } ${detailPanelOpen ? 'translate-x-0' : 'translate-x-full'}`}
          >
            {/* Panel Header - Sticky */}
            <div className="sticky top-0 bg-white border-b border-gray-200 z-10">
              <div className="p-6">
                {/* Top row: Navigation + Title + Actions */}
                <div className="flex items-center justify-between mb-4">
                  {/* Left: Previous Block button */}
                  <button
                    onClick={() => handleNavigateBlock('prev')}
                    disabled={!canNavigatePrev()}
                    className={`flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                      canNavigatePrev()
                        ? 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 cursor-pointer'
                        : 'text-gray-400 bg-gray-100 cursor-not-allowed opacity-50'
                    }`}
                    title={canNavigatePrev() ? "Bloc précédent" : "Pas de bloc précédent"}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    Bloc précédent
                  </button>

                  {/* Center: Block info with position indicator */}
                  <div className="flex-1 mx-6 text-center">
                    <h2 className="text-xl font-bold text-gray-900">
                      {getDisplayName(selectedBlock)}
                    </h2>
                    {(() => {
                      // Show full timestamp times (not clamped to day boundaries)
                      const adjusted = getDayBoundaryAdjustedTimestamp(selectedBlock, selectedBlock.start_time);
                      return (
                        <>
                          <p className="text-sm text-gray-600 mt-1">
                            {adjusted.displayStart.toLocaleDateString('fr-FR', {
                              weekday: 'long',
                              year: 'numeric',
                              month: 'long',
                              day: 'numeric'
                            })}
                            {' • '}
                            {formatTime(adjusted.displayStart, false)}
                            {' - '}
                            {formatTime(adjusted.displayEnd, false)}
                          </p>
                          {(adjusted.crossesPreviousDay || adjusted.crossesNextDay) && (
                            <div className="flex items-center justify-center gap-2 mt-1">
                              {adjusted.crossesPreviousDay && (
                                <span className="text-xs px-2 py-0.5 bg-amber-100 text-amber-700 rounded border border-amber-300">
                                  ← Commence le jour précédent
                                </span>
                              )}
                              {adjusted.crossesNextDay && (
                                <span className="text-xs px-2 py-0.5 bg-amber-100 text-amber-700 rounded border border-amber-300">
                                  Continue le jour suivant →
                                </span>
                              )}
                            </div>
                          )}
                          <p className="text-xs text-gray-500 mt-1">
                            {formatDuration(adjusted.displayDuration, { alwaysShowSeconds: true })} bloc,{' '}
                            {formatDuration(liveAnalytics?.trueDuration ?? selectedBlock.true_duration ?? selectedBlock.duration, { alwaysShowSeconds: true })} activité
                            {' • '}
                            Bloc {getCurrentBlockIndex() + 1} sur {timesheets.length}
                          </p>
                        </>
                      );
                    })()}
                  </div>

                  {/* Next Block button */}
                  <button
                    onClick={() => handleNavigateBlock('next')}
                    disabled={!canNavigateNext()}
                    className={`flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                      canNavigateNext()
                        ? 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 cursor-pointer'
                        : 'text-gray-400 bg-gray-100 cursor-not-allowed opacity-50'
                    }`}
                    title={canNavigateNext() ? "Bloc suivant" : "Pas de bloc suivant"}
                  >
                    Bloc suivant
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>

                  {/* Right: Fullscreen toggle + Close */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleToggleFullscreen}
                      className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
                      title={detailPanelFullscreen ? "Réduire" : "Plein écran"}
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        {detailPanelFullscreen ? (
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" />
                        ) : (
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                        )}
                      </svg>
                    </button>
                    <button
                      onClick={handleCloseDetailPanel}
                      className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
                      title="Fermer"
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Summary Cards - NEW 4-card layout */}
                <div className="grid grid-cols-4 gap-4">
                  {/* Card 1: Total Block Time */}
                  <div className="bg-gray-50 rounded-lg p-4">
                    <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                      Temps total bloc
                    </div>
                    {(() => {
                      // Backend already clamps database blocks
                      const isAlreadyClamped = selectedBlock._source === 'database';

                      if (isAlreadyClamped) {
                        return (
                          <>
                            <div className="text-2xl font-bold text-gray-900">
                              {formatDuration(selectedBlock.duration || (new Date(selectedBlock.end_time) - new Date(selectedBlock.start_time)), { alwaysShowSeconds: true })}
                            </div>
                            <div className="text-xs text-gray-600 mt-1">
                              {formatTime(new Date(selectedBlock.start_time), false)}
                              {' - '}
                              {formatTime(new Date(selectedBlock.end_time), false)}
                            </div>
                          </>
                        );
                      } else {
                        const adjusted = getDayBoundaryAdjustedTimestamp(selectedBlock, selectedBlock.start_time);
                        return (
                          <>
                            <div className="text-2xl font-bold text-gray-900">
                              {formatDuration(adjusted.displayDuration, { alwaysShowSeconds: true })}
                            </div>
                            <div className="text-xs text-gray-600 mt-1">
                              {formatTime(adjusted.displayStart, false)}
                              {' - '}
                              {formatTime(adjusted.displayEnd, false)}
                            </div>
                          </>
                        );
                      }
                    })()}
                  </div>

                  {/* Card 2: Primary Activity */}
                  <div className={`rounded-lg p-4 ${
                    selectedBlock.displayType === 'administrative'
                      ? 'bg-gray-50'
                      : 'bg-blue-50'
                  }`}>
                    <div className={`text-xs font-medium uppercase tracking-wide mb-1 ${
                      selectedBlock.displayType === 'administrative'
                        ? 'text-gray-700'
                        : 'text-blue-700'
                    }`}>
                      Activité principale
                    </div>
                    <div className={`text-2xl font-bold ${
                      (liveAnalytics?.displayType ?? selectedBlock.displayType) === 'administrative'
                        ? 'text-gray-900'
                        : 'text-blue-900'
                    }`}>
                      {(liveAnalytics?.displayType ?? selectedBlock.displayType) === 'idle'
                        ? formatDuration(0, { showSecondsWhenSmall: true })
                        : formatDuration(liveAnalytics?.trueDuration ?? selectedBlock.true_duration ?? 0, { showSecondsWhenSmall: true })
                      }
                    </div>
                    <div className={`text-xs mt-1 font-medium ${
                      (liveAnalytics?.displayType ?? selectedBlock.displayType) === 'administrative'
                        ? 'text-gray-600'
                        : 'text-blue-600'
                    }`}>
                      {(() => {
                        const displayType = liveAnalytics?.displayType ?? selectedBlock.displayType;
                        const winner = liveAnalytics?.winner;

                        if (displayType === 'idle') {
                          return 'Aucune activité principale';
                        } else if (displayType === 'administrative') {
                          return 'Aucun client suivi';
                        } else if (displayType === 'client' && winner?.client) {
                          return winner.client.client_name || selectedBlock.client_name || 'Client';
                        } else {
                          return getDisplayName(selectedBlock);
                        }
                      })()}
                    </div>
                  </div>

                  {/* Card 3: Other Activities */}
                  <div className="bg-purple-50 rounded-lg p-4">
                    <div className="text-xs font-medium text-purple-700 uppercase tracking-wide mb-1">
                      Autres activités
                    </div>
                    <div className="text-2xl font-bold text-purple-900">
                      {formatDuration(
                        ((liveAnalytics?.otherActivityBreakdown?.administrative ?? selectedBlock.other_activity_breakdown?.administrative) || 0) +
                        ((liveAnalytics?.otherActivityBreakdown?.otherClients ?? selectedBlock.other_activity_breakdown?.otherClients) || 0),
                        { showSecondsWhenSmall: true }
                      )}
                    </div>
                    <div className="text-xs text-purple-600 mt-1 space-y-0.5">
                      {((liveAnalytics?.otherActivityBreakdown?.administrative ?? selectedBlock.other_activity_breakdown?.administrative) || 0) > 0 && (
                        <div className="flex justify-between">
                          <span>Administratif:</span>
                          <span className="font-semibold">
                            {formatDuration(liveAnalytics?.otherActivityBreakdown?.administrative ?? selectedBlock.other_activity_breakdown.administrative, { showSecondsWhenSmall: true })}
                          </span>
                        </div>
                      )}
                      {(() => {
                        const winner = liveAnalytics?.winner || {
                          type: selectedBlock.displayType,
                          client: selectedBlock.displayClient
                        };
                        const otherClients = getOtherClientsBreakdown(
                          displayTimestamps,
                          winner,
                          new Date(selectedBlock.start_time).getTime(),
                          new Date(selectedBlock.end_time).getTime()
                        );
                        return otherClients.slice(0, 2).map(client => (
                          <div key={client.client_id} className="flex justify-between gap-1">
                            <span className="truncate max-w-[100px]" title={client.client_name}>
                              {client.client_name}:
                            </span>
                            <span className="font-semibold flex-shrink-0">
                              {formatDuration(client.duration, { showSecondsWhenSmall: true })}
                            </span>
                          </div>
                        ));
                      })()}
                      {(() => {
                        const winner = liveAnalytics?.winner || {
                          type: selectedBlock.displayType,
                          client: selectedBlock.displayClient
                        };
                        const otherClients = getOtherClientsBreakdown(
                          displayTimestamps,
                          winner,
                          new Date(selectedBlock.start_time).getTime(),
                          new Date(selectedBlock.end_time).getTime()
                        );
                        return otherClients.length > 2 && (
                          <div className="text-xs text-purple-500 italic">
                            +{otherClients.length - 2} autre{otherClients.length - 2 > 1 ? 's' : ''}...
                          </div>
                        );
                      })()}
                      {(() => {
                        const winner = liveAnalytics?.winner || {
                          type: selectedBlock.displayType,
                          client: selectedBlock.displayClient
                        };
                        const otherClients = getOtherClientsBreakdown(
                          displayTimestamps,
                          winner,
                          new Date(selectedBlock.start_time).getTime(),
                          new Date(selectedBlock.end_time).getTime()
                        );
                        const hasAdminActivity = ((liveAnalytics?.otherActivityBreakdown?.administrative ?? selectedBlock.other_activity_breakdown?.administrative) || 0) > 0;
                        return !hasAdminActivity && otherClients.length === 0 && (
                          <div className="text-xs text-purple-500 italic">
                            Aucune autre activité
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Card 4: Idle Time */}
                  <div className="bg-amber-50 rounded-lg p-4">
                    <div className="text-xs font-medium text-amber-700 uppercase tracking-wide mb-1">
                      Temps inactif
                    </div>
                    <div className="text-2xl font-bold text-amber-900">
                      {formatDuration(
                        (liveAnalytics?.displayType ?? selectedBlock.displayType) === 'idle'
                          ? liveAnalytics?.trueDuration ?? selectedBlock.true_duration ?? 0
                          : liveAnalytics?.otherActivityBreakdown?.idle ?? selectedBlock.other_activity_breakdown?.idle ?? 0,
                        { showSecondsWhenSmall: true }
                      )}
                    </div>
                    <div className="text-xs text-amber-600 mt-1">
                      Temps non répertorié, temps inactif
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Timeline Visualization - Read-only */}
            <div className="px-6 pt-6 pb-4">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Vue chronologique</h3>
              <div className="bg-gray-50 rounded-lg p-4">
                {/* Timeline container */}
                <div className="relative">
                  {/* Time markers */}
                  <div className="flex justify-between text-xs text-gray-500 mb-2">
                    <span>
                      {formatTime(new Date(selectedBlock.start_time), false)}
                    </span>
                    <span>
                      {formatTime(new Date(selectedBlock.end_time), false)}
                    </span>
                  </div>

                  {/* Timeline bar */}
                  <div
                    ref={timelineRef}
                    className="relative h-12 bg-white rounded-lg border border-gray-200 overflow-hidden"
                  >
                    {(() => {
                      // Extract winner info for color classification
                      const winner = liveAnalytics?.winner || {
                        type: selectedBlock.displayType,
                        client: selectedBlock.displayClient ? {
                          client_id: selectedBlock.client_id,
                          client_name: selectedBlock.displayClient
                        } : null
                      };

                      // Apply pending duration adjustments to timeline visualization
                      let timelineTimestamps = displayTimestamps;
                      if (pendingDurationAdjustments.length > 0) {
                        const blockId = `${selectedBlock.start_time}_${selectedBlock.end_time}`;
                        const blockAdjustments = pendingDurationAdjustments.filter(adj => adj.blockId === blockId);

                        if (blockAdjustments.length > 0) {
                          const adjustmentMap = new Map();
                          const gapFillTimestamps = [];

                          blockAdjustments.forEach(adj => {
                            // Handle normal distribution plan adjustments
                            if (adj.distributionPlan && Object.keys(adj.distributionPlan).length > 0) {
                              Object.entries(adj.distributionPlan).forEach(([tsId, plan]) => {
                                adjustmentMap.set(parseFloat(tsId), plan.delta);
                              });
                            }

                            // Handle gap-filling timestamp injection
                            if (adj.gapFillingOperations && adj.gapFillingOperations.length > 0) {
                              adj.gapFillingOperations.forEach(gapOp => {
                                if (gapOp.newTimestamp) {
                                  gapFillTimestamps.push(gapOp.newTimestamp);
                                }
                              });
                            }
                          });

                          // Apply distribution plan adjustments to existing timestamps
                          timelineTimestamps = displayTimestamps.map(ts => {
                            const delta = adjustmentMap.get(ts.timestamp_id);
                            if (!delta) return ts;
                            return {
                              ...ts,
                              duration: ts.duration + delta,
                              end_time: new Date(new Date(ts.end_time).getTime() + delta).toISOString(),
                              _durationAdjusted: true
                            };
                          });

                          // Inject gap-fill timestamps
                          if (gapFillTimestamps.length > 0) {
                            timelineTimestamps = [...timelineTimestamps, ...gapFillTimestamps];
                            // Sort by start_time to maintain chronological order
                            timelineTimestamps.sort((a, b) =>
                              new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
                            );
                          }
                        }
                      }

                      return timelineTimestamps.map((ts, index) => {
                        // Calculate position and width based on block boundaries
                        const blockStart = new Date(selectedBlock.start_time).getTime();
                        const blockEnd = new Date(selectedBlock.end_time).getTime();
                        const blockDuration = blockEnd - blockStart;

                        const tsStart = new Date(ts.start_time).getTime();
                        const tsEnd = new Date(ts.end_time).getTime();

                        // Calculate position relative to block start (as percentage)
                        const leftPercent = ((tsStart - blockStart) / blockDuration) * 100;
                        const widthPercent = ((tsEnd - tsStart) / blockDuration) * 100;

                        // Determine category and colors based on winner comparison
                        const isGapFill = ts._isGapFill || false;
                        const isIdle = ts.type === 'idle';
                        const isAdmin = ts.client_id === 0 || ts.is_administrative;
                        const isWinningClient = ts.client_id > 0 && ts.client_id === winner?.client?.client_id && winner?.type === 'client';
                        const isWinningAdmin = isAdmin && winner?.type === 'administrative';
                        const isOtherActivity = !isIdle && !isWinningClient && !isWinningAdmin;

                        let bgColor, borderColor, hoverRingColor, pattern;
                        if (isGapFill) {
                          // Gap-fill timestamp - Use client color but with hatched pattern
                          if (isWinningClient) {
                            bgColor = 'bg-blue-400'; // Slightly lighter shade
                            borderColor = 'border-blue-500 border-dashed'; // Dashed border
                            hoverRingColor = 'hover:ring-blue-300';
                          } else {
                            bgColor = 'bg-purple-300'; // Other activity shade
                            borderColor = 'border-purple-400 border-dashed';
                            hoverRingColor = 'hover:ring-purple-300';
                          }
                          pattern = 'bg-stripe'; // Add striped pattern if available
                        } else if (isIdle) {
                          // Idle time - AMBER (matches "Temps inactif" panel)
                          bgColor = 'bg-amber-400';
                          borderColor = 'border-amber-500';
                          hoverRingColor = 'hover:ring-amber-400';
                        } else if (isWinningClient) {
                          // Winning client - BLUE (matches "Activité principale" panel)
                          bgColor = 'bg-blue-500';
                          borderColor = 'border-blue-600';
                          hoverRingColor = 'hover:ring-blue-400';
                        } else if (isWinningAdmin) {
                          // Winning administrative - GRAY (matches "Activité principale" panel when admin)
                          bgColor = 'bg-gray-500';
                          borderColor = 'border-gray-600';
                          hoverRingColor = 'hover:ring-gray-400';
                        } else if (isOtherActivity) {
                          // Other activities - PURPLE (matches "Autres activités" panel)
                          bgColor = 'bg-purple-400';
                          borderColor = 'border-purple-500';
                          hoverRingColor = 'hover:ring-purple-400';
                        } else {
                          // Fallback (shouldn't happen)
                          bgColor = 'bg-gray-300';
                          borderColor = 'border-gray-400';
                          hoverRingColor = 'hover:ring-gray-400';
                        }

                        const durationMin = Math.round(ts.duration / 60000);
                        const durationSec = Math.round((ts.duration % 60000) / 1000);

                        return (
                          <div
                            key={ts.timestamp_id || index}
                            className={`absolute top-0 bottom-0 ${bgColor} border-r ${borderColor} transition-opacity group cursor-pointer hover:opacity-75 hover:ring-2 ${hoverRingColor}`}
                            style={{
                              left: `${leftPercent}%`,
                              width: `${widthPercent}%`
                            }}
                            title={`Cliquez pour aller à: ${ts.client_name || 'Administratif'} - ${durationMin}m ${durationSec}s${isGapFill ? ' (Temps ajouté)' : ''}`}
                            onClick={() => handleTimelineTimestampClick(index)}
                          >
                            {/* Tooltip on hover */}
                            <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block z-10">
                              <div className="bg-gray-900 text-white text-xs rounded py-1 px-2 whitespace-nowrap">
                                <div className="font-semibold">
                                  {ts.client_name || 'Administratif'}
                                  {isGapFill && <span className="ml-1 text-yellow-300">⚡ Ajouté</span>}
                                </div>
                                <div>{ts.process_type || ts.process_name || 'GAP_FILL'}</div>
                                <div>{durationMin}m {durationSec}s</div>
                                {isGapFill && <div className="text-yellow-300 text-[10px]">Temps non-répertorié rempli</div>}
                                <div className="text-gray-300 text-[10px]">
                                  {formatTime(new Date(ts.start_time))}
                                </div>
                              </div>
                              {/* Arrow */}
                              <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900"></div>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>

                  {/* Legend */}
                  <div className="flex items-center justify-center gap-4 mt-3 text-xs text-gray-600">
                    <div className="flex items-center gap-1">
                      <div className="w-3 h-3 bg-blue-500 border border-blue-600 rounded-sm"></div>
                      <span>Activité principale</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-3 h-3 bg-purple-400 border border-purple-500 rounded-sm"></div>
                      <span>Autres activités</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-3 h-3 bg-amber-400 border border-amber-500 rounded-sm"></div>
                      <span>Temps inactif</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Client & Activity Breakdown Cards */}
            {(() => {
              const blockStartMs = new Date(selectedBlock.start_time).getTime();
              const blockEndMs = new Date(selectedBlock.end_time).getTime();

              // Apply pending duration adjustments if any exist for this block
              let adjustedTimestamps = displayTimestamps;
              if (pendingDurationAdjustments.length > 0) {
                // Find adjustments for current block
                const blockAdjustments = pendingDurationAdjustments.filter(adj =>
                  adj.blockId === `${selectedBlock.start_time}_${selectedBlock.end_time}`
                );

                if (blockAdjustments.length > 0) {
                  // Build adjustment map: timestamp_id -> delta
                  const adjustmentMap = new Map();
                  blockAdjustments.forEach(adj => {
                    Object.entries(adj.distributionPlan).forEach(([tsId, plan]) => {
                      adjustmentMap.set(parseFloat(tsId), plan.delta);
                    });
                  });

                  // Apply adjustments to timestamps
                  adjustedTimestamps = displayTimestamps.map(ts => {
                    const delta = adjustmentMap.get(ts.timestamp_id);
                    if (!delta) return ts;

                    return {
                      ...ts,
                      duration: ts.duration + delta,
                      end_time: new Date(new Date(ts.end_time).getTime() + delta).toISOString(),
                      _durationAdjusted: true,
                      _durationDelta: delta
                    };
                  });
                }
              }

              const allClients = getAllClientsBreakdown(adjustedTimestamps, liveAnalytics.winner, blockStartMs, blockEndMs);
              const activityBreakdown = getActivityTypeBreakdown(adjustedTimestamps, blockStartMs, blockEndMs);

              console.log('[DetailPanel] Operating mode:', operatingMode);
              console.log('[DetailPanel] Client count:', allClients.length);
              console.log('[DetailPanel] Clients:', allClients);

              return (
                <>
                  {/* Client Breakdown */}
                  {allClients.length > 0 && (
                    <div className="px-6 pb-4">
                      <h3 className="text-sm font-semibold text-gray-900 mb-3">
                        Répartition par client
                      </h3>
                      <div className="grid grid-cols-2 gap-3">
                        {allClients.map(client => (
                          <div
                            key={client.client_id}
                            onClick={() => operatingMode === 'edit' && handleClientCardClick(client)}
                            className={`
                              ${client.isWinner ? 'bg-blue-50 border-2 border-blue-300' : 'bg-gray-50 border border-gray-200'}
                              rounded-lg p-3 transition-shadow hover:shadow-md
                              ${operatingMode === 'edit' ? 'cursor-pointer hover:scale-105 transition-transform' : ''}
                            `}
                          >
                            <div className={`text-xs font-medium ${client.isWinner ? 'text-blue-700' : 'text-gray-600'}`}>
                              {client.client_name}
                              {client.isWinner && (
                                <span className="ml-1 text-blue-500">★</span>
                              )}
                              {operatingMode === 'edit' && (
                                <span className="ml-1 text-gray-400 text-xs">EDIT</span>
                              )}
                            </div>
                            <div className={`text-lg font-semibold ${client.isWinner ? 'text-blue-900' : 'text-gray-900'} mt-1`}>
                              {formatDuration(client.duration, { alwaysShowSeconds: true })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Activity Type Breakdown */}
                  <div className="px-6 pb-6">
                    <h3 className="text-sm font-semibold text-gray-900 mb-3">
                      Répartition par type d'activité
                    </h3>
                    <div className="grid grid-cols-3 gap-3">
                      {/* Sort activities by duration descending and render */}
                      {[
                        { type: 'client', label: 'Temps client', duration: activityBreakdown.clientTime, bgColor: 'bg-blue-50', labelColor: 'text-blue-700', valueColor: 'text-blue-900' },
                        { type: 'admin', label: 'Administratif', duration: activityBreakdown.adminTime, bgColor: 'bg-gray-50', labelColor: 'text-gray-600', valueColor: 'text-gray-900' },
                        { type: 'idle', label: 'Inactif', duration: activityBreakdown.idleTime, bgColor: 'bg-amber-50', labelColor: 'text-amber-700', valueColor: 'text-amber-900' }
                      ]
                        .sort((a, b) => b.duration - a.duration)
                        .map(activity => (
                          <div key={activity.type} className={`${activity.bgColor} rounded-lg p-3 transition-shadow hover:shadow-md`}>
                            <div className={`text-xs font-medium ${activity.labelColor}`}>{activity.label}</div>
                            <div className={`text-lg font-semibold ${activity.valueColor} mt-1`}>
                              {formatDuration(activity.duration, { alwaysShowSeconds: true })}
                            </div>
                          </div>
                        ))
                      }
                    </div>
                  </div>
                </>
              );
            })()}

            {/* Collapsible Timestamp List Header */}
            <div className="p-6 pb-0">
              <button
                onClick={() => setTimestampsExpanded(!timestampsExpanded)}
                className="w-full flex items-center justify-between mb-4 text-left hover:bg-gray-50 rounded-lg p-3 transition-colors"
              >
                <h3 className="text-sm font-semibold text-gray-900">
                  Tous les horodatages présents (détail) ({displayTimestamps.length})
                </h3>
                <svg
                  className={`w-5 h-5 text-gray-600 transition-transform duration-200 ${
                    timestampsExpanded ? 'transform rotate-180' : ''
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>

            {/* Timestamp Cards - Collapsible */}
            {timestampsExpanded && (() => {
              const blockStartMs = new Date(selectedBlock.start_time).getTime();
              const blockEndMs = new Date(selectedBlock.end_time).getTime();

              // Apply pending duration adjustments for timeline view
              let timestampsForTimeline = displayTimestamps;
              if (pendingDurationAdjustments.length > 0) {
                const blockAdjustments = pendingDurationAdjustments.filter(adj =>
                  adj.blockId === `${selectedBlock.start_time}_${selectedBlock.end_time}`
                );

                if (blockAdjustments.length > 0) {
                  const adjustmentMap = new Map();
                  const gapFillTimestamps = [];

                  blockAdjustments.forEach(adj => {
                    // Handle normal distribution plan adjustments
                    if (adj.distributionPlan && Object.keys(adj.distributionPlan).length > 0) {
                      Object.entries(adj.distributionPlan).forEach(([tsId, plan]) => {
                        adjustmentMap.set(parseFloat(tsId), plan.delta);
                      });
                    }

                    // Handle gap-filling timestamp injection
                    if (adj.gapFillingOperations && adj.gapFillingOperations.length > 0) {
                      adj.gapFillingOperations.forEach(gapOp => {
                        if (gapOp.newTimestamp) {
                          gapFillTimestamps.push(gapOp.newTimestamp);
                        }
                      });
                    }
                  });

                  // Apply distribution plan adjustments to existing timestamps
                  timestampsForTimeline = displayTimestamps.map(ts => {
                    const delta = adjustmentMap.get(ts.timestamp_id);
                    if (!delta) return ts;
                    return {
                      ...ts,
                      duration: ts.duration + delta,
                      end_time: new Date(new Date(ts.end_time).getTime() + delta).toISOString(),
                      _durationAdjusted: true,
                      _durationDelta: delta
                    };
                  });

                  // Inject gap-fill timestamps
                  if (gapFillTimestamps.length > 0) {
                    timestampsForTimeline = [...timestampsForTimeline, ...gapFillTimestamps];
                    // Sort by start_time to maintain chronological order
                    timestampsForTimeline.sort((a, b) =>
                      new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
                    );
                  }
                }
              }

              return (
              <div className="px-6 pb-6">
                <div className="space-y-3">
                  {timestampsForTimeline.map((ts, idx) => {
                  // Get block date for day-boundary calculation
                  const blockDate = selectedBlock?.start_time || ts.start_time;
                  const adjusted = getDayBoundaryAdjustedTimestamp(ts, blockDate);

                  const confidence = typeof ts.match_confidence === 'number'
                    ? ts.match_confidence
                    : (typeof ts.confidence === 'number' ? ts.confidence : 0);
                  const isHighlighted = highlightedTimestampIndex === idx;

                  return (
                    <div
                      key={`readonly-${ts.timestamp_id || idx}`}
                      ref={(el) => (timestampRefs.current[idx] = el)}
                      className={`bg-gray-50 border rounded-lg p-3 transition-all duration-300 ${
                        isHighlighted
                          ? 'border-blue-500 ring-2 ring-blue-300 shadow-lg'
                          : 'border-gray-300'
                      }`}
                    >
                      {/* Cross-day indicators */}
                      {(adjusted.crossesPreviousDay || adjusted.crossesNextDay) && (
                        <div className="mb-2 flex gap-2">
                          {adjusted.crossesPreviousDay && (
                            <span className="text-xs px-2 py-1 bg-amber-100 text-amber-700 rounded border border-amber-300">
                              ← Commence le jour précédent
                            </span>
                          )}
                          {adjusted.crossesNextDay && (
                            <span className="text-xs px-2 py-1 bg-amber-100 text-amber-700 rounded border border-amber-300">
                              Continue le jour suivant →
                            </span>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-4 gap-3 text-sm mb-2">
                        <div>
                          <span className="text-xs text-gray-500 block">Début</span>
                          <span className="font-mono font-medium text-gray-800">
                            {formatTime(adjusted.displayStart)}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs text-gray-500 block">Fin</span>
                          <span className="font-mono font-medium text-gray-800">
                            {formatTime(adjusted.displayEnd)}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs text-gray-500 block">
                            {(adjusted.crossesPreviousDay || adjusted.crossesNextDay) ? 'Durée sur ce créneau' : 'Durée'}
                          </span>
                          <span className="font-medium text-gray-800">
                            {formatDuration(adjusted.displayDuration, { alwaysShowSeconds: true })}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs text-gray-500 block">Confiance</span>
                          <div className="flex items-center gap-1">
                            <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${
                                  confidence >= 0.8 ? 'bg-green-500' :
                                  confidence >= 0.5 ? 'bg-yellow-500' : 'bg-red-500'
                                }`}
                                style={{ width: `${confidence * 100}%` }}
                              ></div>
                            </div>
                            <span className="text-xs font-medium">{Math.round(confidence * 100)}%</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-gray-200">
                        <div className="flex items-center justify-between text-sm">
                          <div>
                            <span className="text-gray-600">Client: </span>
                            <span className="font-medium text-gray-800">
                              {getDisplayName(ts)}
                            </span>
                          </div>
                          {ts.process_name && (
                            <span className="text-xs text-gray-500">
                              {ts.process_type || ts.process_name}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
              );
            })()}

            {/* Footer - Navigation and Close */}
            <div className="sticky bottom-0 bg-white border-t border-gray-200 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleNavigateBlock('prev')}
                    disabled={!canNavigatePrev()}
                    className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                      canNavigatePrev()
                        ? 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50'
                        : 'text-gray-400 bg-gray-100 cursor-not-allowed opacity-50'
                    }`}
                  >
                    ← Précédent
                  </button>
                  <button
                    onClick={() => handleNavigateBlock('next')}
                    disabled={!canNavigateNext()}
                    className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                      canNavigateNext()
                        ? 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50'
                        : 'text-gray-400 bg-gray-100 cursor-not-allowed opacity-50'
                    }`}
                  >
                    Suivant →
                  </button>
                </div>
                <button
                  onClick={handleCloseDetailPanel}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Duration Adjustment Modal */}
        {durationModalOpen && durationModalData && (
          <DurationAdjustmentModal
            isOpen={durationModalOpen}
            onClose={() => setDurationModalOpen(false)}
            onConfirm={handleDurationAdjustmentConfirm}
            client={durationModalData.client}
            currentDuration={durationModalData.currentDuration}
            timestampCount={durationModalData.timestampCount}
            blockId={durationModalData.blockId}
            displayTimestamps={displayTimestamps}
            blockStartMs={durationModalData.blockStartMs}
            blockEndMs={durationModalData.blockEndMs}
            calculateDurationAdjustment={calculateDurationAdjustment}
          />
        )}
      </div>
    </div>
  );
}
