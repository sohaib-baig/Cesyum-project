'use client';

export default function PieChart({ data }) {
  // Mock data for task types
  const mockData = data || [
    { label: 'Mail', value: 25, color: '#3b82f6' },
    { label: 'Appel', value: 15, color: '#8b5cf6' },
    { label: 'Tenue', value: 40, color: '#14b8a6' },
    { label: 'Révision', value: 20, color: '#f59e0b' },
  ];

  const total = mockData.reduce((sum, item) => sum + item.value, 0);

  // Calculate pie slices
  let currentAngle = -90; // Start at top
  const slices = mockData.map((item) => {
    const percentage = (item.value / total) * 100;
    const angle = (percentage / 100) * 360;
    const startAngle = currentAngle;
    const endAngle = currentAngle + angle;
    currentAngle = endAngle;

    const startRad = (startAngle * Math.PI) / 180;
    const endRad = (endAngle * Math.PI) / 180;

    const x1 = 50 + 45 * Math.cos(startRad);
    const y1 = 50 + 45 * Math.sin(startRad);
    const x2 = 50 + 45 * Math.cos(endRad);
    const y2 = 50 + 45 * Math.sin(endRad);

    const largeArc = angle > 180 ? 1 : 0;

    return {
      ...item,
      path: `M 50 50 L ${x1} ${y1} A 45 45 0 ${largeArc} 1 ${x2} ${y2} Z`,
      percentage: percentage.toFixed(1),
    };
  });

  return (
    <div className="flex flex-col items-center">
      {/* Pie Chart */}
      <svg width="200" height="200" viewBox="0 0 100 100" className="mb-4">
        {slices.map((slice, index) => (
          <path
            key={index}
            d={slice.path}
            fill={slice.color}
            opacity="0.9"
            className="hover:opacity-100 transition-opacity cursor-pointer"
          />
        ))}
      </svg>

      {/* Legend */}
      <div className="grid grid-cols-2 gap-2 w-full">
        {mockData.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <div
              className="w-3 h-3 rounded-sm flex-shrink-0"
              style={{ backgroundColor: item.color }}
            ></div>
            <span className="text-sm text-gray-700">
              {item.label} <span className="text-gray-500">({item.value}%)</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
