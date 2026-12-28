/**
 * El token de la demo: RS256 y con el perfil de sistema a sistema de PADR-SSM-004, para que el sistema del tenant lo use igual que usará
 * el de UMS. La clave nace con el proceso y no sale de él: al reiniciar el borde, los tokens anteriores dejan de valer.
 */
const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' } as const;
const ISSUER = 'mdm-demo-edge';
const AUDIENCE = 'mdm-api';
/** El tope de PADR-SSM-006 D4. */
export const TOKEN_SECONDS = 15 * 60;

export interface TokenClaims {
  /** La conexión: es el cliente que pregunta. */
  readonly sub: string;
  readonly tenant_id: string;
}

const encode = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');
const encodeJson = (value: object): string => encode(new TextEncoder().encode(JSON.stringify(value)));

function decodeJson(part: string): Record<string, unknown> {
  const value = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as unknown;
  return typeof value === 'object' && value !== null ? { ...value } : {};
}

export interface DemoTokens {
  readonly issue: (claims: TokenClaims) => Promise<string>;
  /** Lo que dice un token válido; `null` si falta, no es de este borde o caducó, sin distinguir la causa. */
  readonly read: (token: string) => Promise<TokenClaims | null>;
}

/** Quién es, si el contenido es el de un token de sistema a sistema para MDM que sigue vigente. */
function claimsOf({ sub, sub_type, tenant_id, aud, exp }: Record<string, unknown>, seconds: number): TokenClaims | null {
  const current = aud === AUDIENCE && sub_type === 'service' && typeof exp === 'number' && exp > seconds;
  return current && typeof sub === 'string' && typeof tenant_id === 'string' ? { sub, tenant_id } : null;
}

export async function createDemoTokens(now: () => number): Promise<DemoTokens> {
  const keys = await crypto.subtle.generateKey(ALGORITHM, false, ['sign', 'verify']);
  const seconds = (): number => Math.floor(now() / 1000);
  return {
    issue: async ({ sub, tenant_id }) => {
      const claims = { iss: ISSUER, aud: AUDIENCE, sub, sub_type: 'service', tenant_id, iat: seconds(), exp: seconds() + TOKEN_SECONDS, jti: crypto.randomUUID() };
      const signed = `${encodeJson({ alg: 'RS256', typ: 'JWT' })}.${encodeJson(claims)}`;
      const signature = await crypto.subtle.sign(ALGORITHM.name, keys.privateKey, new TextEncoder().encode(signed));
      return `${signed}.${encode(new Uint8Array(signature))}`;
    },
    read: async (token) => {
      const [header, payload, signature, ...rest] = token.split('.');
      if (header === undefined || payload === undefined || signature === undefined || rest.length > 0) return null;
      // Siempre RS256 con la clave propia: lo que diga la cabecera del token no elige cómo se comprueba.
      const valid = await crypto.subtle.verify(ALGORITHM.name, keys.publicKey, Buffer.from(signature, 'base64url'), new TextEncoder().encode(`${header}.${payload}`));
      return valid ? claimsOf(decodeJson(payload), seconds()) : null;
    },
  };
}
