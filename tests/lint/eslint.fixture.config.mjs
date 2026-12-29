import { createEslintConfig } from '@hmp/config/eslint';

// Same shared config as the repository, but with intentionally invalid lint
// fixtures included so the negative boundary test can execute ESLint on them.
export default createEslintConfig({ includeFixtures: true });
