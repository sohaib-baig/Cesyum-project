'use client';

import { createPortal } from 'react-dom';
import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import NotificationToast from './NotificationToast';
import QuickEditModal from './QuickEditModal';
import useNotifications from '../../hooks/useNotifications';
import { isUserOnWebsite, showIdleNotification, showWelcomeBackNotification, areNotificationsEnabled } from '../../lib/desktopNotifications';
import { authAPI } from '../../lib/api';

/**
 * NotificationContainer Component
 *
 * Site-wide notification manager that:
 * - Uses portal to render notifications at top-right of viewport
 * - Manages notification lifecycle (show/hide/dismiss)
 * - Handles desktop notifications when user is away
 * - Opens quick edit modal for "Modifier" action
 */
export default function NotificationContainer() {
  const router = useRouter();
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [showQuickEdit, setShowQuickEdit] = useState(false);
  const [editNotification, setEditNotification] = useState(null);

  // Track which notifications we've already shown as desktop notifications
  const [shownDesktopNotifications, setShownDesktopNotifications] = useState(new Set());

  // ALWAYS call useNotifications hook first (React rule)
  const {
    currentIdle,
    welcomeBack,
    dismissNotification,
    hasActiveNotifications
  } = useNotifications();

  // Client-side only rendering (for portal)
  useEffect(() => {
    setMounted(true);
  }, []);

  // Handle idle notification - show desktop notification if user is away
  // Only show ONCE per idle period (tracked by notification ID)
  useEffect(() => {
    if (currentIdle && areNotificationsEnabled() && !isUserOnWebsite()) {
      // Check if we've already shown this notification
      if (!shownDesktopNotifications.has(currentIdle.id)) {
        const duration = currentIdle.data?.currentDuration || currentIdle.data?.threshold || 0;
        showIdleNotification(duration, () => {
          // On click, focus browser
          window.focus();
        });

        // Mark this notification as shown
        setShownDesktopNotifications(prev => new Set([...prev, currentIdle.id]));
      }
    }

    // Cleanup: remove from tracking when idle notification disappears
    if (!currentIdle) {
      setShownDesktopNotifications(prev => {
        const newSet = new Set(prev);
        // Remove all idle_* notifications from tracking
        Array.from(newSet).forEach(id => {
          if (id.startsWith('idle_')) {
            newSet.delete(id);
          }
        });
        return newSet;
      });
    }
  }, [currentIdle]);

  // Handle welcome back notification - show desktop notification if user is away
  // Only show ONCE per welcome back period (tracked by notification ID)
  useEffect(() => {
    if (welcomeBack && areNotificationsEnabled() && !isUserOnWebsite()) {
      // Check if we've already shown this notification
      if (!shownDesktopNotifications.has(welcomeBack.id)) {
        const duration = welcomeBack.data?.idleDuration || 0;
        showWelcomeBackNotification(duration, () => {
          // On click, navigate to cesyumtime
          router.push('/cesyumtime');
        });

        // Mark this notification as shown
        setShownDesktopNotifications(prev => new Set([...prev, welcomeBack.id]));
      }
    }

    // Cleanup: remove from tracking when welcome back notification disappears
    if (!welcomeBack) {
      setShownDesktopNotifications(prev => {
        const newSet = new Set(prev);
        // Remove all welcome_back_* notifications from tracking
        Array.from(newSet).forEach(id => {
          if (id.startsWith('welcome_back_')) {
            newSet.delete(id);
          }
        });
        return newSet;
      });
    }
  }, [welcomeBack, router]);

  const handleDismiss = (notificationId) => {
    dismissNotification(notificationId);
  };

  const handleAction = (notification, action) => {
    switch (action) {
      case 'edit':
        // Open quick edit modal
        setEditNotification(notification);
        setShowQuickEdit(true);
        break;

      case 'validate':
        // User says the idle time is correct, just dismiss
        dismissNotification(notification.id);
        break;

      case 'view_timesheet':
        // Navigate to timesheets page
        router.push('/timesheets');
        dismissNotification(notification.id);
        break;

      default:
        console.warn('[NOTIFICATIONS] Unknown action:', action);
    }
  };

  const handleQuickEditClose = () => {
    setShowQuickEdit(false);
    setEditNotification(null);
  };

  const handleQuickEditSuccess = () => {
    // Dismiss the notification after successful edit
    if (editNotification) {
      dismissNotification(editNotification.id);
    }
    setShowQuickEdit(false);
    setEditNotification(null);
  };

  // Check authentication AFTER all hooks are called
  const user = authAPI.getCurrentUser();
  const publicPaths = ['/login', '/signup', '/forgot-password', '/'];
  const isPublicPage = !user || publicPaths.includes(pathname);

  // Don't render on public/unauthenticated pages
  if (isPublicPage) {
    return null;
  }

  // Don't render anything on server side or if no active notifications
  if (!mounted) {
    return null;
  }

  // Collect all active notifications
  const activeNotifications = [];
  if (currentIdle) activeNotifications.push(currentIdle);
  if (welcomeBack) activeNotifications.push(welcomeBack);

  if (activeNotifications.length === 0 && !showQuickEdit) {
    return null;
  }

  const container = (
    <>
      {/* Toast Notification Container */}
      {activeNotifications.length > 0 && (
        <div
          className="fixed top-4 right-4 z-[9999] flex flex-col items-end pointer-events-none"
          style={{ maxWidth: 'calc(100vw - 2rem)' }}
        >
          <div className="pointer-events-auto">
            {activeNotifications.map((notification) => (
              <NotificationToast
                key={notification.id}
                notification={notification}
                onDismiss={handleDismiss}
                onAction={handleAction}
              />
            ))}
          </div>
        </div>
      )}

      {/* Quick Edit Modal */}
      {showQuickEdit && editNotification && (
        <QuickEditModal
          notification={editNotification}
          onClose={handleQuickEditClose}
          onSuccess={handleQuickEditSuccess}
        />
      )}
    </>
  );

  // Use portal to render at document body level
  return createPortal(container, document.body);
}
