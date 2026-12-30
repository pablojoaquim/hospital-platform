import { runApiMain } from '../../../src/processes/api/main.js';

// Thin deployment entrypoint: all process logic lives in src/processes/api.
await runApiMain();
