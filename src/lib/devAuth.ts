/**
 * Developer mode & auth bypass configuration.
 * Permanently disabled for production security.
 */

export interface DevProfile {
  id: string;
  name: string;
  email: string;
  role: string;
}

export const DEV_PROFILES: DevProfile[] = [];

/**
 * Developer auth bypass is permanently disabled.
 * Production users must authenticate through Supabase Auth.
 */
export function isDevAuthBypassEnabled(): boolean {
  return false;
}

export function getActiveDevProfile(): DevProfile {
  return { id: '', name: 'User', email: '', role: 'User' };
}

export function setActiveDevProfile(_profileId: string): DevProfile {
  return { id: '', name: 'User', email: '', role: 'User' };
}
