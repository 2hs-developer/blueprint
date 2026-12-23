'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAccount } from '../components/account';
import { GuestTour } from '../components/guest';
import { Brand, ErrorBanner, LoadingScreen, OfflineBanner, SetupNeeded } from '../components/ui';

/** `/` — guests see the example board (S-07G); signed-in users see home (S-01). */
export default function RootPage() {
  const account = useAccount();
  const router = useRouter();
  const needsOnboarding =
    account.status === 'signed_in' && account.profileLoaded && !account.profile?.onboarded_at;

  useEffect(() => {
    // A password reset link lands here when no return address was given.
    if (account.recovery) router.replace('/auth/confirm?mode=recovery');
    else if (needsOnboarding) router.replace('/onboarding/profile');
  }, [account.recovery, needsOnboarding, router]);

  if (account.status === 'unconfigured') return <SetupNeeded />;
  if (account.status === 'guest') return <GuestTour />;
  if (account.status === 'loading' || needsOnboarding) return <LoadingScreen />;
  if (!account.profileLoaded && !account.profileError) return <LoadingScreen />;

  return (
    <main className="screen">
      <div className="row spread">
        <Brand />
        <Link href="/settings" className="icon-btn" aria-label="설정">
          ⚙
        </Link>
      </div>
      <OfflineBanner />
      {account.profileError ? (
        <ErrorBanner
          message={account.profileError.message}
          onRetry={() => void account.reloadProfile()}
        />
      ) : null}
      <div className="stack">
        <h1 className="title">
          {account.user?.name ? `${account.user.name}님, 반가워요` : '반가워요'}
        </h1>
        <p className="muted">생각을 구조로, 목표를 실행으로</p>
      </div>
      {/* The board list and "new plan" arrive with issue #4. */}
      <section className="card stack">
        <strong>아직 계획이 없어요</strong>
        <p className="muted">
          계획 만들기 화면을 준비하고 있어요. 곧 여기서 새 계획을 시작할 수 있어요.
        </p>
      </section>
    </main>
  );
}
