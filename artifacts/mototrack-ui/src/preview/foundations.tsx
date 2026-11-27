import { useState } from "react";
import { ArrowUpRight, Radio } from "lucide-react";
import tokens from "../generated/tokens";
import { Logo } from "../components/ui/logo";
import { Button } from "../components/ui/button";
import { Chip } from "../components/ui/chip";
import { Input } from "../components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "../components/ui/card";
import { RideCard } from "../components/ui/ride-card";
import { Alert } from "../components/ui/alert";
import { EmptyState } from "../components/ui/empty-state";
import { Guidelines } from "./parts";
const f = tokens.foundation;
export function OverviewPage() {
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  return <div className="mt-stack">
    <section className="mt-stage mt-stack"><Logo /><div><h2 className="mt-display">Built for the ride.</h2><p className="mt-caption">Asphalt surfaces. Signal Orange actions. Route Teal live states.</p></div>
      <div className="mt-row"><Chip variant="live"><Radio size={f.type.h3.size} strokeWidth={f.component["icon-stroke"]} aria-hidden />GPS connected</Chip><Chip variant="neutral">Private ride</Chip><Chip variant="warning">Service due</Chip></div>
    </section>
    <section className="mt-grid">
      <Card><CardHeader><p className="mt-eyebrow">01 / Actions</p><CardTitle>Start with a clear action.</CardTitle><CardDescription>Orange for action. Asphalt text, always.</CardDescription></CardHeader>
        <CardContent><div className="mt-row"><Button onClick={() => setSaved(!saved)}>{saved ? "Preview confirmed" : "Try primary action"}<ArrowUpRight aria-hidden /></Button><Button variant="outline">View details</Button></div></CardContent>
        <CardFooter><span className="mt-caption" role="status">{saved ? "Button interaction verified. No ride was started or saved." : "48px minimum targets. 28px component padding."}</span></CardFooter></Card>
      <Card><CardHeader><p className="mt-eyebrow">02 / Inputs</p><CardTitle>Keep the details simple.</CardTitle><CardDescription>Teal focus. Clear labels. No guesswork.</CardDescription></CardHeader>
        <CardContent><label className="mt-field"><span className="mt-label">Ride name</span><Input placeholder="Saturday morning ride" value={name} onChange={event => setName(event.target.value)} /></label></CardContent>
        <CardFooter><span className="mt-caption">Interactive preview only. Your ride data is unchanged.</span></CardFooter></Card>
    </section>
    <section className="mt-section"><h2>Ride data and feedback, together.</h2><div className="mt-grid"><RideCard title="Coast road loop" date="Demonstration ride" route={[{ x: 0, y: 0 }, { x: 2, y: 3 }, { x: 5, y: 4 }, { x: 8, y: 8 }]} stats={[{ label: "km", value: "128.4" }, { label: "h:mm", value: "2:41" }, { label: "km/h avg", value: "47.8" }]} /><div className="mt-stack"><Alert variant="danger" title="Ride didn't sync" actionLabel="Try again" onAction={() => setSaved(false)}>Demonstration alert. Your ride is saved on this phone.</Alert><Card><EmptyState headingLevel="h3" title="No rides yet" description="Record your first ride to see it here." /></Card></div></div></section>
    <section className="mt-section"><h2>Rules for every screen</h2><Guidelines items={[
      { kind: "do", text: "Use orange for actions and teal for live or recorded states." },
      { kind: "do", text: "Use Space Grotesk for headings, Inter for controls, and JetBrains Mono for every ride value." },
      { kind: "dont", text: "Use white text on orange or teal fills, add shadows, or introduce unapproved colors." },
    ]} /></section>
    <section className="mt-rule mt-section"><h2>What comes next</h2><p className="mt-caption">The web catalog is complete: actions, inputs, cards, ride cards, navigation, route previews, telemetry charts, alerts, loading and empty states. Native adapters and the mobile app migration are still in progress. Nothing in this preview records GPS, changes account settings or enables Roads.</p></section>
  </div>;
}
export function ColorsPage() {
  const names = ["orange", "border", "teal", "asphalt", "garage", "chalk", "muted", "orange-dark", "warning", "danger", "success"] as const;
  return <div className="mt-stack"><div className="mt-color-grid">{names.map(name =>
    <div key={name}><div className="mt-swatch" style={{ background: f.brand[name] }} /><div className="mt-label">{name}</div><div className="mt-caption mt-mono">{f.brand[name]}</div></div>)}</div>
    <Guidelines items={[{ kind: "do", text: "Orange means act. Teal means live or recorded. Use danger for errors and warning for warnings." },
      { kind: "do", text: "Put asphalt text on orange and teal fills: 5.81:1 and 10.20:1 contrast." },
      { kind: "dont", text: "Use orange-dark or teal as small text on chalk. Those pairs do not meet body-text AA." }]} /></div>;
}
export function FontsPage() {
  return <div className="mt-stack"><section className="mt-section"><h2>Space Grotesk</h2><div className="mt-display">Start the ride.</div><h1>Make time for two wheels.</h1><h2>Your next ride</h2><h3>Take the long way home.</h3><p className="mt-caption">Display 56/60 · H1 32/38 · H2 22/28 · H3 20/26. Weights 500 and 700.</p></section>
    <section className="mt-rule mt-section"><h2>Inter</h2><p>Every ride counts, whatever the pace.</p><p className="mt-label">Save ride</p><p className="mt-caption">Body 16/24 · Label 14/20 · Caption 13/18. Weights 400 and 600.</p></section>
    <section className="mt-rule mt-section"><h2>JetBrains Mono</h2><p className="mt-mono" style={{ fontSize: f.type["stat-large"] }}>64.8 <span style={{ fontSize: f.type["stat-unit-large"] }}>MI</span></p><p className="mt-mono" style={{ fontSize: f.type["stat-medium"] }}>01:24:36 <span style={{ fontSize: f.type["stat-unit-small"] }}>TIME</span></p><p className="mt-caption">Always mono for ride data. Stat-large 52 · Stat-medium 28 · Ride-card 26 · Units 12–20. Weight 500.</p></section></div>;
}
export function LayoutPage() {
  return <div className="mt-stack"><section className="mt-section"><h2>Spacing</h2><div className="mt-row">{Object.values(f.space).map(value => <div key={value} className="mt-guide mt-mono">{value}</div>)}</div><p className="mt-caption">The source's 28px button padding is an approved component-specific exception, not a new general spacing step.</p></section>
    <section className="mt-section"><h2>Radii and targets</h2><div className="mt-row"><div className="mt-guide">Controls · 12px</div><Card><CardHeader><CardTitle>Cards · 20px</CardTitle></CardHeader></Card><Chip>Chips · 999px</Chip></div><p className="mt-caption">1px borders. No shadows. Interactive targets never below 48 × 48px. Teal focus outline, 2px with 2px offset in the dark system.</p></section>
    <Guidelines items={[{ kind: "do", text: "Use surface contrast and borders instead of shadows." }, { kind: "dont", text: "Shrink controls to make a layout fit. Riders wear gloves." }]} /></div>;
}
export function ContentPage() {
  return <div className="mt-stack"><h2>Short. Direct. Rider-to-rider.</h2><Guidelines items={[
    { kind: "do", text: "Lead with verbs: Start ride, Save route, View details." },
    { kind: "do", text: "Use ride, not trip or activity. Use route, not path. Keep units attached to values." },
    { kind: "dont", text: "Use emojis, competitive pressure, or title case in ordinary controls." },
  ]} /><p className="mt-caption">Only the MOTOTRACK wordmark is uppercase by default. Small ride-data units may also be uppercase.</p></div>;
}
