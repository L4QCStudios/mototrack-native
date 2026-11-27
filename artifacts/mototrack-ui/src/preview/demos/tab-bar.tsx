import { useState } from "react";
import { Home, Circle, History, User } from "lucide-react";
import { TabBar } from "../../components/ui/tab-bar";
const items = [
  { id: "home", label: "Home", icon: <Home /> },
  { id: "record", label: "Record", icon: <Circle /> },
  { id: "rides", label: "Rides", icon: <History /> },
  { id: "profile", label: "Profile", icon: <User /> },
];
export default function TabBarDemo() {
  const [value, setValue] = useState("home");
  return <div className="mt-stack"><div className="mt-stage"><TabBar items={items} value={value} onValueChange={setValue} /></div>
    <p className="mt-caption" role="status">Active: {value}. Arrow, Home and End keys move focus. Demonstration tabs; app routes stay in the app.</p>
    <TabBar label="Disabled example" items={[...items.slice(0, 3), { ...items[3], disabled: true }]} value="rides" onValueChange={setValue} /></div>;
}
