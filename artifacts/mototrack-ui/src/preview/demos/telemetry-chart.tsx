import { TelemetryChart } from "../../components/ui/telemetry-chart";
const speed = [0, 22, 48, 61, 55, 70, 82, 64, 40, 52, 66, 30, 0].map((y, i) => ({ x: i * 10, y }));
const elev = [120, 135, 160, 210, 260, 240, 205, 190, 230, 280, 300, 250, 180].map((y, i) => ({ x: i * 10, y }));
export default function TelemetryChartDemo() {
  return <div className="mt-stack"><p className="mt-caption">Demonstration data. Charts render supplied values; the app owns calculations.</p><div className="mt-grid">
    <div className="mt-stage"><TelemetryChart title="Speed" yUnit="km/h" xUnit="min" data={speed} zeroBased /></div>
    <div className="mt-stage"><TelemetryChart title="Elevation" yUnit="m" xUnit="min" data={elev} variant="area" /></div>
    <div className="mt-stage"><TelemetryChart title="Speed" yUnit="km/h" xUnit="min" data={[]} /></div>
  </div></div>;
}
