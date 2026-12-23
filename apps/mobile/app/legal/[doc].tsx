import { LEGAL } from '@blueprint/client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Card, Header, Screen, T } from '../../src/ui';

/** Terms and privacy notices (draft text shared with the web app). */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const router = useRouter();
  const notice = doc === 'privacy' ? LEGAL.privacy : LEGAL.terms;
  return (
    <Screen>
      <Header title={notice.title} onBack={() => router.back()} />
      <Card>
        {notice.paragraphs.map((text, index) => (
          <T key={text} tone={index === 0 ? 'text' : 'muted'}>
            {text}
          </T>
        ))}
      </Card>
    </Screen>
  );
}
