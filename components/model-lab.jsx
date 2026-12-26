import { createMemo, createSignal, createUniqueId, For, onCleanup, onMount, Show } from 'solid-js';
import { highlightCode } from '../lib/highlight.mjs';
import { createLabSession } from '../lib/lab-session.mjs';
import { renderMarkdown } from '../lib/markdown.mjs';
import { CopyButton } from './copy-button';

const LAB_SOURCE_KEY = 'modelhike:lab-source';

const scenarios = [
  ['baseline', 'HelpDesk', 'The published model includes both urgency guards.'],
  ['unguarded', 'Missing guards', 'The field constraint remains. The transition guards have been removed.'],
  ['unknown', 'Broken reference', 'Ticket now references Requesterr instead of Requester.'],
];

const verdicts = {
  exhaustive_finite: { label: 'Verified within bounds', tone: 'good' },
  violated: { label: 'Invariant violated', tone: 'danger' },
  bounded: { label: 'Exploration cut off', tone: 'warn' },
  zero_transitions: { label: 'No transitions explored', tone: 'warn' },
};

const outcomeLabels = {
  accepted: 'Accepted',
  rejected: 'Rejected',
  invariant_violated: 'Invariant violated',
  unsupported: 'Unsupported',
};

const outcomeTones = {
  accepted: 'good',
  rejected: 'danger',
  invariant_violated: 'danger',
  unsupported: 'warn',
};

const panelHints = {
  verification: 'Checks reachable states and invariants within the selected bounds.',
  simulate: 'Walk one event trace and inspect each transition outcome.',
  specification: 'Read the generated business specification with source links.',
  harness: 'Inspect the generated JavaScript conformance harness.',
};

function eventsText(events) {
  return events.map(({ trigger, role, inputs }) => {
    const entries = Object.entries(inputs || {}).map(([name, value]) => `${name}=${value}`);
    return entries.length ? `${trigger}|${role}|${entries.join(',')}` : `${trigger}|${role}`;
  }).join('\n');
}

function formatValue(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function chipsOf(values) {
  return Object.entries(values || {}).map(([name, value]) => (
    <span class="lab-chip"><span class="k">{name}=</span>{formatValue(value)}</span>
  ));
}

function lifecycleChips(lifecycles) {
  return Object.entries(lifecycles || {}).map(([flow, state]) => (
    <span class="lab-chip"><span class="k">{flow}:</span>{state}</span>
  ));
}

function objectDiff(before, after) {
  const changes = [];
  for (const key of Object.keys(after || {})) {
    if (JSON.stringify(before?.[key]) !== JSON.stringify(after[key])) {
      changes.push(`${key}: ${formatValue(before?.[key])} → ${formatValue(after[key])}`);
    }
  }
  return changes;
}

function SelectBound(props) {
  const id = createUniqueId();
  return (
    <div class="lab-bound">
      <label htmlFor={id}>{props.label}</label>
      <select id={id} value={props.value} onChange={(event) => props.onChange(event.currentTarget.value)}>
        {props.options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </div>
  );
}

function VerificationResult({ report }) {
  const verdict = verdicts[report.verdict] || { label: report.verdict, tone: 'warn' };
  const metrics = [
    ['States', report.states],
    ['Transitions', report.edges],
    ['Blocked', report.rejectedCount],
    ['Unsupported', report.unsupportedCount],
  ];
  return (
    <>
      <p class={`lab-verdict lab-${verdict.tone}`}>{verdict.label}</p>
      <dl class="lab-metrics">
        {metrics.map(([label, value]) => <div><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <p class="lab-profile">
        Max states {report.profile.maxStates} · Max depth {report.profile.maxDepth} · {report.profile.roles.join(', ')}
        {report.profile.domainBounds.map(({ input, lo, hi }) => <span> · <code>{input}={lo}..{hi}</code></span>)}
      </p>
      {report.violationTrace.length > 0 && (
        <section class="lab-witness" aria-label="Counterexample">
          <h3>Counterexample</h3>
          <p><code>{report.violationId}</code></p>
          <ol>
            {report.violationTrace.map((step) => <li>
              <code>{step.action}</code>
              <span>{Object.values(step.fromLifecycles).join(', ')} → {Object.values(step.toLifecycles).join(', ')}</span>
            </li>)}
          </ol>
        </section>
      )}
      {report.flowReachability.map((flow) => (
        <section class="lab-flow" aria-label={flow.flow}>
          <h3>{flow.flow}</h3>
          <ul>
            {flow.declaredStates.map((state) => {
              const reached = flow.reachableStates.includes(state);
              const note = state === flow.initialState ? 'Initial'
                : reached && flow.terminalStates.includes(state) ? 'Terminal'
                  : reached ? 'Reached' : 'Unreached';
              return <li><code>{state}</code><span>{note}</span></li>;
            })}
          </ul>
        </section>
      ))}
      {report.rejectedEdges.length > 0 && (
        <details class="lab-details">
          <summary>Blocked actions ({report.rejectedCount})</summary>
          <ul>
            {report.rejectedEdges.map((edge) => (
              <li>
                <code>{edge.trigger} · {edge.role}</code>
                <span>{Object.entries(edge.args).map(([name, value]) => `${name}=${value}`).join(', ')}</span>
                <span>{edge.code} · {edge.reason}</span>
              </li>
            ))}
          </ul>
          {report.rejectedTruncated && <p>Showing {report.rejectedEdges.length} blocked actions from the report.</p>}
        </details>
      )}
      {report.invariantsChecked.length > 0 && (
        <details class="lab-details">
          <summary>Invariants checked ({report.invariantsChecked.length})</summary>
          <ul>
            {report.invariantsChecked.map(({ id, expr, line }) => (
              <li><code>{expr || id}</code>{line > 0 && <span>Line {line}</span>}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function SimulatePanel(props) {
  const simulation = () => props.simulation;
  const finalState = () => simulation()?.finalState || {};
  const violated = () => finalState().invariantOk === false;
  const [customTrigger, setCustomTrigger] = createSignal('');
  const [customRole, setCustomRole] = createSignal('any');
  const numericInputs = () => simulation()?.numericInputs || [];
  const available = () => simulation()?.availableTransitions || [];
  const trace = () => simulation()?.trace || [];
  const allTransitions = () => simulation()?.allTransitions || [];
  const triggers = () => [...new Set(allTransitions().map(({ trigger }) => trigger))];
  const roles = () => [...new Set([...allTransitions().flatMap(({ roles: values }) => values || []), 'any'])];
  const inputValue = (name) => props.simInputs[name] ?? 1;
  const setInput = (name, value) => props.setSimInputs({ ...props.simInputs, [name]: Number.isFinite(value) ? value : 1 });

  return (
    <div class="lab-sim">
      <div class={`lab-sim-hero ${violated() ? 'lab-sim-bad' : 'lab-sim-good'}`}>
        <div class="lab-sim-head">
          <span class="lab-verdict">{`Live state · step ${props.events.length}`}</span>
          <div class="lab-sim-actions">
            <button type="button" class="lab-button" disabled={props.busy || !props.events.length} onClick={props.onUndo}>Undo</button>
            <button type="button" class="lab-button" disabled={props.busy || !props.events.length} onClick={props.onReset}>Reset</button>
          </div>
        </div>
        <div class="lab-chips">{lifecycleChips(finalState().lifecycles)}</div>
        <div class="lab-chips">{chipsOf(finalState().values)}</div>
        <p class="lab-sim-status">
          {violated()
            ? <>Invariant violated: <code>{finalState().violation}</code> {finalState().violationMessage}</>
            : 'Invariants hold'}
        </p>
      </div>

      <Show when={numericInputs().length > 0}>
        <section class="lab-sim-section" aria-label="Action inputs">
          <h3>Next action inputs</h3>
          <div class="lab-inputs">
            {numericInputs().map((name) => (
              <div class="lab-input-row">
                <label>
                  <span>{name}</span>
                  <input
                    type="number"
                    step="1"
                    value={inputValue(name)}
                    disabled={props.busy || props.stale}
                    onInput={(event) => setInput(name, Number(event.currentTarget.value))}
                  />
                </label>
                <div class="lab-chips">
                  {[-1, 0, 1, 2].map((value) => (
                    <button type="button" class="lab-chip lab-chip-button" disabled={props.busy || props.stale} onClick={() => setInput(name, value)}>{value}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </Show>

      <section class="lab-sim-section" aria-label="Available transitions">
        <h3>Next actions</h3>
        <Show when={available().length > 0} fallback={<p class="lab-muted">No transitions are available from this state.</p>}>
          <div class="lab-transitions">
            <For each={available()}>{(transition) => {
              const transitionRoles = transition.roles?.length ? transition.roles : ['any'];
              return transitionRoles.map((role) => (
                <button
                  type="button"
                  class="lab-transition"
                  disabled={props.busy || props.stale}
                  onClick={() => props.onFire(transition.trigger, role)}
                >
                  <span class="t">{transition.trigger}</span>
                  <span class="s">→ {transition.to} · [{role}]{transition.guard ? ` · if ${transition.guard}` : ''}</span>
                </button>
              ));
            }}</For>
          </div>
        </Show>
      </section>

      <details class="lab-details lab-custom">
        <summary>Custom / forbidden action</summary>
        <div class="lab-custom-form">
          <input
            aria-label="Custom trigger"
            list="lab-trigger-options"
            placeholder="trigger"
            value={customTrigger()}
            onInput={(event) => setCustomTrigger(event.currentTarget.value)}
          />
          <input
            aria-label="Custom role"
            list="lab-role-options"
            placeholder="role"
            value={customRole()}
            onInput={(event) => setCustomRole(event.currentTarget.value)}
          />
          <button
            type="button"
            class="lab-button"
            disabled={props.busy || props.stale || !customTrigger().trim()}
            onClick={() => props.onCustomFire(customTrigger().trim(), customRole().trim() || 'any')}
          >Fire</button>
        </div>
        <datalist id="lab-trigger-options">{triggers().map((trigger) => <option value={trigger} />)}</datalist>
        <datalist id="lab-role-options">{roles().map((role) => <option value={role} />)}</datalist>
        <p class="lab-muted">Fire any trigger, even one not available here, to test rejections such as invalid-state or role-not-allowed.</p>
      </details>

      <section class="lab-sim-section" aria-label="Execution timeline">
        <h3>Execution timeline</h3>
        <div class="lab-timeline">
          <div class="lab-timeline-step lab-tone-good">
            <span class="lab-timeline-dot">0</span>
            <div>
              <strong>Initial state</strong>
              <div class="lab-chips">{lifecycleChips(simulation()?.initialState?.lifecycles)}{chipsOf(simulation()?.initialState?.values)}</div>
            </div>
          </div>
          <For each={trace()}>{(step) => {
            const tone = outcomeTones[step.outcome] || 'warn';
            const lifecycleChanges = objectDiff(step.beforeState?.lifecycles, step.afterState?.lifecycles);
            const valueChanges = objectDiff(step.beforeState?.values, step.afterState?.values);
            const inputs = Object.entries(step.inputs || {}).map(([name, value]) => `${name}=${value}`);
            return (
              <div class={`lab-timeline-step lab-tone-${tone}`}>
                <span class="lab-timeline-dot">{step.step + 1}</span>
                <div>
                  <div class="lab-timeline-head">
                    <strong>{step.trigger} [{step.role}]</strong>
                    {inputs.length > 0 && <span class="lab-chip">{inputs.join(', ')}</span>}
                    <span class={`lab-pill lab-pill-${tone}`}>{outcomeLabels[step.outcome] || step.outcome}</span>
                    <button type="button" class="lab-link-button" disabled={props.busy || props.stale} onClick={() => props.onRewind(step.step + 1)}>Rewind here</button>
                  </div>
                  {lifecycleChanges.length > 0 && <div class="lab-diff">{lifecycleChanges.join(' · ')}</div>}
                  {valueChanges.length > 0 && <div class="lab-diff">{valueChanges.join(' · ')}</div>}
                  {step.firedRules?.length > 0 && (
                    <div class="lab-diff">Rules: {step.firedRules.join(', ')}
                      {Object.keys(step.ruleOutputs || {}).length > 0 && ` · ${Object.entries(step.ruleOutputs).map(([name, value]) => `${name}=${formatValue(value)}`).join(', ')}`}
                    </div>
                  )}
                  {(step.outcome === 'rejected' || step.outcome === 'unsupported') && (
                    <div class="lab-diff lab-diff-bad">{step.code}{step.code ? ': ' : ''}{step.reason}</div>
                  )}
                  {step.outcome === 'invariant_violated' && (
                    <div class="lab-diff lab-diff-bad">{step.invariantId} · {step.reason}</div>
                  )}
                </div>
              </div>
            );
          }}</For>
        </div>
        <Show when={trace().length === 0}>
          <p class="lab-muted">Fire an action to begin the trace.</p>
        </Show>
      </section>
    </div>
  );
}

function SpecPanel(props) {
  return (
    <div
      class="lab-spec"
      innerHTML={renderMarkdown(props.explain.markdown)}
      onClick={(event) => {
        const button = event.target.closest?.('[data-line]');
        if (button) props.onGoToLine(Number(button.dataset.line));
      }}
    />
  );
}

function HarnessPanel(props) {
  function download() {
    const blob = new Blob([props.preview.harness], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'modelhike-conformance.js';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div class="lab-harness">
      <div class="lab-harness-actions">
        <CopyButton code={props.preview.harness} label="Copy JS" />
        <button type="button" class="copy-button lab-download" onClick={download}>Download</button>
      </div>
      <pre class="lab-code" tabIndex={0}><code innerHTML={highlightCode(props.preview.harness, 'js')} /></pre>
    </div>
  );
}

function Evidence(props) {
  const panelId = createUniqueId();
  const findings = () => props.result?.parse?.diagnostics ?? [];
  const coverage = () => props.result?.parse?.coverage ?? [];
  const unlowered = createMemo(() => coverage().filter(({ status }) => status === 'opaque' || status === 'unsupported'));
  const panels = [
    ['verification', 'Verification'],
    ['simulate', 'Simulate'],
    ['specification', 'Specification'],
    ['harness', 'Harness'],
  ];
  const hasDiagnostics = () => findings().length > 0;
  const unavailable = (label) => hasDiagnostics() ? `Resolve the diagnostics to generate the ${label}.` : `Run checks to inspect the ${label}.`;

  function onTabKeyDown(event) {
    const current = panels.findIndex(([id]) => id === props.activePanel);
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % panels.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + panels.length) % panels.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = panels.length - 1;
    else return;
    event.preventDefault();
    props.setActivePanel(panels[next][0]);
    document.getElementById(`${panelId}-tab-${panels[next][0]}`)?.focus();
  }

  return (
    <div class="lab-evidence" aria-busy={props.phase === 'running'}>
      <div class="lab-panel-title">
        <h2>Evidence</h2>
        <div class="lab-panel-tools">
          <a class="lab-help-link" href="/model-lab/#how-to-read-the-result">How to use the lab <span aria-hidden="true">↗</span></a>
          {props.result && <CopyButton code={JSON.stringify(props.result, null, 2)} label="Copy JSON" />}
        </div>
      </div>
      {props.error && <p class="lab-status" role="alert">{props.error}</p>}
      {props.phase === 'running' && <p class="lab-status" role="status">Running the ModelHike engine…</p>}
      {!props.result && props.phase === 'idle' && <p class="lab-status">Run checks to inspect diagnostics, reachable states, and any counterexample.</p>}
      {props.stale && <p class="lab-status" role="status">The model or bounds changed. Run checks to refresh this result.</p>}
      {props.result && (
        <div class="lab-report">
          {findings().length > 0 && (
            <section class="lab-findings" aria-label="Model diagnostics">
              <h3>Diagnostics</h3>
              <ul>
                {findings().map(({ code, line, message, severity }) => <li>
                  <strong>{severity} {code}</strong>
                  <span>{message}</span>
                  {line > 0 && !props.stale && <button type="button" onClick={() => props.onGoToLine(line)}>Go to line {line}</button>}
                </li>)}
              </ul>
              {!props.result?.verification && <p>Resolve the diagnostics, then run verification.</p>}
            </section>
          )}

          <div class="lab-tabs" data-lab-tabs>
            <div class="lab-tab-list" role="tablist" aria-label="Evidence views" onKeyDown={onTabKeyDown}>
              {panels.map(([id, label]) => (
                <button
                  type="button"
                  role="tab"
                  id={`${panelId}-tab-${id}`}
                  aria-controls={`${panelId}-panel-${id}`}
                  aria-selected={props.activePanel === id ? 'true' : 'false'}
                  tabIndex={props.activePanel === id ? 0 : -1}
                  onClick={() => props.setActivePanel(id)}
                >{label}</button>
              ))}
            </div>
            <p class="lab-tab-hint">{panelHints[props.activePanel]}</p>
            <div
              class="lab-tab-panel"
              role="tabpanel"
              id={`${panelId}-panel-verification`}
              aria-labelledby={`${panelId}-tab-verification`}
              hidden={props.activePanel !== 'verification'}
            >
              <Show when={props.result?.verification} keyed fallback={<p class="lab-muted">{unavailable('verification result')}</p>}>
                {(verification) => <VerificationResult report={verification} />}
              </Show>
            </div>
            <div
              class="lab-tab-panel"
              role="tabpanel"
              id={`${panelId}-panel-simulate`}
              aria-labelledby={`${panelId}-tab-simulate`}
              hidden={props.activePanel !== 'simulate'}
            >
              <Show when={props.result?.simulation} keyed fallback={<p class="lab-muted">{unavailable('simulation')}</p>}>
                {(simulation) => (
                  <Show when={!props.stale} fallback={<p class="lab-muted">Run checks again to simulate this model.</p>}>
                    <SimulatePanel
                      simulation={simulation}
                      events={props.events}
                      simInputs={props.simInputs}
                      setSimInputs={props.setSimInputs}
                      busy={props.simBusy}
                      stale={props.stale}
                      onFire={props.onFire}
                      onCustomFire={props.onCustomFire}
                      onUndo={props.onUndo}
                      onReset={props.onReset}
                      onRewind={props.onRewind}
                    />
                  </Show>
                )}
              </Show>
            </div>
            <div
              class="lab-tab-panel"
              role="tabpanel"
              id={`${panelId}-panel-specification`}
              aria-labelledby={`${panelId}-tab-specification`}
              hidden={props.activePanel !== 'specification'}
            >
              <Show when={props.result?.explain} keyed fallback={<p class="lab-muted">{unavailable('business specification')}</p>}>
                {(explain) => <SpecPanel explain={explain} onGoToLine={props.onGoToLine} />}
              </Show>
            </div>
            <div
              class="lab-tab-panel"
              role="tabpanel"
              id={`${panelId}-panel-harness`}
              aria-labelledby={`${panelId}-tab-harness`}
              hidden={props.activePanel !== 'harness'}
            >
              <Show when={props.result?.preview?.emitted && props.result?.preview} keyed fallback={<p class="lab-muted">{unavailable('conformance harness')}</p>}>
                {(preview) => <HarnessPanel preview={preview} />}
              </Show>
            </div>
          </div>

          {unlowered().length > 0 && <p class="lab-scope">{unlowered().length} coverage entries are opaque or unsupported. See the coverage details.</p>}
          <details class="lab-details">
            <summary>Model coverage</summary>
            <p>{props.result?.parse?.entities} entities · {props.result?.parse?.flows} flows · {props.result?.parse?.transitions} transitions</p>
            <ul>
              {coverage().map(({ id, reason, status }) => (
                <li><code>{id}</code><span>{status} · {reason}</span></li>
              ))}
            </ul>
          </details>
          <details class="lab-details">
            <summary>Raw JSON</summary>
            <pre tabIndex={0}>{JSON.stringify(props.result, null, 2)}</pre>
          </details>
        </div>
      )}
    </div>
  );
}

export function ModelLab({ initialSource }) {
  const [source, setSource] = createSignal(initialSource);
  const [customSource, setCustomSource] = createSignal(null);
  const [scenario, setScenario] = createSignal('baseline');
  const [maxStates, setMaxStates] = createSignal('64');
  const [maxDepth, setMaxDepth] = createSignal('12');
  const [lastRun, setLastRun] = createSignal(null);
  const [phase, setPhase] = createSignal('idle');
  const [error, setError] = createSignal(null);
  const [events, setEvents] = createSignal([]);
  const [simInputs, setSimInputs] = createSignal({});
  const [simBusy, setSimBusy] = createSignal(false);
  const [activePanel, setActivePanel] = createSignal('verification');
  const [loadedFromGuide, setLoadedFromGuide] = createSignal(false);
  let editor;
  let highlight;
  let connection;
  let running = false;
  let mounted = true;
  const options = () => `max_states=${maxStates()}\nmax_depth=${maxDepth()}`;
  const stale = () => Boolean(lastRun() && (lastRun().source !== source() || lastRun().options !== options()));
  const highlightedLines = () => highlightCode(source(), 'modelhike').split('\n');

  onMount(() => {
    try {
      const saved = sessionStorage.getItem(LAB_SOURCE_KEY);
      if (saved) {
        sessionStorage.removeItem(LAB_SOURCE_KEY);
        setSource(saved);
        setCustomSource(saved);
        setScenario('custom');
        setLastRun(null);
        setError(null);
        setLoadedFromGuide(true);
      }
    } catch {
      // Storage can be unavailable in private or restricted contexts.
    }
  });

  onCleanup(() => {
    mounted = false;
    connection?.close();
    connection = undefined;
  });

  function getConnection() {
    connection ??= createLabSession();
    return connection;
  }

  function prefetch() {
    if (connection || phase() === 'running') return;
    getConnection();
  }

  function resetSimulationState() {
    setEvents([]);
    setSimInputs({});
    setSimBusy(false);
  }

  function selectScenario(value) {
    if (value === 'custom') {
      const saved = customSource();
      if (!saved) return;
      setScenario('custom');
      setSource(saved);
      setLastRun(null);
      setError(null);
      setLoadedFromGuide(false);
      resetSimulationState();
      return;
    }
    setScenario(value);
    setLastRun(null);
    setError(null);
    setLoadedFromGuide(false);
    resetSimulationState();
    if (value === 'unguarded') setSource(initialSource.replaceAll(' {urgency >= 0}', ''));
    else if (value === 'unknown') setSource(initialSource.replace('Reference@Requester', 'Reference@Requesterr'));
    else setSource(initialSource);
  }

  function scenarioDescription() {
    if (scenario() === 'custom') {
      return loadedFromGuide() ? 'Custom model loaded from the guide. Edit it or pick an example.' : 'Custom model. Edit it or pick an example.';
    }
    return scenarios.find(([value]) => value === scenario())?.[2] || 'Select an example to restore one.';
  }

  async function run() {
    if (running) return;
    running = true;
    const snapshot = source();
    const bounds = options();
    setPhase('running');
    setActivePanel('verification');
    setError(null);
    setLastRun(null);
    resetSimulationState();
    try {
      const session = getConnection();
      const result = await session.check(snapshot, bounds);
      if (mounted) {
        setEvents([]);
        setSimInputs(Object.fromEntries((result.simulation?.numericInputs || []).map((name) => [name, 1])));
        setLastRun({ source: snapshot, options: bounds, result });
      }
    } catch (failure) {
      connection?.close();
      connection = undefined;
      if (mounted) setError(failure.message);
    } finally {
      running = false;
      if (mounted) setPhase('idle');
    }
  }

  async function runStep(nextEvents) {
    const current = lastRun();
    if (!current || simBusy()) return;
    setSimBusy(true);
    setError(null);
    try {
      const simulation = await getConnection().step(current.source, eventsText(nextEvents));
      if (mounted) {
        setEvents(nextEvents);
        setLastRun({ ...current, result: { ...current.result, simulation } });
      }
    } catch (failure) {
      if (mounted) setError(failure.message);
    } finally {
      if (mounted) setSimBusy(false);
    }
  }

  function currentNumericInputs() {
    const names = lastRun()?.result.simulation?.numericInputs || [];
    return Object.fromEntries(names.map((name) => {
      const value = Number(simInputs()[name] ?? 1);
      return [name, Number.isInteger(value) ? value : 1];
    }));
  }

  function fire(trigger, role) {
    if (stale() || simBusy()) return;
    void runStep([...events(), { trigger, role: role || 'any', inputs: currentNumericInputs() }]);
  }

  function fireCustom(trigger, role) {
    if (stale() || simBusy() || !trigger) return;
    fire(trigger, role || 'any');
  }

  function undo() {
    if (stale() || simBusy() || !events().length) return;
    void runStep(events().slice(0, -1));
  }

  function resetSim() {
    if (stale() || simBusy()) return;
    void runStep([]);
  }

  function rewind(count) {
    if (stale() || simBusy()) return;
    void runStep(events().slice(0, count));
  }

  function goToLine(line) {
    const lines = source().split('\n');
    const offset = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
    editor.focus();
    editor.setSelectionRange(offset, offset + (lines[line - 1]?.length ?? 0));
    editor.scrollTop = Math.max(0, (line - 3) * parseFloat(getComputedStyle(editor).lineHeight));
    if (highlight) highlight.scrollTop = editor.scrollTop;
  }

  return (
    <section class="model-lab" aria-label="Interactive ModelHike editor" onPointerEnter={prefetch} onFocusIn={prefetch}>
      <div class="lab-controls">
        <div class="lab-scenarios" aria-label="Example models" role="group">
          {scenarios.map(([value, title]) => <button type="button" aria-pressed={scenario() === value} disabled={phase() === 'running'} onClick={() => selectScenario(value)}>{title}</button>)}
          <Show when={customSource() || scenario() === 'custom'}>
            <button type="button" class="lab-custom-scenario" aria-pressed={scenario() === 'custom'} disabled={phase() === 'running' || !customSource()} onClick={() => selectScenario('custom')}>Custom</button>
          </Show>
        </div>
        <p>{scenarioDescription()}</p>
        <button class="lab-run-button" type="button" onClick={run} disabled={phase() === 'running'} aria-keyshortcuts="Control+Enter Meta+Enter">
          {phase() === 'running' ? 'Running…' : 'Run checks'}
        </button>
      </div>
      <div class="lab-layout">
        <div class="lab-source">
          <div class="lab-panel-title">
            <h2><label htmlFor="lab-model">Model source</label></h2>
            <CopyButton code={source()} />
          </div>
          <div class="lab-editor">
            <pre class="lab-highlight" aria-hidden="true" ref={highlight}><code><For each={highlightedLines()}>{(line) => <span class="lab-line" innerHTML={line} />}</For></code></pre>
            <textarea
              id="lab-model"
              ref={editor}
              value={source()}
              rows={17}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              wrap="off"
              onInput={(event) => {
                const value = event.currentTarget.value;
                setSource(value);
                setCustomSource(value);
                setScenario('custom');
                setLoadedFromGuide(false);
              }}
              onScroll={(event) => {
                if (!highlight) return;
                highlight.scrollTop = event.currentTarget.scrollTop;
                highlight.scrollLeft = event.currentTarget.scrollLeft;
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void run();
                }
              }}
            >{initialSource}</textarea>
          </div>
          <div class="lab-run">
            <SelectBound label="Max states" options={[2, 16, 64, 128, 512]} value={maxStates()} onChange={setMaxStates} />
            <SelectBound label="Max depth" options={[1, 4, 12, 24, 64]} value={maxDepth()} onChange={setMaxDepth} />
          </div>
        </div>
        <Evidence
          result={lastRun()?.result}
          activePanel={activePanel()}
          setActivePanel={setActivePanel}
          phase={phase()}
          stale={stale()}
          error={error()}
          onGoToLine={goToLine}
          events={events()}
          simInputs={simInputs()}
          setSimInputs={setSimInputs}
          simBusy={simBusy()}
          onFire={fire}
          onCustomFire={fireCustom}
          onUndo={undo}
          onReset={resetSim}
          onRewind={rewind}
        />
      </div>
    </section>
  );
}
