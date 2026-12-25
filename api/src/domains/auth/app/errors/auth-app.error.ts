import { DomainError } from '~/platform/errors/domain.error';

export abstract class AuthAppError extends DomainError {
  protected constructor(message: string, code?: string) {
    super(message, code);
  }
}

export class InvalidCredentialsError extends AuthAppError {
  constructor() {
    super('Invalid email or password');
  }
}

export class InvalidEmailLoginCodeError extends AuthAppError {
  constructor() {
    super('Invalid login code');
  }
}

export class EmailLoginCodeExpiredError extends AuthAppError {
  constructor() {
    super('Login code has expired');
  }
}

export class OAuthEmailNotVerifiedError extends AuthAppError {
  constructor() {
    super('OAuth provider email is not verified');
  }
}

export class InactiveUserError extends AuthAppError {
  constructor() {
    super('User account is not active');
  }
}

export class EmailAlreadyRegisteredError extends AuthAppError {
  constructor() {
    super('Email is already registered');
  }
}

export class EmailAuthAccountNotFoundError extends AuthAppError {
  constructor() {
    super('No account found for this email');
  }
}

export class SessionNotActiveError extends AuthAppError {
  constructor() {
    super('Session is not active');
  }
}

export class UserNotFoundError extends AuthAppError {
  constructor() {
    super('User was not found');
  }
}

export class InvalidRefreshTokenError extends AuthAppError {
  constructor() {
    super('Invalid refresh token');
  }
}

export class RefreshSessionNotFoundError extends AuthAppError {
  constructor() {
    super('Refresh session was not found');
  }
}

export class RefreshSessionInactiveError extends AuthAppError {
  constructor() {
    super('Refresh session is no longer active');
  }
}

export class RefreshTokenMismatchError extends AuthAppError {
  constructor() {
    super('Refresh token does not match session');
  }
}

export class InvalidPasswordResetTokenError extends AuthAppError {
  constructor() {
    super('Invalid password reset token');
  }
}

export class PasswordResetTokenExpiredError extends AuthAppError {
  constructor() {
    super('Password reset token has expired');
  }
}

export class InvalidWebAuthnChallengeError extends AuthAppError {
  constructor() {
    super(
      'WebAuthn challenge is invalid or has expired',
      'INVALID_WEBAUTHN_CHALLENGE',
    );
  }
}

export class PasskeyVerificationFailedError extends AuthAppError {
  constructor() {
    super('Passkey verification failed');
  }
}

export class PasskeyAlreadyRegisteredError extends AuthAppError {
  constructor() {
    super('Passkey credential is already registered');
  }
}

export class PasskeyNotFoundError extends AuthAppError {
  constructor() {
    super('Passkey was not found');
  }
}
