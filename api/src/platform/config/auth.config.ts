import type { ConfigService } from '@nestjs/config';
import { parseDurationToSeconds } from '~/shared/libs/duration';

export interface AuthConfig {
  jwtAccessSecret: string;
  jwtAccessTtlSeconds: number;
  jwtRefreshSecret: string;
  jwtRefreshTtlSeconds: number;
  appBaseUrl: string;
  accessCookieName: string;
  refreshCookieName: string;
  cookieDomain?: string;
  cookiePath: string;
  cookieSameSite: 'strict' | 'lax' | 'none';
  cookieSecure: boolean;
  bcryptSaltRounds: number;
  webauthnRpId: string;
  webauthnRpName: string;
  webauthnOrigin: string;
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export function buildAuthConfig(
  configService: Pick<ConfigService, 'get'>,
): AuthConfig {
  const appBaseUrl = configService
    .get<string>('APP_BASE_URL', 'http://localhost:5102')
    .replace(/\/+$/, '');
  const parsedAppBaseUrl = parseUrl(appBaseUrl);
  const defaultRpId = parsedAppBaseUrl?.hostname ?? 'localhost';
  const defaultOrigin = parsedAppBaseUrl?.origin ?? appBaseUrl;

  return {
    jwtAccessSecret: configService.get<string>(
      'JWT_ACCESS_SECRET',
      'change-me-access-secret',
    ),
    jwtAccessTtlSeconds: parseDurationToSeconds(
      configService.get<string>('JWT_ACCESS_TTL', '15m'),
      15 * 60,
    ),
    jwtRefreshSecret: configService.get<string>(
      'JWT_REFRESH_SECRET',
      'change-me-refresh-secret',
    ),
    jwtRefreshTtlSeconds: parseDurationToSeconds(
      configService.get<string>('JWT_REFRESH_TTL', '7d'),
      7 * 24 * 60 * 60,
    ),
    appBaseUrl,
    accessCookieName: configService.get<string>(
      'AUTH_COOKIE_ACCESS_NAME',
      'accessToken',
    ),
    refreshCookieName: configService.get<string>(
      'AUTH_COOKIE_REFRESH_NAME',
      'refreshToken',
    ),
    cookieDomain:
      configService.get<string>('AUTH_COOKIE_DOMAIN')?.trim() || undefined,
    cookiePath: configService.get<string>('AUTH_COOKIE_PATH', '/'),
    cookieSameSite: configService.get<'strict' | 'lax' | 'none'>(
      'AUTH_COOKIE_SAME_SITE',
      'lax',
    ),
    cookieSecure:
      configService.get<string>('AUTH_COOKIE_SECURE', 'false') === 'true',
    bcryptSaltRounds: Number(
      configService.get<string>('BCRYPT_SALT_ROUNDS', '12'),
    ),
    webauthnRpId:
      configService.get<string>('WEBAUTHN_RP_ID')?.trim() || defaultRpId,
    webauthnRpName:
      configService.get<string>('WEBAUTHN_RP_NAME')?.trim() || 'Camille',
    webauthnOrigin:
      configService.get<string>('WEBAUTHN_ORIGIN')?.trim() || defaultOrigin,
  };
}

// ---------- Private helpers ----------

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  }
  catch {
    return null;
  }
}
