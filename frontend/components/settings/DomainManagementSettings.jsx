'use client';

import { useState, useEffect } from 'react';
import TagInput from './TagInput';
import PresetButton from './PresetButton';
import { settingsAPI } from '@/lib/api';

export default function DomainManagementSettings({ settings, onUpdate }) {
  const [presets, setPresets] = useState(null);
  const [loadingPreset, setLoadingPreset] = useState(null);

  useEffect(() => {
    // Load presets
    settingsAPI.getPresets().then(setPresets).catch(console.error);
  }, []);

  const handleDomainChange = (listType, domains) => {
    onUpdate({
      domains: {
        ...settings.domains,
        [listType]: domains
      }
    });
  };

  const applyPreset = async (listType, presetKey, presetDomains) => {
    setLoadingPreset(`${listType}-${presetKey}`);
    try {
      const currentDomains = settings.domains?.[listType] || [];
      const newDomains = [...new Set([...currentDomains, ...presetDomains])];
      handleDomainChange(listType, newDomains);
    } finally {
      setLoadingPreset(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Excluded Domains Section (Phase 1) */}
      <div className="bg-red-50 border border-red-200 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-2">
          Domaines exclus (jamais suivis)
        </h3>
        <p className="text-sm text-gray-600 mb-4">
          L'activité sur ces domaines ne sera pas enregistrée. Utilisez cette liste pour exclure les sites personnels.
        </p>

        {/* Preset Buttons */}
        {presets?.excluded && (
          <div className="mb-4 flex flex-wrap gap-2">
            {Object.entries(presets.excluded).map(([key, domains]) => (
              <PresetButton
                key={key}
                label={key.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                count={domains.length}
                onClick={() => applyPreset('excluded', key, domains)}
                loading={loadingPreset === `excluded-${key}`}
              />
            ))}
          </div>
        )}

        <TagInput
          value={settings.domains?.excluded || []}
          onChange={(domains) => handleDomainChange('excluded', domains)}
          placeholder="facebook.com"
          helpText="Les domaines exclus ne seront jamais suivis, même sur des pages de travail"
        />
      </div>

      {/* Intensive Tracking Domains Section (Phase 2) */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-2">
          Domaines à suivi intensif
        </h3>
        <p className="text-sm text-gray-600 mb-4">
          Force un suivi détaillé sur ces domaines, ignorant la période de grâce. Idéal pour les outils critiques de travail.
        </p>

        {/* Preset Buttons */}
        {presets?.intensive && (
          <div className="mb-4 flex flex-wrap gap-2">
            {Object.entries(presets.intensive).map(([key, domains]) => (
              <PresetButton
                key={key}
                label={key.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                count={domains.length}
                onClick={() => applyPreset('intensive', key, domains)}
                loading={loadingPreset === `intensive-${key}`}
              />
            ))}
          </div>
        )}

        <TagInput
          value={settings.domains?.intensive || []}
          onChange={(domains) => handleDomainChange('intensive', domains)}
          placeholder="dext.com"
          helpText="Suivi détaillé même lors de changements rapides de fenêtre"
        />
      </div>

      {/* Administrative Time Domains Section (Phase 2) */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-2">
          Temps administratif (non facturable)
        </h3>
        <p className="text-sm text-gray-600 mb-4">
          L'activité sur ces domaines sera classée comme "temps administratif" et n'sera pas assignée aux clients.
        </p>

        {/* Preset Buttons */}
        {presets?.administrative && (
          <div className="mb-4 flex flex-wrap gap-2">
            {Object.entries(presets.administrative).map(([key, domains]) => (
              <PresetButton
                key={key}
                label={key.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                count={domains.length}
                onClick={() => applyPreset('administrative', key, domains)}
                loading={loadingPreset === `administrative-${key}`}
              />
            ))}
          </div>
        )}

        <TagInput
          value={settings.domains?.administrative || []}
          onChange={(domains) => handleDomainChange('administrative', domains)}
          placeholder="outlook.com"
          helpText="Ces timestamps seront exclus des calculs de temps facturable client"
        />
      </div>
    </div>
  );
}
