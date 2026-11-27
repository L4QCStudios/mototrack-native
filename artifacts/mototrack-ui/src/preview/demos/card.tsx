import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
export default function CardDemo() {
  return <div className="mt-grid"><Card><CardHeader><CardTitle>Make room for the ride.</CardTitle><CardDescription>Garage surface, quiet border, no shadow.</CardDescription></CardHeader><CardContent><p>Keep each surface focused on one useful decision.</p></CardContent><CardFooter><Button asChild><a href="#page=components-inputs">View input example</a></Button></CardFooter></Card>
    <Card><CardHeader><CardTitle>One shared surface.</CardTitle></CardHeader><CardContent><p className="mt-caption">20px corners. 24px padding in this composition. Headings use Space Grotesk; body and controls use Inter.</p></CardContent></Card></div>;
}
