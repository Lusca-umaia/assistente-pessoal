"use client";

import { AreasPanel, BacklogPanel, NotesPanel, SuggestionPanel, WeekPanel } from "../_components/jarvis/panels";
import { useDashboard } from "../context";

export function PlanView() {
  const { data } = useDashboard();

  return (
    <div className="space-y-5">
      <WeekPanel />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <BacklogPanel />
        <AreasPanel />
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {data.ai.enabled && <SuggestionPanel />}
        <NotesPanel />
      </div>
    </div>
  );
}
