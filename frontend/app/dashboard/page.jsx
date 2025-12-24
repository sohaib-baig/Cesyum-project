'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authAPI, analyticsAPI } from '@/lib/api';
import Sidebar from '@/components/Sidebar';
import UserMenu from '@/components/UserMenu';
import DonutChart from '@/components/charts/DonutChart';
import HorizontalBarChart from '@/components/charts/HorizontalBarChart';
import AreaChart from '@/components/charts/AreaChart';
import TreemapChart from '@/components/charts/TreemapChart';
import DateRangePicker from '@/components/DateRangePicker';
import { useSidebar } from '@/contexts/SidebarContext';

export default function DashboardPage() {
  const router = useRouter();
  const { isExpanded } = useSidebar();
  const [user, setUser] = useState(null);
  const [dateRange, setDateRange] = useState({ start: null, end: null, periodType: 'month', label: 'Ce Trimestre' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Analytics data state
  const [productivityData, setProductivityData] = useState(null);
  const [clientsData, setClientsData] = useState(null);
  const [processData, setProcessData] = useState(null);

  // Load analytics data
  const loadAnalyticsData = async (startDate, endDate, periodType) => {
    try {
      setLoading(true);
      setError(null);

      // Load all analytics data in parallel
      const [productivity, clients, processes] = await Promise.all([
        analyticsAPI.getProductivityMetrics(startDate, endDate, periodType),
        analyticsAPI.getClientTimeBreakdown(startDate, endDate, periodType),
        analyticsAPI.getTimeByProcess(startDate, endDate, periodType)
      ]);

      setProductivityData(productivity);
      setClientsData(clients);
      setProcessData(processes);
    } catch (err) {
      console.error('Error loading analytics:', err);
      setError(err.message || 'Erreur lors du chargement des données');
    } finally {
      setLoading(false);
    }
  };

  // Handle date range change from DateRangePicker
  const handleDateRangeChange = (startDate, endDate, periodType, displayLabel) => {
    setDateRange({ start: startDate, end: endDate, periodType, label: displayLabel });
    loadAnalyticsData(startDate, endDate, periodType);
  };

  useEffect(() => {
    // Check if user is authenticated
    const userData = authAPI.getCurrentUser();
    if (!userData) {
      router.push('/login');
      return;
    }
    setUser(userData);
  }, [router]);

  const handleLogout = () => {
    authAPI.logout();
  };

  // Calculate productivity percentage from real data
  const productivityPercentage = productivityData && productivityData.total_hours > 0
    ? Math.round((productivityData.billable_hours / productivityData.total_hours) * 100)
    : 0;

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-gray-600">Chargement...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar */}
      <Sidebar />

      {/* Main Content - with left margin for sidebar */}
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
          <div className="px-8 flex-1 flex justify-between items-center">
            {/* Breadcrumbs */}
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="12" r="10" />
              </svg>
              <span className="font-medium text-gray-900">Tableau de Bord</span>
              <span>/</span>
              <span>Cabinet</span>
              <span>/</span>
              <span>{dateRange.label}</span>
            </div>

            {/* Date Range Picker & User Menu */}
            <div className="flex items-center gap-4">
              <DateRangePicker onChange={handleDateRangeChange} defaultPeriod="quarter" />
              <UserMenu />
            </div>
          </div>
        </header>

        {/* Dashboard Content */}
        <main className="p-8">
          {/* Error State */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <div className="flex items-center gap-2 text-red-800">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="font-medium">{error}</span>
              </div>
            </div>
          )}

          {/* Loading State */}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="text-center">
                <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary mb-4"></div>
                <p className="text-gray-600">Chargement des données...</p>
              </div>
            </div>
          ) : (
            <>
              {/* Key Metrics Row - 4 stat cards */}
              <div className="grid grid-cols-4 gap-6 mb-6">
                {/* Total Hours */}
                <div className="bg-white rounded-lg shadow p-6">
                  <h3 className="text-sm font-medium text-gray-500 mb-2">Heures Totales</h3>
                  <div className="text-3xl font-bold text-gray-900">
                    {productivityData ? productivityData.total_hours.toFixed(0) : 0}h
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{dateRange.label}</p>
                </div>

                {/* Billable Hours */}
                <div className="bg-white rounded-lg shadow p-6">
                  <h3 className="text-sm font-medium text-gray-500 mb-2">Heures Facturables</h3>
                  <div className="text-3xl font-bold text-green-600">
                    {productivityData ? productivityData.billable_hours.toFixed(0) : 0}h
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{productivityPercentage}% du total</p>
                </div>

                {/* Non-Billable Hours */}
                <div className="bg-white rounded-lg shadow p-6">
                  <h3 className="text-sm font-medium text-gray-500 mb-2">Heures Non-Facturables</h3>
                  <div className="text-3xl font-bold text-orange-600">
                    {productivityData ? productivityData.non_billable_hours.toFixed(0) : 0}h
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{100 - productivityPercentage}% du total</p>
                </div>

                {/* Productivity Rate */}
                <div className="bg-white rounded-lg shadow p-6">
                  <h3 className="text-sm font-medium text-gray-500 mb-2">Taux de Productivité</h3>
                  <div className="text-3xl font-bold text-purple-600">
                    {productivityPercentage}%
                  </div>
                  <p className="text-xs text-gray-500 mt-1">Facturable / Total</p>
                </div>
              </div>

              {/* Charts Row 1 - 2 columns */}
              <div className="grid grid-cols-2 gap-6 mb-6">
                {/* Productivity Donut Chart */}
                <div className="bg-white rounded-lg shadow p-6">
                  <div className="mb-4">
                    <h2 className="text-lg font-bold text-gray-900">Répartition Facturable</h2>
                    <p className="text-sm text-gray-500">Heures facturables vs non-facturables</p>
                  </div>
                  <div className="flex items-center gap-8">
                    <div className="flex-shrink-0">
                      <DonutChart value={productivityPercentage} />
                    </div>
                    <div className="flex-1 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                          <span className="text-sm text-gray-700">Facturable</span>
                        </div>
                        <span className="text-sm font-semibold text-gray-900">
                          {productivityData ? productivityData.billable_hours.toFixed(1) : 0}h
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 bg-orange-500 rounded-full"></div>
                          <span className="text-sm text-gray-700">Non-facturable</span>
                        </div>
                        <span className="text-sm font-semibold text-gray-900">
                          {productivityData ? productivityData.non_billable_hours.toFixed(1) : 0}h
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Time by Process - Treemap */}
                <div className="bg-white rounded-lg shadow p-6">
                  <div className="mb-4">
                    <h2 className="text-lg font-bold text-gray-900">Répartition par Processus</h2>
                    <p className="text-sm text-gray-500">Distribution du temps de travail</p>
                  </div>
                  {processData && processData.length > 0 ? (
                    <TreemapChart data={processData.map((process, idx) => {
                      // Color palette for different process categories
                      const colors = ['#3b82f6', '#8b5cf6', '#14b8a6', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899'];
                      return {
                        label: process.category,
                        value: Math.round(process.percentage),
                        color: colors[idx % colors.length]
                      };
                    })} />
                  ) : (
                    <div className="flex items-center justify-center py-12 text-gray-400">
                      <div className="text-center">
                        <svg className="w-12 h-12 mx-auto mb-2 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <p className="text-sm">Aucune donnée disponible</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Charts Row 2 - Full width sections */}
              <div className="grid grid-cols-1 gap-6">
                {/* Top Clients by Time */}
                <div className="bg-white rounded-lg shadow p-6">
                  <div className="mb-6">
                    <h2 className="text-lg font-bold text-gray-900">Top Clients par Temps</h2>
                    <p className="text-sm text-gray-500">Clients avec le plus d'heures travaillées</p>
                  </div>
                  {clientsData && clientsData.length > 0 && productivityData && productivityData.total_hours > 0 ? (
                    <div className="space-y-4">
                      {clientsData.slice(0, 8).map((client, idx) => {
                        const hours = client.hours || 0;
                        const percentage = ((hours / productivityData.total_hours) * 100).toFixed(1);
                        return (
                          <div key={idx} className="flex items-center gap-4">
                            <div className="w-8 text-sm font-semibold text-gray-400">#{idx + 1}</div>
                            <div className="flex-1">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-sm font-medium text-gray-900">{client.client_name || 'Temps administratif'}</span>
                                <span className="text-sm font-semibold text-gray-700">{hours.toFixed(1)}h</span>
                              </div>
                              <div className="w-full bg-gray-200 rounded-full h-2">
                                <div
                                  className="bg-gradient-to-r from-blue-500 to-blue-600 h-2 rounded-full transition-all duration-500"
                                  style={{ width: `${percentage}%` }}
                                ></div>
                              </div>
                              <div className="text-xs text-gray-500 mt-1">{percentage}% du temps total</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-center justify-center py-12 text-gray-400">
                      <div className="text-center">
                        <svg className="w-12 h-12 mx-auto mb-2 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                        </svg>
                        <p className="text-sm">Aucun client disponible</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
