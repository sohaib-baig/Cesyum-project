'use client';

import { useState } from 'react';

/**
 * ActivityHeatmap - Compact daily/weekly activity grid for team members
 * Shows a GitHub-style contribution grid with hourly activity
 *
 * @param {Array} data - Array of team member activity data (for single day)
 *   Format: [{ user_name, hourly_activity: [{ hour, active_minutes, idle_minutes }] }]
 * @param {Object} weekData - Object with date keys containing daily data for week view
 *   Format: { '2025-10-23': [...], '2025-10-24': [...], ... }
 * @param {string} selectedDate - Currently selected date (YYYY-MM-DD)
 * @param {Function} onDateChange - Callback when date changes
 * @param {Function} onViewModeChange - Callback when view mode changes (day/week)
 */
export default function ActivityHeatmap({ data, weekData = {}, selectedDate, onDateChange, onViewModeChange }) {
  // View mode: 'day' or 'week'
  const [viewMode, setViewMode] = useState('day');
  const [showCalendar, setShowCalendar] = useState(false);

  // Handle view mode change
  const handleViewModeChange = (newMode) => {
    setViewMode(newMode);
    if (onViewModeChange) {
      onViewModeChange(newMode, selectedDate);
    }
  };

  // Parse selected date or use today
  const currentDate = selectedDate ? new Date(selectedDate + 'T12:00:00') : new Date();

  // Format date for display
  const formatDate = (date) => {
    return new Intl.DateTimeFormat('fr-FR', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(date);
  };

  // Format week range for display
  const formatWeekRange = (date) => {
    const startOfWeek = new Date(date);
    const day = startOfWeek.getDay();
    const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1); // Monday
    startOfWeek.setDate(diff);

    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);

    return `${startOfWeek.getDate()} - ${endOfWeek.getDate()} ${new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(endOfWeek)}`;
  };

  // Navigate to previous/next day or week
  const changeDate = (delta) => {
    const newDate = new Date(currentDate);
    if (viewMode === 'day') {
      newDate.setDate(currentDate.getDate() + delta);
    } else {
      newDate.setDate(currentDate.getDate() + (delta * 7));
    }
    const dateStr = newDate.toISOString().split('T')[0];
    if (onDateChange) {
      onDateChange(dateStr);
    }
  };

  // Handle calendar date selection
  const handleCalendarDateChange = (e) => {
    const dateStr = e.target.value;
    if (onDateChange && dateStr) {
      onDateChange(dateStr);
      setShowCalendar(false);
    }
  };

  // All 24 hours of the day
  const allHours = Array.from({ length: 24 }, (_, i) => i);

  // Get days of week for week view
  const getWeekDays = (date) => {
    const days = [];
    const startOfWeek = new Date(date);
    const day = startOfWeek.getDay();
    const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1); // Monday
    startOfWeek.setDate(diff);

    for (let i = 0; i < 7; i++) {
      const dayDate = new Date(startOfWeek);
      dayDate.setDate(startOfWeek.getDate() + i);
      days.push({
        date: dayDate,
        dateStr: dayDate.toISOString().split('T')[0],
        dayName: new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(dayDate),
        dayNum: dayDate.getDate()
      });
    }
    return days;
  };

  /**
   * Get color based on activity level
   * Based on 35-40 hour work week (7-8 hours per day)
   * Green for active, Red/Orange for idle
   */
  const getActivityColor = (activeMinutes, isWeekView = false) => {
    if (isWeekView) {
      // For week view, use hours (based on 7-8 hour work day = 35-40h/week)
      const hours = activeMinutes / 60;
      if (hours >= 7) return '#22c55e';   // green-500 - Full day (7+ hours)
      if (hours >= 5) return '#84cc16';   // lime-500 - Good (5-7 hours)
      if (hours >= 3) return '#eab308';   // yellow-500 - Moderate (3-5 hours)
      if (hours >= 1) return '#f97316';   // orange-500 - Low (1-3 hours)
      if (hours > 0) return '#ef4444';    // red-500 - Very low (<1 hour)
      return '#e5e7eb';                    // gray-200 - No data
    } else {
      // For day view, use percentage of hour (0-60 minutes)
      const percentage = (activeMinutes / 60) * 100;
      if (percentage >= 80) return '#22c55e'; // green-500 - Very active (48+ min)
      if (percentage >= 60) return '#84cc16'; // lime-500 - Active (36-48 min)
      if (percentage >= 40) return '#eab308'; // yellow-500 - Moderate (24-36 min)
      if (percentage >= 20) return '#f97316'; // orange-500 - Low (12-24 min)
      if (percentage > 0) return '#ef4444';   // red-500 - Very low (<12 min)
      return '#e5e7eb';                        // gray-200 - No data
    }
  };

  return (
    <div className="w-full">
      {/* Date Navigation */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          {/* Previous button */}
          <button
            onClick={() => changeDate(-1)}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            title={viewMode === 'day' ? 'Jour précédent' : 'Semaine précédente'}
          >
            <svg className="w-5 h-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          {/* Date display */}
          <div className="text-center">
            <div className="font-semibold text-gray-900 capitalize">
              {viewMode === 'day' ? formatDate(currentDate) : `Semaine du ${formatWeekRange(currentDate)}`}
            </div>
            <div className="text-xs text-gray-500 mt-1">Activité horaire de l'équipe</div>
          </div>

          {/* Next button */}
          <button
            onClick={() => changeDate(1)}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            title={viewMode === 'day' ? 'Jour suivant' : 'Semaine suivante'}
          >
            <svg className="w-5 h-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>

          {/* Calendar picker */}
          <div className="relative">
            <button
              onClick={() => setShowCalendar(!showCalendar)}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              title="Sélectionner une date"
            >
              <svg className="w-5 h-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </button>
            {showCalendar && (
              <div className="absolute top-full left-0 mt-2 bg-white rounded-lg shadow-lg border border-gray-200 p-3 z-50">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={handleCalendarDateChange}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            )}
          </div>
        </div>

        {/* View mode toggle and Legend */}
        <div className="flex items-center gap-4">
          {/* View mode toggle */}
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
            <button
              onClick={() => handleViewModeChange('day')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                viewMode === 'day'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Par jour
            </button>
            <button
              onClick={() => handleViewModeChange('week')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                viewMode === 'week'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Par semaine
            </button>
          </div>

          {/* Legend */}
          <div className="flex items-center gap-3 text-xs">
            <span className="text-gray-600">Moins actif</span>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: '#ef4444' }}></div>
              <div className="w-3 h-3 rounded" style={{ backgroundColor: '#f97316' }}></div>
              <div className="w-3 h-3 rounded" style={{ backgroundColor: '#eab308' }}></div>
              <div className="w-3 h-3 rounded" style={{ backgroundColor: '#84cc16' }}></div>
              <div className="w-3 h-3 rounded" style={{ backgroundColor: '#22c55e' }}></div>
            </div>
            <span className="text-gray-600">Plus actif</span>
          </div>
        </div>
      </div>

      {/* Show empty state if no data */}
      {(!data || data.length === 0) ? (
        <div className="flex items-center justify-center py-12 text-gray-400">
          <div className="text-center">
            <svg className="w-12 h-12 mx-auto mb-2 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-sm">Aucune donnée d'activité disponible pour cette date</p>
            <p className="text-xs mt-1 text-gray-400">Utilisez les flèches ci-dessus pour changer de {viewMode === 'day' ? 'jour' : 'semaine'}</p>
          </div>
        </div>
      ) : viewMode === 'day' ? (
        <>
          {/* Day View - Compact Grid with 24 hours */}
          <div className="overflow-x-auto overflow-y-visible">
            <div className="inline-block min-w-full">
              {/* Hour labels */}
              <div className="flex items-center mb-1">
                <div className="w-32 flex-shrink-0"></div>
                <div className="flex gap-[2px]">
                  {allHours.map((hour) => (
                    <div key={hour} className="w-6 text-center">
                      <span className="text-[9px] text-gray-500">{hour}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Team member rows */}
              {data.map((member, idx) => (
                <div key={idx} className="flex items-center mb-1">
                  {/* Member name */}
                  <div className="w-32 flex-shrink-0 pr-3">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center text-white text-[10px] font-semibold flex-shrink-0">
                        {member.user_name?.charAt(0).toUpperCase() || '?'}
                      </div>
                      <span className="text-xs font-medium text-gray-700 truncate">
                        {member.user_name || 'Inconnu'}
                      </span>
                    </div>
                  </div>

                  {/* Hour cells */}
                  <div className="flex gap-[2px]">
                    {allHours.map((hour) => {
                      const hourData = member.hourly_activity?.find(h => h.hour === hour);
                      const activeMinutes = hourData?.active_minutes || 0;
                      const idleMinutes = hourData?.idle_minutes || 0;
                      const color = getActivityColor(activeMinutes, false);

                      return (
                        <div
                      key={hour}
                      className="w-6 h-6 rounded-sm group relative cursor-pointer transition-transform hover:scale-110"
                      style={{ backgroundColor: color }}
                      title={`${hour}h: ${activeMinutes}min actif`}
                    >
                      {/* Tooltip */}
                      <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-[9999] whitespace-nowrap">
                        <div className="bg-gray-900 text-white text-xs rounded py-1.5 px-2 shadow-lg">
                          <div className="font-semibold">{hour}h00</div>
                          <div className="text-green-300">{activeMinutes}min actif</div>
                          {idleMinutes > 0 && (
                            <div className="text-orange-300">{idleMinutes}min inactif</div>
                          )}
                          <div className="absolute top-full left-1/2 transform -translate-x-1/2 border-4 border-transparent border-t-gray-900"></div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Daily total */}
              <div className="ml-3 text-xs font-semibold text-gray-600">
                {member.total_hours ? `${member.total_hours.toFixed(1)}h` : '0h'}
              </div>
            </div>
          ))}
        </div>
      </div>

          {/* Daily Summary */}
          <div className="mt-4 flex items-center justify-between bg-gray-50 rounded-lg p-3 text-sm">
            <div>
              <span className="text-gray-600">Total équipe: </span>
              <span className="font-bold text-gray-900">
                {data.reduce((sum, m) => sum + (m.total_hours || 0), 0).toFixed(1)}h
              </span>
            </div>
            <div>
              <span className="text-gray-600">Moyenne: </span>
              <span className="font-bold text-gray-900">
                {data.length > 0 ? (data.reduce((sum, m) => sum + (m.total_hours || 0), 0) / data.length).toFixed(1) : 0}h/personne
              </span>
            </div>
            <div>
              <span className="text-gray-600">Collaborateurs: </span>
              <span className="font-bold text-gray-900">{data.length}</span>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Week View - 7 days with total hours per day */}
          <div className="overflow-x-auto overflow-y-visible">
            <div className="inline-block min-w-full">
              {/* Day labels */}
              <div className="flex items-center mb-1">
                <div className="w-32 flex-shrink-0"></div>
                <div className="flex gap-[2px]">
                  {getWeekDays(currentDate).map((day) => (
                    <div key={day.dateStr} className="w-16 text-center">
                      <div className="text-[9px] text-gray-500 font-medium">{day.dayName}</div>
                      <div className="text-[8px] text-gray-400">{day.dayNum}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Team member rows */}
              {/* Group members across all days */}
              {(() => {
                // Get unique members across all days in weekData
                const memberMap = {};

                // Collect data for each member across all days
                getWeekDays(currentDate).forEach(day => {
                  const dayData = weekData[day.dateStr] || [];
                  dayData.forEach(member => {
                    if (!memberMap[member.user_id]) {
                      memberMap[member.user_id] = {
                        user_id: member.user_id,
                        user_name: member.user_name,
                        days: {}
                      };
                    }
                    // Store total hours for this day
                    memberMap[member.user_id].days[day.dateStr] = member.total_hours || 0;
                  });
                });

                const members = Object.values(memberMap);

                return members.map((member, idx) => {
                  // Calculate weekly total
                  const weeklyTotalHours = Object.values(member.days).reduce((sum, h) => sum + h, 0);

                  return (
                    <div key={idx} className="flex items-center mb-1">
                      {/* Member name */}
                      <div className="w-32 flex-shrink-0 pr-3">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center text-white text-[10px] font-semibold flex-shrink-0">
                            {member.user_name?.charAt(0).toUpperCase() || '?'}
                          </div>
                          <span className="text-xs font-medium text-gray-700 truncate">
                            {member.user_name || 'Inconnu'}
                          </span>
                        </div>
                      </div>

                      {/* Day cells - showing total activity for that day */}
                      <div className="flex gap-[2px]">
                        {getWeekDays(currentDate).map((day) => {
                          // Get actual hours for this specific day
                          const dayHours = member.days[day.dateStr] || 0;
                          const dayActiveMinutes = dayHours * 60;
                          const color = getActivityColor(dayActiveMinutes, true);

                        return (
                          <div
                            key={day.dateStr}
                            className="w-16 h-12 rounded-sm group relative cursor-pointer transition-transform hover:scale-105 flex items-center justify-center"
                            style={{ backgroundColor: color }}
                            title={`${day.dayName} ${day.dayNum}: ${(dayActiveMinutes / 60).toFixed(1)}h actif`}
                          >
                            {/* Display hours */}
                            <span className="text-[10px] font-semibold text-gray-700">
                              {dayHours > 0 ? `${dayHours.toFixed(1)}h` : ''}
                            </span>

                            {/* Tooltip */}
                            <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-[9999] whitespace-nowrap">
                              <div className="bg-gray-900 text-white text-xs rounded py-1.5 px-2 shadow-lg">
                                <div className="font-semibold">{day.dayName} {day.dayNum}</div>
                                {dayHours > 0 ? (
                                  <div className="text-green-300">{dayHours.toFixed(1)}h actif</div>
                                ) : (
                                  <div className="text-gray-400 text-[10px]">Pas de données</div>
                                )}
                                <div className="absolute top-full left-1/2 transform -translate-x-1/2 border-4 border-transparent border-t-gray-900"></div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                      {/* Weekly total */}
                      <div className="ml-3 text-xs font-semibold text-gray-600">
                        {weeklyTotalHours.toFixed(1)}h
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {/* Weekly Summary */}
          <div className="mt-4 flex items-center justify-between bg-gray-50 rounded-lg p-3 text-sm">
            {(() => {
              const memberMap = {};
              getWeekDays(currentDate).forEach(day => {
                const dayData = weekData[day.dateStr] || [];
                dayData.forEach(member => {
                  if (!memberMap[member.user_id]) {
                    memberMap[member.user_id] = { total: 0 };
                  }
                  memberMap[member.user_id].total += member.total_hours || 0;
                });
              });
              const members = Object.values(memberMap);
              const totalHours = members.reduce((sum, m) => sum + m.total, 0);
              const avgHours = members.length > 0 ? totalHours / members.length : 0;

              return (
                <>
                  <div>
                    <span className="text-gray-600">Total équipe: </span>
                    <span className="font-bold text-gray-900">{totalHours.toFixed(1)}h</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Moyenne: </span>
                    <span className="font-bold text-gray-900">{avgHours.toFixed(1)}h/semaine</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Collaborateurs: </span>
                    <span className="font-bold text-gray-900">{members.length}</span>
                  </div>
                </>
              );
            })()}
          </div>
        </>
      )}
    </div>
  );
}
