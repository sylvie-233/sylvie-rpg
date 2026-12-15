import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['tsx'],
  devIndicators: false,
  transpilePackages: [
    '@sylvie/content-moonlit',
    '@sylvie/rpg-content-tools',
    '@sylvie/rpg-session',
    '@sylvie/rpg-combat',
    '@sylvie/rpg-random',
    '@sylvie/rpg-save',
    '@sylvie/rpg-items',
    '@sylvie/rpg-narrative',
    '@sylvie/rpg-progression',
    '@sylvie/rpg-world',
    '@sylvie/rpg-status',
    '@sylvie/rpg-puzzle',
  ],
  allowedDevOrigins: ['127.0.0.1'],
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default config;
