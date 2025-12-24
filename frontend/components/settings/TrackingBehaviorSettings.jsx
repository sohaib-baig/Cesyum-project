'use client';

export default function TrackingBehaviorSettings({ idleConfig, displayConfig, onIdleUpdate, onDisplayUpdate }) {
  const handleIdleChange = (key, value) => {
    onIdleUpdate({
      idle: {
        ...idleConfig.idle,
        [key]: value
      }
    });
  };

  const handleDisplayChange = (key, value) => {
    onDisplayUpdate({
      [key]: value
    });
  };

  return (
    <div className="space-y-8">
      {/* Activity Detection Section */}
      <div>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Détection d'activité</h3>
        <div className="space-y-6">
          {/* Idle Time Threshold */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Pause du suivi après inactivité
            </label>
            <select
              value={idleConfig.idle?.timestampPauseThresholdSeconds || 60}
              onChange={(e) => handleIdleChange('timestampPauseThresholdSeconds', parseInt(e.target.value))}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value={30}>30 secondes</option>
              <option value={60}>1 minute</option>
              <option value={120}>2 minutes</option>
              <option value={300}>5 minutes</option>
              <option value={0}>Jamais (suivi continu)</option>
            </select>
            <p className="mt-2 text-sm text-gray-500">
              Définit combien de temps vous devez être inactif avant que le suivi ne se mette en pause
            </p>
          </div>

          {/* Minimum Idle Duration */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Durée minimale d'inactivité à suivre
            </label>
            <select
              value={(idleConfig.idle?.minimumIdleDurationMs || 60000) / 1000}
              onChange={(e) => handleIdleChange('minimumIdleDurationMs', parseInt(e.target.value) * 1000)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value={30}>30 secondes</option>
              <option value={60}>1 minute</option>
              <option value={120}>2 minutes</option>
              <option value={300}>5 minutes</option>
            </select>
            <p className="mt-2 text-sm text-gray-500">
              Les périodes d'inactivité plus courtes que cette durée seront ignorées
            </p>
          </div>
        </div>
      </div>

      {/* Display Preferences Section */}
      <div>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Préférences d'affichage</h3>
        <div className="space-y-6">
          {/* Block Aggregation Size */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-3">
              Taille des blocs de temps
            </label>
            <div className="grid grid-cols-5 gap-2">
              {[5, 10, 15, 30, 60].map((minutes) => (
                <button
                  key={minutes}
                  onClick={() => handleDisplayChange('minimalAssignmentMinutes', minutes)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    (displayConfig.minimalAssignmentMinutes || 15) === minutes
                      ? 'bg-primary text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {minutes} min
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-gray-500">
              Détermine comment votre activité est regroupée dans les feuilles de temps. Des blocs plus petits montrent plus de détails.
            </p>
          </div>
        </div>
      </div>

      {/* Client Matching Section */}
      <div>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Correspondance client</h3>
        <div className="space-y-6">
          {/* Confidence Threshold */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Seuil de confiance minimum
            </label>
            <div className="space-y-2">
              <input
                type="range"
                min="0.10"
                max="0.50"
                step="0.05"
                value={displayConfig.confidenceReviewThreshold || 0.20}
                onChange={(e) => handleDisplayChange('confidenceReviewThreshold', parseFloat(e.target.value))}
                className="w-full"
              />
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Stricte (0.10)</span>
                <span className="font-semibold text-blue-600">
                  {displayConfig.confidenceReviewThreshold || 0.20}
                </span>
                <span className="text-gray-500">Permissive (0.50)</span>
              </div>
            </div>
            <p className="mt-2 text-sm text-gray-500">
              Si plusieurs clients ont des scores dans cette marge, le bloc sera marqué pour révision
            </p>
          </div>

          {/* Client Priority Threshold */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Durée minimale de travail client dans un bloc
            </label>
            <div className="space-y-2">
              <input
                type="range"
                min="5"
                max="15"
                step="0.5"
                value={displayConfig.clientPriorityThresholdMinutes || 7.5}
                onChange={(e) => handleDisplayChange('clientPriorityThresholdMinutes', parseFloat(e.target.value))}
                className="w-full"
              />
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">5 min</span>
                <span className="font-semibold text-blue-600">
                  {displayConfig.clientPriorityThresholdMinutes || 7.5} minutes
                </span>
                <span className="text-gray-500">15 min</span>
              </div>
            </div>
            <p className="mt-2 text-sm text-gray-500">
              Un client doit occuper au moins cette durée dans un bloc de temps pour être assigné
            </p>
          </div>

          {/* Weight Settings */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Poids de la durée dans le score
            </label>
            <div className="space-y-2">
              <input
                type="range"
                min="0.5"
                max="0.9"
                step="0.05"
                value={displayConfig.weightDuration || 0.7}
                onChange={(e) => {
                  const duration = parseFloat(e.target.value);
                  handleDisplayChange('weightDuration', duration);
                  handleDisplayChange('weightConfidence', parseFloat((1 - duration).toFixed(2)));
                }}
                className="w-full"
              />
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">50%</span>
                <span className="font-semibold text-blue-600">
                  Durée: {Math.round((displayConfig.weightDuration || 0.7) * 100)}% /
                  Confiance: {Math.round((displayConfig.weightConfidence || 0.3) * 100)}%
                </span>
                <span className="text-gray-500">90%</span>
              </div>
            </div>
            <p className="mt-2 text-sm text-gray-500">
              Balance entre temps passé et confiance d'assignation dans le calcul du score
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
