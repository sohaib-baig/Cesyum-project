/**
 * desktopNotifications.js
 *
 * Utility for managing browser desktop notifications
 * Handles permission requests and notification display
 */

/**
 * Check if browser supports notifications
 * @returns {boolean}
 */
export function isNotificationSupported() {
  return 'Notification' in window;
}

/**
 * Get current notification permission status
 * @returns {string} 'granted', 'denied', or 'default'
 */
export function getPermissionStatus() {
  if (!isNotificationSupported()) {
    return 'denied';
  }
  return Notification.permission;
}

/**
 * Check if notifications are enabled (permission granted)
 * @returns {boolean}
 */
export function areNotificationsEnabled() {
  return getPermissionStatus() === 'granted';
}

/**
 * Request notification permission from user
 * @returns {Promise<string>} Permission status: 'granted' or 'denied'
 */
export async function requestNotificationPermission() {
  if (!isNotificationSupported()) {
    console.warn('[DESKTOP_NOTIFICATIONS] Notifications not supported in this browser');
    return 'denied';
  }

  if (Notification.permission === 'granted') {
    return 'granted';
  }

  if (Notification.permission === 'denied') {
    return 'denied';
  }

  try {
    const permission = await Notification.requestPermission();
    console.log('[DESKTOP_NOTIFICATIONS] Permission status:', permission);
    return permission;
  } catch (error) {
    console.error('[DESKTOP_NOTIFICATIONS] Error requesting permission:', error);
    return 'denied';
  }
}

/**
 * Show a desktop notification
 * @param {string} title - Notification title
 * @param {object} options - Notification options
 * @returns {Notification|null} Notification instance or null if failed
 */
export function showDesktopNotification(title, options = {}) {
  if (!areNotificationsEnabled()) {
    console.warn('[DESKTOP_NOTIFICATIONS] Cannot show notification - permission not granted');
    return null;
  }

  try {
    const notification = new Notification(title, {
      icon: '/favicon.png',
      badge: '/favicon.png',
      requireInteraction: false, // Auto-dismiss after timeout
      ...options
    });

    // Auto-close after 10 seconds if requireInteraction is false
    if (!options.requireInteraction) {
      setTimeout(() => {
        notification.close();
      }, options.timeout || 10000);
    }

    return notification;
  } catch (error) {
    console.error('[DESKTOP_NOTIFICATIONS] Error showing notification:', error);
    return null;
  }
}

/**
 * Show idle detection notification
 * @param {number} idleDuration - Idle duration in seconds
 * @param {function} onClick - Click handler
 * @returns {Notification|null}
 */
export function showIdleNotification(idleDuration, onClick) {
  const minutes = Math.floor(idleDuration / 60);

  return showDesktopNotification('CesyumTime - Inactivité détectée', {
    body: `Vous êtes inactif depuis ${minutes} minute${minutes > 1 ? 's' : ''}`,
    tag: 'cesyum-idle', // Replace previous idle notifications
    renotify: true,
    requireInteraction: false,
    timeout: 30000, // 30 seconds
    onClick: () => {
      window.focus();
      if (onClick) onClick();
    }
  });
}

/**
 * Show welcome back notification
 * @param {number} idleDuration - Total idle duration in seconds
 * @param {function} onClick - Click handler
 * @returns {Notification|null}
 */
export function showWelcomeBackNotification(idleDuration, onClick) {
  const minutes = Math.floor(idleDuration / 60);

  const notification = showDesktopNotification('CesyumTime - Bon retour', {
    body: `Vous etiez inactif pendant ${minutes} minute${minutes > 1 ? 's' : ''}. Cliquez pour modifier.`,
    tag: 'cesyum-welcome-back',
    renotify: true,
    requireInteraction: false, // Auto-dismiss (actions not supported in basic Notification API)
    timeout: 30000 // 30 seconds
  });

  if (notification) {
    notification.onclick = () => {
      window.focus();
      notification.close();

      // Call the callback to handle navigation (using Next.js router)
      if (onClick) onClick();
    };
  }

  return notification;
}

/**
 * Check if user is currently viewing the website
 * Uses Page Visibility API
 * @returns {boolean}
 */
export function isUserOnWebsite() {
  return !document.hidden;
}

/**
 * Show notification only if user is away from website
 * @param {string} title - Notification title
 * @param {object} options - Notification options
 * @returns {Notification|null}
 */
export function showNotificationIfAway(title, options) {
  if (isUserOnWebsite()) {
    console.log('[DESKTOP_NOTIFICATIONS] User is on website, skipping desktop notification');
    return null;
  }

  return showDesktopNotification(title, options);
}

/**
 * Close all CesyumTime notifications
 */
export function closeAllNotifications() {
  // Note: There's no standard API to close all notifications
  // This is a placeholder for future implementation
  console.log('[DESKTOP_NOTIFICATIONS] Closing all notifications');
}

/**
 * Setup notification permission request with explanation
 * Shows a modal/dialog explaining why notifications are needed
 * @param {function} onPermissionGranted - Callback when permission is granted
 * @param {function} onPermissionDenied - Callback when permission is denied
 */
export async function setupNotificationsWithExplanation(onPermissionGranted, onPermissionDenied) {
  const currentStatus = getPermissionStatus();

  if (currentStatus === 'granted') {
    if (onPermissionGranted) onPermissionGranted();
    return 'granted';
  }

  if (currentStatus === 'denied') {
    if (onPermissionDenied) onPermissionDenied();
    return 'denied';
  }

  // For 'default' status, request permission
  const permission = await requestNotificationPermission();

  if (permission === 'granted') {
    if (onPermissionGranted) onPermissionGranted();
  } else {
    if (onPermissionDenied) onPermissionDenied();
  }

  return permission;
}

// Export default object with all functions
export default {
  isNotificationSupported,
  getPermissionStatus,
  areNotificationsEnabled,
  requestNotificationPermission,
  showDesktopNotification,
  showIdleNotification,
  showWelcomeBackNotification,
  isUserOnWebsite,
  showNotificationIfAway,
  closeAllNotifications,
  setupNotificationsWithExplanation
};
