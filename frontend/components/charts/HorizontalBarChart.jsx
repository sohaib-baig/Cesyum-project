'use client';

export default function HorizontalBarChart({ data }) {
  // Mock data for "En-cours" (ongoing work by client)
  const mockData = data || [
    { label: 'Client A', value: 30, hours: '30h' },
    { label: 'Client Z', value: 27, hours: '27h' },
    { label: 'Client B', value: 22, hours: '22h' },
    { label: 'Client F', value: 18, hours: '18h' },
    { label: 'Client M', value: 15, hours: '15h' },
  ];

  const maxValue = Math.max(...mockData.map(d => d.value));

  return (
    <div className="space-y-3">
      {mockData.map((item, index) => (
        <div key={index} className="flex items-center gap-3">
          <div className="w-16 text-sm text-gray-600 text-right">{item.label}</div>
          <div className="flex-1 bg-gray-100 rounded-full h-8 relative overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-500 ease-out flex items-center justify-end pr-3"
              style={{ width: `${(item.value / maxValue) * 100}%` }}
            >
              <span className="text-white text-xs font-medium">{item.hours}</span>
            </div>
          </div>
          <div className="w-8 text-xs text-gray-500">{item.value}j</div>
        </div>
      ))}
    </div>
  );
}
