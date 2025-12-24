'use client';

export default function DonutChart({ value = 0 }) {
  // Ensure value is a valid number
  const numValue = typeof value === 'number' && !isNaN(value) ? value : 0;
  const percentage = Math.min(100, Math.max(0, numValue)); // Clamp between 0-100
  const nonBillablePercentage = 100 - percentage;

  // Create two segments: billable (green) and non-billable (orange)
  const segments = [
    { percentage: percentage, color: '#10b981', label: 'Facturable' }, // green-500
    { percentage: nonBillablePercentage, color: '#f97316', label: 'Non-facturable' }, // orange-500
  ];

  let currentAngle = 0;
  const paths = segments.map((data) => {
    const angle = (data.percentage / 100) * 360;
    const startAngle = currentAngle;
    const endAngle = currentAngle + angle;
    currentAngle = endAngle;

    // Skip if percentage is 0
    if (data.percentage === 0) return null;

    const startRad = (startAngle - 90) * (Math.PI / 180);
    const endRad = (endAngle - 90) * (Math.PI / 180);

    const x1 = 50 + 45 * Math.cos(startRad);
    const y1 = 50 + 45 * Math.sin(startRad);
    const x2 = 50 + 45 * Math.cos(endRad);
    const y2 = 50 + 45 * Math.sin(endRad);

    const largeArc = angle > 180 ? 1 : 0;

    return {
      d: `M 50 50 L ${x1} ${y1} A 45 45 0 ${largeArc} 1 ${x2} ${y2} Z`,
      color: data.color,
    };
  }).filter(Boolean);

  return (
    <div className="flex flex-col items-center">
      <svg width="180" height="180" viewBox="0 0 100 100">
        {/* Background circle */}
        <circle cx="50" cy="50" r="45" fill="none" stroke="#e5e7eb" strokeWidth="10" />

        {/* Donut segments */}
        {paths.map((path, index) => (
          <path key={index} d={path.d} fill={path.color} opacity="0.9" />
        ))}

        {/* Inner white circle to create donut effect */}
        <circle cx="50" cy="50" r="30" fill="white" />

        {/* Center text - percentage */}
        <text
          x="50"
          y="50"
          textAnchor="middle"
          dominantBaseline="middle"
          className="text-2xl font-bold"
          fill="#1f2937"
          style={{ fontSize: '16px', fontWeight: 'bold' }}
        >
          {percentage}%
        </text>
      </svg>
    </div>
  );
}
