import { legalNotices, spacing } from '@blueprint/client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { QuietNav, Screen } from '../../src/screen';
import { PROVIDERS, extra } from '../../src/lib/supabase';
import { T } from '../../src/ui';

/** Terms and privacy notices (draft text shared with the web app). */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const router = useRouter();
  const notice = legalNotices(extra.startFlow ? 'new' : 'old', PROVIDERS)[
    doc === 'privacy' ? 'privacy' : 'terms'
  ];
  return (
    <Screen
      gap={spacing.md}
      nav={<QuietNav onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
    >
      <T
        size="title"
        accessibilityRole="header"
        style={{ paddingTop: spacing.sm, paddingBottom: spacing.sm }}
      >
        {notice.title}
      </T>
      {notice.paragraphs.map((text, index) => (
        <T key={text} tone={index === 0 ? 'text' : 'muted'}>
          {text}
        </T>
      ))}
    </Screen>
  );
}
