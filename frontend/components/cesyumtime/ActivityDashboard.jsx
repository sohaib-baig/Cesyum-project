'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { activityAPI, trackingAPI } from '../../lib/api';

export default function ActivityDashboard() {
  const [activityData, setActivityData] = useState(null);
  const [trackingStatus, setTrackingStatus] = useState(null);
  const [currentActivity, setCurrentActivity] = useState(null); // NEW: Real-time current activity
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(new Date());
  const [lastActivityUpdate, setLastActivityUpdate] = useState(new Date()); // NEW: Track current activity updates

  // Tracking control state
  const [trackingEnabled, setTrackingEnabled] = useState(false); // Default to false until fetched from backend
  const [trackingActive, setTrackingActive] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [toggleMessage, setToggleMessage] = useState(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);

  // Fetch tracking control status
  const fetchTrackingStatus = async () => {
    try {
      const status = await trackingAPI.getStatus();
      setTrackingEnabled(status.tracking_enabled);
      setTrackingActive(status.tracking_active);
    } catch (err) {
      console.error('[TRACKING] Error fetching tracking status:', err);
    }
  };

  // Fetch current activity (lightweight, real-time)
  const fetchCurrentActivity = async () => {
    try {
      const activity = await activityAPI.getCurrentActivity();
      setCurrentActivity(activity);
      setLastActivityUpdate(new Date());
    } catch (err) {
      console.error('[ACTIVITY] Error fetching current activity:', err);
      // Don't set error state for current activity failures - just keep previous state
    }
  };

  // Fetch all activity data
  const fetchActivityData = async () => {
    try {
      const [today, status] = await Promise.all([
        activityAPI.getTodayActivity(),
        activityAPI.getCurrentStatus()
      ]);

      setActivityData(today);
      setTrackingStatus(status);
      setLastUpdate(new Date());
      setError(null);
    } catch (err) {
      console.error('[ACTIVITY] Error fetching activity data:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Handle tracking toggle
  const handleTrackingToggle = async (enabled) => {
    if (!enabled && !showConfirmDialog) {
      // Show confirmation dialog when disabling
      setShowConfirmDialog(true);
      return;
    }

    setToggling(true);
    setShowConfirmDialog(false);

    try {
      const result = await trackingAPI.toggle(enabled);

      setTrackingEnabled(result.tracking_enabled);
      setTrackingActive(result.tracking_active);
      setToggleMessage({
        type: 'success',
        text: result.message
      });

      // Refresh activity data after toggle
      await fetchActivityData();
      await fetchTrackingStatus();

      // Clear message after 3 seconds
      setTimeout(() => setToggleMessage(null), 3000);
    } catch (err) {
      console.error('[TRACKING] Error toggling tracking:', err);
      setToggleMessage({
        type: 'error',
        text: err.response?.data?.error || 'Erreur lors du changement d\'état'
      });

      // Clear message after 5 seconds
      setTimeout(() => setToggleMessage(null), 5000);
    } finally {
      setToggling(false);
    }
  };

  // Initial load
  useEffect(() => {
    fetchActivityData();
    fetchTrackingStatus();
    fetchCurrentActivity(); // NEW: Also fetch current activity on load
  }, []);

  // Auto-refresh stats every 60 seconds (heavy data)
  useEffect(() => {
    const interval = setInterval(() => {
      fetchActivityData();
      fetchTrackingStatus();
    }, 60000); // 60 seconds

    return () => clearInterval(interval);
  }, []);

  // Auto-refresh current activity every 15 seconds (lightweight, real-time)
  useEffect(() => {
    const interval = setInterval(() => {
      fetchCurrentActivity();
    }, 15000); // 15 seconds for more responsive updates

    return () => clearInterval(interval);
  }, []);

  // Format duration from milliseconds to hours and minutes
  const formatDuration = (ms) => {
    const hours = Math.floor(ms / (1000 * 60 * 60));
    const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  };

  // Format time (HH:MM)
  const formatTime = (dateString) => {
    if (!dateString) return '--:--';
    const date = new Date(dateString);
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };

  // Calculate time ago
  const timeAgo = (dateString) => {
    if (!dateString) return 'jamais';
    const now = new Date();
    const past = new Date(dateString);
    const diffMs = now - past;
    const diffMins = Math.floor(diffMs / (1000 * 60));

    if (diffMins < 1) return 'à l\'instant';
    if (diffMins === 1) return 'il y a 1 minute';
    if (diffMins < 60) return `il y a ${diffMins} minutes`;

    const diffHours = Math.floor(diffMins / 60);
    if (diffHours === 1) return 'il y a 1 heure';
    if (diffHours < 24) return `il y a ${diffHours} heures`;

    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'hier';
    return `il y a ${diffDays} jours`;
  };

  if (loading) {
    return (
      <div className="bg-white rounded-lg shadow p-6">
        <div className="animate-pulse">
          <div className="h-6 bg-gray-200 rounded w-1/4 mb-4"></div>
          <div className="h-4 bg-gray-200 rounded w-1/2 mb-2"></div>
          <div className="h-4 bg-gray-200 rounded w-1/3"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-lg shadow p-6">
        <div className="text-red-600">
          <p className="font-medium">Erreur de chargement</p>
          <p className="text-sm">{error}</p>
          <button
            onClick={fetchActivityData}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Tracking Control Card */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg shadow-md p-6 border border-blue-200">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <h2 className="text-xl font-bold text-gray-900 mb-2">
              Contrôle du suivi
            </h2>
            <p className="text-sm text-gray-600">
              {trackingEnabled
                ? 'Le suivi est actuellement activé. Les timestamps sont enregistrés dans la base de données.'
                : 'Le suivi est actuellement désactivé. Aucun timestamp n\'est enregistré.'}
            </p>
            {trackingActive && trackingEnabled && (
              <p className="text-xs text-green-600 mt-1 font-medium">
                ✓ Session de suivi active
              </p>
            )}
          </div>

          <div className="flex items-center space-x-4">
            <div className="text-right">
              <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${
                trackingEnabled ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
              }`}>
                {trackingEnabled ? 'Activé' : 'Désactivé'}
              </span>
            </div>

            <button
              onClick={() => handleTrackingToggle(!trackingEnabled)}
              disabled={toggling}
              className={`relative inline-flex h-10 w-20 items-center rounded-full transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                trackingEnabled ? 'bg-blue-600' : 'bg-gray-300'
              }`}
            >
              <span
                className={`inline-block h-8 w-8 transform rounded-full bg-white shadow-lg transition-transform duration-300 ${
                  trackingEnabled ? 'translate-x-11' : 'translate-x-1'
                }`}
              >
                {toggling && (
                  <svg className="animate-spin h-8 w-8 text-blue-600 p-1.5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                )}
              </span>
            </button>
          </div>
        </div>

        {/* Toggle Message */}
        {toggleMessage && (
          <div className={`mt-4 p-3 rounded-lg ${
            toggleMessage.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
          }`}>
            <div className="flex items-center">
              {toggleMessage.type === 'success' ? (
                <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              )}
              <span className="font-medium">{toggleMessage.text}</span>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog */}
      {showConfirmDialog && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999] overflow-y-auto">
          <div className="bg-white rounded-lg shadow-xl p-6 max-w-md mx-4 my-8">
            <div className="flex items-start space-x-4">
              <div className="flex-shrink-0">
                <svg className="w-12 h-12 text-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-gray-900 mb-2">
                  Désactiver le suivi ?
                </h3>
                <p className="text-sm text-gray-600 mb-4">
                  Cela arrêtera complètement l'enregistrement des timestamps. Toutes les sessions actives seront terminées et plus aucune activité ne sera enregistrée jusqu'à ce que vous réactiviez le suivi.
                </p>
                <div className="flex space-x-3">
                  <button
                    onClick={() => handleTrackingToggle(false)}
                    disabled={toggling}
                    className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium disabled:opacity-50"
                  >
                    Désactiver
                  </button>
                  <button
                    onClick={() => setShowConfirmDialog(false)}
                    className="flex-1 px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors font-medium"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Current Status Card */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-900">
            État actuel
          </h2>
          <div className="flex items-center space-x-2">
            <div className={`w-3 h-3 rounded-full ${
              currentActivity?.status === 'active' ? 'bg-green-500 animate-pulse' : 'bg-gray-400'
            }`}></div>
            <span className={`text-sm font-medium ${
              currentActivity?.status === 'active' ? 'text-green-600' : 'text-gray-500'
            }`}>
              {currentActivity?.status === 'active' ? 'Suivi actif' : 'Inactif'}
            </span>
          </div>
        </div>

        {currentActivity?.currentActivity ? (
          <div className="space-y-4">
            {/* Process Info */}
            <div className="flex items-start space-x-3 border-l-4 border-blue-500 pl-4">
              <div className="flex-shrink-0 mt-1">
                {currentActivity.currentActivity.processType === 'web' ? (
                  <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                  </svg>
                ) : currentActivity.currentActivity.processType === 'office' ? (
                  <svg className="w-6 h-6 text-orange-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-600">Processus actif</p>
                <p className="text-lg font-semibold text-gray-900 truncate">
                  {currentActivity.currentActivity.browserType || currentActivity.currentActivity.processName}
                </p>
                {currentActivity.currentActivity.domain && (
                  <p className="text-sm text-gray-600 truncate mt-1">
                    {currentActivity.currentActivity.domain}
                  </p>
                )}
                {currentActivity.currentActivity.pageTitle && (
                  <p className="text-xs text-gray-500 truncate mt-0.5">
                    {currentActivity.currentActivity.pageTitle}
                  </p>
                )}
              </div>
            </div>

            {/* Client Match Info */}
            <div className="bg-gray-50 rounded-lg p-4">
              {currentActivity.currentActivity.clientId > 0 && currentActivity.currentActivity.clientName ? (
                <div className="space-y-2">
                  <div>
                    <p className="text-sm text-gray-600">Client actuel</p>
                    <p className="text-lg font-semibold text-gray-900">{currentActivity.currentActivity.clientName}</p>
                  </div>

                  {/* Confidence Meter */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-xs text-gray-600">Confiance</p>
                      <span className={`text-xs font-medium ${
                        currentActivity.currentActivity.confidence >= 80 ? 'text-green-600' :
                        currentActivity.currentActivity.confidence >= 50 ? 'text-yellow-600' :
                        'text-red-600'
                      }`}>
                        {currentActivity.currentActivity.confidence}%
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full transition-all ${
                          currentActivity.currentActivity.confidence >= 80 ? 'bg-green-500' :
                          currentActivity.currentActivity.confidence >= 50 ? 'bg-yellow-500' :
                          'bg-red-500'
                        }`}
                        style={{ width: `${currentActivity.currentActivity.confidence}%` }}
                      ></div>
                    </div>
                  </div>

                  {/* Match Method Badge */}
                  {currentActivity.currentActivity.matchMethod && (
                    <div className="flex items-center space-x-2">
                      <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-blue-100 text-blue-800">
                        {currentActivity.currentActivity.matchMethod === 'identifier' && 'Identifiant'}
                        {currentActivity.currentActivity.matchMethod === 'token' && 'Token'}
                        {currentActivity.currentActivity.matchMethod === 'fuzzy' && 'Fuzzy'}
                        {!['identifier', 'token', 'fuzzy'].includes(currentActivity.currentActivity.matchMethod) && currentActivity.currentActivity.matchMethod}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-2">
                  <p className="text-gray-600 font-medium">Aucun client détecté</p>
                  <p className="text-xs text-gray-500 mt-1">Aucune correspondance trouvée pour cette activité</p>
                </div>
              )}
            </div>

            {/* Session Start Time */}
            {currentActivity.currentActivity.startTime && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-600">Début de session</span>
                <span className="text-gray-900 font-medium">{formatTime(currentActivity.currentActivity.startTime)}</span>
              </div>
            )}

            {/* Last Update Indicator */}
            <div className="text-xs text-gray-400 text-right">
              Mis à jour {timeAgo(lastActivityUpdate.toISOString())}
            </div>
          </div>
        ) : (
          <div className="text-gray-500 text-center py-8">
            <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
            </svg>
            <p className="font-medium">Aucune session active</p>
            {trackingStatus?.lastActivity && (
              <p className="text-sm mt-2">
                Dernière activité: {timeAgo(trackingStatus.lastActivity.time)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Today's Statistics */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Aujourd'hui</h2>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-blue-50 rounded-lg p-4">
            <p className="text-sm text-gray-600 mb-1">Temps total</p>
            <p className="text-2xl font-bold text-blue-600">
              {formatDuration(activityData?.totalDurationMs || 0)}
            </p>
          </div>

          <div className="bg-green-50 rounded-lg p-4">
            <p className="text-sm text-gray-600 mb-1">Temps facturable</p>
            <p className="text-2xl font-bold text-green-600">
              {formatDuration(activityData?.activeDurationMs || 0)}
            </p>
          </div>

          <div className="bg-orange-50 rounded-lg p-4">
            <p className="text-sm text-gray-600 mb-1">Temps d'inactivité</p>
            <p className="text-2xl font-bold text-orange-600">
              {formatDuration(activityData?.idleDurationMs || 0)}
            </p>
          </div>

          <div className="bg-purple-50 rounded-lg p-4">
            <p className="text-sm text-gray-600 mb-1">Périodes</p>
            <p className="text-2xl font-bold text-purple-600">
              {activityData?.totalTimestamps || 0}
            </p>
          </div>
        </div>

        {/* Top Clients Today */}
        {activityData?.clientActivity && activityData.clientActivity.length > 0 && (
          <div className="mt-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Principaux clients</h3>
            <div className="space-y-2">
              {activityData.clientActivity.slice(0, 5).map((client, index) => (
                <div key={index} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex-1">
                    <p className="font-medium text-gray-900">{client.name}</p>
                    <p className="text-xs text-gray-500">
                      {client.timestamps.length} période{client.timestamps.length > 1 ? 's' : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-gray-900">{formatDuration(client.durationMs)}</p>
                    {client.confidence > 0 && (
                      <p className="text-xs text-gray-500">
                        {Math.round(client.confidence * 100)}% conf.
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Last Update Timestamp */}
      <div className="text-center text-sm text-gray-500">
        Dernière mise à jour: {lastUpdate.toLocaleTimeString('fr-FR')}
      </div>
    </div>
  );
}
