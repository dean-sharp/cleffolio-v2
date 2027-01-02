import { config } from 'zod';

// Otherwise zod tries `new Function` to see whether it may make faster code, and the content security
// policy refuses it. It tries as soon as a schema is made, so this file is imported before any schema.
config({ jitless: true });
