// Intentionally isolated lint fixture: importing another module's public index is allowed.
import { publicService } from '../../src/modules/patient-identity/index.js';

export const allowed = publicService;
