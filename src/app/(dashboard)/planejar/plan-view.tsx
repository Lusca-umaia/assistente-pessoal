"use client";

import { AreasPanel, BacklogPanel, NotesPanel, RecurringPanel, SuggestionPanel, WeekPanel } from "../_components/jarvis/panels";
import { ProposalProvider } from "../_components/jarvis/proposal-context";
import { ProposalPanel, TaskTools } from "../_components/jarvis/proposal-panel";
import { useProposal } from "../_components/jarvis/use-proposal";
import { useTaskActions } from "../_components/jarvis/use-task-actions";
import { useDashboard } from "../context";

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
