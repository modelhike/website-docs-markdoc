import { createMemo, createSignal, createUniqueId, onCleanup, Show } from 'solid-js';
import { createLabSession } from '../lib/lab-session.mjs';
import { CopyButton } from './copy-button';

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

function Evidence(props) {
  const findings = () => props.result?.parse.diagnostics ?? [];
  const coverage = () => props.result?.parse.coverage ?? [];
  const unlowered = createMemo(() => coverage().filter(({ status }) => status === 'opaque' || status === 'unsupported'));
  return (
    <div class="lab-evidence" aria-busy={props.phase === 'running'}>
      <div class="lab-panel-title"><h2>Evidence</h2>{props.result && <CopyButton code={JSON.stringify(props.result, null, 2)} label="Copy JSON" />}</div>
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
              {!props.result.verification && <p>Resolve the diagnostics, then run verification.</p>}
            </section>
          )}
          <Show when={props.result.verification} keyed>{(report) => <VerificationResult report={report} />}</Show>
          {unlowered().length > 0 && <p class="lab-scope">{unlowered().length} coverage entries are opaque or unsupported. See the coverage details.</p>}
          <details class="lab-details">
            <summary>Model coverage</summary>
            <p>{props.result.parse.entities} entities · {props.result.parse.flows} flows · {props.result.parse.transitions} transitions</p>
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
  const [scenario, setScenario] = createSignal('baseline');
  const [maxStates, setMaxStates] = createSignal('64');
  const [maxDepth, setMaxDepth] = createSignal('12');
  const [lastRun, setLastRun] = createSignal(null);
  const [phase, setPhase] = createSignal('idle');
  const [error, setError] = createSignal(null);
  let editor;
  let connection;
  let running = false;
  let mounted = true;
  const options = () => `max_states=${maxStates()}\nmax_depth=${maxDepth()}`;
  const stale = () => Boolean(lastRun() && (lastRun().source !== source() || lastRun().options !== options()));

  onCleanup(() => {
    mounted = false;
    connection?.close();
    connection = undefined;
  });

  function selectScenario(value) {
    setScenario(value);
    setLastRun(null);
    setError(null);
    if (value === 'unguarded') setSource(initialSource.replaceAll(' {urgency >= 0}', ''));
    else if (value === 'unknown') setSource(initialSource.replace('Reference@Requester', 'Reference@Requesterr'));
    else setSource(initialSource);
  }

  async function run() {
    if (running) return;
    running = true;
    const snapshot = source();
    const bounds = options();
    setPhase('running');
    setError(null);
    setLastRun(null);
    try {
      connection ??= createLabSession();
      const result = await connection.check(snapshot, bounds);
      if (mounted) setLastRun({ source: snapshot, options: bounds, result });
    } catch (failure) {
      connection?.close();
      connection = undefined;
      if (mounted) setError(failure.message);
    } finally {
      running = false;
      if (mounted) setPhase('idle');
    }
  }

  function goToLine(line) {
    const lines = source().split('\n');
    const offset = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
    editor.focus();
    editor.setSelectionRange(offset, offset + (lines[line - 1]?.length ?? 0));
    editor.scrollTop = Math.max(0, (line - 3) * parseFloat(getComputedStyle(editor).lineHeight));
  }

  return (
    <section class="model-lab" aria-label="Interactive ModelHike editor">
      <div class="lab-controls">
        <div class="lab-scenarios" aria-label="Example models" role="group">
          {scenarios.map(([value, title]) => <button type="button" aria-pressed={scenario() === value} disabled={phase() === 'running'} onClick={() => selectScenario(value)}>{title}</button>)}
        </div>
        <p>{scenarios.find(([value]) => value === scenario())?.[2] || 'Custom source. Select a preset to restore an example.'}</p>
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
          <textarea
            id="lab-model"
            ref={editor}
            value={source()}
            rows={17}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            wrap="off"
            onInput={(event) => { setSource(event.currentTarget.value); setScenario(null); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void run();
              }
            }}
          >{initialSource}</textarea>
          <div class="lab-run">
            <SelectBound label="Max states" options={[2, 16, 64, 128, 512]} value={maxStates()} onChange={setMaxStates} />
            <SelectBound label="Max depth" options={[1, 4, 12, 24, 64]} value={maxDepth()} onChange={setMaxDepth} />
          </div>
        </div>
        <Evidence result={lastRun()?.result} phase={phase()} stale={stale()} error={error()} onGoToLine={goToLine} />
      </div>
    </section>
  );
}
