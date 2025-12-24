'use client';

import { useState, useEffect } from 'react';

/**
 * DurationAdjustmentModal - Modal for adjusting duration of client activities
 *
 * Allows user to add or remove time from a specific client's activity in a timeblock.
 * Calculates millisecond-precise distribution across affected timestamps.
 */
export default function DurationAdjustmentModal({
  isOpen,
  onClose,
  onConfirm,
  client,
  currentDuration,
  timestampCount,
  blockId,
  displayTimestamps,
  blockStartMs,
  blockEndMs,
  calculateDurationAdjustment
}) {
  const [totalInput, setTotalInput] = useState('');
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setTotalInput('');
      setError(null);
      setPreview(null);
    }
  }, [isOpen]);

  // Format duration for display (milliseconds to human-readable)
  const formatDuration = (ms, options = {}) => {
    if (ms === 0 || ms === null || ms === undefined) return '0s';

    const absMs = Math.abs(ms);
    const hours = Math.floor(absMs / 3600000);
    const minutes = Math.floor((absMs % 3600000) / 60000);
    const seconds = Math.floor((absMs % 60000) / 1000);

    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}min`);
    if (seconds > 0 || (parts.length === 0 && options.alwaysShowSeconds !== false)) {
      parts.push(`${seconds}s`);
    }

    const formatted = parts.join(' ');
    return ms < 0 ? `-${formatted}` : formatted;
  };

  // Parse duration input (supports formats like "30min", "+2h", "-15min", "1h 30min")
  const parseDurationInput = (input) => {
    if (!input || input.trim() === '') return null;

    let totalMs = 0;
    const isNegative = input.trim().startsWith('-');
    const cleanInput = input.trim().replace(/^[+-]/, '');

    // Match patterns like "2h", "30min", "45s", "1h 30min", "2h 30min 15s"
    const hourMatch = cleanInput.match(/(\d+)\s*h/);
    const minMatch = cleanInput.match(/(\d+)\s*min/);
    const secMatch = cleanInput.match(/(\d+)\s*s/);

    if (hourMatch) totalMs += parseInt(hourMatch[1]) * 3600000;
    if (minMatch) totalMs += parseInt(minMatch[1]) * 60000;
    if (secMatch) totalMs += parseInt(secMatch[1]) * 1000;

    // If no matches, try parsing as plain number (minutes)
    if (totalMs === 0 && /^\d+$/.test(cleanInput)) {
      totalMs = parseInt(cleanInput) * 60000; // Assume minutes
    }

    return isNegative ? -totalMs : totalMs;
  };

  // Calculate preview when input changes
  useEffect(() => {
    if (!totalInput || !calculateDurationAdjustment) {
      setPreview(null);
      setError(null);
      return;
    }

    const parsedTotal = parseDurationInput(totalInput);
    if (parsedTotal === null) {
      setPreview(null);
      setError(null);
      return;
    }

    const deltaMs = parsedTotal - currentDuration;

    if (deltaMs === 0) {
      setPreview(null);
      setError(null);
      return;
    }

    if (parsedTotal < 0) {
      setError(`La durée ne peut pas être négative`);
      setPreview(null);
      return;
    }

    // Use the parent's calculateDurationAdjustment to get full preview with gap-filling
    const distributionResult = calculateDurationAdjustment(
      displayTimestamps,
      blockId,
      client.client_id,
      deltaMs,
      blockStartMs,
      blockEndMs
    );

    // Check for errors from overlap prevention
    if (distributionResult.error) {
      setError(distributionResult.error);
      setPreview(null);
      return;
    }

    setError(null);
    setPreview({
      deltaMs,
      newTotal: parsedTotal,
      perTimestamp: Math.floor(Math.abs(deltaMs) / timestampCount),
      remainder: Math.abs(deltaMs) % timestampCount,
      // Gap-filling metadata
      gapFillingUsed: distributionResult.gapFillingUsed || false,
      gapFillingOperations: distributionResult.gapFillingOperations || [],
      availableGapTime: distributionResult.availableGapTime
    });
  }, [totalInput, currentDuration, timestampCount, calculateDurationAdjustment, displayTimestamps, client, blockId, blockStartMs, blockEndMs]);

  const handleConfirm = () => {
    if (!preview || error) return;

    onConfirm({
      clientId: client.client_id,
      clientName: client.client_name,
      durationDeltaMs: preview.deltaMs,
      blockId
    });

    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999] p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">
            Ajuster la durée
          </h2>
          <p className="text-sm text-gray-600 mt-1">
            {client?.client_name}
          </p>
        </div>

        {/* Content */}
        <div className="px-6 py-4 space-y-4">
          {/* Current duration display */}
          <div className="bg-blue-50 rounded-lg p-4">
            <div className="text-sm text-blue-700 font-medium">Durée actuelle</div>
            <div className="text-2xl font-bold text-blue-900 mt-1">
              {formatDuration(currentDuration)}
            </div>
            <div className="text-xs text-blue-600 mt-1">
              {timestampCount} horodatage{timestampCount > 1 ? 's' : ''}
            </div>
          </div>

          {/* Input field */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Nouvelle durée totale
            </label>
            <input
              type="text"
              value={totalInput}
              onChange={(e) => setTotalInput(e.target.value)}
              placeholder="Ex: 2h 30min, 45min, 1h"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              autoFocus
            />
            <p className="text-xs text-gray-500 mt-1">
              Format : 2h, 30min, 45s, ou combinaison (1h 30min)
            </p>
          </div>

          {/* Error message */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <div className="flex items-start gap-2">
                <svg className="w-5 h-5 text-red-500 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
                <p className="text-sm text-red-700">{error}</p>
              </div>
            </div>
          )}

          {/* Preview */}
          {preview && !error && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5 text-green-500" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                <span className="text-sm font-medium text-green-700">Aperçu de l'ajustement</span>
              </div>

              <div className="grid grid-cols-2 gap-3 mt-3">
                <div>
                  <div className="text-xs text-green-600">Ajustement</div>
                  <div className="text-lg font-bold text-green-900">
                    {preview.deltaMs > 0 ? '+' : ''}{formatDuration(preview.deltaMs)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-green-600">Nouvelle durée</div>
                  <div className="text-lg font-bold text-green-900">
                    {formatDuration(preview.newTotal)}
                  </div>
                </div>
              </div>

              {/* Gap-filling warning/info */}
              {preview.gapFillingUsed && preview.gapFillingOperations.length > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded p-3 mt-3">
                  <div className="flex items-start gap-2">
                    <svg className="w-4 h-4 text-blue-600 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                    </svg>
                    <div className="text-xs text-blue-800">
                      <div className="font-medium mb-1">Remplissage de temps non-répertorié</div>
                      <div>Le temps sera ajouté dans {preview.gapFillingOperations.length} intervalle{preview.gapFillingOperations.length > 1 ? 's' : ''} vide{preview.gapFillingOperations.length > 1 ? 's' : ''} pour éviter les chevauchements.</div>
                    </div>
                  </div>
                </div>
              )}

              <div className="border-t border-green-200 pt-3 mt-3">
                <div className="text-xs text-green-700 font-medium mb-2">
                  Distribution sur {timestampCount} horodatage{timestampCount > 1 ? 's' : ''} :
                </div>
                <div className="text-sm text-green-800">
                  • {timestampCount - preview.remainder} horodatage{timestampCount - preview.remainder > 1 ? 's' : ''} :
                  <span className="font-mono ml-2">{preview.deltaMs > 0 ? '+' : ''}{formatDuration(preview.perTimestamp * (preview.deltaMs > 0 ? 1 : -1))}</span>
                </div>
                {preview.remainder > 0 && (
                  <div className="text-sm text-green-800">
                    • {preview.remainder} horodatage{preview.remainder > 1 ? 's' : ''} (les plus anciens) :
                    <span className="font-mono ml-2">{preview.deltaMs > 0 ? '+' : ''}{formatDuration((preview.perTimestamp + 1) * (preview.deltaMs > 0 ? 1 : -1))}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={handleConfirm}
            disabled={!preview || !!error}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              preview && !error
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            Confirmer l'ajustement
          </button>
        </div>
      </div>
    </div>
  );
}
