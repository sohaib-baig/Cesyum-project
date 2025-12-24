/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Environment variables for API
  env: {
    API_URL: process.env.API_URL || 'http://localhost:8082',
  },
  // Enable static export mode for Next.js
  output: 'export', // Enable static export
  
  // Optionally, you can also define custom exportPathMap for more control over static paths
  // exportPathMap: async function() {
  //   return {
  //     '/': { page: '/' },
  //     '/about': { page: '/about' },
  //   };
  // }
}

module.exports = nextConfig

// 'https://devapi.cesyum.com'
