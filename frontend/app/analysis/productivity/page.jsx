'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authAPI, analyticsAPI } from '@/lib/api';
import Sidebar from '@/components/Sidebar';
import UserMenu from '@/components/UserMenu';
import MetricCard from '@/components/MetricCard';
import PieChart from '@/components/charts/PieChart';
import DonutChart from '@/components/charts/DonutChart';
import HorizontalBarChart from '@/components/charts/HorizontalBarChart';
import DateRangePicker from '@/components/DateRangePicker';
import { useSidebar } from '@/contexts/SidebarContext';

export default function ProductivityPage() {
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
  const [avgTimeData, setAvgTimeData] = useState(null);
  const [yoyData, setYoyData] = useState(null);

  // Load analytics data
  const loadAnalyticsData = async (startDate, endDate, periodType) => {
    try {
      setLoading(true);
      setError(null);

      // Load all analytics data in parallel
      const [productivity, clients, processes, avgTime, yoy] = await Promise.all([
        analyticsAPI.getProductivityMetrics(startDate, endDate, periodType),
        analyticsAPI.getClientTimeBreakdown(startDate, endDate, periodType),
        analyticsAPI.getTimeByProcess(startDate, endDate, periodType),
        analyticsAPI.getAvgTimePerClient(startDate, endDate),
        analyticsAPI.getYoYComparison(startDate, endDate)
      ]);

      setProductivityData(productivity);
      setClientsData(clients);
      setProcessData(processes);
      setAvgTimeData(avgTime);
      setYoyData(yoy);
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
    const userData = authAPI.getCurrentUser();
    if (!userData) {
      router.push('/login');
      return;
    }
    setUser(userData);
  }, [router]);

  // Calculate productivity percentage from real data
  const productivityPercentage = productivityData && productivityData.total_hours > 0
    ? Math.round((productivityData.billable_hours / productivityData.total_hours) * 100)
    : 0;

  // Format hours for display
  const formatHours = (hours) => {
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return m > 0 ? `${h}h${m}min` : `${h}h`;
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
          <div className="px-8 flex-1 flex justify-between items-center">
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="12" r="10" />
              </svg>
              <span className="font-medium text-gray-900">Analyse</span>
              <span>/</span>
              <span>Ma Productivité</span>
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

        {/* Main Content */}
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
              {/* Top Row - Task Type & Billable Time */}
              <div className="grid grid-cols-2 gap-6 mb-6">
                {/* Temps par type de tâche */}
                <MetricCard
                  title="Temps par type de tâche"
                  subtitle="Répartition mail, appel, tenue, révision"
                  tooltip="Distribution du temps de travail par catégorie d'activité : Mail (emails), Appel (communications), Tenue (saisie comptable), Révision (vérification de documents)"
                >
                  {processData && processData.length > 0 ? (
                    <PieChart data={processData} />
                  ) : (
                    <p className="text-gray-500 text-center py-8">Aucune donnée disponible</p>
                  )}
                </MetricCard>

                {/* Temps facturable vs non-facturable */}
                <MetricCard
                  title="Temps productif"
                  subtitle="Facturable vs Non-facturable"
                  tooltip="Taux de productivité = (Temps facturable / Temps total actif) × 100. Un taux élevé indique une bonne efficacité dans l'allocation du temps sur des tâches facturables aux clients."
                >
                  <div className="flex items-center justify-center">
                    <DonutChart value={productivityPercentage} />
                  </div>
                  {productivityData && (
                    <div className="mt-4 grid grid-cols-2 gap-4 text-center">
                      <div>
                        <div className="text-2xl font-bold text-primary">{formatHours(productivityData.billable_hours)}</div>
                        <div className="text-xs text-gray-500">Facturable</div>
                      </div>
                      <div>
                        <div className="text-2xl font-bold text-gray-400">{formatHours(productivityData.non_billable_hours)}</div>
                        <div className="text-xs text-gray-500">Non-facturable</div>
                      </div>
                    </div>
                  )}
                </MetricCard>
              </div>

              {/* Middle Row - Client Time Distribution */}
              <div className="mb-6">
                <MetricCard
                  title="Temps par client"
                  subtitle="Répartition du temps de travail"
                  tooltip="Distribution du temps passé sur chaque client pendant la période sélectionnée."
                >
                  {clientsData && clientsData.length > 0 ? (
                    <div className="space-y-3">
                      {clientsData.slice(0, 5).map((client, index) => {
                        const totalHours = clientsData.reduce((sum, c) => sum + parseFloat(c.total_hours || 0), 0);
                        const percentage = totalHours > 0 ? (parseFloat(client.total_hours) / totalHours) * 100 : 0;
                        return (
                          <div key={index} className="flex items-center gap-3">
                            <div className="w-32 text-sm text-gray-700 truncate">{client.client_name || 'Temps administratif'}</div>
                            <div className="flex-1 bg-gray-100 rounded-full h-8 relative overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500 flex items-center justify-end pr-3 bg-primary"
                                style={{ width: `${percentage}%` }}
                              >
                                <span className="text-white text-xs font-medium">{formatHours(parseFloat(client.total_hours))}</span>
                              </div>
                            </div>
                            <div className="w-16 text-sm font-medium text-right text-gray-600">
                              {percentage.toFixed(0)}%
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-gray-500 text-center py-8">Aucune donnée disponible</p>
                  )}
                </MetricCard>
              </div>

              {/* Bottom Row - Average Time & YoY Comparison */}
              <div className="grid grid-cols-2 gap-6">
                {/* Temps moyen par client */}
                <MetricCard
                  title="Temps moyen par client"
                  subtitle="Statistiques par client"
                  tooltip="Temps moyen = Temps total sur client / Nombre de sessions. Aide à identifier les clients nécessitant le plus de temps et à optimiser l'organisation du travail."
                >
                  {avgTimeData && avgTimeData.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="min-w-full">
                        <thead>
                          <tr className="border-b border-gray-200">
                            <th className="text-left py-2 px-2 text-xs font-medium text-gray-500 uppercase">Client</th>
                            <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">Moy</th>
                            <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {avgTimeData.slice(0, 5).map((row, index) => (
                            <tr key={index} className="border-b border-gray-100 hover:bg-gray-50">
                              <td className="py-3 px-2 text-sm text-gray-900 truncate max-w-[150px]">{row.client_name || 'Temps administratif'}</td>
                              <td className="py-3 px-2 text-sm text-gray-700 text-right font-medium">{formatHours(parseFloat(row.avg_hours_per_session))}</td>
                              <td className="py-3 px-2 text-sm text-gray-900 text-right font-medium">{formatHours(parseFloat(row.total_hours))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-gray-500 text-center py-8">Aucune donnée disponible</p>
                  )}
                </MetricCard>

                {/* Comparaison N-1 */}
                <MetricCard
                  title="Comparaison N-1"
                  subtitle={`${dateRange.label} vs période précédente`}
                  tooltip="Comparaison année sur année (YoY) = ((Période actuelle - Période précédente) / Période précédente) × 100. Permet d'identifier les tendances d'évolution de l'activité."
                >
                  {yoyData && yoyData.length > 0 ? (
                    <div className="space-y-4">
                      {(() => {
                        // Aggregate YoY data from array to totals
                        const currentTotalHours = yoyData.reduce((sum, item) => sum + (item.current_hours || 0), 0);
                        const previousTotalHours = yoyData.reduce((sum, item) => sum + (item.previous_hours || 0), 0);
                        const totalHoursChange = previousTotalHours > 0
                          ? ((currentTotalHours - previousTotalHours) / previousTotalHours) * 100
                          : 0;

                        return (
                          <>
                            <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                              <div>
                                <div className="text-sm text-gray-600">Temps total</div>
                                <div className="text-lg font-bold text-gray-900">{formatHours(currentTotalHours)}</div>
                                <div className="text-xs text-gray-400">vs {formatHours(previousTotalHours)} précédent</div>
                              </div>
                              <div className={`flex items-center text-lg font-bold ${
                                totalHoursChange >= 0 ? 'text-green-600' : 'text-red-600'
                              }`}>
                                {totalHoursChange >= 0 && (
                                  <svg className="w-5 h-5 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                                  </svg>
                                )}
                                {totalHoursChange >= 0 ? '+' : ''}{totalHoursChange.toFixed(1)}%
                              </div>
                            </div>
                            <div className="text-sm text-gray-600 mt-3">Top changements par client:</div>
                            {yoyData.slice(0, 3).map((item, index) => (
                              <div key={index} className="flex items-center justify-between p-2 bg-gray-50 rounded text-xs">
                                <span className="truncate max-w-[120px]">{item.client_name || 'Temps administratif'}</span>
                                <span className={item.delta_percentage >= 0 ? 'text-green-600' : 'text-red-600'}>
                                  {item.delta_percentage >= 0 ? '+' : ''}{item.delta_percentage.toFixed(0)}%
                                </span>
                              </div>
                            ))}
                          </>
                        );
                      })()}
                    </div>
                  ) : (
                    <p className="text-gray-500 text-center py-8">Aucune donnée disponible</p>
                  )}
                </MetricCard>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
