/** @type {import('next').NextConfig} */

// Allowed domain list
const ALLOWED_FRAME_ANCESTORS = [
  'https://portal.northstardmcc.com',
  'https://admin.worldpay.my',
  'http://admin.worldpay.my',
  // Local development (remove for production deployment)
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:3000',
].join(' ');

const nextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // iframe access restriction: allow only from specific domains
          {
            key: 'Content-Security-Policy',
            value: `frame-ancestors 'self' ${ALLOWED_FRAME_ANCESTORS}`
          },
          // X-Frame-Options replaced by CSP frame-ancestors (for legacy browsers)
          {
            key: 'X-Frame-Options',
            value: `ALLOW-FROM ${ALLOWED_FRAME_ANCESTORS.split(' ')[0]}`
          },
          // Security headers
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
