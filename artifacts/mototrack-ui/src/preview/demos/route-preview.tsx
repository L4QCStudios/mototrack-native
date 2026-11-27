import { RoutePreview } from "../../components/ui/route-preview";
const recorded = [{ x: 0, y: 0 }, { x: 1, y: 2 }, { x: 3, y: 3 }, { x: 4, y: 5 }, { x: 6, y: 6 }];
const planned = [{ x: 6, y: 6 }, { x: 8, y: 7 }, { x: 9, y: 9 }];
export default function RoutePreviewDemo() {
  return <div className="mt-stack"><p className="mt-caption">Demonstration geometry. No map tiles or remote service.</p><div className="mt-grid">
    <section className="mt-section"><h3>Recorded</h3><RoutePreview label="Recorded route, start to finish" routes={[{ points: recorded }]} /></section>
    <section className="mt-section"><h3>Live with planned</h3><RoutePreview label="Live route with current position and planned route" current={{ x: 6, y: 6 }} routes={[{ points: recorded, kind: "live" }, { points: planned, kind: "planned" }]} /></section>
    <section className="mt-section"><h3>Empty</h3><RoutePreview label="No route" routes={[]} /></section>
  </div></div>;
}
