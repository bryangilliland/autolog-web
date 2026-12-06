"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { withBasePath } from "@/lib/base-path";

function isStaticPath(href: string): boolean {
  return href === "/" || href === "/vehicles/new" || href.startsWith("/vehicles/new/");
}

/** Client-side Link for pre-rendered pages; a normal anchor for dynamic IDs. */
export function AppLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  if (isStaticPath(href)) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={withBasePath(href)} className={className}>
      {children}
    </a>
  );
}
