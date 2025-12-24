'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { timestampsAPI, clientsAPI } from '../../lib/api';

/**
 * QuickEditModal Component
 *
 * Modal for quickly assigning idle time to a client or category
 * - Shows idle period details
 * - Quick category buttons (Break, Lunch, Meeting, etc.)
 * - Client dropdown for assignment
 * - Sets confidence to 100% when client is assigned
 * - Option to navigate to timesheets for detailed editing
 */
export default function QuickEditModal({ notification, onClose, onSuccess }) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [clients, setClients] = useState([]);
  const [selectedClient, setSelectedClient] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Keep the full timestamp_id including decimal precision
  const idleTimestampId = notification.data?.idleTimestampId ? String(notification.data.idleTimestampId) : null;
  const idleStartTime = notification.data?.idleStartTime;
  const idleEndTime = notification.data?.idleEndTime;
  const idleDuration = notification.data?.idleDuration || 0;

  // Format time
  const formatTime = (dateString) => {
    if (!dateString) return '--:--';
    const date = new Date(dateString);
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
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

  // Quick category options - simplified to Pause and Administrative only
  const categories = [
    { id: 'break', label: 'Temps de Pause', type: 'IDLE' },
    { id: 'administrative', label: 'Temps administratif', type: 'ACTIVE' },
  ];

  // Client-side only
  useEffect(() => {
    setMounted(true);
  }, []);

  // Fetch clients
  useEffect(() => {
    const fetchClients = async () => {
      try {
        // Get all accessible clients for current user
        const { clients: clientList } = await clientsAPI.getAccessibleClients();

        // Sort alphabetically by name
        const sortedClients = clientList
          .filter(c => c.client_name && c.client_name !== 'No Client' && c.client_name !== 'null')
          .sort((a, b) => a.client_name.localeCompare(b.client_name));

        setClients(sortedClients);

        console.log(`[QUICK_EDIT] Loaded ${sortedClients.length} accessible clients`);
      } catch (err) {
        console.error('[QUICK_EDIT] Error fetching clients:', err);
        // Don't set error - allow modal to work with categories only
        setClients([]);
      }
    };

    if (mounted) {
      fetchClients();
    }
  }, [mounted]);

  const handleCategorySelect = (category) => {
    setSelectedCategory(category.id);
    setSelectedClient(''); // Clear client selection
  };

  const handleClientSelect = (e) => {
    setSelectedClient(e.target.value);
    setSelectedCategory(''); // Clear category selection
  };

  const handleSave = async () => {
    if (!selectedClient && !selectedCategory) {
      setError('Veuillez sélectionner un client ou une catégorie');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Prepare update for log file
      const editParams = {};

      if (selectedClient) {
        // Assign to client
        const client = clients.find(c => c.client_name === selectedClient);
        editParams.client_id = client?.client_id || null;
        editParams.client_name = selectedClient;
      } else if (selectedCategory) {
        // Assign category
        editParams.category = selectedCategory;
      }

      // Edit timestamp directly in log file
      await timestampsAPI.editLog(idleTimestampId, editParams);

      console.log('[QUICK_EDIT] Successfully reassigned idle timestamp');
      console.log('[QUICK_EDIT] NOTE: Reassigned timestamp is in log files only (not in database yet)');
      console.log('[QUICK_EDIT] To view the reassigned timestamp, switch to EDIT mode in timesheets');

      // Success!
      if (onSuccess) {
        onSuccess();
      }
    } catch (err) {
      console.error('[QUICK_EDIT] Error saving:', err);
      const errorMessage = err?.response?.data?.error || err?.message || 'Erreur lors de la sauvegarde';
      setError(`Erreur lors de l'application: ${errorMessage}`);
      setLoading(false);
    }
  };

  const handleViewTimesheets = () => {
    // Navigate to timesheets with the date
    const date = idleStartTime ? new Date(idleStartTime).toISOString().split('T')[0] : null;
    if (date) {
      router.push(`/timesheets?date=${date}&highlight=${idleTimestampId}`);
    } else {
      router.push('/timesheets');
    }
    onClose();
  };

  if (!mounted) {
    return null;
  }

  const modal = (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black bg-opacity-50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-white rounded-lg shadow-xl max-w-lg w-full mx-4 max-h-[90vh] overflow-y-auto border border-gray-200">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 p-6 rounded-t-lg">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-gray-900">Modifier la période</h2>
              <p className="text-sm text-gray-600 mt-1">
                {formatTime(idleStartTime)} - {formatTime(idleEndTime)} ({formatDuration(idleDuration)})
              </p>
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6">
          {/* Error Message */}
          {error && (
            <div className="mb-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
              {error}
            </div>
          )}

          {/* Quick Categories */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-3">
              Type d'activité
            </label>
            <div className="flex flex-col gap-2">
              {categories.map((category) => (
                <button
                  key={category.id}
                  onClick={() => handleCategorySelect(category)}
                  className={`
                    flex items-center justify-center gap-2 p-3 rounded-lg border transition-colors
                    ${selectedCategory === category.id
                      ? 'border-purple-600 bg-purple-50 text-purple-700 ring-2 ring-purple-200'
                      : 'border-gray-300 bg-white hover:border-gray-400 text-gray-700'
                    }
                  `}
                >
                  <span className="text-sm font-medium">{category.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Divider */}
          <div className="flex items-center my-6">
            <div className="flex-1 border-t border-gray-300"></div>
            <span className="px-3 text-sm text-gray-500">ou</span>
            <div className="flex-1 border-t border-gray-300"></div>
          </div>

          {/* Client Assignment */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Affecter à un client
            </label>
            <select
              value={selectedClient}
              onChange={handleClientSelect}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="">Sélectionner un client...</option>
              {clients.map((client) => (
                <option key={client.client_id} value={client.client_name}>
                  {client.client_name}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-gray-500">
              L'affectation manuelle definira la confiance a 100%
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3">
            <button
              onClick={handleSave}
              disabled={loading || (!selectedClient && !selectedCategory)}
              className="flex-1 bg-blue-600 text-white font-medium py-2.5 px-4 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Enregistrement...' : 'Enregistrer'}
            </button>
            <button
              onClick={handleViewTimesheets}
              className="flex-1 bg-white border border-gray-300 text-gray-700 font-medium py-2.5 px-4 rounded-md hover:bg-gray-50 transition-colors"
            >
              Voir feuille de temps
            </button>
          </div>

          <button
            onClick={onClose}
            className="w-full mt-3 text-sm text-gray-500 hover:text-gray-700 py-2 transition-colors"
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
