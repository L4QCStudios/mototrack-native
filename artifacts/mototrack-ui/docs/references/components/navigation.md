# Navigation · chunk 2 · implemented
Source: retained brief §4 tabs. Export `src/components/ui/tab-bar.tsx: TabBar`;
story `src/preview/demos/tab-bar.tsx`. Props: items {id,label,icon,disabled},
value, onValueChange, label. Renders nav landmark with buttons; active has
aria-current="page". Arrow/Home/End move focus. Asphalt, top border 1, 48px
targets, active orange icon/label plus top indicator, inactive muted. Lucide icons
(2px round). App owns routes. Native: `src/components/native/tab-bar.tsx`.
