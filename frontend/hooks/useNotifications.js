/**
 * useNotifications.js
 *
 * Custom React hook for managing notification state and polling
 * Polls the backend for idle detection notifications and manages local notification state
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { notificationAPI } from '../lib/api';

const POLL_INTERVAL = 2000; // 2 seconds - faster polling for real-time notifications

export function useNotifications() {
  const [notifications, setNotifications] = useState([]);
  const [currentIdle, setCurrentIdle] = useState(null);
  const [welcomeBack, setWelcomeBack] = useState(null);
  const [preferences, setPreferences] = useState(null);
  const [isPolling, setIsPolling] = useState(false);
  const pollIntervalRef = useRef(null);
  const previousIdleRef = useRef(null);

  /**
   * Fetch notification status from backend
   */
  const fetchNotificationStatus = useCallback(async () => {
    try {
      const status = await notificationAPI.getStatus();

      setNotifications(status.notifications || []);
      setPreferences(status.preferences);

      // Handle idle notification
      if (status.currentIdle) {
        setCurrentIdle(status.currentIdle);
        previousIdleRef.current = status.currentIdle.id;
      } else if (previousIdleRef.current && !status.currentIdle) {
        // Idle ended, clear current idle
        setCurrentIdle(null);
      }

      // Handle welcome back notification
      if (status.welcomeBack) {
        setWelcomeBack(status.welcomeBack);
        // Clear previous idle reference when welcome back appears
        previousIdleRef.current = null;
      }

      return status;
    } catch (error) {
      // Silently fail if not authenticated (401) or other errors
      if (error.response?.status === 401) {
        // User not authenticated, stop polling by clearing interval
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
          setIsPolling(false);
        }
      }
      return null;
    }
  }, []);

  /**
   * Dismiss a notification
   */
  const dismissNotification = useCallback(async (notificationId) => {
    try {
      const result = await notificationAPI.dismiss(notificationId);

      if (result.success) {
        // Remove from local state
        setNotifications(prev => prev.filter(n => n.id !== notificationId));

        // Clear specific notification states
        if (currentIdle?.id === notificationId) {
          setCurrentIdle(null);
        }
        if (welcomeBack?.id === notificationId) {
          setWelcomeBack(null);
        }
      }

      return result.success;
    } catch (error) {
      console.error('[NOTIFICATIONS] Error dismissing notification:', error);
      return false;
    }
  }, [currentIdle, welcomeBack]);

  /**
   * Update notification preferences
   */
  const updatePreferences = useCallback(async (newPreferences) => {
    try {
      const result = await notificationAPI.updatePreferences(newPreferences);

      if (result.success) {
        setPreferences(result.preferences);
      }

      return result.success;
    } catch (error) {
      console.error('[NOTIFICATIONS] Error updating preferences:', error);
      return false;
    }
  }, []);

  /**
   * Get notification preferences from localStorage
   */
  const fetchPreferences = useCallback(() => {
    try {
      // Load from localStorage (no backend call needed)
      const stored = localStorage.getItem('cesyum_notification_prefs');
      const prefs = stored ? JSON.parse(stored) : {
        desktopNotificationsEnabled: true,
        soundEnabled: false,
        autoDismissTimeout: 30000
      };
      setPreferences(prefs);
      return prefs;
    } catch (error) {
      console.error('[NOTIFICATIONS] Error loading preferences from localStorage:', error);
      // Return defaults on error
      const defaults = {
        desktopNotificationsEnabled: true,
        soundEnabled: false,
        autoDismissTimeout: 30000
      };
      setPreferences(defaults);
      return defaults;
    }
  }, []);

  /**
   * Start polling for notifications
   */
  const startPolling = useCallback(() => {
    if (isPolling) return;

    setIsPolling(true);

    // Initial fetch
    fetchNotificationStatus();

    // Setup polling interval
    pollIntervalRef.current = setInterval(() => {
      fetchNotificationStatus();
    }, POLL_INTERVAL);

    console.log('[NOTIFICATIONS] Started polling (interval: 10s)');
  }, [isPolling, fetchNotificationStatus]);

  /**
   * Stop polling for notifications
   */
  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    setIsPolling(false);
    console.log('[NOTIFICATIONS] Stopped polling');
  }, []);

  /**
   * Force refresh notification status
   */
  const refresh = useCallback(() => {
    return fetchNotificationStatus();
  }, [fetchNotificationStatus]);

  // Auto-start polling on mount
  useEffect(() => {
    startPolling();

    // Cleanup on unmount
    return () => {
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount

  // Fetch preferences on mount
  useEffect(() => {
    fetchPreferences();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount

  return {
    // State
    notifications,
    currentIdle,
    welcomeBack,
    preferences,
    isPolling,

    // Actions
    dismissNotification,
    updatePreferences,
    refresh,
    startPolling,
    stopPolling,

    // Helpers
    hasActiveNotifications: notifications.length > 0 || !!currentIdle || !!welcomeBack,
    hasIdle: !!currentIdle,
    hasWelcomeBack: !!welcomeBack,
  };
}

export default useNotifications;
