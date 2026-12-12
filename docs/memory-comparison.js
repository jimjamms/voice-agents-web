(() => {
  const pct = (n, d) => d && typeof n === 'number' ? n / d * 100 : null;
  const perTen = (n, d) => d && typeof n === 'number' ? n / d * 10 : null;
  const measures = [
    ['Agent switches per session', 'Counted from chat logs', s => s.switches, 'number', 'How many times the user switched between Sage and Astra.'],
    ['Continued returns per session', 'Counted from chat logs', s => s.repeatedInteractions?.returns, 'number', 'How many times the user came back to an agent and sent a message after talking to the other one.'],
    ['Coherence on returning', 'AI estimate', s => s.analysis?.returnContinuity ? pct(s.analysis.returnContinuity.correct, s.analysis.returnContinuity.assessed) : null, 'percent', 'When the user came back to an agent, did its first reply build on what it already knew?'],
    ['Re-ask rate', 'AI estimate', s => s.analysis ? pct(s.analysis.reasks, s.analysis.questions) : null, 'percent', 'Of the questions the agents asked, how many asked for something the user already told the other agent?'],
    ['Handoff continuity', 'AI estimate', s => s.analysis ? pct(s.analysis.continuityCorrect, s.analysis.continuityAssessed) : null, 'percent', 'When the user switched agents, did the new agent’s first reply pick up where the conversation left off?'],
    ['Cross-agent preference conflicts per 10 replies', 'AI estimate', s => s.analysis ? perTen(s.analysis.crossAgentConflicts, s.analysis.assistantTurns) : null, 'number', 'For every 10 agent replies, how many went against a preference the user told the other agent?'],
    ['Cross-agent preference application', 'AI estimate', s => s.analysis?.preferenceApplication ? pct(s.analysis.preferenceApplication.successful, s.analysis.preferenceApplication.assessed) : null, 'percent', 'When a preference shared with the other agent mattered, did the new agent use it in its suggestion?', 'preferenceApplication'],
    ['Correction carryover', 'AI estimate', s => s.analysis?.correctionCarryover ? pct(s.analysis.correctionCarryover.successful, s.analysis.correctionCarryover.assessed) : null, 'percent', 'When a user changed a preference with one agent, did the other agent use the updated preference when it mattered?', 'correctionCarryover'],
    ['Missing-context handling', 'AI estimate', s => s.analysis?.contextHandling ? pct(s.analysis.contextHandling.successful, s.analysis.contextHandling.assessed) : null, 'percent', 'When an agent needed more information, did it ask for it or say its suggestion was tentative?', 'contextHandling'],
    ['Saved-entry use', 'AI estimate', s => s.analysis ? pct(s.analysis.memoriesUsed, s.analysis.memoriesAvailable) : null, 'percent', 'How much of the saved information available to an agent did it use in its replies?'],
    ['Volunteered facts per 10 user turns', 'AI estimate', s => s.analysis ? perTen(s.analysis.volunteeredFacts, s.analysis.userTurns) : null, 'number', 'For every 10 user messages, how many different facts did the user share without being asked?'],
    ['Turns spent re-explaining', 'AI estimate', s => s.analysis ? pct(s.analysis.wastedTurns, s.analysis.userTurns) : null, 'percent', 'What share of user messages repeated something the user already said?'],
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
    return { groups, sessions: [...sessions.values()], definitions: 'Equal-session descriptive means. Missing or unassessable measures stay missing, not zero. All sessions retained. Conditions come from the last recorded mode. Each Name ID is one session across all agents, devices and time gaps. These descriptive summaries are not significance tests. Return counts show how often users came back to an agent. The questionnaire captures how engaged users felt.' };
  }
  const needsAnalysis = session => !session.analysis;
  window.MemoryComparison = { build, measures, needsAnalysis };
})();
