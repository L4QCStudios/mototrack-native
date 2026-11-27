import { useState } from "react";
import { EmptyState } from "../../components/ui/empty-state";
import { Card } from "../../components/ui/card";
export default function EmptyStateDemo() {
  const [count, setCount] = useState(0);
  return <div className="mt-stack"><div className="mt-grid">
    <Card><EmptyState title="No rides yet" description="Record your first ride to see it here." actionLabel="Start a ride" onAction={() => setCount(c => c + 1)} /></Card>
    <Card><EmptyState headingLevel="h3" title="Nothing shared with you" description="Rides your crew shares will show up here." /></Card>
  </div><p className="mt-caption" role="status">Action pressed {count} times. Preview only; no ride is started.</p></div>;
}
