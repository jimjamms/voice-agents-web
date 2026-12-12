(() => {
  const dialog = document.querySelector('#metrics-dialog');
  const status = document.querySelector('#metrics-status');
  const analyze = document.querySelector('#analyze-metrics');
  const download = document.querySelector('#download-metrics');
  const cache = new Map();
  let sessionId = '';
  let selected = '', report = null, generation = 0, busy = false;
  const node = (tag, text, className) => { const el = document.createElement(tag); el.textContent = text; if (className) el.className = className; return el; };
  const ratio = (used, total) => total ? `${used}/${total} · ${Math.round(used / total * 100)}%` : 'Not assessable';
  function card(parent, title, value, description, basis) {
    const tile = node('article', '', 'metric-card');
    tile.append(node('h4', title), node('strong', String(value)), node('p', description), node('small', basis));
    parent.append(tile);
  }
  function render(data) {
    report = data;
    const historyPicker = document.querySelector('#analysis-history');
    if (data.analysisStorage?.status !== 'historical') {
      historyPicker.replaceChildren(); const currentOption = node('option', 'Current saved result'); currentOption.value = ''; historyPicker.append(currentOption);
      for (const version of data.analysisStorage?.history || []) { const option = node('option', `#${version.id} · ${new Date(version.created_at).toLocaleString()} · ${version.model} · ${version.analysis_version}`); option.value = String(version.id); historyPicker.append(option); }
      historyPicker.value = ''; document.querySelector('#analysis-history-picker').hidden = !(data.analysisStorage?.history?.length);
    }
    if (!data.sessions?.some(s => s.id === sessionId)) sessionId = data.sessions?.at(-1)?.id || '';
    const current = data.sessions?.find(s => s.id === sessionId), ids = new Set(current?.turnIds || []);
    const picker = document.querySelector('#metrics-session'); picker.replaceChildren();
    for (const session of data.sessions || []) { const option = node('option', `${new Date(session.startedAt).toLocaleString()} · ${session.condition === 'isolated' ? 'Separate' : session.condition === 'shared' ? 'Shared' : 'Unknown'}`); option.value = session.id; picker.append(option); }
    picker.value = sessionId; picker.hidden = (data.sessions?.length || 0) <= 1;
    document.querySelector('#metrics-condition').textContent = current ? `${current.condition === 'isolated' ? 'Separate' : current.condition === 'shared' ? 'Shared' : 'Unknown'} · last mode used` : 'No chat session recorded';
    const s = current ? { ...data.summary, userTurns: current.userTurns,
      switches: { tracked: current.switches, inferred: data.summary.handoffs.filter(h => h.inferred && ids.has(h.turn_id)).length, events: data.summary.switches.events.filter(e => ids.has(e.id)) }, task: null } : data.summary;
    const a = current ? data.sessionAnalyses?.[current.id] || null : data.analysis, scores = current ? current.analysis : a?.scores;
    const objective = document.querySelector('#objective-metrics'), subjective = document.querySelector('#subjective-metrics');
    objective.replaceChildren(); subjective.replaceChildren();
    const interaction = document.querySelector('#interaction-metrics'); interaction.replaceChildren();
    const waiting = '—';
    const returns = current?.repeatedInteractions || (!current ? data.summary.repeatedInteractions : null);
    const repeatGrid = document.querySelector('#repeat-interaction-metrics'); repeatGrid.replaceChildren();
    card(repeatGrid, 'Continued returns to agents', returns ? returns.returns : 'Not counted', 'Counts when the user comes back to an agent and sends a message after talking to the other one. ' + (returns ? `Sage: ${returns.byAgent.sage} · Astra: ${returns.byAgent.astra}.` : 'Unavailable in this saved report.'), 'Counted from chat logs');
    const returnScore = scores?.returnContinuity;
    card(repeatGrid, 'Coherence on returning', returnScore ? ratio(returnScore.correct, returnScore.assessed) : 'Not assessed', 'When the user came back to an agent, did its first reply build on what it already knew?' + (returnScore ? ` ${returnScore.failed} failed · ${returnScore.unclear} unclear across ${returnScore.opportunities} returns in the analyzed sample.` : ''), 'AI estimate');

    const opportunityCard = (title, key, description) => {
      const value = scores?.[key];
      const failed = value ? value.assessed - value.successful : 0;
      const label = !value ? 'Not analyzed' : !value.opportunities ? 'No matching cases' : !value.assessed ? 'Could not tell' : `${value.successful} handled · ${failed} missed`;
      card(interaction, title, label, description + (value ? ` ${value.opportunities} cases found. ${value.unclear} unclear.` + (value.assessed ? ` Missed ${failed} of ${value.assessed} cases the AI could judge.` : '') : ''), 'AI estimate · review session evidence');
    };
    opportunityCard('Cross-agent preference application', 'preferenceApplication', 'When a preference shared with the other agent mattered, did the new agent use it in its suggestion?');
    opportunityCard('Correction carryover', 'correctionCarryover', 'When a user changed a preference with one agent, did the other agent use the updated preference when it mattered?');
    opportunityCard('Missing-context handling', 'contextHandling', 'When an agent needed more information, did it ask for it or say its suggestion was tentative?');
    card(objective, 'Re-ask rate', scores ? ratio(scores.reasks, scores.questions) : waiting, 'Of the questions the agents asked, how many asked for something the user already told the other agent?', 'AI estimate');
    card(objective, 'Handoff continuity', scores ? ratio(scores.continuityCorrect, scores.continuityAssessed) : waiting, 'When the user switched agents, did the new agent’s first reply pick up where the conversation left off?' + (scores ? ` ${scores.continuityAssessed - scores.continuityCorrect} failed; ${(a?.continuity || []).filter(v => v.picked_up === null).length} unclear.` : ''), 'AI estimate · replies the AI could judge');
    card(objective, 'Preference violations', scores ? scores.violations : waiting, 'Counts replies that went against information the agent already had.', 'AI estimate');
    card(objective, 'Saved-entry use', scores ? ratio(scores.memoriesUsed, scores.memoriesAvailable) : waiting, 'How much of the saved information available to an agent did it use in its replies? This measure covers saved memory entries.' + (scores ? ` ${scores.memoriesAvailable - scores.memoriesUsed} entries went unused. Some entries may have been irrelevant to the reply.` : ''), 'AI estimate');
    card(objective, 'Agent switches', s.switches.tracked, `Counts recorded switches between Sage and Astra. The chat logs suggest ${s.switches.inferred} additional switches.`, 'Counted from chat logs');
    card(subjective, 'Volunteered facts', scores ? scores.volunteeredFacts : waiting, 'Counts distinct facts the participant chose to share without being asked.', 'AI estimate');
    card(subjective, 'Re-explaining', scores ? `${scores.wastedTurns} turns · ${scores.wastedWords} words` : waiting,
      'Counts turns where the participant shared the same information again.' + (scores?.wastedSpeechSeconds != null ? ` ${scores.wastedSpeechSeconds}s across ${scores.wastedTurnsWithDuration} recorded turns, including pauses.` : ''), 'AI estimate');
    if (!current) card(subjective, 'Current saved trip', s.task ? `${s.task.completed}/${s.task.total}${s.task.ready ? ' · Complete' : ''}` : 'No saved trip', 'Country, two cities, activity per city, budget, and approved itinerary.', 'Saved trip checklist');
    const problems = document.querySelector('#metrics-problems'); problems.replaceChildren();
    const problemGroups = a ? [
      ['Repeated questions', a.reasks || []],
      ['Failed handoffs', (a.continuity || []).filter(v => v.picked_up === false)],
      ['Available preference conflicts', a.violations || []],
      ['Cross-agent preference conflicts', a.cross_agent_conflicts || []],
      ['Missed preference applications', (a.preference_opportunities || []).filter(v => v.applied === false)],
      ['Superseded preferences used', (a.correction_opportunities || []).filter(v => v.respected === false)],
      ['Unsupported personal claims', (a.context_handling || []).filter(v => v.behavior === 'unsupported_claim')],
      ['User re-explanations', a.wasted || []],
      ['Failed return continuity', (a.return_continuity || []).filter(v => v.picked_up === false)],
    ] : [];
    const problemTurns = new Set(problemGroups.flatMap(([, items]) => items.map(item => item.turn_id)));
    problems.append(node('p', a ? problemTurns.size ? `${problemTurns.size} ${problemTurns.size === 1 ? 'reply' : 'replies'} with supported problems. Categories can overlap; unclear findings are excluded.` : 'No supported problems found in this analyzed sample. This does not establish that every reply was good.' : 'Analyze this session to review supported problems.'));
    for (const [label, items] of problemGroups) {
      if (!items.length) continue;
      const group = node('details', '', 'finding-group problem-group'); group.append(node('summary', `${label} (${items.length})`));
      for (const item of items) {
        const entry = node('article', '', 'metric-finding');
        entry.append(node('strong', `${item.agent} · ${item.mode === 'isolated' ? 'separate' : 'shared'} · ${item.turn_id}`));
        if (item.initiation) entry.append(node('p', `Repetition origin: ${item.initiation.replaceAll('_', ' ')}`));
        if (item.trigger_quote) entry.append(node('blockquote', `Prompt from ${item.trigger_agent}: ${item.trigger_quote}`));
        if (item.reason || item.fact) entry.append(node('p', item.reason || item.fact));
        if (item.source_agent && Array.isArray(item.captured_memory_evidence)) {
          entry.append(node('small', item.mode === 'isolated' ? 'Separate: the source was a private exchange with the other agent. Do not assume it was available to this agent.' : 'Shared: cross-agent context is allowed; mode alone does not prove this fact was supplied.'));
          if (item.captured_memory_evidence?.length) entry.append(node('blockquote', `Exact captured memory evidence: ${item.captured_memory_evidence.join('; ')}`));
          else entry.append(node('small', item.memory_capture_recorded ? 'No exact matching fact in the captured memory list. Equivalent wording or own conversation context may still exist.' : 'Memory capture unavailable for this finding; access cannot be established from this record.'));
        }
        if (item.source_user_text) entry.append(node('blockquote', `Earlier user: ${item.source_user_text}`));
        if (item.user_text) entry.append(node('blockquote', `User: ${item.user_text}`));
        if (item.agent_reply) entry.append(node('blockquote', `Agent: ${item.agent_reply}`));
        group.append(entry);
      }
      problems.append(group);
    }
    if (a) problems.append(node('small', 'Missed cross-agent preferences can reflect unavailable private context in Separate mode. These describe the experience; they do not establish an avoidable memory failure.'));
    document.querySelector('#metrics-coverage').textContent = `${current ? current.records + ' records in this session · ' : ''}${data.countedRecords} of ${data.totalRecords} saved records counted${a ? ` · AI estimates cover the latest ${a.sampledRecords} records` : ''}.`;
    if (data.countedSource) document.querySelector('#metrics-coverage').textContent += ` Counted data ID: ${data.countedSource.fingerprint.slice(0, 12)}. Same ID means the same saved record window, including interruptions.`;
    const evidence = document.querySelector('#metrics-evidence'); evidence.replaceChildren();
    if (current?.conditionNote) evidence.append(node('p', current.conditionNote));
    evidence.append(node('p', data.sessionDefinition || ''));
    evidence.append(node('p', 'Counts come from saved chat logs. For AI estimates, you can review the messages the AI used to make its judgment. Return counts come from conversations recorded in the same browser, setup, and memory mode. The questionnaire captures how engaged users felt.'));
    const timeline = node('details', '', 'finding-group'); timeline.append(node('summary', `Switch timeline (${s.switches.tracked})`));
    for (const event of s.switches.events || []) timeline.append(node('p', `${new Date(event.timestamp).toLocaleString()} · ${event.from} → ${event.to} · user ${event.source} click`));
    evidence.append(timeline);
    if (s.task) evidence.append(node('p', s.task.requirements.map(r => `${r.complete ? '✓' : '○'} ${r.label}`).join(' · ')));
    if (a) for (const [key, title] of [['reasks','Re-asks'], ['continuity','Continuity'], ['violations','Preference violations'], ['memory_use','Memory used'], ['volunteered','Volunteered facts'], ['wasted','Re-explanations'], ['cross_agent_conflicts','Cross-agent preference conflicts'], ['preference_opportunities','Preference application opportunities'], ['correction_opportunities','Correction carryover opportunities'], ['context_handling','Missing-context opportunities'], ['return_continuity','Coherence on returning']]) {
      const section = node('details', '', 'finding-group'); section.append(node('summary', `${title} (${a[key]?.length || 0})`));
      if (!a[key]?.length) section.append(node('p', 'No supported findings in the analyzed window.'));
      for (const item of a[key] || []) {
        const entry = node('article', '', 'metric-finding');
        entry.append(node('strong', `${item.agent} · ${item.mode === 'isolated' ? 'separate' : 'shared'} · ${item.turn_id}`));
        if ('applied' in item || 'respected' in item) { const value = 'applied' in item ? item.applied : item.respected; entry.append(node('p', value === null ? 'Unclear application' : value ? 'Applied in the recommendation' : 'Not applied')); }
        if ('picked_up' in item) entry.append(node('p', item.picked_up === null ? 'Unclear handoff' : item.picked_up ? 'Continued correctly' : 'Failed to continue correctly'));
        if (item.behavior) entry.append(node('p', `${item.behavior.replaceAll('_', ' ')} · ${item.needed_detail}`));
        if (item.initiation) entry.append(node('p', `Repetition origin: ${item.initiation.replaceAll('_', ' ')}`));
        if (item.trigger_quote) entry.append(node('blockquote', `Prompt from ${item.trigger_agent}: ${item.trigger_quote}`));
        if (item.prior_user_text) entry.append(node('blockquote', `Before correction: ${item.prior_user_text}`));
        if (item.fact || item.quote) entry.append(node('p', item.fact || item.quote));
        if (item.reason) entry.append(node('p', item.reason));
        if (item.source_agent && Array.isArray(item.captured_memory_evidence)) {
          entry.append(node('small', item.mode === 'isolated' ? 'Separate: the source was a private exchange with the other agent. Do not assume it was available to this agent.' : 'Shared: cross-agent context is allowed; mode alone does not prove this fact was supplied.'));
          if (item.captured_memory_evidence?.length) entry.append(node('blockquote', `Exact captured memory evidence: ${item.captured_memory_evidence.join('; ')}`));
          else entry.append(node('small', item.memory_capture_recorded ? 'No exact matching fact in the captured memory list. Equivalent wording or own conversation context may still exist.' : 'Memory capture unavailable for this finding; access cannot be established from this record.'));
        }
        if (item.source_user_text) entry.append(node('blockquote', `Earlier user: ${item.source_user_text}`));
        if (item.user_text) entry.append(node('blockquote', `User: ${item.user_text}`));
        if (item.agent_reply) entry.append(node('blockquote', `Agent: ${item.agent_reply}`));
        section.append(entry);
      }
      evidence.append(section);
    }
    card(objective, 'Cross-agent preference conflicts', scores?.crossAgentConflicts ?? '—', 'Counts replies that went against a preference the user told the other agent during this session.', 'AI estimate');
    analyze.textContent = data.analysis ? 'Analyze updated data' : 'Analyze this session · API';
    analyze.disabled = !s.userTurns || data.analysisStorage?.available === false; download.disabled = false;
  }
  async function load(analyzeConversation = false) {
    if (busy) return;
    const key = document.querySelector('#host-key').value.trim(), base = window.VOICE_DEMO_CONFIG?.apiBaseUrl;
    if (!key || !base) { status.textContent = 'Enter your host key to view metrics.'; return; }
    busy = true; analyze.disabled = download.disabled = true;
    const token = ++generation, name = selected;
    status.textContent = analyzeConversation ? 'Analyzing conversation…' : 'Loading metrics…';
    try {
      const url = new URL(`${base.replace(/\/$/, '')}/logs/metrics`); url.searchParams.set('speaker', name); if (analyzeConversation && sessionId) url.searchParams.set('session', sessionId); if (analyzeConversation) url.searchParams.set('refresh', 'true');
      const response = await fetch(url, { method: analyzeConversation ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}` } });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Metrics failed.');
      if (token !== generation || name !== selected) return;
      retainSessionAnalyses(data, cache.get(name));
      cache.set(name, data); render(data);
      status.textContent = analysisStatus(data);
    } catch (error) { if (token === generation) status.textContent = error.message || 'Could not load metrics.'; }
    finally { busy = false; if (token === generation) { const active = report?.sessions?.find(s => s.id === sessionId); analyze.disabled = report ? (!(active ? active.userTurns : report.summary.userTurns) || report.analysisStorage?.available === false) : false; download.disabled = !report; } }
  }
  function analysisStatus(data) {
    if (data.analysisStorage?.message) return data.analysisStorage.message;
    if (data.analysisStorage?.status === 'saved') return `Saved analysis loaded · ${new Date(data.analysisStorage.savedAt).toLocaleString()}. Saved results stay fixed. Analyze updated data only when needed; unchanged sources reuse this result.`;
    return data.analysis ? 'Analysis ready. Review the evidence below.' : 'Counts ready. Analysis uses API credits and will be saved.';
  }
  function retainSessionAnalyses(data, previous) {
    data.sessionAnalyses = {};
    for (const session of data.sessions || []) {
      const older = previous?.sessions?.find(s => s.id === session.id);
      if (!data.analysisStorage && !session.analysis && older?.analysis && session.fingerprint === older.fingerprint) {
        session.analysis = older.analysis; data.sessionAnalyses[session.id] = previous.sessionAnalyses?.[session.id];
      } else if (session.analysis && data.analysis) {
        const ids = new Set(session.turnIds);
        const scoped = { ...data.analysis, scores: session.analysis };
        for (const key of ['reasks','continuity','violations','memory_use','volunteered','wasted','satisfaction','cross_agent_conflicts','task_outcomes','preference_opportunities','correction_opportunities','context_handling','return_continuity']) scoped[key] = (data.analysis[key] || []).filter(v => ids.has(v.turn_id));
        data.sessionAnalyses[session.id] = scoped;
      }
    }
  }
  document.querySelector('#analysis-history').addEventListener('change', async event => {
    if (busy) return;
    const id = event.target.value;
    if (!id) { if (cache.has(selected)) { render(cache.get(selected)); status.textContent = analysisStatus(cache.get(selected)); } return; }
    const name = selected, token = ++generation;
    busy = true; event.target.disabled = true; analyze.disabled = download.disabled = true; status.textContent = 'Loading saved analysis…';
    try {
      const url = new URL(`${window.VOICE_DEMO_CONFIG.apiBaseUrl.replace(/\/$/, '')}/logs/metrics`); url.searchParams.set('speaker', name); url.searchParams.set('analysis', id);
      const response = await fetch(url, { headers: { authorization: `Bearer ${document.querySelector('#host-key').value.trim()}` } });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not load saved analysis.');
      if (token !== generation || name !== selected) return;
      retainSessionAnalyses(data); render(data); status.textContent = analysisStatus(data);
      // Historical views never replace the cache used for memory-group comparison.
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; event.target.disabled = false; analyze.disabled = !report?.summary?.userTurns || report?.analysisStorage?.available === false; download.disabled = !report; }
  });
  document.querySelector('#metrics-session').addEventListener('change', event => { sessionId = event.target.value; if (report) render(report); });
  window.openUserMetrics = async (name, requestedId = '') => {
    if (busy) { status.textContent = 'Finish the current metrics request before selecting another user.'; if (!dialog.open) dialog.showModal?.(); return; }
    selected = name; sessionId = requestedId; report = null; analyze.disabled = download.disabled = true;
    document.querySelector('#metrics-heading').textContent = name;
    document.querySelector('#repeat-interaction-metrics').replaceChildren();
    document.querySelector('#interaction-metrics').replaceChildren(); document.querySelector('#objective-metrics').replaceChildren(); document.querySelector('#subjective-metrics').replaceChildren(); document.querySelector('#metrics-evidence').replaceChildren();
    document.querySelector('#metrics-coverage').textContent = '';
    if (!dialog.open) dialog.showModal?.();
    if (cache.has(name)) { render(cache.get(name)); status.textContent = analysisStatus(cache.get(name)); return; }
    await load();
  };
  window.invalidateUserMetrics = name => { cache.delete(name); surveySubmissions.delete(name); comparisonSelection?.delete(name); if (comparison.open) renderComparison(); if (selected === name) { report = null; download.disabled = true; } };
  document.querySelector('#close-metrics').addEventListener('click', () => dialog.close());
  analyze.addEventListener('click', () => { void load(true); });
  function exportScores(scores) {
    if (!scores) return scores;
    const { satisfactionReported, taskComplete, repetition, ...visible } = scores;
    return visible;
  }
  function exportAnalysis(analysis) {
    if (!analysis) return analysis;
    const { satisfaction, task_outcomes, scores, ...visible } = analysis;
    return { ...visible, scores: exportScores(scores) };
  }
  function exportSession(session) {
    const { wordsPerTurn, suggestedSwitches, ...visible } = session;
    return { ...visible, analysis: exportScores(session.analysis) };
  }
  function exportSummary(summary) {
    if (!summary) return summary;
    const { wordsPerTurn, byAgentAndMode, switches, ...visible } = summary;
    if (byAgentAndMode) {
      visible.byAgentAndMode = byAgentAndMode.map(({ wordsPerTurn, ...group }) => group);
    }
    if (switches) {
      const { suggested, manual, ...switchCounts } = switches;
      visible.switches = switchCounts;
    }
    return visible;
  }
  function exportReport(data) {
    return {
      ...data,
      summary: exportSummary(data.summary),
      analysis: exportAnalysis(data.analysis),
      sessions: (data.sessions || []).map(exportSession),
      sessionAnalyses: Object.fromEntries(Object.entries(data.sessionAnalyses || {}).map(([id, analysis]) => [id, exportAnalysis(analysis)])),
    };
  }
  function downloadJson(payload, filename) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  download.addEventListener('click', () => {
    if (!report) return;
    const name = selected.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    downloadJson(exportReport(report), `metrics-${name}.json`);
  });
  const comparison = document.querySelector('#comparison-dialog');
  const comparisonStatus = document.querySelector('#comparison-status');
  const downloadIndividual = document.querySelector('#download-individual-metrics');
  let comparisonData = null, cancelComparison = false;
  let surveySubmissions = new Map();
  // November 28, 2026 at midnight in America/Chicago.
  const submissionCutoff = Date.parse('2026-11-28T00:00:00-06:00');
  // Follow eligible submissions until the host chooses a custom selection.
  let comparisonSelection = null;
  const submittedSinceCutoff = submission =>
    submission?.surveyStatus === 'submitted' && Date.parse(submission.surveySubmittedAt) >= submissionCutoff;
  const isSelected = name => comparisonSelection?.has(name) ?? submittedSinceCutoff(surveySubmissions.get(name));
  const comparisonReports = () => [...cache.entries()].filter(([name]) => isSelected(name)).map(([, data]) => data);
  function submissionLabel(submission) {
    if (submittedSinceCutoff(submission)) return 'Form submitted Nov 28 or later';
    if (submission?.surveyStatus === 'submitted') {
      return Number.isFinite(Date.parse(submission.surveySubmittedAt)) ? 'Form submitted before Nov 28' : 'Form submitted · date unavailable';
    }
    return submission?.surveyStatus === 'not_submitted' ? 'Form not submitted' : 'Form status unavailable';
  }
  function renderUserSelector() {
    const list = document.querySelector('#comparison-users'); list.replaceChildren();
    const search = document.querySelector('#comparison-user-search').value.trim().toLowerCase();
    const names = [...cache.keys()].filter(name => name.toLowerCase().includes(search)).sort((a, b) => a.localeCompare(b));
    if (!names.length) list.append(node('p', cache.size ? 'No matching users.' : 'Load saved users to choose who to compare.'));
    for (const name of names) {
      const label = node('label', '', 'comparison-user-option');
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = isSelected(name); checkbox.disabled = busy;
      const submission = surveySubmissions.get(name);
      const formStatus = submissionLabel(submission);
      const text = node('span', `${name} · ${formStatus}`);
      checkbox.addEventListener('change', () => {
        if (busy) return;
        if (comparisonSelection === null) comparisonSelection = new Set([...cache.keys()].filter(isSelected));
        if (checkbox.checked) comparisonSelection.add(name); else comparisonSelection.delete(name);
        renderComparison(false);
      });
      label.append(checkbox, text); list.append(label);
    }
  }
  function renderComparison(refreshSelection = true) {
    const reports = comparisonReports();
    if (refreshSelection) renderUserSelector();
    document.querySelector('#comparison-selection-count').textContent = `${reports.length} of ${cache.size} loaded users selected`;
    document.querySelector('#comparison-user-picker').disabled = busy;
    document.querySelector('#comparison-select-all').disabled = busy || !cache.size;
    document.querySelector('#comparison-select-none').disabled = busy || !cache.size;
    document.querySelector('#comparison-select-submitted').disabled = busy || !cache.size;
    document.querySelector('#comparison-table-region').hidden = !reports.length;
    comparisonData = window.MemoryComparison.build(reports);
    const groups = comparisonData.groups, table = document.querySelector('#comparison-table'); table.replaceChildren();
    const modes = ['shared', 'isolated', ...(groups.unknown.sessions ? ['unknown'] : [])];
    const head = node('thead', ''), header = node('tr', ''); header.append(node('th', 'Measure'));
    for (const mode of modes) { const th = node('th', mode === 'shared' ? 'Shared' : mode === 'isolated' ? 'Separate' : 'Unknown'); th.append(node('small', `${groups[mode].sessions} sessions · ${groups[mode].users} users`)); header.append(th); }
    header.append(node('th', 'Shared − Separate'));
    head.append(header); table.append(head); const body = node('tbody', '');
    for (let i = 0; i < groups.shared.metrics.length; i++) {
      const row = node('tr', ''), metric = groups.shared.metrics[i], label = node('th', metric.label); label.scope = 'row';
      label.append(node('small', metric.description), node('small', metric.basis));
      row.append(label);
      for (const mode of modes) { const value = groups[mode].metrics[i]; const cell = node('td', value.mean == null ? 'Not assessed' : `${value.mean.toFixed(1)}${value.format === 'percent' ? '%' : ''}`); if (value.failureMean != null) cell.append(node('small', `${value.failureMean.toFixed(1)}% missed · same assessed cases`)); cell.append(node('small', `n = ${value.n} sessions${value.opportunities != null ? ' · ' + value.assessedOpportunities + '/' + value.opportunities + ' cases the AI could judge' : ''}`)); row.append(cell); }
      const shared = groups.shared.metrics[i], separate = groups.isolated.metrics[i];
      const delta = shared.mean == null || separate.mean == null ? null : shared.mean - separate.mean;
      row.append(node('td', delta == null ? 'Not assessed' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}${metric.format === 'percent' ? ' pp' : ''}`));
      body.append(row);
    }
    table.append(body);
    const sessions = document.querySelector('#comparison-sessions'); sessions.replaceChildren();
    sessions.append(node('p', 'Each Name ID is one session, across agents, devices and time gaps. Saved analyses remain unchanged until you explicitly reanalyze. Only selected users are included here and in the comparison download. Percentage differences are percentage points (pp).'));
    for (const session of comparisonData.sessions) {
      const entry = node('div', '', 'comparison-session');
      entry.append(node('strong', `${session.nameId} · ${session.condition === 'isolated' ? 'Separate' : session.condition === 'shared' ? 'Shared' : 'Unknown'}`));
      entry.append(node('p', `${new Date(session.startedAt).toLocaleString()} · ${session.userTurns} user turns · ${session.analysis ? session.analysis.sampledRecords + '/' + session.records + ' records analyzed' : 'Counts only'}${session.conditionNote ? ' · ' + session.conditionNote : ''}`));
      const view = node('button', 'View session'); view.type = 'button'; view.addEventListener('click', () => { if (busy) return; comparison.close(); void window.openUserMetrics(session.nameId, session.id); }); entry.append(view); sessions.append(entry);
    }
    const analyzed = comparisonData.sessions.filter(s => s.analysis).length;
    document.querySelector('#comparison-coverage').textContent = `${cache.size} users loaded · ${reports.length} selected · ${comparisonData.sessions.length} ${comparisonData.sessions.length === 1 ? 'session' : 'sessions'} included · ${analyzed} ${analyzed === 1 ? 'session' : 'sessions'} analyzed. Counts use each report’s available window; estimates use its analyzed sample.`;
    document.querySelector('#download-comparison').disabled = busy || !reports.length;
    downloadIndividual.disabled = busy || !reports.length;
    document.querySelector('#analyze-comparison').disabled = busy || !comparisonData.sessions.some(s => s.userTurns && window.MemoryComparison.needsAnalysis(s));
  }
  function comparisonBusy(value) {
    busy = value; document.querySelector('#load-comparison').disabled = value;
    document.querySelector('#comparison-user-picker').disabled = value;
    document.querySelector('#comparison-select-submitted').disabled = document.querySelector('#comparison-select-all').disabled = document.querySelector('#comparison-select-none').disabled = value || !cache.size;
    document.querySelector('#analyze-comparison').disabled = value; document.querySelector('#download-comparison').disabled = value;
    downloadIndividual.disabled = value;
  }
  async function fetchReport(name, session = null) {
    const key = document.querySelector('#host-key').value.trim(), base = window.VOICE_DEMO_CONFIG?.apiBaseUrl;
    if (!key || !base) throw new Error('Enter your host key above.');
    const url = new URL(`${base.replace(/\/$/, '')}/logs/metrics`); url.searchParams.set('speaker', name); if (session) url.searchParams.set('session', session);
    const response = await fetch(url, { method: session ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}` } });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Metrics failed.');
    retainSessionAnalyses(data, cache.get(name)); cache.set(name, data); return data;
  }
  async function loadGroups() {
    if (busy) return; cancelComparison = false; comparisonBusy(true);
    try {
      const key = document.querySelector('#host-key').value.trim(), base = window.VOICE_DEMO_CONFIG?.apiBaseUrl;
      if (!key || !base) throw new Error('Enter your host key above.');
      const submissions = new Map(), cursors = new Set(); let cursor = null;
      do {
        const url = new URL(`${base.replace(/\/$/, '')}/logs/users`); if (cursor) url.searchParams.set('cursor', cursor);
        const response = await fetch(url, { headers: { authorization: `Bearer ${key}` } }); const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load users.');
        for (const user of data.users || []) submissions.set(user.nameId, user);
        cursor = data.nextCursor;
        if (cursor && cursors.has(cursor)) throw new Error('User pagination repeated. Reload the page.');
        if (cursor) cursors.add(cursor);
      } while (cursor && !cancelComparison);
      if (!cancelComparison) surveySubmissions = submissions;
      const names = [...submissions.keys()], failures = [];
      for (const [index, name] of names.entries()) {
        if (cancelComparison) break;
        comparisonStatus.textContent = `Loading user ${index + 1}/${names.length}…`;
        try { if (!cache.has(name)) await fetchReport(name); } catch (error) { failures.push(`${name}: ${error.message}`); }
        renderComparison();
      }
      comparisonStatus.textContent = cancelComparison ? 'Loading stopped. Loaded reports are retained.' : failures.length ? `Could not load ${failures.length} users: ${failures.join('; ')}` : comparisonSelection === null ? 'Saved reports loaded. Users who submitted the form on or after Nov 28, 2026 (Central time) are selected.' : 'Saved reports loaded. Your selection was kept.';
    } catch (error) { comparisonStatus.textContent = error.message; }
    finally { comparisonBusy(false); renderComparison(); }
  }
  async function analyzeGroups() {
    if (busy) return; cancelComparison = false;
    const queue = window.MemoryComparison.build(comparisonReports()).sessions.filter(s => s.userTurns && window.MemoryComparison.needsAnalysis(s));
    comparisonBusy(true);
    try {
      for (const [index, session] of queue.entries()) {
        if (cancelComparison) break;
        comparisonStatus.textContent = `Analyzing session ${index + 1}/${queue.length} · ${session.nameId}…`;
        await fetchReport(session.nameId, session.id); renderComparison();
      }
      const unsaved = comparisonReports().filter(data => data.analysisStorage?.status === 'not_saved');
      comparisonStatus.textContent = unsaved.length ? unsaved.map(data => `${data.nameId}: ${data.analysisStorage.message}`).join(' ') : cancelComparison ? 'Analysis stopped. Saved results are retained.' : 'Comparison ready. Completed analyses are saved; review the supporting evidence.';
    } catch (error) { comparisonStatus.textContent = `${error.message} Completed results are retained; press Analyze sessions to continue the remaining queue.`; }
    finally { comparisonBusy(false); renderComparison(); }
  }
  document.querySelector('#compare-memory').addEventListener('click', () => { if (busy) return; renderComparison(); comparisonStatus.textContent = 'Load saved users to compare participants who submitted the form on or after Nov 28, 2026 (Central time).'; comparison.showModal?.(); });
  document.querySelector('#close-comparison').addEventListener('click', () => { cancelComparison = true; comparison.close(); });
  comparison.addEventListener('cancel', () => { cancelComparison = true; });
  document.querySelector('#comparison-user-search').addEventListener('input', renderUserSelector);
  document.querySelector('#comparison-select-all').addEventListener('click', () => { if (busy) return; comparisonSelection = new Set(cache.keys()); renderComparison(); });
  document.querySelector('#comparison-select-submitted').addEventListener('click', () => { if (busy) return; comparisonSelection = null; renderComparison(); });
  document.querySelector('#comparison-select-none').addEventListener('click', () => { if (busy) return; comparisonSelection = new Set(); renderComparison(); });
  document.querySelector('#load-comparison').addEventListener('click', () => { void loadGroups(); });
  downloadIndividual.addEventListener('click', () => {
    const reports = comparisonReports();
    if (busy || !reports.length) return;
    downloadJson({
      generatedAt: new Date().toISOString(),
      participantCount: reports.length,
      reports: reports.map(exportReport),
    }, 'selected-participant-metrics.json');
  });
  document.querySelector('#analyze-comparison').addEventListener('click', () => { void analyzeGroups(); });
  document.querySelector('#download-comparison').addEventListener('click', () => {
    const reports = comparisonReports();
    if (!comparisonData || !reports.length || busy) return;
    const payload = { ...comparisonData, sessions: comparisonData.sessions.map(exportSession), generatedAt: new Date().toISOString(), selection: { includedNameIds: reports.map(data => data.nameId), excludedNameIds: [...cache.keys()].filter(name => !isSelected(name)), loadedUsers: cache.size }, reports: reports.map(exportReport) };
    downloadJson(payload, 'shared-vs-separate-metrics.json');
  });
})();
