export interface DevProfile {
  id: string;
  name: string;
  email: string;
  role: string;
}

export const DEV_PROFILES: DevProfile[] = [
  { id: 'dev-user-1', name: 'Developer 1', email: 'dev1@saree.local', role: 'Dev Profile 1' },
  { id: 'dev-user-2', name: 'Developer 2', email: 'dev2@saree.local', role: 'Dev Profile 2' },
  { id: 'dev-user-3', name: 'Developer 3', email: 'dev3@saree.local', role: 'Dev Profile 3' },
];

const DEV_PROFILE_KEY = 'active_dev_profile_id';

/**
 * The auth bypass is enabled for testing (both local and live preview/deployment)
 * as long as VITE_DEV_AUTH_BYPASS is not set to 'false'.
 */
export function isDevAuthBypassEnabled(): boolean {
  return import.meta.env.VITE_DEV_AUTH_BYPASS !== 'false';
}

export function getActiveDevProfile(): DevProfile {
  const savedId = localStorage.getItem(DEV_PROFILE_KEY);
  const found = DEV_PROFILES.find((p) => p.id === savedId);
  return found || DEV_PROFILES[0];
}

export function setActiveDevProfile(profileId: string): DevProfile {
  const found = DEV_PROFILES.find((p) => p.id === profileId) || DEV_PROFILES[0];
  localStorage.setItem(DEV_PROFILE_KEY, found.id);
  window.dispatchEvent(new CustomEvent('dev_profile_changed', { detail: found }));
  return found;
}
