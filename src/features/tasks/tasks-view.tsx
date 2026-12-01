"use client";

import { AreasPanel, BacklogPanel, NotesPanel, RecurringPanel, SuggestionPanel, WeekPanel } from "@/features/today/panels";
import { ProposalProvider } from "./proposal-context";
import { ProposalPanel, TaskTools } from "./proposal-panel";
import { useProposal } from "./use-proposal";
import { useTaskActions } from "./use-task-actions";
import { useDashboard } from "@/features/dashboard/context";

export function PlanView() {
  const { data } = useDashboard();
  const actions = useTaskActions();
  const proposal = useProposal(actions);

  return (
    <ProposalProvider value={proposal}>
      <div className="space-y-5">
        {proposal.proposal ? <ProposalPanel state={proposal} onClose={proposal.close} /> : <TaskTools state={proposal} />}
        <WeekPanel />
        <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-2">
          <BacklogPanel />
          <AreasPanel />
        </div>
        <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-2">
          <RecurringPanel />
          {data.ai.enabled && <SuggestionPanel />}
          <NotesPanel />
        </div>
      </div>
    </ProposalProvider>
  );
}
