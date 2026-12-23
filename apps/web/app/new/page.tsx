'use client';

import {
  NEW_PLAN_EXAMPLES,
  NEW_PLAN_MAX_LENGTH,
  VIEW_LABELS,
  defaultPlanYear,
  newPlanBlocker,
  startPlan,
  toAppError,
} from '@blueprint/client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useRequireUser } from '../../components/account';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  Header,
  LoadingScreen,
  OfflineBanner,
  Sheet,
} from '../../components/ui';
import { useBoardsApi, viewRegistry } from '../../lib/boards';
import { getSupabase } from '../../lib/supabase';

const THIS_YEAR = new Date().getFullYear();

/** S-02 (Option A): one question, then one recommended format, then the board. */
export default function NewPlanPage() {
  const ready = useRequireUser();
  const api = useBoardsApi();
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [text, setText] = useState('');
  const [year, setYear] = useState(() => defaultPlanYear(new Date()));
  const [example, setExample] = useState(-1);
  const [formats, setFormats] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return <LoadingScreen />;

  const blocker = newPlanBlocker(text);

  function back() {
    if (step === 2) setStep(1);
    else if (text.trim()) setLeaving(true);
    else router.push('/');
  }

  async function create() {
    if (!api || blocker) return;
    setBusy(true);
    setError(null);
    try {
      const client = getSupabase();
      if (!client) return;
      // The AI drafts the sub goals; if it cannot, the board starts empty.
      const plan = await startPlan(client, api, text, year);
      router.replace(`/b/${plan.boardId}${plan.drafted ? '' : `?notice=${plan.reason}`}`);
    } catch (cause) {
      setError(`보드를 만들지 못했어요. ${toAppError(cause).message}`);
      setBusy(false);
    }
  }

  return (
    <main className="screen">
      <Header title="새 계획" onBack={back} />
      <OfflineBanner />

      {step === 1 ? (
        <form
          className="stack-lg"
          onSubmit={(event) => {
            event.preventDefault();
            if (!blocker) setStep(2);
          }}
        >
          <div className="stack">
            <h2 className="title">어떤 계획을 만들고 싶으세요?</h2>
            <p className="muted">형식 신경 쓰지 말고 한두 줄만 적어 주세요.</p>
          </div>
          <div className="field">
            <label htmlFor="plan" className="small muted">
              만들고 싶은 계획
            </label>
            <textarea
              id="plan"
              className="input textarea"
              value={text}
              maxLength={NEW_PLAN_MAX_LENGTH}
              placeholder={`예: ${NEW_PLAN_EXAMPLES[0]}`}
              autoFocus
              aria-describedby="plan-hint"
              onChange={(event) => setText(event.target.value)}
            />
            <div className="row spread">
              <span id="plan-hint" className="caption">
                {blocker ?? '좋아요. 다음으로 넘어가요.'}
              </span>
              <span className="caption">
                {text.trim().length}/{NEW_PLAN_MAX_LENGTH}자
              </span>
            </div>
          </div>
          <Button type="submit" disabled={blocker !== null}>
            다음
          </Button>
          <button
            type="button"
            className="link"
            onClick={() => {
              const next = (example + 1) % NEW_PLAN_EXAMPLES.length;
              setExample(next);
              setText(NEW_PLAN_EXAMPLES[next]!);
            }}
          >
            {example < 0 ? '예시 문장 보기' : '다른 예시 보기'}
          </button>
          <details className="fold">
            <summary>세부 설정 (선택)</summary>
            <div className="stack">
              <span className="small muted">어느 해의 계획인가요?</span>
              <div className="chips" role="group" aria-label="연도">
                {[THIS_YEAR, THIS_YEAR + 1].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="chip"
                    aria-pressed={year === value}
                    onClick={() => setYear(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          </details>
        </form>
      ) : (
        <div className="stack-lg">
          <div className="stack">
            <h2 className="title">이 포맷이 가장 잘 맞아요</h2>
            <p className="muted">나중에 언제든 다른 보기로 바꿀 수 있어요.</p>
          </div>
          <section className="card stack" aria-label="추천 포맷">
            <strong>{VIEW_LABELS.mandalart.name}</strong>
            <p className="small muted">{VIEW_LABELS.mandalart.description}</p>
            <div className="preview-mini" aria-hidden="true">
              {Array.from({ length: 9 }, (_, index) => (
                <i key={index} />
              ))}
            </div>
            <p className="caption center">
              가운데에 핵심 목표, 둘레에 여덟 영역을 채워 가요 · {year}
            </p>
          </section>
          {error ? <ErrorBanner message={error} onRetry={() => void create()} /> : null}
          <Button busy={busy} onClick={() => void create()}>
            이걸로 시작하기
          </Button>
          {busy ? (
            <p className="caption center" role="status">
              AI가 초안을 만드는 중이에요. 잠시만 기다려 주세요…
            </p>
          ) : null}
          <button type="button" className="link" onClick={() => setFormats(true)}>
            다른 포맷 보기
          </button>
        </div>
      )}

      <Sheet open={formats} onClose={() => setFormats(false)} title="포맷 고르기">
        <ul className="list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {viewRegistry.catalog().map((entry) => (
            <li key={entry.viewType} className="list-row" aria-disabled={!entry.available}>
              <div className="grow stack" style={{ gap: 2, opacity: entry.available ? 1 : 0.6 }}>
                <strong>{entry.name}</strong>
                <span className="small muted">{entry.description}</span>
              </div>
              <span className="badge">{entry.available ? '추천' : 'Phase 3 예정'}</span>
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={() => setFormats(false)}>
          만다라트로 계속하기
        </Button>
      </Sheet>
      <ConfirmDialog
        open={leaving}
        title="나갈까요?"
        message="작성 중인 내용이 사라져요."
        confirmLabel="나가기"
        onConfirm={() => router.push('/')}
        onClose={() => setLeaving(false)}
      />
    </main>
  );
}
