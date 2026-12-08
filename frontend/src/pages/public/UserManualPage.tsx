import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/components/AuthContext'
import { resolveTier, tierColor, tierLabel } from '@/services/Roles'


interface ManualSection {
  id: string
  icon: string
  title: string
  summary: string
  content: React.ReactNode
}


const RULES: { code: string; severity: 'UNSAFE' | 'WARNING' | 'SAFE'; desc: string }[] = [
  { code: 'UNINITIALIZED_READ',     severity: 'WARNING', desc: 'Variable may be read before a value is assigned.' },
  { code: 'ARRAY_OOB',              severity: 'UNSAFE',  desc: 'Array index provably exceeds the declared size (constant bounds).' },
  { code: 'NULL_DEREF',             severity: 'UNSAFE',  desc: 'Pointer dereferenced after being assigned NULL / nullptr.' },
  { code: 'DIV_BY_ZERO',            severity: 'UNSAFE',  desc: 'Divisor is a literal 0 or an expression proven to evaluate to 0.' },
  { code: 'USE_AFTER_FREE',         severity: 'UNSAFE',  desc: 'Memory accessed after delete / free on the same control flow path.' },
  { code: 'MEMORY_LEAK',            severity: 'WARNING', desc: 'new / malloc with no matching delete / free on at least one exit path.' },
  { code: 'UNUSED_VARIABLE',        severity: 'WARNING', desc: 'Variable declared and assigned but never read.' },
  { code: 'SHADOWED_IDENTIFIER',    severity: 'WARNING', desc: 'Inner scope redeclares an identifier from an outer scope.' },
  { code: 'IMPLICIT_NARROWING',     severity: 'WARNING', desc: 'Wider type assigned to a narrower type without an explicit cast.' },
  { code: 'UNREACHABLE_CODE',       severity: 'WARNING', desc: 'Statement follows return/break/continue with no label in between.' },
  { code: 'RECURSIVE_NO_BASE_CASE', severity: 'WARNING', desc: 'Recursion detected but every path recurses — likely stack overflow.' },
  { code: 'SAFE_LOOP_BOUND',        severity: 'SAFE',    desc: 'Loop bound is a constant or provably finite expression.' },
]

const RuleTable: React.FC = () => (
  <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, background: 'rgba(255,255,255,0.02)', borderRadius: 8, overflow: 'hidden' }}>
    <thead>
      <tr>
        <th style={{ textAlign: 'left', padding: '8px 12px', color: '#484f58', fontSize: 10, letterSpacing: 1, borderBottom: '1px solid #21262d' }}>RULE CODE</th>
        <th style={{ textAlign: 'left', padding: '8px 12px', color: '#484f58', fontSize: 10, letterSpacing: 1, borderBottom: '1px solid #21262d' }}>SEVERITY</th>
        <th style={{ textAlign: 'left', padding: '8px 12px', color: '#484f58', fontSize: 10, letterSpacing: 1, borderBottom: '1px solid #21262d' }}>FIRES WHEN</th>
      </tr>
    </thead>
    <tbody>
      {RULES.map(r => (
        <tr key={r.code}>
          <td style={{ padding: '8px 12px', color: '#e6edf3', borderBottom: '1px solid #161b22', whiteSpace: 'nowrap' }}>{r.code}</td>
          <td style={{ padding: '8px 12px', borderBottom: '1px solid #161b22' }}>
            <span style={{
              display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 700,
              background: r.severity === 'UNSAFE' ? 'rgba(248,81,73,0.12)' : r.severity === 'WARNING' ? 'rgba(255,167,38,0.12)' : 'rgba(76,175,80,0.12)',
              color:      r.severity === 'UNSAFE' ? '#f85149' : r.severity === 'WARNING' ? '#ffa726' : '#4caf50',
              border:    `1px solid ${r.severity === 'UNSAFE' ? 'rgba(248,81,73,0.35)' : r.severity === 'WARNING' ? 'rgba(255,167,38,0.35)' : 'rgba(76,175,80,0.35)'}`,
            }}>{r.severity}</span>
          </td>
          <td style={{ padding: '8px 12px', color: '#8b949e', borderBottom: '1px solid #161b22' }}>{r.desc}</td>
        </tr>
      ))}
    </tbody>
  </table>
)


const ROLES_MATRIX: { feature: string; tiers: Record<string, boolean> }[] = [
  { feature: 'Sandbox + CFG',                   tiers: { Guest: true,  Student: true,  Professional: true,  Admin: true  } },
  { feature: 'Tutorials',                       tiers: { Guest: true,  Student: true,  Professional: true,  Admin: true  } },
  { feature: 'User Manual',                     tiers: { Guest: true,  Student: true,  Professional: true,  Admin: true  } },
  { feature: 'Campaign quests',                 tiers: { Guest: false, Student: true,  Professional: true,  Admin: true  } },
  { feature: 'Progress report',                 tiers: { Guest: false, Student: true,  Professional: true,  Admin: true  } },
  { feature: 'Leaderboard',                     tiers: { Guest: true,  Student: true,  Professional: true,  Admin: true  } },
  { feature: 'Profile settings',                tiers: { Guest: false, Student: true,  Professional: true,  Admin: true  } },
  { feature: 'Request administrator access',    tiers: { Guest: false, Student: false, Professional: true, Admin: false } },
  { feature: 'Approve or reject access requests', tiers: { Guest: false, Student: false, Professional: false, Admin: true } },
  { feature: 'Admin Panel (management / live help)', tiers: { Guest: false, Student: false, Professional: false, Admin: true  } },
  { feature: 'System metrics',                  tiers: { Guest: false, Student: false, Professional: false, Admin: true  } },
  { feature: 'Global user data',                tiers: { Guest: false, Student: false, Professional: false, Admin: true  } },
]

const RolesMatrix: React.FC = () => (
  <div style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, background: 'rgba(255,255,255,0.02)', borderRadius: 8, overflow: 'hidden' }}>
      <thead>
        <tr>
          <th style={{ textAlign: 'left', padding: '10px 14px', color: '#484f58', fontSize: 10, letterSpacing: 1, borderBottom: '1px solid #21262d' }}>FEATURE</th>
          {['Guest', 'Student', 'Professional', 'Admin'].map(t => (
            <th key={t} style={{ textAlign: 'center', padding: '10px 14px', color: '#484f58', fontSize: 10, letterSpacing: 1, borderBottom: '1px solid #21262d' }}>{t}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ROLES_MATRIX.map(r => (
          <tr key={r.feature}>
            <td style={{ padding: '10px 14px', color: '#e6edf3', borderBottom: '1px solid #161b22' }}>{r.feature}</td>
            {['Guest', 'Student', 'Professional', 'Admin'].map(t => (
              <td key={t} style={{ textAlign: 'center', padding: '10px 14px', borderBottom: '1px solid #161b22' }}>
                {r.tiers[t]
                  ? <span style={{ color: '#4caf50', fontWeight: 700 }}>✓</span>
                  : <span style={{ color: '#484f58' }}>—</span>}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)


const Callout: React.FC<{ color: string; icon: string; title: string; children: React.ReactNode }> = ({ color, icon, title, children }) => (
  <div style={{
    background: `${color}0F`, border: `1px solid ${color}44`,
    borderLeft: `3px solid ${color}`, borderRadius: 8,
    padding: '12px 14px', margin: '10px 0', fontSize: 13, lineHeight: 1.7, color: '#c9d1d9',
  }}>
    <b style={{ color }}>{icon} {title}</b>{' '}{children}
  </div>
)

const DataTable: React.FC<{ headers: string[]; rows: (React.ReactNode)[][] }> = ({ headers, rows }) => (
  <div style={{ overflowX: 'auto', margin: '10px 0' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, background: 'rgba(255,255,255,0.02)', borderRadius: 8, overflow: 'hidden' }}>
      <thead>
        <tr>{headers.map(h => (
          <th key={h} style={{ textAlign: 'left', padding: '9px 12px', color: '#484f58', fontSize: 10, letterSpacing: 1, borderBottom: '1px solid #21262d' }}>{h}</th>
        ))}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => (
            <td key={j} style={{ padding: '9px 12px', color: '#c9d1d9', borderBottom: '1px solid #161b22' }}>{c}</td>
          ))}</tr>
        ))}
      </tbody>
    </table>
  </div>
)

const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd style={{
    background: '#21262d', border: '1px solid #30363d', borderBottom: '2px solid #30363d',
    borderRadius: 4, padding: '1px 6px', fontSize: 11, fontFamily: "'IBM Plex Mono', monospace",
    color: '#e6edf3',
  }}>{children}</kbd>
)


const SECTIONS: ManualSection[] = [
  {
    id: 'what-is',
    icon: '🧭',
    title: 'What CodeSense Is',
    summary: 'How CodeSense analyzes C++.',
    content: (
      <>
        <p>
          CodeSense is a <b>deterministic, rule-based C++ analyzer</b> in a
          gamified learning environment. It inspects your code without running
          it. Each result — <span style={{ color: '#4caf50' }}>SAFE</span>,{' '}
          <span style={{ color: '#ffa726' }}>WARNING</span>,{' '}
          <span style={{ color: '#f85149' }}>UNSAFE</span> — comes from checks
          applied to your program's abstract syntax tree (AST) and control-flow
          graph (CFG).
        </p>
        <p>
          On top of the analyzer sit: a <b>flowchart-to-C++ Build Mode</b>, a{' '}
          <b>Campaign</b> of XP-earning quests, a <b>Leaderboard</b>, an{' '}
          <b>Admin Panel</b> (ban / preview / maintenance), a{' '}
          <b>Notification bell</b> for system announcements, and tier-based{' '}
          <b>Roles &amp; Access</b> control.
        </p>
        <Callout color="#4caf50" icon="✓" title="Traceable results">
          Each finding identifies the rule, the affected line, and the reason
          it was flagged.
        </Callout>
      </>
    ),
  },

  {
    id: 'quick-start',
    icon: '🚀',
    title: 'Quick Start (60 seconds)',
    summary: 'The shortest path from zero to your first verdict.',
    content: (
      <>
        <ol style={{ paddingLeft: 20, lineHeight: 2 }}>
          <li>Open <b>Dashboard → Sandbox</b>. Monaco loads with a starter snippet.</li>
          <li>Click the yellow <b>ANALYZE</b> button (top of the editor).</li>
          <li>
            Inspect <b>Lexical, Syntactic, Symbols, Math, and Logs</b> in the result panel.
            The control-flow graph has its own canvas. Build Mode also shows graph validation.
          </li>
          <li>
            Click any node in the <b>CFG</b> tab — the editor highlights the
            source line. Red edges mean a rule fired there.
          </li>
        </ol>
        <Callout color="#58a6ff" icon="💡" title="Tip:">
          The Dashboard's <b>Command Center → Quick Start</b> card restores your
          last analyzed snippet into the Sandbox editor, so you can resume
          mid-thought.
        </Callout>
      </>
    ),
  },

  {
    id: 'pipeline',
    icon: '⚙️',
    title: 'The Analysis Pipeline',
    summary: 'Five deterministic stages from source text to verdict.',
    content: (
      <>
        <DataTable
          headers={['#', 'STAGE', 'WHAT IT DOES', 'FAILS IF…']}
          rows={[
            ['1', <b>Lexer</b>,       'Splits source into tokens: keywords, identifiers, literals, operators.', 'Unterminated string / invalid char.'],
            ['2', <b>Parser</b>,      'Builds the AST. Every statement becomes a typed node.',                    'Unbalanced braces / missing semicolon → error with exact line + column.'],
            ['3', <b>Symbol table</b>,'Records every variable, function, and parameter with type + scope.',       'Duplicate declaration / use before declare (collected as WARNING).'],
            ['4', <b>CFG</b>,         'Connects statements by execution order. Loops become back-edges, if/else become branches.', 'Skipped if parser failed.'],
            ['5', <b>Rule engine</b>, 'Walks AST + CFG and fires each rule. Output: SafetyCheck[] with line numbers.', 'Never — it only reports; it does not crash your program.'],
          ]}
        />
        <Callout color="#a371f7" icon="ℹ" title="On top of the 5 stages:">
          The backend also computes <b>cognitive complexity</b> and{' '}
          <b>cyclomatic complexity</b> scores (shown in the Math tab and saved
          with every report).
        </Callout>
      </>
    ),
  },

  {
    id: 'tabs',
    icon: '🔍',
    title: 'Analyzer Views',
    summary: 'What each tab shows and when to look at it.',
    content: (
      <>
        <DataTable
          headers={['TAB', 'WHAT IT SHOWS', 'LOOK HERE WHEN…']}
          rows={[
            [<b>🔤 Lexical</b>,    'Lexer output: every token with type, value, line, column.',         '…you suspect a typo changed a keyword into an identifier.'],
            [<b>🌳 Syntactic</b>,  'JSON tree of the parsed structure. Collapsible nodes.',             '…the parser ran but the code "looks wrong" — the AST shows what was actually parsed.'],
            [<b>🔣 Symbols</b>,    'Symbol table: declared type, scope, initialized flag.',             '…you need to confirm a variable\'s declared type or scope reach.'],
            [<b>🕸 CFG canvas</b>,  'Interactive flowchart of execution order using React Flow.',       '…you want to inspect branches and loops.'],
            [<b>Σ Math</b>,        'Cognitive + cyclomatic complexity, plus symbolic execution values.', '…you want hard metrics on code maintainability.'],
            [<b>📟 Logs</b>,       'Lexical, syntactic, semantic errors + warnings.',                   '…CFG is empty — parser failed; read the errors here first.'],
            [<b>✓ Validation</b>,  'Build Mode: blocking issues before C++ codegen.',                   '…GENERATE C++ is disabled and you need to know why.'],
          ]}
        />
      </>
    ),
  },

  {
    id: 'rules',
    icon: '📜',
    title: 'All Safety Rules',
    summary: 'Every rule that can fire, with severity and trigger condition.',
    content: (
      <>
        <p style={{ color: '#8b949e', fontSize: 13 }}>
          If your code isn't flagged, <b>none of the rules below matched</b>.
          These checks cover the supported grammar and analysis model. An unflagged
          program is not a guarantee of correctness or runtime safety.
        </p>
        <RuleTable />
        <Callout color="#f85149" icon="⚠" title="Read the findings before continuing.">
          UNSAFE identifies a detected hazard; WARNING identifies a potential issue.
          Campaign completion depends on the required lesson activities, not a source-code merge.
        </Callout>
      </>
    ),
  },

  {
    id: 'cfg',
    icon: '🕸',
    title: 'Control Flow Graph — Zoom, Pan, Lock',
    summary: 'How to navigate the graph and what the visual cues mean.',
    content: (
      <>
        <p>
          Every executable statement becomes a <b>node</b>. Conditions get two
          outgoing edges (<span style={{ color: '#4caf50' }}>true</span> /{' '}
          <span style={{ color: '#ff6b6b' }}>false</span>). Loops draw a
          back-edge to their condition. Recursion shows up as a cycle.
        </p>
        <DataTable
          headers={['VISUAL', 'MEANING']}
          rows={[
            [<span style={{ color: '#42a5f5' }}>● Blue terminator</span>,        'Start / End node — always exactly one Start in a valid graph.'],
            [<span style={{ color: '#ffa726' }}>◆ Orange diamond</span>,        'Decision — will have true/false outgoing edges.'],
            [<span style={{ color: '#e040fb' }}>◇ Purple diamond (Junction)</span>, 'Merge point after if / switch / try-catch branches — auto-generated.'],
            [<span style={{ color: '#26c6da' }}>● Teal circle (Connector)</span>,   'On-page reference — auto-generated for break / continue statements.'],
            [<span style={{ color: '#ffca28' }}>⬠ Yellow pentagon (Off-page)</span>,'Cross-page continuation/reference, not a function-call shape.'],
            [<span style={{ color: '#ab47bc' }}>▭ Purple rectangle (Predefined)</span>,'Function/subroutine/helper call — auto-generated from C++ call expressions.'],
            [<span style={{ color: '#4caf50' }}>Green edge (animated)</span>,   'Path you have already visited by clicking its source node.'],
            [<span style={{ color: '#ff4444' }}>Red pulsing edge</span>,        'A rule fired on the target node — click it to jump to the source line.'],
            [<span style={{ color: '#64b5f6' }}>Blue edge</span>,                'Default, unvisited path.'],
          ]}
        />
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 18, marginBottom: 6 }}>Canvas controls</h4>
        <DataTable
          headers={['ACTION', 'HOW']}
          rows={[
            ['Zoom in / out',    <>Mouse-wheel · pinch · <Kbd>+</Kbd> / <Kbd>−</Kbd> in the bottom-right control strip.</>],
            ['Pan the canvas',   'Click + drag on empty space (disabled when Locked).'],
            ['Move a node',      'Click + drag the node (disabled when Locked, or always in Analyze mode).'],
            ['Fit all to view',  'Bottom-right Controls → the centering icon.'],
            ['Lock / Unlock',    <>Bottom-left <b>🔓 UNLOCKED ↔ 🔒 LOCKED</b> pill. Freezes drag + pan; <b>zoom still works</b>.</>],
            ['Edit a node',      'Double-click (Build Mode only).'],
            ['Label an edge',    'Double-click the edge — useful for decision true/false.'],
            ['Delete selection', <><Kbd>Backspace</Kbd> while a node or edge is selected (Build Mode only).</>],
          ]}
        />
        <Callout color="#e3b341" icon="⚠" title="Large-graph guardrails:">
          The visualiser warns at <b>200+ nodes</b> (yellow banner) and hard-caps
          at <b>1,000 rendered nodes</b>. Duplicate IDs are deduplicated and
          edges pointing to deleted nodes are dropped before rendering, so a
          malformed CFG payload will degrade gracefully instead of crashing.
        </Callout>
      </>
    ),
  },

  {
    id: 'build-mode',
    icon: '🧩',
    title: 'Build Mode — Flowchart → C++',
    summary: 'A canvas-first workspace for drawing logic and generating readable C++.',
    content: (
      <>
        <p>
          Toggle <b>Build Flowchart</b> in the Sandbox header. The canvas becomes
          the main workspace, and the generated output/manual sit in the side
          rail. Collapse that rail when you want maximum drawing room.
        </p>
        <Callout color="#58a6ff" icon="?" title="Quick in-canvas help:">
          Use the <b>? GUIDE</b> button inside the canvas for a small tutorial,
          sentence examples, and a shape cheat sheet without leaving Build Mode.
        </Callout>

        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 14, marginBottom: 6 }}>Recommended workflow</h4>
        <DataTable
          headers={['STEP', 'ACTION', 'WHY IT HELPS']}
          rows={[
            ['1', 'Add Start, then the main steps, then End.', 'The validator needs one clear entry and exit.'],
            ['2', 'Use Process for variables/math, Input for cin, Output for cout, Decision for conditions.', 'Shape choice tells the generator what kind of C++ to emit.'],
            ['3', 'Double-click each node and type C++ or a simple sentence.', 'The generator accepts beginner-friendly English for common actions.'],
            ['4', 'Connect each node in execution order.', 'Code generation follows the connected path from Start.'],
            ['5', 'Let decision edges auto-label true/false, or double-click an edge to edit it.', 'Branch labels decide which block becomes if and else.'],
            ['6', 'Click Generate C++, then Load & Analyze.', 'This sends the produced code through the normal analyzer tabs.'],
          ]}
        />

        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 18, marginBottom: 6 }}>Human sentences the generator understands</h4>
        <DataTable
          headers={['TYPE THIS', 'C++ GENERATED']}
          rows={[
            [<code>create integer age equals 18</code>, <code>int age = 18;</code>],
            [<code>create text full name equals Ada Lovelace</code>, <code>string fullName = "Ada Lovelace";</code>],
            [<code>set total to price plus tax</code>, <code>total = price + tax;</code>],
            [<code>increase score by 10</code>, <code>score += 10;</code>],
            [<code>ask for user age</code>, <code>cin &gt;&gt; userAge;</code>],
            [<code>print too young</code>, <code>cout &lt;&lt; "too young" &lt;&lt; endl;</code>],
            [<code>if user age is greater than 17</code>, <code>if (userAge &gt; 17)</code>],
          ]}
        />

        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 14, marginBottom: 6 }}>The twelve ISO 5807 shapes</h4>
        <DataTable
          headers={['SHAPE', 'NAME', 'USED FOR / AUTO-GENERATED FROM']}
          rows={[
            [<span style={{ color: '#42a5f5' }}>◯</span>, 'Terminator',        'Start / End. Every graph needs exactly one Start and at least one End.'],
            [<span style={{ color: '#4caf50' }}>▭</span>, 'Process',           'Assignments, expressions, general statements.'],
            [<span style={{ color: '#ffa726' }}>◆</span>, 'Decision',          'if / while / for conditions. Must have true/false outgoing edges.'],
            [<span style={{ color: '#64b5f6' }}>▱</span>, 'I/O',               'Generic output — defaults to cout.'],
            [<span style={{ color: '#ab47bc' }}>▭</span>, 'Predefined',        'Function/subroutine/helper call. Auto-generated from C++ function-call expressions.'],
            [<span style={{ color: '#26c6da' }}>●</span>, 'Connector',         'On-page reference. Auto-generated for break / continue statements.'],
            [<span style={{ color: '#ffca28' }}>⬠</span>, 'Off-page Connector','Cross-page continuation/reference, not a function-call shape.'],
            [<span style={{ color: '#ef5350' }}>▭</span>, 'Document',          'Write to file / generate a report.'],
            [<span style={{ color: '#ff7043' }}>▱</span>, 'Manual Input',      'cin / user input.'],
            [<span style={{ color: '#78909c' }}>◗</span>, 'Delay',             'sleep_for / wait.'],
            [<span style={{ color: '#66bb6a' }}>⚉</span>, 'Database',          'Array / vector / map access.'],
            [<span style={{ color: '#e040fb' }}>◇</span>, 'Junction',          'Merge point after if/switch/try branches. Auto-generated from analysis.'],
          ]}
        />

        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 18, marginBottom: 6 }}>Validator rules (all 11)</h4>
        <p style={{ color: '#8b949e', fontSize: 12 }}>
          The validator runs before code generation. Errors block output because
          the graph structure is ambiguous. Warnings still allow generation and
          usually mean the generator will use a label, default, or safe comment.
        </p>
        <DataTable
          headers={['CODE', 'SEVERITY', 'TRIGGER']}
          rows={[
            ['EMPTY_GRAPH',               'error',   'Canvas has no nodes.'],
            ['NO_START_NODE',             'error',   'No terminator labelled Start.'],
            ['MULTIPLE_START_NODES',      'error',   'More than one Start — ambiguous entry.'],
            ['NO_END_NODE',               'error',   'No terminator that isn\'t Start.'],
            ['ISOLATED_NODES',            'error',   'Nodes with zero edges — dropped by the generator.'],
            ['UNREACHABLE_NODES',         'error',   'Nodes not reachable from Start via forward traversal.'],
            ['START_NOT_CONNECTED',       'error',   'Start has no outgoing edge.'],
            ['END_NOT_CONNECTED / END_HAS_OUTGOING_EDGE', 'error', 'End has no inbound, or has outbound edges.'],
            ['DECISION_NO_EDGES / SINGLE / UNLABELLED / DUPLICATE', 'error', 'Decision missing both branches, or labels not "true" / "false".'],
            ['DEAD_END_NODES',            'error',   'Non-terminator node with no outgoing edge — execution stuck.'],
            ['DANGLING_EDGES',            'error',   'Edge points to a node that was deleted.'],
            ['DECISION_EMPTY_CONDITION', 'error', 'Decision text is empty, placeholder, or malformed.'],
            ['MISSING_NODE_CODE / NODE_CODE_FROM_LABEL', 'warning', 'Executable node has no code field; generation uses the label, default statement, or safe comment.'],
          ]}
        />
      </>
    ),
  },

  {
    id: 'campaign',
    icon: '⚔️',
    title: 'Campaign, Quests & XP',
    summary: 'How gamification works — and where your XP actually comes from.',
    content: (
      <>
        <p>
          Campaign is a sequence of <b>quests</b> grouped by phase:{' '}
          <b>beginner → intermediate → advanced</b>. Each quest has objectives,
          starter code, and a list of hints with an XP cost per hint used.
        </p>
        <DataTable
          headers={['EARN XP BY', 'AMOUNT']}
          rows={[
            ['Completing a quest',              'Base XP defined on the quest (varies).'],
            ['Completing without hints',        'Configured quest reward, subject to the remaining level cap.'],
            ['Using one or more hints',         '25 XP per revealed hint, capped at 50% of the completion reward.'],
            ['Completing a retake',             '20 XP base reward, subject to hints and the remaining level cap.'],
            ['Running a sandbox analysis',      'Tracked as activity (no XP, but counts toward achievements).'],
          ]}
        />
        <Callout color="#ffa726" icon="⚔" title="Quest flow:">
          Campaign page → pick phase → pick quest → read the lesson → complete
          all required activities. Quests can include multiple choice, matching,
          ordering, balloon pop, and code fill. XP is saved on full completion.
        </Callout>
      </>
    ),
  },

  {
    id: 'ranks',
    icon: '🏆',
    title: 'Ranks, Titles & Unlocks',
    summary: 'Five ranks. XP unlocks the title; you choose which one to display.',
    content: (
      <>
        <DataTable
          headers={['LEVEL', 'RANK', 'XP NEEDED', 'ICON']}
          rows={[
            ['1', <span style={{ color: '#8b949e', fontWeight: 700 }}>Squire</span>, '0',       '🛡️'],
            ['2', <span style={{ color: '#58a6ff', fontWeight: 700 }}>Knight</span>, '5,000',   '⚔️'],
            ['3', <span style={{ color: '#a371f7', fontWeight: 700 }}>Lord</span>,   '20,000',  '🌟'],
            ['4', <span style={{ color: '#e3b341', fontWeight: 700 }}>Duke</span>,   '75,000',  '👑'],
            ['5', <span style={{ color: '#ffd700', fontWeight: 700 }}>King</span>,   '250,000', '🔱'],
          ]}
        />
        <Callout color="#4caf50" icon="🎨" title="Cosmetic, not locked:">
          Everyone starts as Squire. As you cross an XP threshold, the next
          title unlocks. You can display any already-unlocked title — pick it
          in <b>Profile → Settings → Displayed Title</b>. A level-5 King can
          still wear the Squire title if they want to throw off the
          leaderboard.
        </Callout>
      </>
    ),
  },

  {
    id: 'achievements',
    icon: '🏅',
    title: 'Achievement Badges',
    summary: 'Twelve badges across four rarities. Criteria are explicit.',
    content: (
      <>
        <DataTable
          headers={['BADGE', 'RARITY', 'REQUIREMENT']}
          rows={[
            ['🌱 First Boot',        <span style={{ color: '#8b949e' }}>Common</span>,    'Join CodeSense.'],
            ['🔬 First Analysis',    <span style={{ color: '#8b949e' }}>Common</span>,    'Run 1 sandbox analysis.'],
            ['⚗️ Lab Regular',       <span style={{ color: '#8b949e' }}>Common</span>,    'Run 10 sandbox analyses.'],
            ['🧪 Code Scientist',    <span style={{ color: '#58a6ff' }}>Rare</span>,     'Run 25 sandbox analyses.'],
            ['🔭 Master Analyst',    <span style={{ color: '#a371f7' }}>Epic</span>,     'Run 50 sandbox analyses.'],
            ['⚔️ First Quest',       <span style={{ color: '#8b949e' }}>Common</span>,    'Complete 1 quest.'],
            ['🛡️ Quest Knight',      <span style={{ color: '#58a6ff' }}>Rare</span>,     'Complete 5 quests.'],
            ['🏆 Quest Champion',    <span style={{ color: '#a371f7' }}>Epic</span>,     'Complete 10 quests.'],
            ['⚔️ Rising Knight',     <span style={{ color: '#8b949e' }}>Common</span>,    'Earn 5,000 XP.'],
            ['🌟 Noble Lord',        <span style={{ color: '#58a6ff' }}>Rare</span>,     'Earn 20,000 XP.'],
            ['👑 Grand Duke',        <span style={{ color: '#a371f7' }}>Epic</span>,     'Earn 75,000 XP.'],
            ['🔱 Legendary King',    <span style={{ color: '#ffc107' }}>Legendary</span>, 'Earn 250,000 XP.'],
          ]}
        />
      </>
    ),
  },

  {
    id: 'profile',
    icon: '👤',
    title: 'Profile Settings',
    summary: 'Five tabs, avatar crop, password change, and sign out.',
    content: (
      <>
        <DataTable
          headers={['TAB', 'CONTAINS']}
          rows={[
            [<b>📋 Overview</b>,    'Animated XP progress bar, 4 stat chips (XP, analyses, quests, rank), About (member since, email).'],
            [<b>🏅 Achievements</b>, 'All 12 badges with rarity + progress bar. Locked badges are dimmed.'],
            [<b>📈 Activity</b>,    'Merged timeline of recent reports + completed quests, sorted by date. Click the icon to see details.'],
            [<b>⚙️ Settings</b>,    'Displayed title picker (unlocked titles only), user type, password change, and sign out.'],
            [<b>📚 Learn</b>,       '5-step rank progression path + how-to-earn-XP cheat sheet.'],
          ]}
        />
        <p>Student profiles receive guidance about lessons and Campaign practice. Professional profiles receive guidance about Sandbox analysis and independent practice. The welcome page and opening tour step use this preference. Signup opens the Home Dashboard, where you choose a learning mode. Change your preference under Settings; both learning modes remain available, and teaching permissions are managed separately.</p>
        <p>Professional accounts can choose <b>Request admin access</b> from the dashboard account menu, submit a reason and check their request status. Existing administrators review requests under <b>Admin Panel → Admin Notifications</b> and record a decision note. Approval grants full administrator access; rejection keeps existing permissions. After approval, use the request page’s <b>Open Admin Panel</b> link to load the updated permissions. Only one request can be pending at a time.</p>
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 16, marginBottom: 6 }}>Avatar & banner</h4>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li>Click the banner to replace it. JPG/PNG/WEBP under <b>2 MB</b>.</li>
          <li>Click the avatar → circular crop modal. Drag to position, scroll or use the slider to zoom, hit <b>✓ Apply</b>.</li>
          <li>Avatars are stored as <b>WebP at 92% quality</b> in the Supabase <code>Avatars</code> bucket under <code>{`{userId}/avatar.webp`}</code>.</li>
        </ul>
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 16, marginBottom: 6 }}>Password change</h4>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li>Your current password is verified and the new password is sent to Supabase Auth over HTTPS. Never share it in support chat.</li>
          <li>Minimum 8 characters, confirmed with a match field.</li>
        </ul>
        <Callout color="#58a6ff" icon="ℹ" title="Ending your session:">
          Use Sign Out in Profile settings or Log Out in the dashboard menu.
          Signing out does not delete your account or saved progress.
        </Callout>
      </>
    ),
  },

  {
    id: 'leaderboard',
    icon: '🎖',
    title: 'Leaderboard',
    summary: 'Global rankings in personal practice and separate section standings.',
    content: (
      <>
        <p>
          In <b>personal practice</b>, the leaderboard shows global player rankings.
          Its realtime updates depend on the deployment configuration. The controls
          below apply to that global view. With a section selected, this page shows
          that section’s students and section XP instead; use Refresh standings to
          reload it. Switch to personal practice from the profile menu to return
          to the global leaderboard.
        </p>
        <DataTable
          headers={['CONTROL', 'BEHAVIOUR']}
          rows={[
            ['Stats strip',      'Total players, average XP, top XP, active today (last 24h).'],
            ['Sort dropdown',    'Highest XP · Highest Level · Most Active · Recently Joined.'],
            ['Filter chips',     'Everyone · 🎓 Students · 💼 Professionals (uses user_type column).'],
            ['Podium',           'Top 3 visual (only when sorted by XP, page 0, no filter). Click any avatar → detail modal.'],
            ['Search',           'Debounced 300ms, case-insensitive, ilike match on playername.'],
            ['Row click',        'Opens a player detail modal: XP progress bar, 3 stat cards, last-active time, online indicator (< 30 min).'],
            ['Share Rank',       'Copies a formatted rank card to the clipboard.'],
            ['Pagination',       '20 per page with first/prev/5-numbered/next/last controls (disabled during search).'],
          ]}
        />
      </>
    ),
  },

  {
    id: 'classrooms',
    icon: '🏫',
    title: 'Sections and student records',
    summary: 'Join a class, watch teaching lessons, revisit recordings and examples, and manage section records.',
    content: (
      <>
        <p>When classrooms are enabled, open the dashboard profile menu and choose <b>Sections &amp; records</b>. New section invitations have six letters and numbers and accept either uppercase or lowercase entry. Existing 32-character invitations remain valid. Enter the complete invitation shared by your professor. Each new section starts campaign progress, XP and analysis counts fresh. Records from earlier sections and personal practice remain separate.</p>
        <p>Choose <b>Open section</b> to use its learning environment. Its leaderboard contains students from that section. The profile menu shows the selected environment and offers <b>Switch to personal practice</b>, where the global leaderboard remains available.</p>
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 16, marginBottom: 6 }}>Professor and administrator access</h4>
        <p>Professionals can press <b>Switch to Professor mode</b> in the dashboard profile menu or Sections &amp; student records, then press it again to return to Professional mode and personal practice. Stop and save any live lesson first. Owned sections and student records remain available when professor mode is enabled again. An administrator can also grant professor access to an existing player account. Professors manage their own sections without global administrator privileges. Students can join sections and review permitted records.</p>
        <DataTable headers={['ACTION', 'RESULT']} rows={[
          ['Create fresh section', 'Professor or administrator: enter a block name and academic term, then share its invitation code with the intended students. Sections use the shared lesson library.'],
          ['Preserve', 'Section manager: archive the section and retain its records and standings for viewing. New enrollment and activity saves stop. Archive and Preserve describe the same action.'],
          ['Delete', 'Section manager: delete recorded lessons first, then type the exact section name to confirm permanent removal of enrollments, progress, XP, standings and saved analyses. This cannot be undone.'],
          ['Review records', 'Open an earlier or preserved section to view its standings and permitted saved records. Professors can review their students; students can open their own saved section records.'],
          ['Manage XP & leaderboard', 'Authorized professors: set a student’s section XP, hide or show them in the section leaderboard, and record a reason. Level and rank update from XP. Recent adjustments are listed in the dialog. Personal records and other sections stay separate.'],
          ['Remove enrollment', 'Remove a student from the active section while preserving their saved section records. Removed students no longer appear in the student leaderboard. This does not delete their account.'],
        ]} />
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 16, marginBottom: 6 }}>Live lessons, recordings and examples</h4>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li><b>Professors:</b> open Sandbox or Campaign in the selected classroom, expand <b>Start live lesson &amp; recording</b>, enter a title and optionally include your microphone. Choose the screen or tab to teach from. Campaign teaching examples open theory only. Use <b>Demonstrate mini-games with sample content</b> to show the controls with unrelated food and picnic examples. Demonstrations do not earn XP or save student progress.</li>
          <li>Successful Sandbox analyses during the lesson are saved as examples. In Campaign, choose <b>Save this Campaign example</b> to share the lesson material.</li>
          <li><b>Students:</b> open <b>Teaching</b> or <b>Live lessons &amp; recordings</b>, then select a live lesson to watch the professor. Later, expand <b>Video replay</b> or <b>Saved teaching examples</b> to revisit the video, reopen code in Sandbox or open the Campaign activity.</li>
          <li>Recording parts play in order after you start playback. The first saved part appears after about one minute or when the professor stops. Professors should use <b>Stop &amp; save recording</b> and keep the tab open until saving finishes.</li>
          <li>The environment, recording controls, video players and examples can be minimized. Minimizing keeps a live connection or replay running; pause a replay first if you want it to stop. Examples are collapsed and paged ten at a time.</li>
          <li>Capture targets Full HD at 30 fps. The professor's source, devices and connection determine the detail and smoothness students actually receive.</li>
        </ul>
        <p>For classroom managers, <b>Progress</b> shows learning insights and Campaign topics to review. Students see their own learning progress. Use <b>Home</b> to return to the dashboard.</p>
        <p>Separate sections organize learning records while sharing the same service capacity. They do not guarantee faster processing or unlimited simultaneous users. Preserve retains data in storage; Delete leaves student accounts, personal records and other sections separate.</p>
      </>
    ),
  },

  {
    id: 'dashboard',
    icon: '🏠',
    title: 'Home Dashboard & Command Center',
    summary: 'The layout map of your hub.',
    content: (
      <>
        <DataTable
          headers={['ZONE', 'WHAT IT DOES']}
          rows={[
            ['🔍 Search bar',          'Unified search across actions, players, quests, and your own reports (300ms debounce, AbortController-guarded).'],
            ['🔔 Bell',                'Notification dropdown with unread badge (pulsing). See §🔔 Notifications.'],
            ['👤 Profile dropdown',    'Quick Start · Profile Image · Announcements · Progress · Tutorials · User Manual · Patch Notes · Welcome Tour · Sections & records when enabled · Switch to personal practice when a section is selected · Request admin access for Professionals without admin access · Admin Panel for admins · Log Out.'],
            ['Hero',                   'Personalised greeting with your current rank.'],
            ['Mode Cards',             'Sandbox · Campaign Mode (Campaign is locked for guests).'],
            ['🎯 Command Center',      'Quick Start (reloads last snippet) · Tutorials link · 3 stat chips · Recent Project History · User Manual / Progress shortcuts.'],
            ['🏆 Leaderboard mini',    'Top 10 by XP with your rank highlighted; button to full leaderboard.'],
          ]}
        />
      </>
    ),
  },

  {
    id: 'notifications',
    icon: '🔔',
    title: 'Notifications & Announcements',
    summary: 'How the bell and the announcements system talk to each other.',
    content: (
      <>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li>The bell fetches the <b>10 most recent</b> announcements and subscribes to realtime changes (new inserts appear without refresh).</li>
          <li>A red pulsing badge shows unread count (capped at 99).</li>
          <li>Opening the bell marks displayed items read. "Mark all read" updates read status; "Clear read" dismisses read items.</li>
          <li>Signed-in notification receipts synchronize through the account database. Guest choices are stored in the current browser.</li>
          <li>"View all announcements →" opens a full modal with the complete history.</li>
        </ul>
        <DataTable
          headers={['PRIORITY', 'COLOUR', 'USED FOR']}
          rows={[
            [<span style={{ color: '#64b5f6' }}>ℹ️ Info</span>,       'Blue',   'General news, new features.'],
            [<span style={{ color: '#4caf50' }}>✅ Success</span>,     'Green',  'Resolved incidents, launches.'],
            [<span style={{ color: '#ffa726' }}>⚠️ Warning</span>,     'Orange', 'Upcoming maintenance, degraded service.'],
            [<span style={{ color: '#f85149' }}>🚨 Critical</span>,    'Red',    'Immediate issues — you should read this now.'],
          ]}
        />
      </>
    ),
  },

  {
    id: 'admin',
    icon: '🛡',
    title: 'Admin Panel & Moderation',
    summary: 'What admins can do — and what guardrails protect against mistakes.',
    content: (
      <>
        <p>
          The Admin Panel (<code>/admin</code>) uses Bootstrap-based Tabler UI
          on a white theme, loaded from CDN only while the panel is open.
        </p>
        <DataTable
          headers={['TAB', 'DOES']}
          rows={[
            [<b>Dashboard</b>,     '4 KPI cards (Total / Not Banned / Banned / Admins) + last 10 audit entries.'],
            [<b>Users</b>,         'Paged user list with server-side search + filter. Per-row actions: Progress Snapshot · Live Preview & Help · Ban/Unban · Make/Revoke Admin.'],
            [<b>Admin Notifications</b>, 'One board for password-recovery and administrator-access requests. Pending counts refresh every minute and when the admin returns to the tab. Review history remains visible. Admin-access approval grants that permission; password-recovery approval produces a private reset link after identity verification.'],
            [<b>Audit Logs</b>,   'The latest 100 admin audit entries, with admin name, target, details, and timestamp.'],
            [<b>Maintenance</b>,  'Block non-admin use site-wide while keeping admin sign-in available, and edit the message.'],
            [<b>Announcements</b>,'Create / delete announcements with priority + pin. Appears instantly in the notification bell.'],
            [<b>Quest Builder</b>, 'Create and manage campaign lessons, PDF text imports, hints, activities and rewards.'],
            [<b>Analyzer Studio</b>, 'Review supported topics, use guided language options and ready-made examples, test a draft, and publish it. Raw grammar is under Advanced. Backups & restore offers previous published versions, the CodeSense default, and downloaded backup import/export.'],
          ]}
        />
        <p>Analyzer Studio changes parser grammar within the installed analysis engine’s supported scope. Grammar edits alone do not add OOP, template analysis or new semantic capabilities. Those require development and validation. Campaign lessons and activities are edited separately in Quest Builder; publishing grammar does not generate teaching content.</p>
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 16, marginBottom: 6 }}>Progress preview and live help</h4>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li><b>Progress Snapshot</b> opens a read-only profile and learning-progress snapshot; it never swaps your login identity and does not show a live screen.</li>
          <li><b>Live Preview &amp; Help</b> sends a request to the learner. They choose <b>Share this tab</b>, select the CodeSense browser tab and confirm approval before sharing starts.</li>
          <li>Once approved, the admin sees the learner's real tab and can point, click, scroll, and replace the focused text field. The learner sees the cursor and can stop at any time.</li>
          <li>Video, cursor actions and chat use a direct encrypted WebRTC connection. Capture targets Full HD at 30 fps, preserving the tab's aspect ratio. A smaller source or a limited connection can reduce received quality; zero latency is not guaranteed.</li>
          <li>The quality line reports received resolution, frame rate, network round trip and average video buffer. Network round trip is not the complete screen-to-screen delay. <b>View size</b> and <b>Fullscreen</b> enlarge the viewer without increasing captured detail.</li>
          <li>Use the chat to talk during help. Hiding chat preserves the conversation and connection. Choose <b>End session</b>, or let the learner choose <b>Stop sharing and control</b>, to finish. Live help is not saved as a video recording.</li>
          <li>Passwords, secret codes, file inputs, and external links are not remotely controlled. Live help requires the support database setup and updated frontend and backend. Both participants should refresh after an update; use current desktop Chrome or Edge. Ask the deployment maintainer to check network connectivity if a session cannot connect.</li>
        </ul>
        <Callout color="#f85149" icon="🔐" title="Schema health:">
          If a table or column is missing in your Supabase DB, a red banner at
          the top of the Admin Panel lists the exact problem. Writes also
          verify <code>.select('id')</code> returns a row — a silent 0-row
          result (typical RLS failure) is surfaced as an error toast instead of
          a fake "success".
        </Callout>
      </>
    ),
  },

  {
    id: 'maintenance',
    icon: '🚧',
    title: 'Maintenance Mode',
    summary: 'DB-driven flag that shows a global banner to every user.',
    content: (
      <>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li>Backed by the <code>system_settings</code> table (keys <code>maintenance_mode</code> and <code>maintenance_message</code>).</li>
          <li>When enabled, non-admin use is blocked with the configured maintenance message.</li>
          <li>Administrator sign-in and account recovery remain available.</li>
          <li>Admins see a "Disable Maintenance" button directly on the banner.</li>
          <li>Upsert uses <code>onConflict: 'key'</code> so the toggle actually updates in place instead of inserting duplicates.</li>
        </ul>
      </>
    ),
  },

  {
    id: 'tiers',
    icon: '🔐',
    title: 'Roles & Access Matrix',
    summary: 'Tier-based feature gating — exactly what each tier can see.',
    content: (
      <>
        <p>
          Tiers are computed once in <code>services/Roles.ts</code> via{' '}
          <code>resolveTier()</code>. Admin wins over all other tiers.
        </p>
        <RolesMatrix />
      </>
    ),
  },

  {
    id: 'security',
    icon: '🔒',
    title: 'Signup, CAPTCHA & Ban Handling',
    summary: 'How the system keeps bots out and bad actors out.',
    content: (
      <>
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 4, marginBottom: 6 }}>Signup bot defences (three layers)</h4>
        <DataTable
          headers={['LAYER', 'WHAT IT DOES']}
          rows={[
            ['Google reCAPTCHA v3', 'A fresh token is checked by the signed Supabase registration hook. The backend validates the site, signup action, score and expiration.'],
            ['Honeypot',        'A hidden text field positioned at left: -9999px. Humans never see it; bots auto-fill it → blocked.'],
            ['Timing gate',     'Submissions within 4 seconds of form mount are rejected as automated.'],
          ]}
        />
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 16, marginBottom: 6 }}>Email and secret codes</h4>
        <p>Use an email address you can access. The form checks its format, and Supabase email confirmation establishes inbox access when enabled. Secret codes require at least eight characters and must fit Supabase’s 72-byte limit. Spaces and passphrases are allowed. Signup and recovery show live requirements, confirmation matching and Show/Hide controls. Common and known breached passwords are rejected on submission; password changes in Profile Settings use the same policy.</p>
        <p>The breach lookup sends only a five-character hash prefix to the free Pwned Passwords service. If verification fails after retrying, submission is blocked. Supabase Free enforces the configured minimum length but does not provide native breached-password protection; direct Auth API calls can bypass the application’s breach checks.</p>
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 16, marginBottom: 6 }}>Privacy (Philippine DPA / RA 10173)</h4>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li>Signup requires agreement to the Data Privacy Policy. Its policy dialog includes acknowledgments for collection, processing, rights and retention.</li>
          <li>Lists every piece of data collected, third parties, retention period, and your eight data-subject rights.</li>
          <li>Appeal email: <code>privacy@codesense.app</code>.</li>
        </ul>
        <h4 style={{ color: '#e6edf3', fontSize: 14, marginTop: 16, marginBottom: 6 }}>Ban behaviour</h4>
        <ul style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li>Admin bans set <code>is_banned=true</code>, <code>ban_reason</code>, <code>banned_at</code>.</li>
          <li>Login detects the ban, signs the session out immediately, and throws <code>ACCOUNT_BANNED: {`<reason>`}</code>.</li>
          <li>The login page parses that error and opens a <b>formal suspension modal</b> with icon, reason, and appeal instructions — no generic "invalid credentials" leak.</li>
        </ul>
        <Callout color="#a371f7" icon="🛡" title="Row Level Security (RLS):">
          The <code>users</code> table needs read and update policies that allow
          authenticated administrators to manage accounts. The live-help
          session tables and private Realtime policies must also be installed.
          If a policy blocks an action, the Admin Panel reports the failure.
        </Callout>
      </>
    ),
  },

  {
    id: 'tutorials',
    icon: '🎓',
    title: 'Tutorials (Interactive Quests)',
    summary: 'The five guided walkthroughs built into the app.',
    content: (
      <>
        <DataTable
          headers={['#', 'TUTORIAL', 'DIFFICULTY', 'MINUTES']}
          rows={[
            ['1', 'Your First Analysis',           <span style={{ color: '#4caf50' }}>Beginner</span>,     '5'],
            ['2', 'Catch an Uninitialised Read',   <span style={{ color: '#4caf50' }}>Beginner</span>,     '6'],
            ['3', 'Spot an Out-of-Bounds Access',  <span style={{ color: '#ffa726' }}>Intermediate</span>, '7'],
            ['4', 'Draw a Flowchart, Generate C++',<span style={{ color: '#ffa726' }}>Intermediate</span>,'10'],
            ['5', 'Navigating a Large CFG',        <span style={{ color: '#f85149' }}>Advanced</span>,     '5'],
          ]}
        />
        <Callout color="#58a6ff" icon="💾" title="Progress persists:">
          Step completion is stored in <code>localStorage</code> key{' '}
          <code>cs-tutorial-progress-v1</code>. You can close the tab and come
          back; the dashboard card shows <i>IN PROGRESS</i> vs <i>✓ DONE</i>.
        </Callout>
      </>
    ),
  },

  {
    id: 'shortcuts',
    icon: '⌨️',
    title: 'Keyboard Shortcuts & Tips',
    summary: 'Fastest paths through common tasks.',
    content: (
      <>
        <DataTable
          headers={['ACTION', 'SHORTCUT / TIP']}
          rows={[
            ['Close a modal',              <><Kbd>Esc</Kbd></>],
            ['Search the dashboard',       <>Click the search bar, type anything. Results fade in without scrolling.</>],
            ['Delete a node or edge',      <><Kbd>Backspace</Kbd> with it selected (Build Mode only).</>],
            ['Multi-select nodes',         <>Hold <Kbd>Shift</Kbd> while clicking.</>],
            ['Zoom without moving nodes',  <>Click 🔒 <b>LOCK</b> first, then scroll-wheel.</>],
            ['Resume last snippet',        'Dashboard → Command Center → Quick Start.'],
            ['Copy your rank card',        'Leaderboard → Your Rank banner → "📋 Share Rank".'],
            ['Mark all notifications read','🔔 dropdown → top-right link.'],
          ]}
        />
      </>
    ),
  },

  {
    id: 'account-recovery',
    icon: '🔑',
    title: 'Recover a forgotten secret code',
    summary: 'Request administrator help and use a private reset link.',
    content: (
      <>
        <ol style={{ paddingLeft: 20, lineHeight: 1.9 }}>
          <li>On the login page, choose <b>Forgot your secret code?</b></li>
          <li>Enter your player name and registered email to request administrator help. Contact an administrator through your existing school or support channel and provide your player name.</li>
          <li>An administrator reviews the request in <b>Admin Notifications</b>, verifies your identity and privately provides a reset link. No reset email is sent.</li>
          <li>Open the recovery link on the intended CodeSense site. Enter and confirm a unique secret code of at least 8 characters, within 72 bytes. Spaces and passphrases are allowed; common and known breached passwords are rejected.</li>
          <li>After the update succeeds, sign in using your player name and new secret code.</li>
        </ol>
        <p>If a link is expired or already used, ask the original reviewer for another link. Administrators must use a known, trusted contact channel to deliver the link. The user chooses the new password; it is not shown to the admin. The application requests global sign-out after the change. A player-name sign-in configuration error still requires the maintainer to repair backend settings.</p>
      </>
    ),
  },

  {
    id: 'hosting-faq',
    icon: '🌐',
    title: 'Hosting FAQ',
    summary: 'Can the frontend and backend use one hosting service?',
    content: (
      <>
        <p><b>Yes.</b> A hosting service that supports the Node.js backend can serve the website and API under one domain. For example, the website could open at <code>codesense.university.edu</code> and API requests could use <code>codesense.university.edu/api/...</code>.</p>
        <p>The current project needs deployment changes first. A maintainer must configure the backend to serve the built frontend, handle direct page links and refreshes, and update the build commands, API address and authentication settings. The receiving professor would then use one website address.</p>
        <p>Supabase remains a separate connected service for the database, authentication and storage. Combining application hosting can simplify deployment management; performance still depends on hosting resources, service limits and the number of simultaneous students. Test the intended classroom workload before turnover.</p>
      </>
    ),
  },

  {
    id: 'troubleshooting',
    icon: '🛠',
    title: 'Troubleshooting',
    summary: "Things that look like bugs but usually aren't.",
    content: (
      <>
        <DataTable
          headers={['SYMPTOM', 'CAUSE / FIX']}
          rows={[
            [<b>CFG tab is empty after ANALYZE</b>,                          'Parser failed. Read the LOGS tab — a syntax error will be listed with line + column.'],
            [<b>"Analysis timed out"</b>,                                    'Request took &gt; 30 s or the tunnel cold-started. Retry — previous request is cancelled via AbortController.'],
            [<b>"Lock 🔒 froze my zoom"</b>,                                  'It doesn\'t. Lock only freezes node drag + pan. Scroll-wheel and ± controls still zoom.'],
            [<b>Generated C++ missing a branch</b>,                          'Your decision\'s outgoing edges aren\'t labelled. Double-click each edge and type "true" or "false".'],
            [<b>Ban succeeds but nothing happens</b>,                        'Supabase RLS silently denied the UPDATE. Admin Panel now catches this — see §🔒 Security for the required policies.'],
            [<b>Bell always shows 0 unread</b>,                              'No announcements table, or RLS blocks reads. The Admin Panel shows a red schema-issues banner when this happens.'],
            [<b>Progress Snapshot does not show a live screen</b>,           'It is a read-only progress view. Use Live Preview & Help and wait for the learner to approve sharing their CodeSense tab.'],
            [<b>Live help looks blurry or delayed</b>,                       'Check the received resolution and frame rate. Share a larger CodeSense tab, close other heavy apps or uploads, and check both connections. Enlarging the viewer cannot restore missing capture detail.'],
            [<b>Live help fails to connect after an update</b>,              'Refresh both administrator and learner pages and start a new approved session. The maintainer must deploy both the frontend and backend; restricted networks may need relay configuration.'],
            [<b>Avatar upload fails silently</b>,                            'File &gt; 2 MB or Supabase Storage bucket Avatars missing / misconfigured.'],
            [<b>"invalid login credentials" on a known account</b>,          'Either the password changed, or the account is banned (a formal suspension modal appears instead of this message).'],
            [<b>My rank isn\'t changing on leaderboard</b>,                   'Check that you are using the intended classroom or personal practice, then refresh the standings. Ask an administrator to check access if refresh fails.'],
          ]}
        />
      </>
    ),
  },
]


export const UserManualPage: React.FC = () => {
  const navigate = useNavigate()
  const { user, isGuest, isAuthenticated } = useAuth()
  const tier = resolveTier({ user, isGuest, isAuthenticated })
  const [openId, setOpenId] = useState<string>(SECTIONS[0].id)

  useEffect(() => {
    const els = [document.documentElement, document.body, document.getElementById('root')]
    const originals = els.map(el => el?.style.overflow ?? '')
    els.forEach(el => { if (el) el.style.overflow = 'auto' })
    return () => {
      els.forEach((el, i) => { if (el) el.style.overflow = originals[i] })
    }
  }, [])

  return (
    <>
    <style>{`
      @keyframes um-fadein { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
      @media (max-width: 768px) {
        .um-header { padding: 12px 14px !important; flex-wrap: wrap; gap: 8px; }
        .um-header-title { order: -1; width: 100%; justify-content: center; }
        .um-header-title span:last-child { font-size: 15px !important; }
        .um-grid { grid-template-columns: 1fr !important; gap: 14px !important; padding: 16px 14px !important; }
        .um-sidebar { position: static !important; display: flex; flex-wrap: wrap; gap: 6px; flex-direction: row; }
        .um-sidebar button { width: auto !important; flex: 0 0 auto; padding: 8px 12px !important; font-size: 11px !important; }
        .um-content { overflow-x: auto; }
        .um-content table { min-width: 500px; }
      }
    `}</style>
    <div style={{
      minHeight: '100vh', width: '100%',
      background: 'linear-gradient(135deg, #0d1117 0%, #1a1f2e 100%)',
      color: 'white', fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
    }}>
      <header data-testid="manual-page" className="um-header" style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '16px 32px', background: 'rgba(22,27,34,0.95)',
        borderBottom: '1px solid #21262d', position: 'sticky', top: 0, zIndex: 10,
        backdropFilter: 'blur(8px)',
      }}>
        <button onClick={() => navigate(isAuthenticated || isGuest ? '/home' : '/')} style={{ background: 'transparent', border: 'none', color: '#8b949e', cursor: 'pointer', fontSize: 14 }}>
          ← Back
        </button>
        <div className="um-header-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 22 }}>📘</span>
          <span style={{ color: '#e6edf3', fontSize: 18, fontWeight: 700 }}>User Manual</span>
        </div>
        <span style={{
          background: `${tierColor(tier)}18`, border: `1px solid ${tierColor(tier)}55`,
          color: tierColor(tier), padding: '4px 10px', borderRadius: 10,
          fontSize: 10, fontWeight: 800, letterSpacing: 1.2,
          fontFamily: "'IBM Plex Mono', monospace",
        }}>
          {tierLabel(tier)}
        </span>
      </header>

      <div className="um-grid" style={{
        maxWidth: 920, margin: '0 auto', padding: '32px 24px',
        display: 'grid', gridTemplateColumns: '220px 1fr', gap: 24,
      }}>
        <nav className="um-sidebar" style={{ position: 'sticky', top: 80, alignSelf: 'start' }}>
          <div style={{ color: '#484f58', fontSize: 10, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 10, padding: '0 8px' }}>
            Contents
          </div>
          {SECTIONS.map(s => (
            <button
              key={s.id}
              onClick={() => setOpenId(s.id)}
              style={{
                width: '100%', textAlign: 'left',
                background: openId === s.id ? 'rgba(76,175,80,0.1)' : 'transparent',
                border: 'none', borderLeft: `3px solid ${openId === s.id ? '#4caf50' : 'transparent'}`,
                color: openId === s.id ? '#4caf50' : '#8b949e',
                padding: '9px 14px',
                fontSize: 12, fontWeight: 600, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 8,
                transition: 'all 0.15s',
              }}
            >
              <span style={{ fontSize: 14 }}>{s.icon}</span>
              <span>{s.title}</span>
            </button>
          ))}
        </nav>

        {/* Mount the active section to restart its entrance animation. */}
        <main className="um-content">
          {SECTIONS.map(s => {
            if (s.id !== openId) return null
            return (
              <section
                key={s.id}
                id={s.id}
                style={{
                  background: 'rgba(22,27,34,0.9)', border: '1px solid #21262d',
                  borderRadius: 14, padding: '22px 24px', marginBottom: 16,
                  animation: 'um-fadein 0.25s ease',
                }}
              >
                <h2 style={{ color: '#e6edf3', fontSize: 20, fontWeight: 800, margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 22 }}>{s.icon}</span>{s.title}
                </h2>
                <div style={{ color: '#8b949e', fontSize: 12, marginBottom: 18, fontStyle: 'italic' }}>{s.summary}</div>
                <div style={{ color: '#c9d1d9', fontSize: 14, lineHeight: 1.75 }}>
                  {s.content}
                </div>
              </section>
            )
          })}
        </main>
      </div>

    </div>
    </>
  )
}

export default UserManualPage
