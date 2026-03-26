import type { NextConfig } from 'next'
import withBundleAnalyzer from '@next/bundle-analyzer'

const nextConfig: NextConfig = {}

const analyzeBuild = withBundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})

export default analyzeBuild(nextConfig)
