import { ChallengeWorkspace } from "@/components/challenges/challenge-workspace";

export default async function ChallengePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return (
    <div className="h-full min-h-0 overflow-hidden">
      <ChallengeWorkspace id={id} />
    </div>
  );
}
