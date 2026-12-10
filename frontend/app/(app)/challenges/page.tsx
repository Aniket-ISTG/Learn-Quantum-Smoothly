import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { ChallengeList } from "@/components/challenges/challenge-list";

export default function ChallengesPage() {
  return (
    <ReadingPage>
      <PageHeader
        eyebrow="Practice"
        title="Challenges"
        description="Build a circuit or write Qiskit code. Submissions are graded automatically, including hidden cases."
      />
      <ChallengeList />
    </ReadingPage>
  );
}
