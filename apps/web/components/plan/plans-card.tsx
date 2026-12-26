'use client';

import { START_COPY, type BoardSummary } from '@blueprint/client';
import { useState } from 'react';
import { AddRow, Card, Heading, Row, Sheet } from '../start';
import { PLAN_WORDS } from './words';

/**
 * Under the plan: the person's other plans, a new one, the archived ones, and
 * what can be done with this one. The approved screen has no place for these
 * yet; flow 4 decides where they go.
 */
export function PlansCard({
  boards,
  currentId,
  canAddArea,
  onAddArea,
  onChoose,
  onNew,
  onManage,
}: {
  boards: readonly BoardSummary[];
  currentId: string;
  canAddArea: boolean;
  onAddArea(): void;
  onChoose(board: BoardSummary): void;
  onNew(): void;
  onManage(): void;
}) {
  const [archive, setArchive] = useState(false);
  const active = boards.filter(({ board }) => !board.is_archived);
  const archived = boards.filter(({ board }) => board.is_archived);
  const others = active.filter(({ board }) => board.id !== currentId);
  const years = new Set(boards.map(({ board }) => board.year)).size > 1;
  const row = (item: BoardSummary, choose: () => void) => (
    <Row
      key={item.board.id}
      small={`${years ? `${item.board.year}년, ` : ''}${START_COPY.common.percent(item.achievement_pct)}`}
      onClick={choose}
    >
      {item.board.title}
    </Row>
  );
  return (
    <>
      <Heading top={32}>{PLAN_WORDS.plans}</Heading>
      <Card top={12}>
        <Row small={PLAN_WORDS.thisPlanHelp} aria-haspopup="dialog" onClick={onManage}>
          {PLAN_WORDS.thisPlan}
        </Row>
        {canAddArea ? <Row onClick={onAddArea}>{PLAN_WORDS.addArea}</Row> : null}
        {others.map((item) => row(item, () => onChoose(item)))}
        {archived.length > 0 ? (
          <Row
            value={START_COPY.common.count(archived.length)}
            aria-haspopup="dialog"
            onClick={() => setArchive(true)}
          >
            {PLAN_WORDS.archived}
          </Row>
        ) : null}
        <AddRow onClick={onNew}>{PLAN_WORDS.newPlan}</AddRow>
      </Card>
      <Sheet open={archive} onClose={() => setArchive(false)} title={PLAN_WORDS.archived}>
        {archived.map((item) =>
          row(item, () => {
            setArchive(false);
            onChoose(item);
          }),
        )}
      </Sheet>
    </>
  );
}
