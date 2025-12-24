'use client';

export default function AreaChart({ data, height = 200 }) {
  // Mock data for revenue chart
  const mockData = (data && data.length > 0) ? data : [
    { label: 'Sem 1', value: 42 },
    { label: 'Sem 2', value: 38 },
    { label: 'Sem 3', value: 45 },
    { label: 'Sem 4', value: 52 },
    { label: 'Sem 5', value: 48 },
    { label: 'Sem 6', value: 55 },
    { label: 'Sem 7', value: 60 },
    { label: 'Sem 8', value: 50 },
  ];

  const width = 600;
  const padding = 40;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;

  // Safety check for empty data
  if (mockData.length === 0) {
    return (
      <div className="flex items-center justify-center" style={{ height }}>
        <p className="text-gray-400">Aucune donnée disponible</p>
      </div>
    );
  }

  const maxValue = Math.max(...mockData.map(d => d.value));
  const minValue = Math.min(...mockData.map(d => d.value));
  const valueRange = maxValue - minValue || 1; // Prevent division by zero

  // Create points for the line
  const points = mockData.map((item, index) => {
    // Handle single data point case
    const xRatio = mockData.length > 1 ? index / (mockData.length - 1) : 0.5;
    const x = padding + xRatio * chartWidth;
    const y = padding + chartHeight - ((item.value - minValue) / valueRange) * chartHeight;
    return { x, y, value: item.value };
  });

  // Create path for the line
  const linePath = points.map((p, i) => {
    if (i === 0) return `M ${p.x} ${p.y}`;

    // Smooth curve using quadratic bezier
    const prevPoint = points[i - 1];
    const midX = (prevPoint.x + p.x) / 2;
    return `Q ${prevPoint.x} ${prevPoint.y}, ${midX} ${(prevPoint.y + p.y) / 2} Q ${p.x} ${p.y}, ${p.x} ${p.y}`;
  }).join(' ');

  // Create path for the area (same as line but closed at bottom)
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${padding + chartHeight} L ${padding} ${padding + chartHeight} Z`;

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      {/* Grid lines */}
      {[0, 1, 2, 3, 4].map((i) => {
        const y = padding + (i / 4) * chartHeight;
        return (
          <line
            key={i}
            x1={padding}
            y1={y}
            x2={width - padding}
            y2={y}
            stroke="#e5e7eb"
            strokeWidth="1"
          />
        );
      })}

      {/* Area fill */}
      <path
        d={areaPath}
        fill="url(#areaGradient)"
        opacity="0.3"
      />

      {/* Line */}
      <path
        d={linePath}
        fill="none"
        stroke="#3b82f6"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Data points */}
      {points.map((point, index) => (
        <circle
          key={index}
          cx={point.x}
          cy={point.y}
          r="4"
          fill="#3b82f6"
          stroke="white"
          strokeWidth="2"
        />
      ))}

      {/* Gradient definition */}
      <defs>
        <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.1" />
        </linearGradient>
      </defs>
    </svg>
  );
}
