import { useState } from "react";
import { Chip } from "../../components/ui/chip";
export default function ChipDemo() {
  const [selected, setSelected] = useState("Your crew");
  return <div className="mt-stack"><div className="mt-row"><Chip variant="live">Live recording</Chip><Chip variant="neutral">Private</Chip><Chip variant="warning">Service due</Chip></div>
    <section className="mt-section"><h2>Interactive filters</h2><div className="mt-row">{["Your rides", "Everyone", "Your crew"].map(label =>
      <Chip key={label} aria-pressed={selected === label} onClick={() => setSelected(label)}>{label}</Chip>)}</div><p className="mt-caption" role="status">Selected: {selected}. Preview state only; no feed preference is changed.</p></section>
    <Chip onClick={() => {}} disabled>Disabled filter</Chip></div>;
}
