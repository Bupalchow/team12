"use client";

import React from "react";
import Link from "next/link";
import { GitBranchIcon, ShieldIcon, TableIcon } from "@/components/Icons";

interface DeliverableHeaderProps {
  active: "framework" | "matrix";
}

export function DeliverableHeader({ active }: DeliverableHeaderProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white shadow-xs">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="px-2.5 py-1.5 rounded border border-[#dddbda] bg-white hover:bg-[#f3f3f3] text-xs font-semibold text-[#0176d3] transition-colors"
          >
            ← Service Console
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded bg-[#0176d3] text-white flex items-center justify-center">
              <ShieldIcon className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-[#181818] leading-tight">
                GuardianGate Governance
              </h1>
              <p className="text-[11px] text-[#706e6b]">
                AI Response Decision Framework &amp; Trap Coverage
              </p>
            </div>
          </div>
        </div>

        <nav className="flex items-center gap-2">
          <Link
            href="/framework"
            className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
              active === "framework"
                ? "bg-[#eef4ff] border-[#0176d3] text-[#0176d3]"
                : "bg-white border-[#dddbda] text-[#444444] hover:bg-[#f8fafc]"
            }`}
          >
            <GitBranchIcon className="w-3.5 h-3.5" />
            <span>Decision Framework</span>
          </Link>
          <Link
            href="/matrix"
            className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
              active === "matrix"
                ? "bg-[#eef4ff] border-[#0176d3] text-[#0176d3]"
                : "bg-white border-[#dddbda] text-[#444444] hover:bg-[#f8fafc]"
            }`}
          >
            <TableIcon className="w-3.5 h-3.5" />
            <span>Trap Coverage Matrix</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
