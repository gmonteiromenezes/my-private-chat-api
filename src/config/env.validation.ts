import { z } from 'zod';

const NODE_ENV_ERROR = 'NODE_ENV must be development, production or test';
const PORT_ERROR = 'PORT must be an integer between 1 and 65535';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'], { error: NODE_ENV_ERROR })
    .default('development'),
  PORT: z.coerce
    .number({ error: PORT_ERROR })
    .int({ error: PORT_ERROR })
    .min(1, { error: PORT_ERROR })
    .max(65535, { error: PORT_ERROR })
    .default(3000),
});

export type EnvironmentVariables = z.infer<typeof envSchema>;
