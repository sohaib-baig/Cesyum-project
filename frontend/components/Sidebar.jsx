'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { authAPI } from '@/lib/api';
import { useSidebar } from '@/contexts/SidebarContext';

export default function Sidebar() {
  const { isExpanded, setIsExpanded } = useSidebar();
  const [expandedMenus, setExpandedMenus] = useState({});
  const [userGrades, setUserGrades] = useState([]);
  const pathname = usePathname();

  useEffect(() => {
    // Get user grades for menu filtering
    const user = authAPI.getCurrentUser();
    if (user && user.grades) {
      setUserGrades(Array.isArray(user.grades) ? user.grades : []);
    }
  }, []);

  const toggleSubmenu = (key) => {
    setExpandedMenus(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  // Check if user has required grade
  const hasRequiredGrade = (requiredGrades) => {
    if (!requiredGrades || requiredGrades.length === 0) return true;
    return requiredGrades.some(grade => userGrades.includes(grade));
  };

  const menuItems = [
    {
      key: 'dashboard',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
        </svg>
      ),
      label: 'Tableau de bord',
      href: '/dashboard',
    },
    {
      key: 'timesheets',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
      label: 'Feuilles de temps',
      href: '/timesheets',
    },
    {
      key: 'analysis',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
      label: 'Analyse',
      hasSubmenu: true,
      submenu: [
        {
          label: 'Ma Productivité',
          href: '/analysis/productivity',
          requiredGrades: [] // Everyone can access
        },
        {
          label: 'Équipe',
          href: '/analysis/team',
          requiredGrades: ['manager', 'senior', 'associe']
        },
        {
          label: 'Cabinet',
          href: '/analysis/cabinet',
          requiredGrades: ['associe']
        },
      ],
    },
    {
      key: 'cesyumtime',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      label: 'CesyumTime',
      href: '/cesyumtime',
    },
    {
      key: 'guide',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
      ),
      label: "Guide d'utilisation",
      href: '/guide',
    },
    {
      key: 'best-practices',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      label: 'Bonnes pratiques',
      href: '/best-practices',
    },
    {
      key: 'help',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      label: 'Aide',
      href: '/help',
    },
  ];

  return (
    <div
      className={`fixed left-0 top-0 h-screen bg-white border-r border-gray-200 shadow-sm ${
        isExpanded ? 'w-64' : 'w-16'
      } flex flex-col z-40`}
      style={{
        transition: 'width 400ms cubic-bezier(0.4, 0.0, 0.2, 1)',
        willChange: 'width',
        transform: 'translateZ(0)',
        backfaceVisibility: 'hidden',
        WebkitFontSmoothing: 'antialiased'
      }}
      onMouseEnter={() => setIsExpanded(true)}
      onMouseLeave={() => setIsExpanded(false)}
    >
      {/* Logo */}
      <div className="h-16 flex items-center justify-center border-b border-gray-200 px-3 relative overflow-hidden">
        <img
          src="/logos/Cesyum-Horizontal-Main.png"
          alt="Cesyum"
          className={`h-10 w-auto object-contain absolute transition-all duration-[400ms] ${
            isExpanded ? 'opacity-100 scale-100 translate-x-0' : 'opacity-0 scale-95 -translate-x-2'
          }`}
          style={{
            transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
            transform: 'translateZ(0)'
          }}
        />
        <img
          src="/logos/Cesyum-Mark-Main.png"
          alt="Cesyum"
          className={`h-8 w-8 object-contain absolute transition-all duration-[400ms] ${
            isExpanded ? 'opacity-0 scale-95 translate-x-2' : 'opacity-100 scale-100 translate-x-0'
          }`}
          style={{
            transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
            transform: 'translateZ(0)'
          }}
        />
      </div>

      {/* Menu Items */}
      <nav className="flex-1 py-4 overflow-y-auto">
        {menuItems.map((item) => (
          <div key={item.key}>
            {item.hasSubmenu ? (
              <div>
                <button
                  onClick={() => toggleSubmenu(item.key)}
                  className={`w-full flex items-center rounded-lg text-gray-700 hover:bg-gray-50 transition-all duration-[400ms] ${
                    isExpanded ? 'gap-3 px-3 py-2 mx-2' : 'py-2'
                  }`}
                >
                  <div className={`transition-all duration-[400ms] ${
                    isExpanded ? 'flex-shrink-0' : 'mx-auto'
                  }`}>{item.icon}</div>
                  <span className={`flex-1 text-left text-sm font-medium whitespace-nowrap overflow-hidden transition-all duration-[400ms] ${
                    isExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0'
                  }`}>
                    {item.label}
                  </span>
                  <svg
                    className={`w-4 h-4 transition-all duration-[400ms] ${
                      expandedMenus[item.key] ? 'rotate-180' : ''
                    } ${isExpanded ? 'opacity-100' : 'opacity-0 max-w-0'}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                <div className={`overflow-hidden transition-all duration-[400ms] ${
                  isExpanded && expandedMenus[item.key]
                    ? 'max-h-96 opacity-100 mt-1 mb-2'
                    : 'max-h-0 opacity-0'
                }`}>
                  {item.submenu
                    .filter((subitem) => hasRequiredGrade(subitem.requiredGrades))
                    .map((subitem) => (
                      <Link
                        key={subitem.href}
                        href={subitem.href}
                        className={`block pl-12 pr-4 py-2 mx-2 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-all ${
                          pathname === subitem.href ? 'text-blue-600 bg-blue-50 font-medium' : ''
                        }`}
                      >
                        {subitem.label}
                      </Link>
                    ))}
                </div>
              </div>
            ) : (
              <Link
                href={item.href}
                className={`flex items-center rounded-lg transition-all duration-[400ms] relative ${
                  isExpanded ? 'gap-3 px-3 py-2 mx-2' : 'py-2'
                } ${
                  pathname === item.href
                    ? 'bg-blue-50 text-blue-600 font-medium shadow-sm'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <div className={`transition-all duration-[400ms] ${
                  isExpanded ? 'flex-shrink-0' : 'mx-auto'
                }`}>{item.icon}</div>
                <span className={`flex-1 text-sm font-medium whitespace-nowrap overflow-hidden transition-all duration-[400ms] ${
                  isExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0'
                }`}>
                  {item.label}
                </span>
                {item.badge && (
                  <span className={`bg-cesyum-light text-white text-xs font-semibold rounded-full px-2 py-0.5 whitespace-nowrap overflow-hidden transition-all duration-[400ms] ${
                    isExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0'
                  }`}>
                    {item.badge}
                  </span>
                )}
              </Link>
            )}
          </div>
        ))}
      </nav>

      {/* Settings Icon at Bottom */}
      <div className="border-t border-gray-200 p-2">
        <Link
          href="/settings"
          className={`w-full flex items-center rounded-lg transition-all duration-[400ms] ${
            isExpanded ? 'gap-3 px-3 py-2' : 'py-2'
          } ${
            pathname === '/settings'
              ? 'bg-blue-50 text-blue-600 font-medium shadow-sm'
              : 'text-gray-700 hover:bg-gray-50'
          }`}
        >
          <div className={`transition-all duration-[400ms] ${
            isExpanded ? 'flex-shrink-0' : 'mx-auto'
          }`}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
          <span className={`flex-1 text-sm font-medium whitespace-nowrap overflow-hidden transition-all duration-[400ms] ${
            isExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0'
          }`}>
            Paramètres
          </span>
        </Link>
      </div>
    </div>
  );
}
