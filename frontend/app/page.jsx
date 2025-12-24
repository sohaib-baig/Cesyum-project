'use client';

import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 bg-white">
      <div className="text-center max-w-2xl">
        <h1 className="text-6xl font-bold text-gray-900 mb-4">
          Cesyum
        </h1>
        <p className="text-xl text-gray-600 mb-12">
          Suivi du temps intelligent pour cabinets comptables
        </p>

        <div className="flex gap-4 justify-center">
          <Link
            href="/signup"
            className="bg-primary hover:bg-primary-dark text-white font-medium py-3 px-8 rounded-lg transition-colors"
          >
            Créer un compte
          </Link>
          <Link
            href="/login"
            className="border-2 border-gray-300 hover:border-gray-400 text-gray-700 font-medium py-3 px-8 rounded-lg transition-colors"
          >
            Se connecter
          </Link>
        </div>
      </div>
    </div>
  );
}
