/** @type {import('next').NextConfig} */
const path = require('path');
const { securityHeaders } = require('./security-headers');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // CSP, HSTS, frame and referrer policy on every response (security-headers.js).
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders() }];
  },
  output: 'standalone',
  // Ensure Next.js traces output from the project root (Dispatch)
  outputFileTracingRoot: path.resolve(__dirname),
  // The image optimizer will fetch and proxy any URL that matches a pattern here, so each is scoped to this
  // deployment's own Storage bucket (NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET) rather than all of Google Storage.
  // With no bucket configured (PocketBase-only installs) it optimizes nothing remote.
  images: (() => {
    const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '';
    // The modern per-bucket host, whichever way the bucket is named (classic <project>.appspot.com or
    // <project>.firebasestorage.app) — getDownloadURL() usually returns the REST host below, but some
    // URLs point straight at this one.
    const appHost = bucket.replace(/\.appspot\.com$/, '.firebasestorage.app');
    const remotePatterns = bucket
      ? [
          // Firebase Storage REST endpoint, this bucket only.
          { protocol: 'https', hostname: 'firebasestorage.googleapis.com', pathname: `/v0/b/${bucket}/**` },
          // Alternate Google Storage endpoint (some download URLs resolve here).
          { protocol: 'https', hostname: 'storage.googleapis.com', pathname: `/${bucket}/**` },
          { protocol: 'https', hostname: appHost, pathname: '/**' },
        ]
      : [];
    return { remotePatterns };
  })(),
  eslint: {
    ignoreDuringBuilds: true,
  },
};

module.exports = nextConfig;