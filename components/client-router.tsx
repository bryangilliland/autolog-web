"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { GarageHome } from "@/components/garage-home";
import { RecordDetail } from "@/components/record-detail";
import { RecordForm } from "@/components/record-form";
import { Timeline } from "@/components/timeline";
import { VehicleForm } from "@/components/vehicle-form";
import { BASE_PATH } from "@/lib/base-path";

function routeParts(pathname: string): string[] {
  let path = pathname;
  if (BASE_PATH && path.startsWith(BASE_PATH)) {
    path = path.slice(BASE_PATH.length) || "/";
  }
  return path.replace(/\/+$/, "").split("/").filter(Boolean);
}

export function ClientRouter({ fallbackHome = false }: { fallbackHome?: boolean }) {
  const fromNext = usePathname();
  const [path, setPath] = useState(fromNext ?? "");

  // On GitHub Pages a deep link is served as 404.html, so usePathname() may
  // be /404. Read the real address after mount.
  useEffect(() => {
    setPath(window.location.pathname);
  }, [fromNext]);

  const parts = routeParts(path);
  if (parts.length === 0) {
    return <GarageHome />;
  }
  if (parts[0] === "vehicles" && parts[1] === "new" && parts.length === 2) {
    return <VehicleForm />;
  }
  if (parts[0] === "vehicles" && parts.length === 2) {
    return <Timeline vehicleId={parts[1]} />;
  }
  if (parts[0] === "vehicles" && parts.length === 3 && parts[2] === "edit") {
    return <VehicleForm vehicleId={parts[1]} />;
  }
  if (parts[0] === "vehicles" && parts.length === 4 && parts[2] === "records" && parts[3] === "new") {
    return <RecordForm vehicleId={parts[1]} />;
  }
  if (parts[0] === "vehicles" && parts.length === 4 && parts[2] === "records") {
    return <RecordDetail vehicleId={parts[1]} recordId={parts[3]} />;
  }
  if (parts[0] === "vehicles" && parts.length === 5 && parts[2] === "records" && parts[4] === "edit") {
    return <RecordForm vehicleId={parts[1]} recordId={parts[3]} />;
  }
  if (fallbackHome) {
    return <GarageHome />;
  }
  return (
    <section className="rounded-lg border border-line bg-card p-6">
      <h1 className="font-display text-4xl uppercase">That page is not in AutoLog</h1>
      <p className="mt-2">The garage is still stored in this browser.</p>
    </section>
  );
}
