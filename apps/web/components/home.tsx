'use client';

import { COPY, PLAN_WORDS, type BoardSummary } from '@blueprint/client';
import Link from 'next/link';
import { useState } from 'react';
import { usePlanApis } from '../lib/boards';
import { START_FLOW } from '../lib/start-flow';
import { DownIcon, GearIcon } from './icons';
import { NewPlan } from './new-plan';
import { Main, Waiting } from './plan/main';
import { MemberFlow } from './start-flow/member-flow';
import { Brand, Sheet } from './ui';

/** Without a plan the home is the place to write one. Archived ones stay in reach. */
function EmptyHome({ boards }: { boards: readonly BoardSummary[] }) {
  const apis = usePlanApis();
  const [open, setOpen] = useState(false);
  if (!apis) return null;
  return (
    <>
      <NewPlan
        apis={apis}
        nav={
          <div className="nav">
            {boards.length > 0 ? (
              <button type="button" className="board-btn" onClick={() => setOpen(true)}>
                {PLAN_WORDS.archived}
                <DownIcon />
              </button>
            ) : (
              <Brand />
            )}
            <Link href="/settings" className="icon-btn end" aria-label={COPY.common.settings}>
              <GearIcon />
            </Link>
          </div>
        }
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={PLAN_WORDS.archived}>
        <ul>
          {boards.map(({ board, achievement_pct }) => (
            <li key={board.id}>
              <Link href={`/b/${board.id}`} className="board-row">
                <span>
                  {board.title}
                  <span className="caption">{achievement_pct}%</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

/** `/` for a signed-in person: today, and the plan next to it. */
export function Home() {
  return (
    <Main
      empty={(boards, reload) =>
        START_FLOW ? (
          <MemberFlow
            boards={boards}
            waiting={<Waiting />}
            onStarted={() => {
              window.history.replaceState(null, '', '/');
              void reload();
            }}
          />
        ) : (
          <EmptyHome boards={boards} />
        )
      }
    />
  );
}
