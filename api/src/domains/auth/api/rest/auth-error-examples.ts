import type { ApiErrorExample } from '~/platform/http/api-error-responses.decorator';

/**
 * Auth-domain error payloads for the `@ApiErrorResponses` decorator.
 *
 * The `code` and `message` mirror what the auth HTTP exception filter emits at
 * runtime; the example is keyed by its `code` so several failures of
 * the same status can coexist on one operation. This module also owns the
 * guard failures — the 401 `JwtAuthGuard` produces and the 403
 * `PermissionsGuard` produces — because every guarded controller in every
 * domain documents those same payloads.
 */

/**
 * The 401 every `JwtAuthGuard`-protected route emits when authentication fails.
 * Owned by the auth domain so guarded controllers in every domain document the
 * same guard failure.
 */
export const unauthorizedErrorExample: ApiErrorExample = {
  code: 'UNAUTHORIZED',
  message: 'Unauthorized',
};

/**
 * The 403 `PermissionsGuard` emits when the authenticated actor lacks a
 * permission the route requires.
 */
export const forbiddenErrorExample: ApiErrorExample = {
  code: 'FORBIDDEN',
  message: 'Missing required permissions',
};

export const invalidCredentialsErrorExample: ApiErrorExample = {
  code: 'INVALID_CREDENTIALS',
  message: 'Invalid email or password',
};

export const invalidRefreshTokenErrorExample: ApiErrorExample = {
  code: 'INVALID_REFRESH_TOKEN',
  message: 'Invalid refresh token',
};

export const refreshSessionNotFoundErrorExample: ApiErrorExample = {
  code: 'REFRESH_SESSION_NOT_FOUND',
  message: 'Refresh session was not found',
};

export const emailAlreadyRegisteredErrorExample: ApiErrorExample = {
  code: 'EMAIL_ALREADY_REGISTERED',
  message: 'Email is already registered',
};

export const emailAuthAccountNotFoundErrorExample: ApiErrorExample = {
  code: 'EMAIL_AUTH_ACCOUNT_NOT_FOUND',
  message: 'No account found for this email',
};

export const sessionNotActiveErrorExample: ApiErrorExample = {
  code: 'SESSION_NOT_ACTIVE',
  message: 'Session is not active',
};

export const inactiveUserErrorExample: ApiErrorExample = {
  code: 'INACTIVE_USER',
  message: 'User account is not active',
};

export const invalidEmailLoginCodeErrorExample: ApiErrorExample = {
  code: 'INVALID_EMAIL_LOGIN_CODE',
  message: 'Invalid login code',
};

export const googleOAuthProviderDisabledErrorExample: ApiErrorExample = {
  code: 'OAUTH_PROVIDER_DISABLED',
  message: 'Google OAuth is not enabled.',
};

export const githubOAuthProviderDisabledErrorExample: ApiErrorExample = {
  code: 'OAUTH_PROVIDER_DISABLED',
  message: 'GitHub OAuth is not enabled.',
};

export const invalidWebAuthnChallengeErrorExample: ApiErrorExample = {
  code: 'INVALID_WEBAUTHN_CHALLENGE',
  message: 'WebAuthn challenge is invalid or has expired',
};

export const passkeyVerificationFailedErrorExample: ApiErrorExample = {
  code: 'PASSKEY_VERIFICATION_FAILED',
  message: 'Passkey verification failed',
};

export const passkeyAlreadyRegisteredErrorExample: ApiErrorExample = {
  code: 'PASSKEY_ALREADY_REGISTERED',
  message: 'Passkey credential is already registered',
};

export const passkeyNotFoundErrorExample: ApiErrorExample = {
  code: 'PASSKEY_NOT_FOUND',
  message: 'Passkey was not found',
};
