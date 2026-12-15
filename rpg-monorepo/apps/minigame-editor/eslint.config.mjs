import react from '@sylvie/eslint-config/react';

export default [
  {
    ignores: ['.next/**', 'next-env.d.ts', '**/*.d.ts'],
  },
  ...react,
];
