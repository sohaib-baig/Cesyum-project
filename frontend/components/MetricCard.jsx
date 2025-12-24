'use client';

import { useState } from 'react';

export default function MetricCard({ title, value, subtitle, trend, tooltip, children }) {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div className="bg-white rounded-lg shadow p-6 overflow-visible">
      {/* Header with title and tooltip */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
          {tooltip && (
            <div className="relative">
              <button
                onMouseEnter={() => setShowTooltip(true)}
                onMouseLeave={() => setShowTooltip(false)}
                className="w-5 h-5 rounded-full border-2 border-gray-400 text-gray-400 hover:border-primary hover:text-primary transition-colors flex items-center justify-center text-xs font-medium"
              >
                ?
              </button>
              {showTooltip && (
                <div className="absolute left-6 top-0 z-50 w-64 bg-gray-900 text-white text-xs rounded-lg p-3 shadow-lg">
                  <div className="absolute -left-1 top-2 w-2 h-2 bg-gray-900 transform rotate-45"></div>
                  {tooltip}
                </div>
              )}
            </div>
          )}
        </div>
        {trend && (
          <div className={`flex items-center text-sm font-medium ${
            trend.direction === 'up' ? 'text-green-600' :
            trend.direction === 'down' ? 'text-red-600' :
            'text-gray-600'
          }`}>
            {trend.direction === 'up' && (
              <svg className="w-4 h-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
              </svg>
            )}
            {trend.direction === 'down' && (
              <svg className="w-4 h-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
              </svg>
            )}
            {trend.value}
          </div>
        )}
      </div>

      {/* Subtitle */}
      {subtitle && <p className="text-sm text-gray-500 mb-4">{subtitle}</p>}

      {/* Value or Content */}
      {value !== undefined ? (
        <div className="text-4xl font-bold text-gray-900 mb-4">{value}</div>
      ) : (
        children
      )}
    </div>
  );
}
