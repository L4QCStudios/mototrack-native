import { useState } from "react";
import { Skeleton, Spinner, LoadingRegion } from "../../components/ui/loading";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
export default function LoadingDemo() {
  const [loading, setLoading] = useState(true);
  return <div className="mt-stack">
    <div className="mt-row"><Spinner label="Loading rides" /><Spinner label="Finding GPS" showLabel /><Button loading>Saving ride</Button></div>
    <section className="mt-section"><h2>Skeleton region</h2>
      <Button variant="secondary" onClick={() => setLoading(l => !l)}>{loading ? "Show content" : "Show loading"}</Button>
      <LoadingRegion loading={loading} label="Loading ride" skeleton={<div className="mt-stack"><Skeleton shape="card" style={{ height: 160 }} /><Skeleton style={{ width: "60%" }} /><Skeleton style={{ width: "40%" }} /></div>}>
        <Card><CardHeader><CardTitle>Coast road loop</CardTitle></CardHeader><CardContent><p className="mt-caption">Demonstration content. Loaded.</p></CardContent></Card>
      </LoadingRegion></section>
    <p className="mt-caption">Animations stop when reduced motion is on.</p></div>;
}
