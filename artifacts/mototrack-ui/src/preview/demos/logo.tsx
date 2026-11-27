import { Logo } from "../../components/ui/logo";
import tokens from "../../generated/tokens";
export default function LogoDemo() {
  return <div className="mt-stack"><section className="mt-stage mt-section"><Logo /><p className="mt-caption">The exact supplied route geometry. Rounded strokes. One end dot.</p></section>
    <section className="mt-row"><Logo size={tokens.foundation.type.h1.size} /><Logo size={parseInt(tokens.foundation.logo["min-size"])} wordmark={false} /></section>
    <p className="mt-caption">Use the theme control to inspect the source-defined dark and light variants. Minimum mark 24px; full lockup 96px. Keep one stem-width clear space. Do not stretch, outline, shadow, or recolor outside the palette.</p>
    <a className="mt-button mt-button-secondary" href={`${import.meta.env.BASE_URL}favicon.svg`} target="_blank" rel="noreferrer">View generated icon</a></div>;
}
