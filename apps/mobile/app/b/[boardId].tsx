import { Redirect, useLocalSearchParams } from 'expo-router';

/** Old links to one plan: the plan tab shows it, with the sheet of `goal`. */
export default function PlanLink() {
  const { boardId, goal } = useLocalSearchParams<{ boardId: string; goal?: string }>();
  return (
    <Redirect
      href={{ pathname: '/', params: { board: boardId, tab: 'plan', ...(goal ? { goal } : {}) } }}
    />
  );
}
