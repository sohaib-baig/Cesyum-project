'use client';

export default function TreemapChart({ data }) {
  // Mock data for treemap (process distribution)
  const mockData = data || [
    { label: 'Comptabilité', value: 35, color: '#3b82f6' },
    { label: 'Fiscal', value: 25, color: '#8b5cf6' },
    { label: 'Social', value: 20, color: '#14b8a6' },
    { label: 'Juridique', value: 12, color: '#f59e0b' },
    { label: 'Audit', value: 8, color: '#ef4444' },
  ];

  return (
    <div className="w-full space-y-3">
      {mockData.map((item, index) => (
        <div key={index} className="space-y-1">
          {/* Label and percentage */}
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <div
                className="w-3 h-3 rounded-full flex-shrink-0"
                style={{ backgroundColor: item.color }}
              ></div>
              <span className="font-medium text-gray-900">{item.label}</span>
            </div>
            <span className="font-semibold text-gray-700">{item.value}%</span>
          </div>

          {/* Progress bar */}
          <div className="w-full bg-gray-100 rounded-full h-3 overflow-hidden">
            <div
              className="h-3 rounded-full transition-all duration-500 flex items-center justify-end pr-2"
              style={{
                width: `${item.value}%`,
                backgroundColor: item.color,
              }}
            >
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
