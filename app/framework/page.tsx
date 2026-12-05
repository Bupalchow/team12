import React from "react";
import { DeliverableHeader } from "@/components/DeliverableHeader";
import DecisionFrameworkView from "@/components/DecisionFrameworkView";

export default function FrameworkPage() {
  return (
    <div className="min-h-screen bg-[#f3f3f3] text-[#181818]">
      <DeliverableHeader active="framework" />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <DecisionFrameworkView />
      </main>
    </div>
  );
}
