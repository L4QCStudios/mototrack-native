import * as React from "react";
import { cn } from "../../lib/utils";

export type TabBarItem = { id: string; label: string; icon: React.ReactNode; disabled?: boolean };
export type TabBarProps = {
  items: TabBarItem[];
  value: string;
  onValueChange: (id: string) => void;
  label?: string;
  className?: string;
};

/** Bottom app navigation. Arrow/Home/End keys move focus; Enter/Space activate. */
export function TabBar({ items, value, onValueChange, label = "Main", className }: TabBarProps) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter(i => i >= 0);
    const pos = enabled.indexOf(index);
    let next: number | undefined;
    if (e.key === "ArrowRight") next = enabled[(pos + 1) % enabled.length];
    else if (e.key === "ArrowLeft") next = enabled[(pos - 1 + enabled.length) % enabled.length];
    else if (e.key === "Home") next = enabled[0];
    else if (e.key === "End") next = enabled[enabled.length - 1];
    if (next !== undefined) { e.preventDefault(); refs.current[next]?.focus(); }
  };
  return (
    <nav aria-label={label} className={cn("mt-tabbar", className)}>
      {items.map((item, i) =>
        <button key={item.id} ref={el => { refs.current[i] = el; }} type="button" className="mt-tab"
          aria-current={item.id === value ? "page" : undefined} disabled={item.disabled}
          onClick={() => onValueChange(item.id)} onKeyDown={e => onKeyDown(e, i)}>
          <span aria-hidden="true">{item.icon}</span>
          <span>{item.label}</span>
        </button>)}
    </nav>
  );
}
