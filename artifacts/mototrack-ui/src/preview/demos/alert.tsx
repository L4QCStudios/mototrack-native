import { useState } from "react";
import { Alert } from "../../components/ui/alert";
export default function AlertDemo() {
  const [retrying, setRetrying] = useState(false);
  const [tries, setTries] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const retry = () => { setRetrying(true); window.setTimeout(() => { setRetrying(false); setTries(t => t + 1); }, 800); };
  return <div className="mt-stack">
    <Alert variant="danger" title="Ride didn't sync" actionLabel="Try again" onAction={retry} actionLoading={retrying}>Check your connection. Your ride is saved on this phone.{tries ? ` Retried ${tries} times (preview only).` : ""}</Alert>
    <Alert variant="warning" title="GPS signal is weak">Move into open sky for a better fix.</Alert>
    <Alert variant="success" title="Ride saved">128.4 km added to your rides.</Alert>
    {dismissed ? <p className="mt-caption" role="status">Info alert dismissed.</p> : <Alert variant="info" title="Battery saver is on" onDismiss={() => setDismissed(true)}>Recording may pause in the background.</Alert>}
  </div>;
}
