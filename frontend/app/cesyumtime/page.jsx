'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authAPI, settingsAPI, configAPI } from '@/lib/api';
import Sidebar from '@/components/Sidebar';
import UserMenu from '@/components/UserMenu';
import TrackingBehaviorSettings from '@/components/settings/TrackingBehaviorSettings';
import DomainManagementSettings from '@/components/settings/DomainManagementSettings';
import ActivityDashboard from '@/components/cesyumtime/ActivityDashboard';
import { useSidebar } from '@/contexts/SidebarContext';

export default function CesyumTimePage() {
  const router = useRouter();
  const { isExpanded } = useSidebar();
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('overview'); // Changed default to 'overview'
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  // Config file state (idle detection and display)
  const [idleConfig, setIdleConfig] = useState(null);
  const [displayConfig, setDisplayConfig] = useState(null);

  // Database settings state (for domains only)
  const [backendSettings, setBackendSettings] = useState({
    domains: {
      excluded: [],
      intensive: [],
      administrative: []
    }
  });

  useEffect(() => {
    const userData = authAPI.getCurrentUser();
    if (!userData) {
      router.push('/login');
      return;
    }
    setUser(userData);

    // Load config files and database settings in parallel
    Promise.all([
      configAPI.getIdleConfig(),
      configAPI.getDisplayConfig(),
      settingsAPI.getSettings()
    ])
      .then(([idleResponse, displayResponse, settingsResponse]) => {
        if (idleResponse.success) {
          setIdleConfig(idleResponse.config);
        }
        if (displayResponse.success) {
          setDisplayConfig(displayResponse.config);
        }
        if (settingsResponse.success && settingsResponse.settings) {
          setBackendSettings(settingsResponse.settings);
        }
      })
      .catch(error => {
        console.error('Failed to load settings:', error);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [router]);

  const handleIdleConfigUpdate = (configUpdate) => {
    setIdleConfig(prev => ({
      ...prev,
      ...configUpdate
    }));
    setSaved(false);
  };

  const handleDisplayConfigUpdate = (configUpdate) => {
    setDisplayConfig(prev => ({
      ...prev,
      ...configUpdate
    }));
    setSaved(false);
  };

  const handleBackendUpdate = (settingsUpdate) => {
    setBackendSettings(prev => ({
      ...prev,
      ...settingsUpdate
    }));
    setSaved(false);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const promises = [];

      // Save config files if tracking tab is active
      if (activeTab === 'tracking') {
        if (idleConfig) {
          promises.push(configAPI.updateIdleConfig(idleConfig));
        }
        if (displayConfig) {
          promises.push(configAPI.updateDisplayConfig(displayConfig));
        }
      }

      // Save database settings if domains tab is active
      if (activeTab === 'domains') {
        promises.push(settingsAPI.updateSettings(backendSettings));
      }

      const results = await Promise.all(promises);

      // Check if all saves were successful
      if (results.every(r => r.success)) {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      } else {
        throw new Error('Some settings failed to save');
      }
    } catch (error) {
      console.error('Failed to save settings:', error);
      alert('Erreur lors de la sauvegarde des paramètres');
    } finally {
      setSaving(false);
    }
  };

  if (!user || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-gray-600">Chargement...</div>
      </div>
    );
  }

  const tabs = [
    { id: 'overview', label: 'Vue d\'ensemble' },
    { id: 'tracking', label: 'Comportement de suivi' },
    { id: 'domains', label: 'Gestion des domaines' }
  ];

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
              <div>
                <h1 className="text-lg font-bold text-gray-900">CesyumTime</h1>
              </div>
              <UserMenu />
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="p-8">
          <div className="max-w-4xl mx-auto">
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

            {/* Tab Navigation */}
            <div className="mb-6 border-b border-gray-200">
              <nav className="flex space-x-8">
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                      activeTab === tab.id
                        ? 'border-primary text-primary'
                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </nav>
            </div>

            {/* Tab Content */}
            <div className="space-y-6">
              {/* Overview Tab (Activity Dashboard) */}
              {activeTab === 'overview' && (
                <ActivityDashboard />
              )}

              {/* Tracking Behavior Tab */}
              {activeTab === 'tracking' && (
                <div className="bg-white rounded-lg shadow">
                  <div className="px-6 py-4 border-b border-gray-200">
                    <h2 className="text-lg font-semibold text-gray-900">Comportement de suivi</h2>
                    <p className="text-sm text-gray-600 mt-1">
                      Configurez comment CesyumTime suit votre activité et correspond les clients
                    </p>
                  </div>

                  <div className="px-6 py-6">
                    {idleConfig && displayConfig ? (
                      <TrackingBehaviorSettings
                        idleConfig={idleConfig}
                        displayConfig={displayConfig}
                        onIdleUpdate={handleIdleConfigUpdate}
                        onDisplayUpdate={handleDisplayConfigUpdate}
                      />
                    ) : (
                      <div className="text-gray-600">Chargement...</div>
                    )}
                  </div>
                </div>
              )}

              {/* Domain Management Tab */}
              {activeTab === 'domains' && (
                <div className="bg-white rounded-lg shadow">
                  <div className="px-6 py-4 border-b border-gray-200">
                    <h2 className="text-lg font-semibold text-gray-900">Gestion des domaines</h2>
                    <p className="text-sm text-gray-600 mt-1">
                      Contrôlez quels sites web sont suivis, exclus ou classés comme temps administratif
                    </p>
                  </div>

                  <div className="px-6 py-6">
                    <DomainManagementSettings
                      settings={backendSettings}
                      onUpdate={handleBackendUpdate}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Save Button (only show for settings tabs) */}
            {activeTab !== 'overview' && (
              <div className="mt-8 flex justify-end">
                <button
                  onClick={handleSave}
                disabled={saving}
                className="px-6 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer les paramètres'}
              </button>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
