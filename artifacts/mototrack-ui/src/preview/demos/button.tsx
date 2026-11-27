import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Guidelines } from "../parts";
export default function ButtonDemo() {
  const [count, setCount] = useState(0);
  return <div className="mt-stack"><div className="mt-row"><Button onClick={() => setCount(count + 1)}>Start ride<ArrowRight aria-hidden /></Button><Button variant="outline">View details</Button><Button variant="secondary">Cancel</Button><Button variant="destructive">Delete ride</Button></div>
    <div className="mt-row"><Button disabled>Unavailable</Button><Button loading>Saving ride</Button><Button variant="ghost">Skip for now</Button><Button variant="link">Read more</Button></div>
    <div className="mt-row"><Button size="sm">Small label, full target</Button><Button size="lg">Large control</Button><Button size="icon" aria-label="Add ride"><Plus aria-hidden /></Button><Button asChild variant="outline"><a href="#page=components-inputs">Open inputs</a></Button></div>
    <p role="status" className="mt-caption">Primary activations: {count}. No ride is started by this preview.</p>
    <Guidelines items={[{ kind: "do", text: "Tab to each action to check the focus ring; press Enter or Space to activate." }, { kind: "dont", text: "Use orange for errors or white text on the primary fill." }]} /></div>;
}
