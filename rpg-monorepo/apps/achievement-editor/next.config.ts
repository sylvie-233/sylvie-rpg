import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['tsx'],
  devIndicators: false,
  transpilePackages: ['@sylvie/content-moonlit', '@sylvie/rpg-content-tools'],
  allowedDevOrigins: ['127.0.0.1'],
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default config;
