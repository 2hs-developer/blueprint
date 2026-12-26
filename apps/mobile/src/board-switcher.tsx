import { PLAN_WORDS, spacing, type BoardSummary } from '@blueprint/client';
import { View } from 'react-native';
import { useColors } from './account';
import { CheckIcon, PlusIcon } from './icons';
import { Sheet } from './screen';
import { Row, SectionTitle, T, layout } from './ui';

/** Every board, the archived ones last, and the way to a new plan. */
export function BoardSwitcher({
  open,
  boards,
  currentId,
  currentPct,
  onChoose,
  onArchived,
  onNew,
  onClose,
}: {
  open: boolean;
  boards: readonly BoardSummary[];
  currentId: string | null;
  currentPct: number;
  onChoose(boardId: string): void;
  onArchived(boardId: string): void;
  onNew(): void;
  onClose(): void;
}) {
  const c = useColors();
  const active = boards.filter((item) => !item.board.is_archived);
  const archived = boards.filter((item) => item.board.is_archived);
  const years = new Set(boards.map((item) => item.board.year)).size > 1;
  const row = (item: BoardSummary, onPress: () => void) => {
    const { board, achievement_pct } = item;
    const current = board.id === currentId;
    const pct = `${current ? currentPct : achievement_pct}%`;
    const detail = years ? `${board.year}년 · ${pct}` : pct;
    return (
      <Row
        key={board.id}
        minHeight={72}
        label={`${board.title}, ${detail}${current ? ', 지금 보는 계획' : ''}`}
        onPress={onPress}
      >
        <View style={layout.grow}>
          <T>{board.title}</T>
          <T size="caption" tone="muted">
            {detail}
          </T>
        </View>
        {current ? <CheckIcon color={c.accent} /> : null}
      </Row>
    );
  };
  return (
    <Sheet open={open} onClose={onClose} title={PLAN_WORDS.plans}>
      {active.map((item) => row(item, () => onChoose(item.board.id)))}
      <Row label={PLAN_WORDS.newPlan} onPress={onNew}>
        <PlusIcon />
        <T style={layout.grow}>{PLAN_WORDS.newPlan}</T>
      </Row>
      {archived.length > 0 ? (
        <View style={{ marginTop: spacing.md }}>
          <SectionTitle>{PLAN_WORDS.archived}</SectionTitle>
          {archived.map((item) => row(item, () => onArchived(item.board.id)))}
        </View>
      ) : null}
    </Sheet>
  );
}
