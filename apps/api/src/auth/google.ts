import { OAuth2Client } from 'google-auth-library';

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
}

/** Turns the ID token (the `credential` from Google's sign-in button) into a verified identity. */
export type GoogleVerifier = (credential: string) => Promise<GoogleIdentity>;

export class GoogleAuthError extends Error {}

export function createGoogleVerifier(clientId: string): GoogleVerifier {
  const client = new OAuth2Client(clientId);
  return async (credential) => {
    if (!clientId) throw new GoogleAuthError('GOOGLE_CLIENT_ID is not configured');
    let payload;
    try {
      // Checks the signature against Google's public keys, the audience (our client ID),
      // the issuer and the expiry.
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      throw new GoogleAuthError('Google sign-in could not be verified');
    }
    if (!payload?.sub || !payload.email) throw new GoogleAuthError('Google account has no email');
    return {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: payload.email_verified === true,
      name: payload.name?.trim() || payload.email.split('@')[0]!,
      picture: payload.picture ?? null,
    };
  };
}
