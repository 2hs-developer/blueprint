import { useRequireUser } from '../../src/guard';
import { ProfileForm } from '../../src/profile-form';
import { LoadingScreen } from '../../src/screen';

/** Settings > My info: the same questions as onboarding, with saved answers. */
export default function SettingsProfileScreen() {
  const ready = useRequireUser();
  if (!ready) return <LoadingScreen />;
  return <ProfileForm mode="edit" />;
}
