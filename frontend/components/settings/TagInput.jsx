'use client';

import { useState } from 'react';

export default function TagInput({ value = [], onChange, placeholder = "example.com", label, helpText }) {
  const [inputValue, setInputValue] = useState('');
  const [error, setError] = useState('');

  const validateDomain = (domain) => {
    // Basic domain validation
    const domainRegex = /^[a-zA-Z0-9][a-zA-Z0-9-_.]*\.[a-zA-Z]{2,}$/;
    return domainRegex.test(domain) || domain === 'localhost';
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && inputValue.trim()) {
      e.preventDefault();
      const domain = inputValue.trim().toLowerCase();

      // Validate domain
      if (!validateDomain(domain)) {
        setError('Format de domaine invalide (ex: example.com)');
        return;
      }

      // Check for duplicates
      if (value.includes(domain)) {
        setError('Ce domaine existe déjà dans la liste');
        return;
      }

      // Add domain
      onChange([...value, domain]);
      setInputValue('');
      setError('');
    }
  };

  const handleRemove = (domainToRemove) => {
    onChange(value.filter(d => d !== domainToRemove));
  };

  return (
    <div>
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {label}
        </label>
      )}

      <div className="space-y-3">
        {/* Input field */}
        <div>
          <input
            type="text"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              setError('');
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
              error ? 'border-red-300' : 'border-gray-300'
            }`}
          />
          {error && (
            <p className="mt-1 text-sm text-red-600">{error}</p>
          )}
          <p className="mt-1 text-xs text-gray-500">
            Appuyez sur Entrée pour ajouter
          </p>
        </div>

        {/* Domain chips */}
        {value.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {value.map((domain) => (
              <span
                key={domain}
                className="inline-flex items-center gap-1 px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm"
              >
                <span>{domain}</span>
                <button
                  onClick={() => handleRemove(domain)}
                  className="hover:bg-blue-200 rounded-full p-0.5 transition-colors"
                  aria-label={`Supprimer ${domain}`}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ))}
          </div>
        )}

        {value.length === 0 && (
          <p className="text-sm text-gray-500 italic">Aucun domaine configuré</p>
        )}
      </div>

      {helpText && (
        <p className="mt-2 text-sm text-gray-500">{helpText}</p>
      )}
    </div>
  );
}
