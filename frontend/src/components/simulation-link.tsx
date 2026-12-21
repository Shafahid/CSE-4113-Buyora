"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { resetSimulationStep } from "@/lib/store";

export function SimulationLink({ children, className = "button primary" }: { children: ReactNode; className?: string }) {
  return (
    <Link
      href="/simulate"
      className={className}
      onNavigate={resetSimulationStep}
    >
      {children}
    </Link>
  );
}
