import { ClientRouter } from "@/components/client-router";

// Placeholder only, so the client router is part of the export. Real vehicle
// and record IDs are created in the browser. GitHub Pages serves 404.html for
// those URLs, which hydrates this same router.
export function generateStaticParams() {
  return [{ slug: ["_"] }];
}

export default function VehicleRoutesPage() {
  return <ClientRouter />;
}
