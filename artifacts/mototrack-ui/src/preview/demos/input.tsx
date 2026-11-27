import { useState } from "react";
import { Input } from "../../components/ui/input";
export default function InputDemo() {
  const [value, setValue] = useState("");
  return <div className="mt-stack">
    <label className="mt-field"><span className="mt-label">Ride name</span><Input value={value} onChange={event => setValue(event.target.value)} placeholder="Saturday morning ride" /><span className="mt-caption">Click or Tab to check teal focus. Typed text stays in this preview only.</span></label>
    <label className="mt-field"><span className="mt-label">Ride name with error</span><Input aria-invalid="true" aria-describedby="ride-error" defaultValue="" placeholder="Add a ride name" /><span id="ride-error" className="mt-error">Enter a ride name.</span></label>
    <label className="mt-field"><span className="mt-label">Read-only example</span><Input readOnly value="Canyon loop" /></label>
    <label className="mt-field"><span className="mt-label">Disabled example</span><Input disabled placeholder="Unavailable" /></label>
  </div>;
}
