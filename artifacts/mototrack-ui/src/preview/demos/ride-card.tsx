import { useState } from "react";
import { RideCard } from "../../components/ui/ride-card";
const route = [{ x: 0, y: 0 }, { x: 2, y: 3 }, { x: 5, y: 4 }, { x: 7, y: 8 }, { x: 10, y: 7 }, { x: 12, y: 10 }];
export default function RideCardDemo() {
  const [opened, setOpened] = useState("none");
  return <div className="mt-stack"><p className="mt-caption">Demonstration data. Not a real ride.</p><div className="mt-grid">
    <RideCard title="Coast road loop" date="Sat 14 Jun, 08:12" route={route} onOpen={() => setOpened("Coast road loop")}
      stats={[{ label: "km", value: "128.4" }, { label: "h:mm", value: "2:41" }, { label: "km/h avg", value: "47.8" }]} />
    <RideCard title="Short commute" date="Mon 16 Jun, 17:40"
      stats={[{ label: "km", value: "12.0" }, { label: "min", value: "24" }, { label: "km/h avg", value: "30.0" }]} />
  </div><p className="mt-caption" role="status">Opened: {opened}. Preview state only.</p></div>;
}
