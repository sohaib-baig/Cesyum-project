'use client';

import { useEffect, useState } from 'react';

/**
 * NotificationToast Component
 *
 * Displays a single notification toast with different styles for:
 * - Idle detection (grey, semi-transparent)
 * - Welcome back (colorful, prominent)
 */
export default function NotificationToast({ notification, onDismiss, onAction }) {
  const [isVisible, setIsVisible] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  // Entrance animation
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 10);
    return () => clearTimeout(timer);
  }, []);

  const handleDismiss = () => {
    setIsExiting(true);
    setTimeout(() => {
      onDismiss(notification.id);
    }, 300); // Match animation duration
  };

  const handleAction = (action) => {
    if (onAction) {
      onAction(notification, action);
    }
  };

  // Format duration
  const formatDuration = (seconds) => {
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) {
      return `${minutes} minute${minutes > 1 ? 's' : ''}`;
    }
    const hours = Math.floor(minutes / 60);
    const remainingMins = minutes % 60;
    return `${hours}h ${remainingMins}m`;
  };

  const isIdleDetection = notification.type === 'idle_detected';
  const isWelcomeBack = notification.type === 'welcome_back';

  // Idle detection notification (grey)
  if (isIdleDetection) {
    const duration = notification.data?.currentDuration || notification.data?.threshold || 0;

    return (
      <div
        className={`
          transform transition-all duration-300 ease-in-out
          ${isVisible && !isExiting ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'}
          bg-gray-600 bg-opacity-90 backdrop-blur-sm text-white rounded-lg shadow-lg p-4 mb-3
          min-w-[320px] max-w-[400px]
        `}
      >
        <div className="flex items-start gap-3">
          {/* Icon */}
          <div className="flex-shrink-0">
            <div className="w-10 h-10 bg-gray-500 bg-opacity-50 rounded-full flex items-center justify-center">
              <svg className="w-6 h-6 text-gray-200" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1">
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-semibold text-sm">Inactivité détectée</h3>
              <button
                onClick={handleDismiss}
                className="text-gray-300 hover:text-white transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <p className="text-sm text-gray-200">
              {formatDuration(duration)}
            </p>
            <p className="text-xs text-gray-300 mt-1">
              Le suivi est en pause...
            </p>
          </div>
        </div>

        {/* Pulse animation indicator */}
        <div className="mt-2 flex items-center gap-2">
          <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse"></div>
          <span className="text-xs text-gray-300">En attente de votre retour</span>
        </div>
      </div>
    );
  }

  // Welcome back notification (light purple, clean design)
  if (isWelcomeBack) {
    const duration = notification.data?.idleDuration || 0;
    const minutes = Math.floor(duration / 60);

    return (
      <div
        className={`
          transform transition-all duration-300 ease-out
          ${isVisible && !isExiting ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'}
          bg-purple-50 border border-purple-200 rounded-lg shadow-lg p-4 mb-3
          min-w-[340px] max-w-[380px]
        `}
      >
        <div className="flex items-start gap-3">
          {/* Content */}
          <div className="flex-1">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold text-base text-purple-900">Bienvenue</h3>
              <button
                onClick={handleDismiss}
                className="text-purple-400 hover:text-purple-600 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <p className="text-sm text-purple-700 mb-3">
              Inactif pendant <strong>{formatDuration(duration)}</strong>
            </p>

            {/* Action Buttons */}
            <div className="flex flex-col gap-2">
              <button
                onClick={() => handleAction('edit')}
                className="w-full bg-purple-600 text-white text-sm font-medium py-2 px-3 rounded-md hover:bg-purple-700 transition-colors"
              >
                Modifier
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => handleAction('validate')}
                  className="flex-1 bg-white border border-purple-300 text-purple-700 text-sm font-medium py-2 px-3 rounded-md hover:bg-purple-50 transition-colors"
                >
                  Valider
                </button>
                <button
                  onClick={handleDismiss}
                  className="flex-1 bg-white border border-purple-300 text-purple-700 text-sm font-medium py-2 px-3 rounded-md hover:bg-purple-50 transition-colors"
                >
                  Plus tard
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Default notification style (fallback)
  return (
    <div
      className={`
        transform transition-all duration-300 ease-in-out
        ${isVisible && !isExiting ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'}
        bg-white text-gray-900 rounded-lg shadow-lg p-4 mb-3
        min-w-[320px] max-w-[400px]
        border border-gray-200
      `}
    >
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <div className="flex items-center justify-between mb-1">
            <h3 className="font-semibold">{notification.data?.message || 'Notification'}</h3>
            <button
              onClick={handleDismiss}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <p className="text-sm text-gray-600">
            {notification.type}
          </p>
        </div>
      </div>
    </div>
  );
}
