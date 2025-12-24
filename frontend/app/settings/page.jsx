'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authAPI, notificationAPI } from '@/lib/api';
import Sidebar from '@/components/Sidebar';
import UserMenu from '@/components/UserMenu';
import { getPermissionStatus, requestNotificationPermission, areNotificationsEnabled } from '@/lib/desktopNotifications';
import { useSidebar } from '@/contexts/SidebarContext';

export default function SettingsPage() {
  const router = useRouter();
  const { isExpanded } = useSidebar();
  const [user, setUser] = useState(null);
  const [saved, setSaved] = useState(false);

  // Local settings state (from localStorage - for display preferences)
  const [localSettings, setLocalSettings] = useState({
    timezone: 'Europe/Paris',
    dateFormat: 'DD/MM/YYYY',
    timeFormat: '24h',
    language: 'fr',
    minTimestampDuration: 60,
  });

  // Notification preferences state
  const [notificationPrefs, setNotificationPrefs] = useState({
    desktopNotificationsEnabled: true,
    soundEnabled: false,
    autoDismissTimeout: 30000
  });
  const [desktopPermission, setDesktopPermission] = useState('default');

  // Common timezone options for accounting firms
  const timezoneOptions = [
    { value: 'Europe/Paris', label: 'Europe/Paris (France, CET)' },
    { value: 'Europe/Brussels', label: 'Europe/Brussels (Belgique, CET)' },
    { value: 'Europe/Zurich', label: 'Europe/Zurich (Suisse, CET)' },
    { value: 'Europe/Luxembourg', label: 'Europe/Luxembourg (Luxembourg, CET)' },
    { value: 'America/New_York', label: 'America/New_York (EST)' },
    { value: 'America/Chicago', label: 'America/Chicago (CST)' },
    { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST)' },
    { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST)' },
    { value: 'Asia/Shanghai', label: 'Asia/Shanghai (CST)' },
    { value: 'UTC', label: 'UTC (Temps Universel)' },
  ];

  useEffect(() => {
    const userData = authAPI.getCurrentUser();
    if (!userData) {
      router.push('/login');
      return;
    }
    setUser(userData);

    // Load local settings from localStorage
    const savedLocalSettings = localStorage.getItem('cesyum_settings');
    if (savedLocalSettings) {
      const parsed = JSON.parse(savedLocalSettings);
      setLocalSettings(prev => ({
        ...prev,
        ...parsed,
        minTimestampDuration: parsed.minTimestampDuration !== undefined ? parsed.minTimestampDuration : 60
      }));
    }

    // Load notification preferences from localStorage (NOT backend)
    // Rationale: Notifications are ephemeral, no need for multi-device sync
    const savedNotificationPrefs = localStorage.getItem('cesyum_notification_prefs');
    if (savedNotificationPrefs) {
      const parsed = JSON.parse(savedNotificationPrefs);
      setNotificationPrefs(prev => ({
        ...prev,
        ...parsed
      }));
    }

    // Check desktop notification permission status
    setDesktopPermission(getPermissionStatus());
  }, [router]);

  const handleChange = (key, value) => {
    setLocalSettings(prev => ({
      ...prev,
      [key]: value
    }));
    setSaved(false);
  };

  const handleNotificationChange = (key, value) => {
    setNotificationPrefs(prev => ({
      ...prev,
      [key]: value
    }));
    setSaved(false);
  };

  const handleRequestPermission = async () => {
    const permission = await requestNotificationPermission();
    setDesktopPermission(permission);

    if (permission === 'granted') {
      handleNotificationChange('desktopNotificationsEnabled', true);
    }
  };

  const handleSave = async () => {
    // Save local settings to localStorage
    localStorage.setItem('cesyum_settings', JSON.stringify(localSettings));

    // Save notification preferences to localStorage (NOT backend)
    // Rationale: Per-browser preferences, no multi-device sync needed
    localStorage.setItem('cesyum_notification_prefs', JSON.stringify(notificationPrefs));

    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-gray-600">Chargement...</div>
      </div>
    );
  }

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
        <header className="h-16 bg-white border-b border-gray-200 sticky top-0 z-10 flex items-center">
          <div className="px-8 flex-1">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-bold text-gray-900">Paramètres</h1>
              <UserMenu />
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="p-8">
          <div className="max-w-3xl mx-auto">
            {/* Save Success Message */}
            {saved && (
              <div className="mb-6 bg-green-50 border border-green-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-green-800">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="font-medium">Paramètres enregistrés avec succès</span>
                </div>
              </div>
            )}

            {/* Regional Settings */}
            <div className="bg-white rounded-lg shadow mb-6">
              <div className="px-6 py-4 border-b border-gray-200">
                <h2 className="text-lg font-semibold text-gray-900">Paramètres Régionaux</h2>
                <p className="text-sm text-gray-600 mt-1">
                  Configurez votre fuseau horaire et vos préférences d'affichage
                </p>
              </div>

              <div className="px-6 py-4 space-y-6">
                {/* Timezone Selection */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Fuseau horaire
                  </label>
                  <select
                    value={localSettings.timezone}
                    onChange={(e) => handleChange('timezone', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    {timezoneOptions.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-sm text-gray-500">
                    Les heures affichées seront converties selon ce fuseau horaire.
                    Cela affecte les feuilles de temps, l'analyse et tous les rapports.
                  </p>
                </div>

                {/* Date Format */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Format de date
                  </label>
                  <select
                    value={localSettings.dateFormat}
                    onChange={(e) => handleChange('dateFormat', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="DD/MM/YYYY">JJ/MM/AAAA (ex: 27/10/2025)</option>
                    <option value="MM/DD/YYYY">MM/JJ/AAAA (ex: 10/27/2025)</option>
                    <option value="YYYY-MM-DD">AAAA-MM-JJ (ex: 2025-10-27)</option>
                  </select>
                </div>

                {/* Time Format */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Format d'heure
                  </label>
                  <div className="flex gap-4">
                    <label className="flex items-center">
                      <input
                        type="radio"
                        name="timeFormat"
                        value="24h"
                        checked={localSettings.timeFormat === '24h'}
                        onChange={(e) => handleChange('timeFormat', e.target.value)}
                        className="mr-2"
                      />
                      <span className="text-sm text-gray-700">24 heures (14:30)</span>
                    </label>
                    <label className="flex items-center">
                      <input
                        type="radio"
                        name="timeFormat"
                        value="12h"
                        checked={localSettings.timeFormat === '12h'}
                        onChange={(e) => handleChange('timeFormat', e.target.value)}
                        className="mr-2"
                      />
                      <span className="text-sm text-gray-700">12 heures (2:30 PM)</span>
                    </label>
                  </div>
                </div>

                {/* Minimum Timestamp Duration */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Durée minimale des timestamps
                  </label>
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <label className="block text-xs text-gray-600 mb-1">Minutes</label>
                      <select
                        value={Math.floor((localSettings.minTimestampDuration || 60) / 60)}
                        onChange={(e) => {
                          const minutes = parseInt(e.target.value);
                          const seconds = (localSettings.minTimestampDuration || 60) % 60;
                          handleChange('minTimestampDuration', minutes * 60 + seconds);
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      >
                        {[0, 1, 2, 3, 4, 5].map(min => (
                          <option key={min} value={min}>{min} min</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1">
                      <label className="block text-xs text-gray-600 mb-1">Secondes</label>
                      <select
                        value={(localSettings.minTimestampDuration || 60) % 60}
                        onChange={(e) => {
                          const minutes = Math.floor((localSettings.minTimestampDuration || 60) / 60);
                          const seconds = parseInt(e.target.value);
                          handleChange('minTimestampDuration', minutes * 60 + seconds);
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      >
                        {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map(sec => (
                          <option key={sec} value={sec}>{sec} sec</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-gray-500">
                    Les timestamps d'une durée inférieure ne seront pas affichés dans les feuilles de temps.
                    Les timestamps consécutifs peuvent être fusionnés s'ils dépassent cette durée.
                  </p>
                </div>
              </div>
            </div>

            {/* Language Settings */}
            <div className="bg-white rounded-lg shadow mb-6">
              <div className="px-6 py-4 border-b border-gray-200">
                <h2 className="text-lg font-semibold text-gray-900">Langue</h2>
              </div>

              <div className="px-6 py-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Langue de l'interface
                </label>
                <select
                  value={localSettings.language}
                  onChange={(e) => handleChange('language', e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </select>
                <p className="mt-2 text-sm text-gray-500">
                  Note: La traduction anglaise sera disponible prochainement
                </p>
              </div>
            </div>

            {/* Notification Preferences */}
            <div className="bg-white rounded-lg shadow mb-6">
              <div className="px-6 py-4 border-b border-gray-200">
                <h2 className="text-lg font-semibold text-gray-900">Notifications</h2>
                <p className="text-sm text-gray-600 mt-1">
                  Configurez comment vous souhaitez être notifié lors de périodes d'inactivité
                </p>
              </div>

              <div className="px-6 py-4 space-y-6">
                {/* Desktop Notifications */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex-1">
                      <label className="block text-sm font-medium text-gray-700">
                        Notifications de bureau
                      </label>
                      <p className="text-xs text-gray-500 mt-1">
                        Recevoir des notifications système quand vous êtes inactif
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationPrefs.desktopNotificationsEnabled && desktopPermission === 'granted'}
                        onChange={(e) => handleNotificationChange('desktopNotificationsEnabled', e.target.checked)}
                        disabled={desktopPermission !== 'granted'}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 peer-disabled:opacity-50 peer-disabled:cursor-not-allowed"></div>
                    </label>
                  </div>

                  {/* Permission Status */}
                  {desktopPermission !== 'granted' && (
                    <div className="mt-3 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                      <div className="flex items-start gap-2">
                        <svg className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-yellow-800">
                            {desktopPermission === 'denied'
                              ? 'Permission refusée'
                              : 'Permission requise'
                            }
                          </p>
                          <p className="text-xs text-yellow-700 mt-1">
                            {desktopPermission === 'denied'
                              ? 'Vous avez refusé les notifications. Vous devez les activer dans les paramètres de votre navigateur.'
                              : 'Cliquez sur le bouton ci-dessous pour autoriser les notifications de bureau.'
                            }
                          </p>
                          {desktopPermission !== 'denied' && (
                            <button
                              onClick={handleRequestPermission}
                              className="mt-2 text-xs bg-yellow-600 text-white px-3 py-1 rounded hover:bg-yellow-700 transition-colors"
                            >
                              Autoriser les notifications
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Sound Notifications */}
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <label className="block text-sm font-medium text-gray-700">
                        Son de notification
                      </label>
                      <p className="text-xs text-gray-500 mt-1">
                        Jouer un son lors de l'affichage des notifications
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationPrefs.soundEnabled}
                        onChange={(e) => handleNotificationChange('soundEnabled', e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>
                </div>

                {/* Auto-dismiss Timeout */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Masquage automatique des notifications
                  </label>
                  <select
                    value={notificationPrefs.autoDismissTimeout}
                    onChange={(e) => handleNotificationChange('autoDismissTimeout', parseInt(e.target.value))}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value={5000}>5 secondes</option>
                    <option value={10000}>10 secondes</option>
                    <option value={30000}>30 secondes</option>
                    <option value={60000}>1 minute</option>
                    <option value={0}>Jamais (manuel uniquement)</option>
                  </select>
                  <p className="mt-2 text-sm text-gray-500">
                    Durée d'affichage des notifications avant masquage automatique
                  </p>
                </div>
              </div>
            </div>

            {/* User Info (Read-only) */}
            <div className="bg-white rounded-lg shadow mb-6">
              <div className="px-6 py-4 border-b border-gray-200">
                <h2 className="text-lg font-semibold text-gray-900">Informations Utilisateur</h2>
              </div>

              <div className="px-6 py-4 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <div className="text-sm text-gray-900">{user.email}</div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nom</label>
                  <div className="text-sm text-gray-900">{user.prenom} {user.nom}</div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Grades</label>
                  <div className="flex gap-2 flex-wrap">
                    {user.grades && user.grades.map((grade, index) => (
                      <span
                        key={index}
                        className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800"
                      >
                        {grade}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Save Button */}
            <div className="flex justify-end">
              <button
                onClick={handleSave}
                className="px-6 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors font-medium"
              >
                Enregistrer les paramètres
              </button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
