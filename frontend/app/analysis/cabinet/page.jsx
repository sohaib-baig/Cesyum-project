'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authAPI, analyticsAPI } from '@/lib/api';
import Sidebar from '@/components/Sidebar';
import UserMenu from '@/components/UserMenu';
import MetricCard from '@/components/MetricCard';
import AreaChart from '@/components/charts/AreaChart';
import DateRangePicker from '@/components/DateRangePicker';
import { useSidebar } from '@/contexts/SidebarContext';

export default function CabinetPage() {
  const router = useRouter();
  const { isExpanded } = useSidebar();
  const [user, setUser] = useState(null);
  const [dateRange, setDateRange] = useState({ start: null, end: null, periodType: 'month', label: 'Ce Trimestre' });
  const [hasAccess, setHasAccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Analytics data state
  const [cabinetData, setCabinetData] = useState(null);

  // Load analytics data
  const loadAnalyticsData = async (startDate, endDate, periodType) => {
    try {
      setLoading(true);
      setError(null);
      const cabinet = await analyticsAPI.getCabinetProfitability(startDate, endDate, periodType);
      setCabinetData(cabinet);
    } catch (err) {
      console.error('Error loading cabinet analytics:', err);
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

    // Check if user has associe grade
    const grades = Array.isArray(userData.grades) ? userData.grades : [];
    const canAccess = grades.includes('associe');

    if (!canAccess) {
      router.push('/dashboard');
      return;
    }

    setUser(userData);
    setHasAccess(true);
  }, [router]);

  if (!user || !hasAccess) {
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
          ) : cabinetData ? (
            <>
              {/* Top KPIs */}
              <div className="grid grid-cols-4 gap-6 mb-6">
                <MetricCard
                  title="CA Global"
                  value={`${(cabinetData.total_revenue / 1000).toFixed(1)}k€`}
                  subtitle="Chiffre d'affaires total"
                  tooltip="Chiffre d'affaires = Somme de tous les revenus facturés sur la période. CA = Σ(Heures facturables × Taux horaire)"
                />

                <MetricCard
                  title="Rentabilité"
                  value={cabinetData.profit_margin !== null ? `${cabinetData.profit_margin.toFixed(1)}%` : 'N/A'}
                  subtitle="Marge opérationnelle"
                  tooltip="Rentabilité = ((CA - Coûts salariaux) / CA) × 100. Mesure la profitabilité après déduction des charges salariales. Nécessite intégration Silae pour coûts exacts."
                />

                <MetricCard
                  title="Taux de Facturation"
                  value={`${cabinetData.billable_percentage.toFixed(0)}%`}
                  subtitle="Temps facturable/total"
                  tooltip="Taux de facturation = (Heures facturables / Heures totales travaillées) × 100. Indicateur d'efficacité globale du cabinet."
                />

                <MetricCard
                  title="Taux Horaire Moyen"
                  value={`${cabinetData.avg_hourly_rate.toFixed(1)}€`}
                  subtitle="CA / Heures facturables"
                  tooltip="Taux horaire moyen = CA total / Heures facturables totales. Reflète la valorisation moyenne du temps cabinet."
                />
              </div>
            </>
          ) : (
            <p className="text-gray-500 text-center py-20">Aucune donnée disponible</p>
          )}

          {cabinetData && cabinetData.periods && cabinetData.periods.length > 0 && (
            <div className="mb-6">
              <MetricCard
                title="Évolution du Chiffre d'Affaires"
                subtitle={`CA par période (${dateRange.label})`}
                tooltip="Évolution du chiffre d'affaires permettant d'identifier les tendances et les variations d'activité."
              >
                <AreaChart data={cabinetData.periods.map(p => ({ period: p.period, value: p.revenue }))} height={250} />
                <div className="mt-4 grid grid-cols-3 gap-4 text-center border-t pt-4">
                  <div>
                    <div className="text-sm text-gray-500">CA Moyen/Période</div>
                    <div className="text-xl font-bold text-gray-900">
                      {(cabinetData.periods.reduce((sum, p) => sum + p.revenue, 0) / cabinetData.periods.length / 1000).toFixed(1)}k€
                    </div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-500">Période la plus élevée</div>
                    <div className="text-xl font-bold text-green-600">
                      {(Math.max(...cabinetData.periods.map(p => p.revenue)) / 1000).toFixed(1)}k€
                    </div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-500">Période la plus basse</div>
                    <div className="text-xl font-bold text-gray-600">
                      {(Math.min(...cabinetData.periods.map(p => p.revenue)) / 1000).toFixed(1)}k€
                    </div>
                  </div>
                </div>
              </MetricCard>
            </div>
          )}

          {/* Top & Bottom Clients */}
          {cabinetData && cabinetData.top_clients && cabinetData.top_clients.length > 0 && (
            <div className="grid grid-cols-2 gap-6 mb-6">
              {/* Top 10 Clients */}
              <MetricCard
                title="Top 10 Clients"
                subtitle="Clients les plus rentables"
                tooltip="Classement des clients par chiffre d'affaires généré. Ces clients sont les plus stratégiques pour la rentabilité du cabinet."
              >
                <div className="overflow-x-auto max-h-96 overflow-y-auto">
                  <table className="min-w-full">
                    <thead className="sticky top-0 bg-white">
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-2 px-2 text-xs font-medium text-gray-500 uppercase">#</th>
                        <th className="text-left py-2 px-2 text-xs font-medium text-gray-500 uppercase">Client</th>
                        <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">CA</th>
                        <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">Heures</th>
                        <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">€/h</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cabinetData.top_clients.map((client, index) => (
                        <tr key={index} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="py-3 px-2 text-sm text-gray-500">{index + 1}</td>
                          <td className="py-3 px-2 text-sm text-gray-900">{client.client_name}</td>
                          <td className="py-3 px-2 text-sm text-gray-900 text-right font-bold">
                            {(client.revenue / 1000).toFixed(1)}k€
                          </td>
                          <td className="py-3 px-2 text-sm text-gray-700 text-right">
                            {client.hours.toFixed(1)}h
                          </td>
                          <td className="py-3 px-2 text-sm text-primary text-right font-medium">
                            {(client.revenue / client.hours).toFixed(1)}€
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </MetricCard>

              {/* Bottom Clients */}
              {cabinetData.bottom_clients && cabinetData.bottom_clients.length > 0 && (
                <MetricCard
                  title="Clients Moins Rentables"
                  subtitle="Clients nécessitant une attention"
                  tooltip="Clients avec faible chiffre d'affaires. Nécessitent une réévaluation de la tarification ou de l'efficacité du service."
                >
                  <div className="overflow-x-auto">
                    <table className="min-w-full">
                      <thead>
                        <tr className="border-b border-gray-200">
                          <th className="text-left py-2 px-2 text-xs font-medium text-gray-500 uppercase">Client</th>
                          <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">CA</th>
                          <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">Heures</th>
                          <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">€/h</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cabinetData.bottom_clients.map((client, index) => (
                          <tr key={index} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-3 px-2 text-sm text-gray-900">{client.client_name}</td>
                            <td className="py-3 px-2 text-sm text-gray-700 text-right">
                              {(client.revenue / 1000).toFixed(1)}k€
                            </td>
                            <td className="py-3 px-2 text-sm text-gray-700 text-right">
                              {client.hours.toFixed(1)}h
                            </td>
                            <td className="py-3 px-2 text-sm text-red-600 text-right font-medium">
                              {(client.revenue / client.hours).toFixed(1)}€
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </MetricCard>
              )}
            </div>
          )}

          {/* Collaborator Performance */}
          {cabinetData && cabinetData.user_breakdown && cabinetData.user_breakdown.length > 0 && (
            <MetricCard
              title="Performance par Collaborateur"
              subtitle="Revenus générés et productivité"
              tooltip="Vue d'ensemble de la contribution financière de chaque collaborateur. Performance = CA généré / Heures travaillées. Productivité = % temps facturable."
            >
              <div className="overflow-x-auto">
                <table className="min-w-full">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="text-left py-2 px-2 text-xs font-medium text-gray-500 uppercase">Collaborateur</th>
                      <th className="text-center py-2 px-2 text-xs font-medium text-gray-500 uppercase">Grade</th>
                      <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">CA Généré</th>
                      <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">H. Fact.</th>
                      <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">€/h</th>
                      <th className="text-right py-2 px-2 text-xs font-medium text-gray-500 uppercase">Productivité</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cabinetData.user_breakdown.map((collab, index) => {
                      const totalHours = collab.billable_hours + collab.non_billable_hours;
                      const productivity = totalHours > 0 ? (collab.billable_hours / totalHours) * 100 : 0;
                      const hourlyRate = collab.billable_hours > 0 ? collab.revenue / collab.billable_hours : 0;

                      // Parse grades - handle both array and PostgreSQL array string format
                      let grades = [];
                      if (Array.isArray(collab.user_grades)) {
                        grades = collab.user_grades;
                      } else if (typeof collab.user_grades === 'string') {
                        // PostgreSQL returns arrays as strings like "{collaborateur,manager}"
                        grades = collab.user_grades.replace(/[{}]/g, '').split(',').map(g => g.trim());
                      }

                      const isManager = grades.includes('manager');
                      const teamName = collab.user_team_name || null;

                      return (
                        <tr key={index} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="py-3 px-2 text-sm font-medium text-gray-900">{collab.user_name}</td>
                          <td className="py-3 px-2 text-center">
                            <div className="relative group inline-block">
                              <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-700 cursor-help">
                                {grades.length > 0 ? grades.join(', ') : 'N/A'}
                              </span>
                              {isManager && teamName && (
                                <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-2 bg-gray-900 text-white text-xs rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 whitespace-nowrap z-10">
                                  Manager de: {teamName}
                                  <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1">
                                    <div className="border-4 border-transparent border-t-gray-900"></div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-2 text-sm text-gray-900 text-right font-bold">
                            {(collab.revenue / 1000).toFixed(1)}k€
                          </td>
                          <td className="py-3 px-2 text-sm text-gray-700 text-right">{collab.billable_hours.toFixed(0)}h</td>
                          <td className="py-3 px-2 text-sm text-primary text-right font-bold">{hourlyRate.toFixed(1)}€</td>
                          <td className="py-3 px-2 text-right">
                            <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                              productivity >= 80 ? 'bg-green-100 text-green-700' :
                              productivity >= 70 ? 'bg-yellow-100 text-yellow-700' :
                              'bg-red-100 text-red-700'
                            }`}>
                              {productivity.toFixed(0)}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Summary Stats */}
              <div className="mt-6 grid grid-cols-4 gap-4 pt-4 border-t">
                <div className="text-center">
                  <div className="text-sm text-gray-500">CA Total</div>
                  <div className="text-xl font-bold text-gray-900">{(cabinetData.total_revenue / 1000).toFixed(1)}k€</div>
                </div>
                <div className="text-center">
                  <div className="text-sm text-gray-500">Heures Totales</div>
                  <div className="text-xl font-bold text-gray-900">{cabinetData.total_hours.toFixed(0)}h</div>
                </div>
                <div className="text-center">
                  <div className="text-sm text-gray-500">€/h Moyen</div>
                  <div className="text-xl font-bold text-primary">{cabinetData.avg_hourly_rate.toFixed(1)}€</div>
                </div>
                <div className="text-center">
                  <div className="text-sm text-gray-500">Facturable</div>
                  <div className="text-xl font-bold text-green-600">{cabinetData.billable_percentage.toFixed(1)}%</div>
                </div>
              </div>
            </MetricCard>
          )}
        </main>
      </div>
    </div>
  );
}
