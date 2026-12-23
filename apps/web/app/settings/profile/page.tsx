'use client';

import { useRequireUser } from '../../../components/account';
import { ProfileForm } from '../../../components/profile-form';
import { LoadingScreen } from '../../../components/ui';

/** Settings > My info: the same questions as onboarding, with saved answers. */
export default function SettingsProfilePage() {
  const ready = useRequireUser();
  if (!ready) return <LoadingScreen />;
  return <ProfileForm mode="edit" />;
}
