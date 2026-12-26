import { legalNotices } from '@blueprint/client';
import { Header } from '../../components/ui';
import { PROVIDERS, START_FLOW } from '../../lib/start-flow';

/** The text that people agree to with the sign-up that is on. */
const notice = legalNotices(START_FLOW ? 'new' : 'old', PROVIDERS).privacy;

export const metadata = { title: `${notice.title} · Blueprint` };

export default function Page() {
  return (
    <main className="screen">
      <Header title={notice.title} backHref="/" />
      <div className="stack">
        {notice.paragraphs.map((text, index) => (
          <p key={text} className={index === 0 ? undefined : 'muted'}>
            {text}
          </p>
        ))}
      </div>
    </main>
  );
}
