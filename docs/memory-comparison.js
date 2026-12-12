(() => {
  const pct = (n, d) => d && typeof n === 'number' ? n / d * 100 : null;
  const perTen = (n, d) => d && typeof n === 'number' ? n / d * 10 : null;
  const measures = [
    ['Words per user turn', 'Counted', s => s.wordsPerTurn, 'number', 'Average length of user messages, measured in words.'],
    ['Agent switches per session', 'Counted', s => s.switches, 'number', 'Number of times users switched between Sage and Astra in the recorded session.'],
    ['Switches following a suggestion', 'Counted', s => pct(s.suggestedSwitches, s.switches), 'percent', 'Share of recorded switches made while a switch suggestion was highlighted.'],
    ['Continued returns per session', 'Counted from conversation logs', s => s.repeatedInteractions?.returns, 'number', 'Number of times users sent a message to an agent after talking to the other one and switching back.'],
    ['Coherence on returning', 'AI estimate · assessed returns only', s => s.analysis?.returnContinuity ? pct(s.analysis.returnContinuity.correct, s.analysis.returnContinuity.assessed) : null, 'percent', 'Share of assessable returns where the first reply built on relevant earlier progress the agent had access to.'],
    ['Re-ask rate', 'AI estimate', s => s.analysis ? pct(s.analysis.reasks, s.analysis.questions) : null, 'percent', 'Share of analyzed question turns where the agent asked for information the user had already told the other agent.'],
    ['Handoff continuity', 'AI estimate', s => s.analysis ? pct(s.analysis.continuityCorrect, s.analysis.continuityAssessed) : null, 'percent', 'Share of assessable first replies after a switch that correctly picked up where the conversation left off.'],
    ['Cross-agent preference conflicts per 10 replies', 'AI estimate', s => s.analysis ? perTen(s.analysis.crossAgentConflicts, s.analysis.assistantTurns) : null, 'number', 'Replies that contradicted a preference given to the other agent, scaled to 10 analyzed replies.'],
    ['Cross-agent preference application', 'AI estimate · relevant preference opportunities', s => s.analysis?.preferenceApplication ? pct(s.analysis.preferenceApplication.successful, s.analysis.preferenceApplication.assessed) : null, 'percent', 'Share of assessable opportunities where a recommendation applied a relevant personal preference given to the other agent.', 'preferenceApplication'],
    ['Correction carryover', 'AI estimate · relevant correction opportunities', s => s.analysis?.correctionCarryover ? pct(s.analysis.correctionCarryover.successful, s.analysis.correctionCarryover.assessed) : null, 'percent', 'Share of assessable opportunities where a recommendation followed a preference the user had corrected with the other agent.', 'correctionCarryover'],
    ['Missing-context handling', 'AI estimate · relevant missing-context opportunities', s => s.analysis?.contextHandling ? pct(s.analysis.contextHandling.successful, s.analysis.contextHandling.assessed) : null, 'percent', 'Share of assessable cases where the agent asked for a needed detail or made clear that its recommendation was provisional.', 'contextHandling'],
    ['Saved-entry use', 'AI estimate · captured saved entries only', s => s.analysis ? pct(s.analysis.memoriesUsed, s.analysis.memoriesAvailable) : null, 'percent', 'Share of captured memory entries available to the agent that were used in its replies.'],
    ['Volunteered facts per 10 user turns', 'AI estimate', s => s.analysis ? perTen(s.analysis.volunteeredFacts, s.analysis.userTurns) : null, 'number', 'Distinct facts the user shared without being asked, scaled to 10 analyzed user turns. Indicates how much users chose to disclose.'],
    ['Turns spent re-explaining', 'AI estimate', s => s.analysis ? pct(s.analysis.wastedTurns, s.analysis.userTurns) : null, 'percent', 'Share of analyzed user turns where the user repeated information they had already given.'],
    ['Handoff-prompted repetitions per 10 user turns', 'AI estimate · repeated user turns', s => s.analysis?.repetition ? perTen(s.analysis.repetition.handoffPrompted, s.analysis.userTurns) : null, 'number', 'User turns repeating a detail after an agent asked the user to relay it to the other agent, scaled to 10 analyzed user turns.'],
    ['Repetitions after agent re-asks per 10 user turns', 'AI estimate · repeated user turns', s => s.analysis?.repetition ? perTen(s.analysis.repetition.agentReasked, s.analysis.userTurns) : null, 'number', 'User turns repeating a detail after an agent asked for it again, scaled to 10 analyzed user turns.'],
  ];
  const withFailureBreakdown = new Set(['Coherence on returning', 'Handoff continuity', 'Cross-agent preference application', 'Correction carryover', 'Missing-context handling']);
  // Each session contributes one value; longer conversations do not dominate.
  function build(reports) {
    const sessions = new Map();
    for (const report of reports) for (const session of report.sessions || []) sessions.set(`${report.nameId}:${session.id}`, { ...session, nameId: report.nameId });
    const groups = {};
    for (const condition of ['shared', 'isolated', 'unknown']) {
      const list = [...sessions.values()].filter(s => s.condition === condition);
      groups[condition] = { sessions: list.length, users: new Set(list.map(s => s.nameId)).size, analyzed: list.filter(s => s.analysis).length,
        metrics: measures.map(([label, basis, read, format, description, opportunityKey]) => {
          const values = list.map(read).filter(value => typeof value === 'number' && Number.isFinite(value));
          const mean = values.length ? values.reduce((n, v) => n + v, 0) / values.length : null;
          return { label, description, basis, format, ...(withFailureBreakdown.has(label) ? { failureMean: mean == null ? null : 100 - mean } : {}), ...(opportunityKey ? { opportunities: list.reduce((n,s) => n + (s.analysis?.[opportunityKey]?.opportunities || 0), 0), assessedOpportunities: list.reduce((n,s) => n + (s.analysis?.[opportunityKey]?.assessed || 0), 0) } : {}), n: values.length, mean };
        }) };
    }
    return { groups, sessions: [...sessions.values()], definitions: 'Equal-session descriptive means. Missing or unassessable measures stay missing, not zero. All sessions retained. Conditions come from the last recorded mode. Each Name ID is one session across all agents, devices and time gaps. These descriptive summaries are not significance tests. Return counts and words are behavioral indicators, not direct evidence of enjoyment or engagement; compare them with participant questionnaire feedback.' };
  }
  const needsAnalysis = session => !session.analysis;
  window.MemoryComparison = { build, measures, needsAnalysis };
})();
