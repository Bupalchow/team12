import React from "react";
import { DeliverableHeader } from "@/components/DeliverableHeader";
import CoverageMatrixView from "@/components/CoverageMatrixView";

export default function MatrixPage() {
  return (
    <div className="min-h-screen bg-[#f3f3f3] text-[#181818]">
      <DeliverableHeader active="matrix" />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <CoverageMatrixView />
      </main>
    </div>
  );
}
