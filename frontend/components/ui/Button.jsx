'use client';

import { motion } from 'framer-motion';

export default function Button({
  children,
  variant = 'primary',
  className = '',
  disabled = false,
  loading = false,
  ...props
}) {
  const variantClasses = {
    primary: 'btn-neu-primary',
    secondary: 'btn-neu-secondary',
  };

  return (
    <motion.button
      className={`${variantClasses[variant]} ${className} ${disabled || loading ? 'opacity-50 cursor-not-allowed' : ''}`}
      whileTap={disabled || loading ? {} : { scale: 0.98 }}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <div className="flex items-center justify-center">
          <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
          Chargement...
        </div>
      ) : children}
    </motion.button>
  );
}
