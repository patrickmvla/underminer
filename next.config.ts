import type { NextConfig } from 'next'
import withBundleAnalyzer from '@next/bundle-analyzer'

const nextConfig: NextConfig = {
  images: {
    qualities: [75],
    remotePatterns: [
      // Placeholder images for development
      new URL('https://picsum.photos/**'),
      // Google profile images (OAuth avatars)
      new URL('https://lh3.googleusercontent.com/**'),
      // R2 CDN — update with actual domain when configured
      // new URL('https://cdn.underminer.app/**'),
    ],
  },
}

const analyzeBuild = withBundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})

export default analyzeBuild(nextConfig)
