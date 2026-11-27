import { Suspense, useEffect, useRef, useState } from "react";
import { Sun, Moon } from "lucide-react";
import { Input } from "../components/ui/input";
import { Logo } from "../components/ui/logo";
import tokens from "../generated/tokens";
import { ALL_ENTRIES, DESIGN_SYSTEM, NAV_GROUPS, OVERVIEW_ENTRY } from "./registry";

function initialPage() {
  const id = new URLSearchParams(window.location.hash.slice(1)).get("page");
  return ALL_ENTRIES.find(entry => entry.id === id)?.id ?? "overview";
}
export function DesignSystemBrowser() {
  const [selected, setSelected] = useState(initialPage);
  const [query, setQuery] = useState("");
  const [dark, setDark] = useState(true);
  const mobile = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  useEffect(() => { document.documentElement.classList.toggle("dark", dark); }, [dark]);
  useEffect(() => {
    const read = () => setSelected(initialPage());
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const entry = ALL_ENTRIES.find(item => item.id === selected) ?? OVERVIEW_ENTRY;
  const Page = entry.Page;
  const select = (id: string) => {
    setSelected(id); window.location.hash = new URLSearchParams({ page: id }).toString();
    if (mobile.current?.open) { mobile.current.open = false; summary.current?.focus(); }
    window.scrollTo({ top: 0 });
  };
  const needle = query.trim().toLowerCase();
  const nav = <nav className="mt-nav" aria-label="Design system sections">
    {`${OVERVIEW_ENTRY.name} ${OVERVIEW_ENTRY.description}`.toLowerCase().includes(needle)
      ? <button onClick={() => select("overview")} aria-current={selected === "overview"}>Overview</button> : null}
    {NAV_GROUPS.map(group => {
      const entries = group.entries.filter(item => `${group.name} ${item.name} ${item.description}`.toLowerCase().includes(needle));
      return entries.length ? <section key={group.name} className="mt-nav-group"><h2>{group.name}</h2>{entries.map(item =>
        <button key={item.id} aria-current={selected === item.id} onClick={() => select(item.id)}>{item.name}</button>)}</section> : null;
    })}
    {needle && !ALL_ENTRIES.some(item => `${item.name} ${item.description}`.toLowerCase().includes(needle)) ? <p className="mt-caption">No matching sections.</p> : null}
  </nav>;
  return <div className="mt-shell">
    <aside className="mt-sidebar">
      <header className="mt-sidebar-header">
        <Logo size={tokens.foundation.type.h1.size} />
        <p className="mt-caption">Design system · first preview</p>
      </header>
      <div className="mt-search"><Input aria-label="Search design system" placeholder="Find a component" value={query} onChange={event => setQuery(event.target.value)} /></div>
      <div className="mt-desktop-nav" style={{ overflow: "auto" }}>{nav}</div>
      <details ref={mobile} className="mt-mobile-nav"><summary ref={summary}>Browse: {entry.name}</summary>{nav}</details>
    </aside>
    <main className="mt-main"><div className="mt-main-inner">
      <header className="mt-main-header">
        <div><p className="mt-eyebrow">MotoTrack / Visual foundations</p><h1>{selected === "overview" ? DESIGN_SYSTEM.title : entry.name}</h1>
          <p className="mt-caption">{selected === "overview" ? DESIGN_SYSTEM.description : entry.description}</p></div>
        <button className="mt-button mt-button-neutral mt-theme-control" onClick={() => setDark(!dark)} aria-pressed={!dark} aria-label="Toggle derived light reference">
          {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}{dark ? "Light reference" : "Dark system"}
        </button>
      </header>
      {!dark ? <p className="mt-guide mt-caption" role="status">Derived light reference, not a new app theme. Asphalt body text preserves contrast; orange-dark is reserved for the wordmark and graphics. The mobile app remains dark-first.</p> : null}
      <Suspense fallback={<p role="status" className="mt-caption">Loading component preview…</p>}><Page /></Suspense>
    </div></main>
  </div>;
}
