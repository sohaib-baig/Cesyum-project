'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authAPI, analyticsAPI } from '@/lib/api';
import { getUserTimezone } from '@/lib/settings';
import Sidebar from '@/components/Sidebar';
import UserMenu from '@/components/UserMenu';
import MetricCard from '@/components/MetricCard';
import HorizontalBarChart from '@/components/charts/HorizontalBarChart';
import ActivityHeatmap from '@/components/charts/ActivityHeatmap';
import DateRangePicker from '@/components/DateRangePicker';
import { useSidebar } from '@/contexts/SidebarContext';

export default function TeamPage() {
  const router = useRouter();
  const { isExpanded } = useSidebar();
  const [user, setUser] = useState(null);
  const [dateRange, setDateRange] = useState({ start: null, end: null, periodType: 'month', label: 'Ce Trimestre' });
  const [hasAccess, setHasAccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Team selector state (for associés)
  const [availableTeams, setAvailableTeams] = useState([]);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [showTeamSelector, setShowTeamSelector] = useState(false);

  // Analytics data state
  const [teamData, setTeamData] = useState(null);
  const [workloadData, setWorkloadData] = useState(null);
  const [heatmapData, setHeatmapData] = useState(null);
  const [heatmapWeekData, setHeatmapWeekData] = useState({});
  const [heatmapDate, setHeatmapDate] = useState('2025-10-23'); // Default to a date with known test data
  const [heatmapViewMode, setHeatmapViewMode] = useState('day');

  // Load analytics data
  const loadAnalyticsData = async (startDate, endDate, periodType, teamId = null) => {
    try {
      setLoading(true);
      setError(null);
      const [team, workload] = await Promise.all([
        analyticsAPI.getTeamTimeBreakdown(startDate, endDate, periodType, teamId),
        analyticsAPI.getCollaboratorWorkload(startDate, endDate, teamId)
      ]);
      setTeamData(team);
      setWorkloadData(workload);
    } catch (err) {
      console.error('Error loading team analytics:', err);
      setError(err.message || 'Erreur lors du chargement des données');
    } finally {
      setLoading(false);
    }
  };

  // Load heatmap data separately (for a single day)
  const loadHeatmapData = async (date, teamId = null) => {
    try {
      const userTimezone = getUserTimezone();
      const heatmap = await analyticsAPI.getTeamActivityHeatmap(date, teamId, userTimezone);
      setHeatmapData(heatmap);
    } catch (err) {
      console.error('Error loading heatmap:', err);
    }
  };

  // Load week data (7 days)
  const loadHeatmapWeekData = async (date, teamId = null) => {
    try {
      const userTimezone = getUserTimezone();

      // Calculate start of week (Monday)
      const currentDate = new Date(date + 'T12:00:00');
      const day = currentDate.getDay();
      const diff = currentDate.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(currentDate);
      monday.setDate(diff);

      // Fetch data for all 7 days
      const weekDataObj = {};
      const promises = [];

      for (let i = 0; i < 7; i++) {
        const dayDate = new Date(monday);
        dayDate.setDate(monday.getDate() + i);
        const dateStr = dayDate.toISOString().split('T')[0];

        promises.push(
          analyticsAPI.getTeamActivityHeatmap(dateStr, teamId, userTimezone)
            .then(data => {
              weekDataObj[dateStr] = data;
            })
            .catch(err => {
              console.error(`Error loading data for ${dateStr}:`, err);
              weekDataObj[dateStr] = [];
            })
        );
      }

      await Promise.all(promises);
      setHeatmapWeekData(weekDataObj);
    } catch (err) {
      console.error('Error loading week data:', err);
    }
  };

  // Handle heatmap date change
  const handleHeatmapDateChange = (newDate) => {
    setHeatmapDate(newDate);
    if (heatmapViewMode === 'week') {
      loadHeatmapWeekData(newDate, selectedTeamId);
    } else {
      loadHeatmapData(newDate, selectedTeamId);
    }
  };

  // Handle view mode change
  const handleHeatmapViewModeChange = (viewMode, date) => {
    setHeatmapViewMode(viewMode);
    if (viewMode === 'week') {
      loadHeatmapWeekData(date, selectedTeamId);
    } else {
      loadHeatmapData(date, selectedTeamId);
    }
  };

  // Handle date range change from DateRangePicker
  const handleDateRangeChange = (startDate, endDate, periodType, displayLabel) => {
    setDateRange({ start: startDate, end: endDate, periodType, label: displayLabel });
    loadAnalyticsData(startDate, endDate, periodType, selectedTeamId);
  };

  // Handle team selection change
  const handleTeamChange = (teamId) => {
    setSelectedTeamId(teamId);
    // Save selection to localStorage
    if (teamId) {
      localStorage.setItem('selectedTeamId', teamId.toString());
    } else {
      localStorage.removeItem('selectedTeamId');
    }
    if (dateRange.start && dateRange.end) {
      loadAnalyticsData(dateRange.start, dateRange.end, dateRange.periodType, teamId);
    }
    loadHeatmapData(heatmapDate, teamId);
  };

  useEffect(() => {
    const initializePage = async () => {
      const userData = authAPI.getCurrentUser();
      if (!userData) {
        router.push('/login');
        return;
      }

      // Check if user has manager, senior, or associe grade
      const grades = Array.isArray(userData.grades) ? userData.grades : [];
      const canAccess = grades.some(g => ['manager', 'senior', 'associe'].includes(g));

      if (!canAccess) {
        router.push('/dashboard');
        return;
      }

      setUser(userData);
      setHasAccess(true);

      // If user is associé (and not in a team), fetch available teams
      const isAssocie = grades.includes('associe');
      const hasTeam = userData.team_id !== null && userData.team_id !== undefined;

      if (isAssocie && !hasTeam) {
        try {
          const teams = await analyticsAPI.getAvailableTeams();
          setAvailableTeams(teams);
          setShowTeamSelector(teams.length > 0);

          if (teams.length > 0) {
            // Try to restore team selection from localStorage
            const savedTeamId = localStorage.getItem('selectedTeamId');
            let teamIdToUse = teams[0].team_id; // Default to first team

            if (savedTeamId) {
              const parsedTeamId = parseInt(savedTeamId);
              // Check if saved team still exists in available teams
              if (teams.some(t => t.team_id === parsedTeamId)) {
                teamIdToUse = parsedTeamId;
              }
            }

            setSelectedTeamId(teamIdToUse);
            // Load heatmap for selected team
            loadHeatmapData(heatmapDate, teamIdToUse);
          }
        } catch (err) {
          console.error('Error loading teams:', err);
        }
      } else {
        // For regular managers/seniors, load heatmap with null teamId (their own team)
        loadHeatmapData(heatmapDate, null);
      }
    };

    initializePage();
  }, [router]);

  // Load analytics data when selectedTeamId is set and date range is available
  useEffect(() => {
    if (selectedTeamId !== null && dateRange.start && dateRange.end) {
      loadAnalyticsData(dateRange.start, dateRange.end, dateRange.periodType, selectedTeamId);
    }
  }, [selectedTeamId]);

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
              <span>Équipe</span>
              <span>/</span>
              <span>{dateRange.label}</span>
            </div>

            {/* Team Selector, Date Range Picker & User Menu */}
            <div className="flex items-center gap-4">
              {/* Team Selector (for associés) */}
              {showTeamSelector && availableTeams.length > 0 && (
                <div className="relative">
                  <select
                    value={selectedTeamId || ''}
                    onChange={(e) => handleTeamChange(e.target.value ? parseInt(e.target.value) : null)}
                    className="pl-4 pr-10 py-2 rounded-lg text-sm border border-gray-200 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-colors cursor-pointer appearance-none"
                    style={{ minWidth: '200px' }}
                  >
                    <option value="">Toutes les équipes</option>
                    {availableTeams.map((team) => (
                      <option key={team.team_id} value={team.team_id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-500">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              )}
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
              {/* Top Row - Team KPIs */}
              <div className="grid grid-cols-3 gap-6 mb-6">
                {/* Team Productivity KPI */}
                <MetricCard
                  title="Productivité Équipe"
                  value={teamData && teamData.length > 0 ? `${Math.round(teamData.reduce((sum, m) => sum + (m.billable_percentage || 0), 0) / teamData.length)}%` : '0%'}
                  subtitle="Taux facturable moyen"
                  tooltip="Productivité équipe = Moyenne du taux de facturation de tous les membres de l'équipe. (Temps facturable total / Temps total actif) × 100"
                />

                {/* Total Team Hours */}
                <MetricCard
                  title="Temps Total Équipe"
                  value={teamData && teamData.length > 0 ? `${Math.round(teamData.reduce((sum, m) => sum + (m.total_hours || 0), 0))}h` : '0h'}
                  subtitle="Sur la période"
                  tooltip="Somme des heures travaillées par tous les membres de l'équipe sur la période sélectionnée"
                />

                {/* Active Members */}
                <MetricCard
                  title="Membres Actifs"
                  value={teamData ? teamData.length : 0}
                  subtitle="Collaborateurs"
                  tooltip="Nombre de collaborateurs ayant enregistré du temps sur la période"
                />
              </div>

              {/* Temps par collaborateur */}
              <div className="mb-6">
                <MetricCard
                  title="Temps passé par collaborateur"
                  subtitle="Heures travaillées cette période"
                  tooltip="Temps total enregistré par chaque membre de l'équipe. Aide à visualiser la répartition de la charge de travail."
                >
                  {teamData && teamData.length > 0 ? (
                    <div className="space-y-3">
                      {teamData.slice(0, 10).map((member, index) => {
                        const maxHours = Math.max(...teamData.map(m => m.total_hours), 1);
                        return (
                          <div key={index} className="flex items-center gap-3">
                            <div className="w-32">
                              <div className="text-sm font-medium text-gray-900">{member.user_name}</div>
                              <div className="text-xs text-gray-500">{Array.isArray(member.user_grades) ? member.user_grades.join(', ') : 'N/A'}</div>
                            </div>
                            <div className="flex-1 bg-gray-100 rounded-full h-8 relative overflow-hidden">
                              <div
                                className="h-full bg-primary rounded-full transition-all duration-500 flex items-center justify-end pr-3"
                                style={{ width: `${(member.total_hours / maxHours) * 100}%` }}
                              >
                                <span className="text-white text-xs font-medium">{member.total_hours.toFixed(1)}h</span>
                              </div>
                            </div>
                            <div className="w-16 text-sm font-medium text-gray-700 text-right">
                              {member.billable_percentage.toFixed(0)}%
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

              {/* Activity Heatmap - Hourly productivity visualization */}
              <div className="mb-6">
                <MetricCard
                  title="Activité Horaire de l'Équipe"
                  subtitle="Visualisation de la productivité par heure de la journée"
                  tooltip="Grille d'activité horaire (style GitHub). Chaque cellule représente une heure de travail. La couleur indique le niveau d'activité : VERT = temps actif élevé (travail productif), JAUNE/ORANGE = temps actif modéré, ROUGE = temps actif faible (inactivité ou pauses), GRIS = aucune donnée. Survolez les cellules pour voir les minutes actives et inactives détaillées pour chaque heure."
                >
                  <ActivityHeatmap
                    data={heatmapData}
                    weekData={heatmapWeekData}
                    selectedDate={heatmapDate}
                    onDateChange={handleHeatmapDateChange}
                    onViewModeChange={handleHeatmapViewModeChange}
                  />
                </MetricCard>
              </div>

              {/* Charge de travail */}
              <MetricCard
                title="Charge de travail"
                subtitle="Taux d'utilisation (base 35h/semaine)"
                tooltip="Charge de travail = (Heures travaillées / 35h standard) × 100. >110% = surcharge, 90-110% = plein, 70-90% = normal, <70% = sous-utilisé"
              >
                {workloadData && workloadData.length > 0 ? (
                  <div className="space-y-3">
                    {workloadData.slice(0, 10).map((member, index) => (
                      <div key={index} className="flex items-center gap-3">
                        <div className="w-32 text-sm text-gray-700 truncate">{member.user_name}</div>
                        <div className="flex-1 bg-gray-100 rounded-full h-6 relative overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              member.utilization_rate > 110 ? 'bg-red-500' :
                              member.utilization_rate > 90 ? 'bg-yellow-500' :
                              'bg-green-500'
                            }`}
                            style={{ width: `${Math.min(member.utilization_rate, 100)}%` }}
                          ></div>
                        </div>
                        <div className={`w-20 text-sm font-medium text-right ${
                          member.utilization_rate > 110 ? 'text-red-600' :
                          member.utilization_rate > 90 ? 'text-yellow-600' :
                          'text-green-600'
                        }`}>
                          {member.utilization_rate.toFixed(0)}%
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-gray-500 text-center py-8">Aucune donnée disponible</p>
                )}
              </MetricCard>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
