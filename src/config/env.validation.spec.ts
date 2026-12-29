import { envSchema } from './env.validation.js';

function errorPayload(error: Error): string {
  return JSON.stringify(error, Object.getOwnPropertyNames(error));
}

describe('envSchema', () => {
  it('aceita env válida e aplica defaults', () => {
    expect(envSchema.parse({})).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
    });
    expect(envSchema.parse({ NODE_ENV: 'test', PORT: '1' })).toEqual({
      NODE_ENV: 'test',
      PORT: 1,
    });
    expect(envSchema.parse({ PORT: '65535' })).toEqual({
      NODE_ENV: 'development',
      PORT: 65535,
    });
  });

  it('rejeita PORT fora de 1..65535 sem expor o valor', () => {
    for (const leaked of ['0', '65536', '99999', '-1']) {
      const result = envSchema.safeParse({ PORT: leaked });
      expect(result.success).toBe(false);
      if (result.success) {
        continue;
      }
      const payload = errorPayload(result.error);
      expect(payload).not.toContain(leaked);
    }
  });

  it('rejeita NODE_ENV inválido sem expor o valor', () => {
    const leaked = 'mpc-secret-should-not-leak';
    const result = envSchema.safeParse({ NODE_ENV: leaked });
    expect(result.success).toBe(false);
    if (result.success) {
      return;
    }
    expect(errorPayload(result.error)).not.toContain(leaked);
  });

  it('rejeita PORT não numérico sem expor o valor', () => {
    const leaked = 'not-a-port-secret-value';
    const result = envSchema.safeParse({ PORT: leaked });
    expect(result.success).toBe(false);
    if (result.success) {
      return;
    }
    expect(errorPayload(result.error)).not.toContain(leaked);
  });
});
