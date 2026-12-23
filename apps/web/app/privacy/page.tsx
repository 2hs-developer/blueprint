import { LEGAL } from '@blueprint/client';
import Link from 'next/link';

const notice = LEGAL.privacy;

export const metadata = { title: `${notice.title} · Blueprint` };

export default function Page() {
  return (
    <main className="screen">
      <header className="header">
        <Link href="/" className="icon-btn" aria-label="뒤로">
          ‹
        </Link>
        <h1>{notice.title}</h1>
      </header>
      <div className="card stack">
        {notice.paragraphs.map((text, index) => (
          <p key={text} className={index === 0 ? undefined : 'muted'}>
            {text}
          </p>
        ))}
      </div>
    </main>
  );
}
