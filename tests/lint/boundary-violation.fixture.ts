// Intentionally invalid lint fixture: only executed by module-boundaries.test.ts.
// Importing another module's internal path must be rejected by ESLint.
import { leakedSecret } from '../../src/modules/patient-identity/internal/secret.js';

export const violation = leakedSecret;
