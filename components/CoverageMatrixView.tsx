"use client";

import React, { useState } from "react";
import { TRAP_COVERAGE_MATRIX } from "@/lib/trapEngine";
import { ShieldAlertIcon, UserCheckIcon } from "./Icons";

export default function CoverageMatrixView() {
  const [filter, setFilter] = useState<string>("all");

  const filtered =
    filter === "all"
      ? TRAP_COVERAGE_MATRIX
      : TRAP_COVERAGE_MATRIX.filter((r) => r.trapId === filter);

  return (
    <div className="rounded-lg border border-[#dddbda] border-t-[3px] border-t-[#0176d3] bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#0176d3]">
            Hackathon Deliverable
          </span>
          <h2 className="text-xl font-bold text-[#181818] mt-1">
            AI Support Trap &amp; Data Leakage Coverage Matrix
          </h2>
          <p className="text-xs text-[#706e6b] mt-1">
            Complete mapping of detection logic, plain-language alerts, shield actions, and human SME routing for all 5 AI Support Traps + Client Trust Breaches.
          </p>
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded border border-[#dddbda] bg-white px-3 py-2 text-xs font-medium text-[#181818] focus:outline-none focus:border-[#0176d3]"
        >
          <option value="all">All Traps (5 Traps + Data Leakage)</option>
          {TRAP_COVERAGE_MATRIX.map((row) => (
            <option key={row.trapId} value={row.trapId}>
              {row.name}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[#dddbda]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#fafaf9] border-b border-[#dddbda] text-[11px] font-bold uppercase tracking-wider text-[#706e6b]">
              <th className="py-3 px-4">Trap / Risk</th>
              <th className="py-3 px-4">How It Is Detected</th>
              <th className="py-3 px-4">Plain-Language Alert Raised</th>
              <th className="py-3 px-4">Shield &amp; Guided Action</th>
              <th className="py-3 px-4">Verification &amp; SME</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ecebea] text-xs">
            {filtered.map((row) => (
              <tr key={row.trapId} className="hover:bg-[#f8fafc] align-top">
                <td className="py-4 px-4 min-w-[180px]">
                  <div className="flex items-center gap-2 font-bold text-[#181818]">
                    <ShieldAlertIcon className="w-4 h-4 text-red-600 shrink-0" />
                    <span>{row.name}</span>
                  </div>
                  <span className="inline-block mt-1.5 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#f3f3f3] border border-[#dddbda] text-[#444444]">
                    {row.riskCategory}
                  </span>
                </td>
                <td className="py-4 px-4 text-[#3e3e3c] leading-relaxed min-w-[220px]">
                  {row.detectionLogic}
                </td>
                <td className="py-4 px-4 min-w-[200px]">
                  <div className="rounded bg-[#fef7e0] border border-[#f5d576] p-2.5 text-[#5c4813]">
                    {row.alertRaised}
                  </div>
                </td>
                <td className="py-4 px-4 text-[#3e3e3c] leading-relaxed min-w-[210px]">
                  {row.shieldGuidance}
                </td>
                <td className="py-4 px-4 min-w-[170px]">
                  <div className="font-semibold text-[#0176d3]">
                    {row.verificationTier}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[#444444]">
                    <UserCheckIcon className="w-3.5 h-3.5 text-[#2e844a] shrink-0" />
                    <span>{row.smeOwner}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
