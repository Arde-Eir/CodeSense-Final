import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { analysisQuota } from '@/services/supabaseQuotaNotices'
import { learningProfileQuery, logSectionAnalysis } from '@/services/classrooms';
import { useClassroom, useLearningProfile } from '@/components/ClassroomState';
import { useClassroomTeaching } from '@/components/ClassroomTeachingState';
import { ClassroomTeachingControls } from '@/components/ClassroomTeachingControls';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import '@/layout.css';
import { CodeEditor } from '@/components/Editor/CodeEditor';
import { analyzeCode, cancelAnalysis } from '@/services/api';
import { FlowGraph } from '@/components/Visualizer/FlowGraph';
import { TokenDrawer } from '@/components/Visualizer/TokenDrawer';
import { TokenChart } from '@/components/Visualizer/TokenChart';
import { useAuth } from '@/components/AuthContext';
import { MagneticButton } from '@/components/MagneticButton';
import { ExitIcon } from '@/components/NavigationIcons';
import { DataIsolationService } from '@/services/DataIsolationService';
import { DatabaseService } from '@/services/DatabaseService';
import { getLevelProgress, getXPToNextLevel, getRank } from '@/types';
import type { AnalysisError, AnalysisResult, SymbolInfo } from '@/types';
import { ASTViewer } from '@/components/Visualizer/Astviewer';
import { MathTab } from '@/components/Visualizer/MathTab';
import { LogsTab } from '@/components/Visualizer/LogsTab';

type AppMode = 'analyze' | 'build';

interface LiveStats {
  totalXP: number;
  currentLevel: 1 | 2 | 3 | 4 | 5;
  sandboxRuns: number;
  rankName: string;
}

function analysisFailureFromError(error: unknown): AnalysisResult {
  const message = error instanceof Error ? error.message : String(error);
  const analysisError: AnalysisError = {
    type: 'semantic',
    severity: 'error',
    message: `Analysis request failed: ${message}`,
    line: 1,
  };

  return {
    success: false,
    tokens: [],
    ast: null,
    symbolTable: {},
    safetyChecks: [],
    explanations: [
      'Analysis did not complete. Review the error below, correct it, and analyze again. Your editor content is unchanged.',
      message,
    ],
    errors: [analysisError],
    warnings: [],
    cfg: { nodes: [], edges: [] },
    cognitiveComplexity: 0,
    symbolicExecution: [],
    cyclomaticComplexity: {
      score: 0,
      edges: 0,
      nodes: 0,
      rating: 'low',
      interpretation: 'Analysis did not complete.',
    },
    gamification: {
      xpEarned: 0,
      levelTitle: 'Squire',
      qualityBonus: 0,
    },
  };
}

const RANK_CONFIG = {
  1: { color: '#8b949e', icon: '🛡️', label: 'Squire' },
  2: { color: '#58a6ff', icon: '⚔️', label: 'Knight' },
  3: { color: '#a371f7', icon: '🌟', label: 'Lord'   },
  4: { color: '#e3b341', icon: '👑', label: 'Duke'   },
  5: { color: '#ffd700', icon: '🔱', label: 'King'   },
} as const;

const PlayerHUD: React.FC<{
  user: { id: string; playerName: string } | null;
  isGuest: boolean;
  liveStats: LiveStats | null;
  runFlash: boolean;
}> = ({ user, isGuest, liveStats, runFlash }) => {
  if (isGuest) return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', background: 'rgba(139,148,158,0.06)', border: '1px solid #2d333b', borderRadius: '8px' }}>
      <span style={{ fontSize: '15px' }}>👤</span>
      <div>
        <div style={{ color: '#8b949e', fontSize: '11px', fontWeight: '700', letterSpacing: '0.5px', fontFamily: 'IBM Plex Mono, monospace' }}>GUEST</div>
        <div style={{ color: '#484f58', fontSize: '10px' }}>Sign up to save progress</div>
      </div>
    </div>
  );

  if (!user || !liveStats) return (
    <div style={{ width: '180px', maxWidth: '100%', height: '36px', background: '#1c2128', border: '1px solid #2d333b', borderRadius: '8px', display: 'flex', alignItems: 'center', padding: '0 12px' }}>
      <div style={{ width: '100%', height: '6px', background: '#2d333b', borderRadius: '3px', animation: 'shimmer 1.2s ease-in-out infinite' }} />
    </div>
  );

  const rank = RANK_CONFIG[liveStats.currentLevel];
  const progress = getLevelProgress(liveStats.totalXP);
  const xpToNext = getXPToNextLevel(liveStats.totalXP);

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '10px',
      padding: '6px 12px 6px 8px',
      background: 'rgba(13,17,23,0.8)',
      border: `1px solid ${rank.color}33`,
      borderRadius: '10px',
      position: 'relative',
    }}>
      <div style={{
        width: '34px', height: '34px', borderRadius: '8px', flexShrink: 0,
        background: `${rank.color}18`, border: `1px solid ${rank.color}44`,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px',
      }}>
        {rank.icon}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '110px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ color: '#e6edf3', fontSize: '12px', fontWeight: '700', maxWidth: '80px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {user.playerName}
          </span>
          <span style={{ color: rank.color, fontSize: '9px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'IBM Plex Mono, monospace' }}>
            {rank.label}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{ flex: 1, height: '3px', background: 'rgba(255,255,255,0.07)', borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{ width: `${progress}%`, height: '100%', background: rank.color, borderRadius: '2px', transition: 'width 0.6s ease' }} />
          </div>
          <span style={{ color: '#484f58', fontSize: '9px', whiteSpace: 'nowrap', fontFamily: 'IBM Plex Mono, monospace' }}>
            {xpToNext === null ? 'MAX' : `${liveStats.totalXP} XP`}
          </span>
        </div>
      </div>
      <div style={{ width: '1px', height: '28px', background: '#2d333b', flexShrink: 0 }} />
      <div style={{ textAlign: 'center', flexShrink: 0 }}>
        <div style={{ color: '#3fb950', fontSize: '16px', fontWeight: '700', lineHeight: 1, fontFamily: 'IBM Plex Mono, monospace' }}>
          {liveStats.sandboxRuns}
        </div>
        <div style={{ color: '#484f58', fontSize: '9px', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'IBM Plex Mono, monospace' }}>RUNS</div>
      </div>
      {runFlash && (
        <div style={{ position: 'absolute', top: '-28px', right: '6px', color: '#58a6ff', fontSize: '11px', fontWeight: '700', animation: 'xpFloat 1.8s ease-out forwards', pointerEvents: 'none', whiteSpace: 'nowrap', fontFamily: 'IBM Plex Mono, monospace' }}>
          🔬 analyzed
        </div>
      )}
    </div>
  );
};

const ModeToggle: React.FC<{ mode: AppMode; onChange: (m: AppMode) => void }> = ({ mode, onChange }) => (
  <div style={{
    display: 'flex', gap: 0,
    background: '#0d1117',
    border: '1px solid #2d333b',
    borderRadius: '10px', padding: '3px',
  }}>
    {([
      { id: 'analyze' as AppMode, label: '🔍 Analyze Code',    color: '#3fb950' },
      { id: 'build'   as AppMode, label: '🎨 Build Flowchart', color: '#a371f7' },
    ]).map(({ id, label, color }) => (
      <button key={id} data-testid={`sandbox-mode-${id}`} onClick={() => onChange(id)} style={{
        padding: '7px 18px', borderRadius: '8px', border: 'none',
        fontSize: '12px', fontWeight: '700', cursor: 'pointer',
        letterSpacing: '0.3px', transition: 'all 0.2s',
        fontFamily: 'IBM Plex Sans, sans-serif',
        background: mode === id ? `${color}22` : 'transparent',
        color: mode === id ? color : '#484f58',
        boxShadow: mode === id ? `inset 0 0 0 1px ${color}55` : 'none',
      }}>
        {label}
      </button>
    ))}
  </div>
);

const SafetyBanner: React.FC<{ total: number; unsafe: number }> = ({ total, unsafe }) => {
  if (total === 0) return null;
  const allSafe = unsafe === 0;
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '12px',
      padding: '8px 16px',
      background: allSafe ? 'rgba(63,185,80,0.07)' : 'rgba(248,81,73,0.07)',
      borderBottom: `1px solid ${allSafe ? 'rgba(63,185,80,0.2)' : 'rgba(248,81,73,0.2)'}`,
      flexShrink: 0,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
        <span style={{ fontSize: '11px' }}>📍</span>
        <span style={{ color: '#8b949e', fontSize: '11px', fontFamily: 'IBM Plex Mono, monospace' }}>Nodes</span>
        <span style={{ color: '#e6edf3', fontSize: '13px', fontWeight: '700', fontFamily: 'IBM Plex Mono, monospace' }}>{total}</span>
      </div>
      <div style={{ width: '1px', height: '16px', background: '#2d333b' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
        <span style={{ fontSize: '11px' }}>{allSafe ? '✅' : '⚠️'}</span>
        <span style={{ color: '#8b949e', fontSize: '11px', fontFamily: 'IBM Plex Mono, monospace' }}>Safety</span>
        <span style={{ color: allSafe ? '#3fb950' : '#f85149', fontSize: '13px', fontWeight: '700', fontFamily: 'IBM Plex Mono, monospace' }}>
          {allSafe ? 'All clear' : `${unsafe} issue${unsafe > 1 ? 's' : ''}`}
        </span>
      </div>
      <div style={{ flex: 1, height: '4px', background: 'rgba(255,255,255,0.05)', borderRadius: '2px', overflow: 'hidden', maxWidth: '160px', marginLeft: 'auto' }}>
        <div style={{ width: `${((total - unsafe) / total) * 100}%`, height: '100%', background: allSafe ? '#3fb950' : '#f0883e', borderRadius: '2px', transition: 'width 0.5s ease' }} />
      </div>
    </div>
  );
};

const GeneratedCodeViewer: React.FC<{
  code: string;
  onLoadInEditor: (code: string) => void;
}> = ({ code, onLoadInEditor }) => {
  const [copied, setCopied] = useState(false);

  if (!code) return (
    <div className="placeholder-text">
      <div style={{ fontSize: '28px', marginBottom: '12px', opacity: 0.15 }}>⚡</div>
      <div style={{ color: '#484f58', marginBottom: '6px' }}>No code generated yet</div>
      <div style={{ color: '#2d333b', fontSize: '12px' }}>
        Build a flowchart → click <span style={{ color: '#a371f7' }}>⚡ GENERATE C++</span>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, gap: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '0 2px' }}>
        <span style={{ fontSize: '11px', color: '#a371f7', fontWeight: '700', letterSpacing: '0.5px', textTransform: 'uppercase', fontFamily: 'IBM Plex Mono, monospace' }}>⚡ Generated C++</span>
        <span style={{ marginLeft: 'auto', fontSize: '10px', color: '#484f58' }}>from flowchart</span>
      </div>
      <div style={{ flex: '1 1 auto', minHeight: 170, overflow: 'auto', background: '#010409', border: '1px solid rgba(163,113,247,0.2)', borderRadius: '8px', padding: '14px' }}>
        <pre style={{ margin: 0, fontSize: '12px', color: '#c9d1d9', fontFamily: 'IBM Plex Mono, monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: '1.8' }}>
          {code}
        </pre>
      </div>
      <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
        <button
          onClick={() => { navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }); }}
          style={{ flex: 1, padding: '9px', borderRadius: '8px', border: `1px solid ${copied ? 'rgba(63,185,80,0.5)' : 'rgba(163,113,247,0.4)'}`, background: copied ? 'rgba(63,185,80,0.1)' : 'rgba(163,113,247,0.08)', color: copied ? '#3fb950' : '#a371f7', fontSize: '12px', fontWeight: '700', cursor: 'pointer', transition: 'all 0.2s' }}>
          {copied ? '✓ Copied!' : '📋 Copy'}
        </button>
        <button
          data-testid="sandbox-load-generated"
          onClick={() => onLoadInEditor(code)}
          style={{ flex: 1, padding: '9px', borderRadius: '8px', border: '1px solid rgba(63,185,80,0.4)', background: 'rgba(63,185,80,0.08)', color: '#3fb950', fontSize: '12px', fontWeight: '700', cursor: 'pointer', transition: 'all 0.2s' }}>
          🔍 Load &amp; Analyze
        </button>
      </div>
    </div>
  );
};

const BUILD_MANUAL_STEPS = [
  { n: '01', title: 'Build one complete path', body: 'Start must reach End. Every branch should reconnect or finish cleanly.' },
  { n: '02', title: 'Write plain intent', body: 'Use simple C++-like sentences. The generator handles common verbs and comparisons.' },
  { n: '03', title: 'Choose the shape by purpose', body: 'Input reads values, Process changes values, Output prints, Decision branches.' },
  { n: '04', title: 'Generate, then verify', body: 'Generate C++, load it into the editor, then analyze the result like normal code.' },
]

const BUILD_MANUAL_SHAPES = [
  { label: 'Start / End', color: '#3fb950', use: 'program boundaries' },
  { label: 'Input', color: '#ff7043', use: 'cin or ask for' },
  { label: 'Process', color: '#58a6ff', use: 'math, assign, update' },
  { label: 'Output', color: '#e3b341', use: 'cout or print' },
  { label: 'Decision', color: '#a371f7', use: 'if, while, checks' },
]

const BUILD_MANUAL_PATTERNS = [
  'create integer score equals 0',
  'ask for name',
  'set total to price plus tax',
  'increase counter by 1',
  'if score is greater than or equal to 75',
  'print Passed',
]

const BuildModeManual: React.FC = () => (
  <div style={{
    padding: '14px',
    background: 'linear-gradient(180deg, rgba(163,113,247,0.09), rgba(13,17,23,0.72))',
    border: '1px solid rgba(163,113,247,0.28)',
    borderRadius: '12px',
    fontSize: '12px',
    color: '#8b949e',
    lineHeight: 1.55,
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)',
  }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
      <div>
        <div style={{ color: '#a371f7', fontWeight: 800, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, fontFamily: 'IBM Plex Mono, monospace' }}>
          Flowchart to Code
        </div>
        <div style={{ color: '#e6edf3', fontSize: 16, fontWeight: 800, marginTop: 2 }}>
          Quick Build Manual
        </div>
      </div>
      <div style={{
        color: '#d2a8ff',
        background: 'rgba(163,113,247,0.12)',
        border: '1px solid rgba(163,113,247,0.35)',
        borderRadius: 999,
        padding: '4px 8px',
        fontSize: 10,
        fontWeight: 800,
        whiteSpace: 'nowrap',
      }}>
        4-step loop
      </div>
    </div>

    <div style={{ display: 'grid', gap: 8 }}>
      {BUILD_MANUAL_STEPS.map(step => (
        <div key={step.n} style={{
          display: 'grid',
          gridTemplateColumns: '34px 1fr',
          gap: 10,
          padding: '10px',
          background: 'rgba(1,4,9,0.42)',
          border: '1px solid rgba(48,54,61,0.85)',
          borderRadius: 10,
        }}>
          <div style={{ color: '#a371f7', fontFamily: 'IBM Plex Mono, monospace', fontSize: 11, fontWeight: 900 }}>
            {step.n}
          </div>
          <div>
            <div style={{ color: '#e6edf3', fontSize: 12, fontWeight: 800, marginBottom: 3 }}>{step.title}</div>
            <div style={{ color: '#9aa7b5', fontSize: 12 }}>{step.body}</div>
          </div>
        </div>
      ))}
    </div>

    <div style={{ marginTop: 12 }}>
      <div style={{ color: '#58a6ff', fontWeight: 800, marginBottom: 8, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6 }}>
        Shape Cheat Sheet
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))', gap: 7 }}>
        {BUILD_MANUAL_SHAPES.map(shape => (
          <div key={shape.label} style={{
            padding: '8px 9px',
            background: 'rgba(1,4,9,0.5)',
            border: `1px solid ${shape.color}55`,
            borderRadius: 9,
          }}>
            <div style={{ color: shape.color, fontWeight: 800, fontSize: 11 }}>{shape.label}</div>
            <div style={{ color: '#8b949e', fontSize: 10, marginTop: 2 }}>{shape.use}</div>
          </div>
        ))}
      </div>
    </div>

    <div style={{ marginTop: 12, padding: 11, background: '#010409', border: '1px solid #21262d', borderRadius: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <div style={{ color: '#3fb950', fontWeight: 800, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6 }}>Sentence Patterns</div>
        <span style={{ color: '#484f58', fontSize: 10 }}>copy the style, not the exact words</span>
      </div>
      <div style={{ display: 'grid', gap: 5 }}>
        {BUILD_MANUAL_PATTERNS.map(pattern => (
          <code key={pattern} style={{
            display: 'block',
            color: '#9ecbff',
            background: 'rgba(88,166,255,0.06)',
            border: '1px solid rgba(88,166,255,0.12)',
            borderRadius: 7,
            padding: '6px 8px',
            fontSize: 11,
            lineHeight: 1.35,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}>
            {pattern}
          </code>
        ))}
      </div>
    </div>

    <div style={{ marginTop: 10, padding: '9px 10px', borderRadius: 9, background: 'rgba(227,179,65,0.08)', border: '1px solid rgba(227,179,65,0.2)', color: '#c9a646', fontSize: 11 }}>
      Tip: if Generate C++ is blocked, open the validation panel first. Fix red errors before warnings.
    </div>
  </div>
);

interface AccordionPanelProps {
  label: string;
  icon: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  height?: number | string;
  accentColor?: string;
  badge?: React.ReactNode;
  className?: string;
}

const HEADER_H = 46;

const AccordionPanel: React.FC<AccordionPanelProps> = ({
  label, icon, isOpen, onToggle, children, height, accentColor = '#3fb950', badge, className
}) => {
  const outerStyle: React.CSSProperties = isOpen
    ? height != null
      ? { height: typeof height === 'number' ? `${height}px` : height, flex: 'none', minHeight: 0 }
      : { flex: '1 1 0', minHeight: 0, overflow: 'hidden' }
    : { height: `${HEADER_H}px`, flex: 'none', minHeight: 0 };

  const cls = [className, isOpen ? 'accordion-open' : 'accordion-closed'].filter(Boolean).join(' ');

  return (
    <div className={cls} style={{
      display: 'flex',
      flexDirection: 'column',
      background: '#0d1117',
      border: `1px solid ${isOpen ? `${accentColor}30` : '#1c2128'}`,
      borderRadius: '10px',
      overflow: 'hidden',
      transition: 'border-color 0.2s, box-shadow 0.2s',
      boxShadow: isOpen ? `0 0 0 1px ${accentColor}10, 0 4px 24px rgba(0,0,0,0.3)` : 'none',
      ...outerStyle,
    }}>
      <button
        onClick={onToggle}
        style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          padding: '0 16px', height: `${HEADER_H}px`,
          background: isOpen ? `linear-gradient(90deg, ${accentColor}0d 0%, transparent 100%)` : 'transparent',
          border: 'none',
          borderBottom: isOpen ? `1px solid ${accentColor}20` : '1px solid transparent',
          cursor: 'pointer', width: '100%', textAlign: 'left',
          transition: 'background 0.2s', flexShrink: 0,
        }}
      >
        <div style={{ width: '3px', height: '18px', borderRadius: '2px', background: isOpen ? accentColor : '#2d333b', transition: 'background 0.2s', flexShrink: 0 }} />
        <span style={{ fontSize: '14px', flexShrink: 0 }}>{icon}</span>
        <span style={{ color: isOpen ? '#e6edf3' : '#8b949e', fontSize: '12px', fontWeight: '700', letterSpacing: '0.4px', fontFamily: 'IBM Plex Mono, monospace', textTransform: 'uppercase', flex: 1, transition: 'color 0.2s' }}>
          {label}
        </span>
        {badge && <div style={{ marginRight: '4px' }}>{badge}</div>}
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.25s ease', flexShrink: 0 }}>
          <path d="M3 5L7 9L11 5" stroke={isOpen ? accentColor : '#484f58'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {isOpen && (
        <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {children}
        </div>
      )}
    </div>
  );
};

export const SandboxPage = () => {
  const navigate = useNavigate();
  const isPreview = useLocation().pathname === '/sandbox/preview';
  const exitPath = isPreview ? '/' : '/home';
  const exitLabel = isPreview ? 'CodeSense — return to homepage' : 'CodeSense — return to dashboard';
  const { user: accountUser, isGuest } = useAuth();
  const user = useLearningProfile(accountUser);
  const { section, refreshSection } = useClassroom();
  const sectionId = section?.id ?? null;
  const teachingPreview = section?.can_manage === true;
  const teaching = useClassroomTeaching();
  const [teachingError, setTeachingError] = useState<string | null>(null);
  const editorRef = useRef<any>(null);
  const analysisRequestRef = useRef(0);

  useEffect(() => () => {
    analysisRequestRef.current += 1;
    cancelAnalysis();
  }, []);

  const [mode, setMode] = useState<AppMode>('analyze');
  const [code, setCode] = useState<string>(() => {
    try {
      const classroomExampleKey = `codesense-teaching-example:${user?.id}:${section?.id}`;
      const classroomExample = section ? sessionStorage.getItem(classroomExampleKey) : null;
      if (classroomExample !== null) { sessionStorage.removeItem(classroomExampleKey); return classroomExample; }
      const restored = isPreview || teachingPreview ? null : sessionStorage.getItem('cs-sandbox-restore');
      if (restored && restored.trim().length > 0) {
        sessionStorage.removeItem('cs-sandbox-restore');
        return restored;
      }
    } catch { /* sessionStorage may be unavailable */ }
    return `#include <iostream>
using namespace std;

int main() {
    int hp = 100;
    int damage = 0;
    cout<<"Hello,World!";
    // Safety Risk: Division by Zero
    int risk = hp / damage;
    while (hp > 0) {
        hp = hp - 10;
    }
    return 0;
}`;
  });

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [analysisRunKey, setAnalysisRunKey] = useState(0);
  const [isTokenDrawerOpen, setIsTokenDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('lexical');
  const [tabFullscreen, setTabFullscreen] = useState(false);
  const [editorFullscreen, setEditorFullscreen] = useState(false);
  const [builtCode, setBuiltCode] = useState('');
  const [buildRailOpen, setBuildRailOpen] = useState(true);
  const [buildRailWidth, setBuildRailWidth] = useState(440);
  const [buildOutputHeight, setBuildOutputHeight] = useState(420);
  const [liveStats, setLiveStats] = useState<LiveStats | null>(null);
  const [runFlash, setRunFlash] = useState(false);

  const [openPanels, setOpenPanels] = useState<{ editor: boolean; tabs: boolean }>({
    editor: true,
    tabs: false,
  });

  // The ratio is the fraction of the left column occupied by the editor.
  const containerRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(0.58);

  const bothOpen = openPanels.editor && openPanels.tabs;

  const handleResizerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const { top, height } = containerRef.current.getBoundingClientRect();
      setRatio(Math.min(0.85, Math.max(0.15, (e.clientY - top) / height)));
    };
    const onMouseUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, []);

  const handleBuildRailResizeMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (evt: MouseEvent) => {
      const viewport = window.innerWidth || 1200;
      const maxWidth = Math.min(720, viewport * 0.5);
      setBuildRailWidth(Math.min(maxWidth, Math.max(360, evt.clientX - 14)));
    };
    const onMouseUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, []);

  const handleBuildOutputResizeMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const startY = e.clientY;
    const startHeight = buildOutputHeight;
    const onMouseMove = (evt: MouseEvent) => {
      setBuildOutputHeight(Math.min(680, Math.max(320, startHeight + (evt.clientY - startY))));
    };
    const onMouseUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, [buildOutputHeight]);

  const togglePanel = (panel: 'editor' | 'tabs') => {
    setOpenPanels(prev => ({ ...prev, [panel]: !prev[panel] }));
  };

  const fetchLiveStats = useCallback(async () => {
    if (!user?.id || teachingPreview) return;
    try {
      const { data } = await learningProfileQuery(sectionId, 'totalxp, sandbox_runs').eq('id', user.id).single();
      if (data) {
        const rank = getRank(data.totalxp ?? 0);
        setLiveStats({ totalXP: data.totalxp ?? 0, currentLevel: rank.level, sandboxRuns: data.sandbox_runs ?? 0, rankName: rank.name });
      }
    } catch (err) { console.error('Failed to fetch live stats:', err); }
  }, [user?.id, sectionId, teachingPreview]);

  useEffect(() => { fetchLiveStats(); }, [fetchLiveStats]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (tabFullscreen) setTabFullscreen(false);
        if (editorFullscreen) setEditorFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [tabFullscreen, editorFullscreen]);

  const handleNodeClick = (line: number) => {
    if (!editorRef.current) return;
    const model = editorRef.current.getModel();
    if (model) {
      const lineCount = model.getLineCount();
      const targetLine = Math.min(Math.max(Math.trunc(line), 1), lineCount);
      const len = model.getLineContent(targetLine).length;
      editorRef.current.setSelection({ startLineNumber: targetLine, startColumn: 1, endLineNumber: targetLine, endColumn: len + 1 });
      editorRef.current.revealLineInCenterIfOutsideViewport(targetLine);
      editorRef.current.focus();
    }
  };

  const performAnalyzeSource = async (sourceCode: string) => {
    if (!user && !isGuest) return;
    const requestId = ++analysisRequestRef.current;
    (document.activeElement as HTMLElement | null)?.blur?.();
    setResult(null);
    setAnalysisRunKey(prev => prev + 1);
    setIsAnalyzing(true);
    setOpenPanels(prev => ({ ...prev, tabs: true }));
    if (window.innerWidth > 768) setRatio(0.55);

    let data: AnalysisResult | null = null;
    try {
      if (!isPreview && !teachingPreview) DataIsolationService.saveSandboxCode(isGuest ? null : user?.id || null, sourceCode, 'main.cpp');
      data = await analyzeCode(sourceCode, {
        currentLevel: liveStats?.currentLevel,
      });
      if (requestId !== analysisRequestRef.current) return;
      setResult(data);
      if (!data.success) setActiveTab('logs');
      if (data.success && isGuest && !isPreview) {
        DataIsolationService.saveGuestProgress({ sandboxProgress: { lastCode: sourceCode } });
      }
    } catch (err) {
      if (requestId !== analysisRequestRef.current) return;
      console.error('Analysis failed:', err);
      data = analysisFailureFromError(err);
      setResult(data);
      setActiveTab('logs');
    } finally {
      if (requestId === analysisRequestRef.current) {
        setIsAnalyzing(false);
        editorRef.current?.focus?.();
      }
    }

    if (data?.success && teachingPreview && teaching?.lesson) {
      try { await teaching.saveSource(sourceCode); setTeachingError(null); }
      catch (caught) { setTeachingError(`The analysis completed, but its classroom example could not be saved: ${caught instanceof Error ? caught.message : String(caught)}`); }
    }
    if (data?.success && user && !teachingPreview) {
      setLiveStats(prev => prev ? { ...prev, sandboxRuns: prev.sandboxRuns + 1 } : prev);
      setRunFlash(true);
      setTimeout(() => setRunFlash(false), 2200);
      const saved = sectionId === null
        ? DatabaseService.logSandboxRun(user.id, sourceCode, data.cognitiveComplexity ?? 0, data.symbolTable ?? {})
        : logSectionAnalysis(sectionId, crypto.randomUUID(), sourceCode, data.cognitiveComplexity ?? 0, data.symbolTable ?? {}).then(refreshSection);
      saved
        .then(() => fetchLiveStats())
        .catch(err => { console.error('DB log failed:', err); setResult(analysisFailureFromError(new Error(`Analysis completed, but the record could not be saved: ${err instanceof Error ? err.message : String(err)}`))); setActiveTab('logs'); });
    }
  };

  const handleCodeChange = (updatedCode: string): void => {
    if (updatedCode === code) return;
    analysisRequestRef.current += 1;
    cancelAnalysis();
    setCode(updatedCode);
    setResult(null);
    setIsAnalyzing(false);
  };

  const handleAnalyze = async () => {
    await performAnalyzeSource(code);
  };

  const handleLoadGeneratedCode = (generatedCode: string) => {
    setCode(generatedCode);
    setMode('analyze');
    setResult(null);
    void performAnalyzeSource(generatedCode);
  };

  const getSymbolList = (): SymbolInfo[] => {
    if (!result?.symbolTable) return [];
    return Array.isArray(result.symbolTable) ? result.symbolTable : Object.values(result.symbolTable);
  };
  const symbols = getSymbolList();

  const cfg = useMemo(() => result?.cfg ?? null, [result]);
  const safetyChecks = useMemo(() => result?.safetyChecks, [result]);
  const totalNodes  = cfg?.nodes?.length ?? 0;
  const unsafeCount = useMemo(
    () => safetyChecks?.filter(c => c.status === 'UNSAFE').length ?? 0,
    [safetyChecks]
  );
  const hasAnalysisErrors = result?.success === false;

  const TABS = [
    { id: 'lexical',   label: 'Lexical'   },
    { id: 'syntactic', label: 'Syntactic' },
    { id: 'symbols',   label: 'Symbols'   },
    { id: 'math',      label: 'Math'      },
    { id: 'logs',      label: 'Logs'      },
  ];

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-brand" role="button" tabIndex={0} onClick={() => navigate(exitPath)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(exitPath); } }} title={isPreview ? 'Return to Homepage' : 'Return to Dashboard'} aria-label={exitLabel}>
          <span className="brand-icon">📦</span>
          <span className="brand-text">CodeSense</span>
        </div>
        <div className="header-mode-toggle" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)' }}>
          <ModeToggle mode={mode} onChange={setMode} />
        </div>
        <div className="header-actions">
          <div className="sandbox-free-badge" style={{
            display: 'flex', alignItems: 'center', gap: '5px',
            padding: '4px 10px', borderRadius: '6px',
            background: 'rgba(88,166,255,0.08)', border: '1px solid rgba(88,166,255,0.2)',
            fontSize: '10px', color: '#58a6ff', fontFamily: 'IBM Plex Mono, monospace', fontWeight: '700',
          }}>
            🔬 {teachingPreview ? 'TEACHING PREVIEW' : isPreview ? 'SANDBOX PREVIEW' : 'FREE SANDBOX'} — No XP
          </div>
          {!isPreview && !teachingPreview && <div className="sandbox-hud-wrap">
            <PlayerHUD user={user} isGuest={isGuest} liveStats={liveStats} runFlash={runFlash} />
          </div>}
          <button type="button" className="exit-btn cs-nav-button cs-nav-button--exit" data-testid="sandbox-exit" aria-label={isPreview ? 'Exit preview to homepage' : 'Exit to dashboard'} onClick={() => navigate(exitPath)}><span>Exit</span><ExitIcon /></button>
        </div>
      </header>
      {section && <aside className="sandbox-classroom-context" data-testid="sandbox-classroom-context">
        <div><strong>{section.name}</strong><span>{teachingPreview ? teaching?.lesson ? 'Live teaching · Successful analyses are saved as classroom examples.' : 'Teaching workspace · Start a live recorded lesson to share with students.' : section.term}</span></div>
        <Link to="/classrooms" data-testid="sandbox-classroom-records">Classroom records →</Link>
      </aside>}
      <ClassroomTeachingControls />
      {teachingError && <p role="alert" className="classroom-error">{teachingError}</p>}

      <main
        className={`main-layout ${mode === 'build' ? 'build-layout' : ''} ${mode === 'build' && !buildRailOpen ? 'build-layout-rail-closed' : ''}`}
        style={mode === 'build' && buildRailOpen ? { gridTemplateColumns: `${buildRailWidth}px minmax(0, 1fr)` } : undefined}
      >

        {mode === 'analyze' && (<>
          <div
            ref={containerRef}
            className="left-column"
            style={{
              display: 'flex', flexDirection: 'column',
              padding: '12px 10px 12px 12px',
              overflow: 'hidden', minHeight: 0, height: '100%', gap: 0,
            }}
          >
            <AccordionPanel
              className="editor-section"
              label="Source Code"
              icon="📝"
              isOpen={openPanels.editor}
              onToggle={() => togglePanel('editor')}
              accentColor="#3fb950"
              height={bothOpen ? `${ratio * 100}%` : undefined}
              badge={
                <span style={{ fontSize: '9px', fontFamily: 'IBM Plex Mono, monospace', color: '#484f58', background: '#1c2128', border: '1px solid #2d333b', borderRadius: '4px', padding: '2px 6px', letterSpacing: '0.4px' }}>
                  main.cpp
                </span>
              }
            >
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '12px', minHeight: 0 }}>
                <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
                  <div className="editor-container" style={{ height: '100%' }}>
                    <CodeEditor code={code} onChange={handleCodeChange} onEditorMount={e => (editorRef.current = e)} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditorFullscreen(true)}
                    title="Fullscreen Editor"
                    style={{
                      position: 'absolute', bottom: '8px', right: '8px', zIndex: 10,
                      padding: '4px 10px', borderRadius: '6px',
                      border: '1px solid rgba(63,185,80,0.3)', background: 'rgba(13,17,23,0.85)',
                      color: '#3fb950', fontSize: '11px', fontWeight: '700', cursor: 'pointer',
                      fontFamily: 'IBM Plex Mono, monospace', letterSpacing: '0.4px',
                      display: 'flex', alignItems: 'center', gap: '5px',
                      backdropFilter: 'blur(4px)', transition: 'all 0.2s',
                    }}
                  >
                    ⛶ FULL
                  </button>
                </div>
                <div className="action-bar" style={{ marginTop: '10px', flexShrink: 0 }}>
                  <MagneticButton onClick={handleAnalyze} disabled={isAnalyzing} className="magnetic-button-wide" faceClassName="analyze-btn" data-testid="sandbox-analyze">
                    {isAnalyzing ? '⟳ Analyzing…' : 'ANALYZE CODE'}
                  </MagneticButton>
                  {!isGuest && !isPreview && (!teachingPreview || teaching?.lesson) && <SupabaseQuotaWarning id="sandbox-save-quota" notice={analysisQuota} />}
                </div>
              </div>
            </AccordionPanel>

            {bothOpen && (
              <div
                onMouseDown={handleResizerMouseDown}
                onDoubleClick={() => setRatio(0.5)}
                title="Drag to resize · Double-click to reset"
                style={{
                  flexShrink: 0, height: '10px', cursor: 'row-resize',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  borderTop: '1px solid #1e242c', borderBottom: '1px solid #1e242c',
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLDivElement).style.background = 'rgba(88,166,255,0.06)';
                  (e.currentTarget.firstChild as HTMLDivElement).style.background = 'rgba(88,166,255,0.6)';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLDivElement).style.background = 'transparent';
                  (e.currentTarget.firstChild as HTMLDivElement).style.background = 'rgba(88,166,255,0.2)';
                }}
              >
                <div style={{ display: 'flex', gap: '3px', alignItems: 'center', pointerEvents: 'none' }}>
                  {[...Array(5)].map((_, i) => (
                    <div key={i} style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'rgba(88,166,255,0.2)', transition: 'background 0.15s' }} />
                  ))}
                </div>
              </div>
            )}

            <AccordionPanel
              className="tabs-section"
              label="Analysis"
              icon="🔬"
              isOpen={openPanels.tabs}
              onToggle={() => togglePanel('tabs')}
              accentColor="#58a6ff"
              height={bothOpen ? `${(1 - ratio) * 100}%` : undefined}
              badge={
                result && (
                  <span data-testid="sandbox-analysis-status" data-status={hasAnalysisErrors ? 'error' : unsafeCount > 0 ? 'unsafe' : 'clear'} style={{
                    fontSize: '9px', fontFamily: 'IBM Plex Mono, monospace',
                    color: hasAnalysisErrors || unsafeCount > 0 ? '#f85149' : '#3fb950',
                    background: hasAnalysisErrors || unsafeCount > 0 ? 'rgba(248,81,73,0.1)' : 'rgba(63,185,80,0.1)',
                    border: `1px solid ${hasAnalysisErrors || unsafeCount > 0 ? 'rgba(248,81,73,0.3)' : 'rgba(63,185,80,0.3)'}`,
                    borderRadius: '4px', padding: '2px 6px',
                  }}>
                    {hasAnalysisErrors ? '✕ analysis failed' : unsafeCount > 0 ? `⚠ ${unsafeCount} issue${unsafeCount > 1 ? 's' : ''}` : '✓ clear'}
                  </span>
                )
              }
            >
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}>
                {hasAnalysisErrors && (
                  <p role="alert" data-testid="sandbox-analysis-error" style={{ color: '#f85149', padding: '10px 16px', overflowWrap: 'anywhere' }}>
                    Analysis failed. {result?.errors[0]?.message}
                  </p>
                )}
                <div className="tab-headers">
                  {TABS.map(({ id, label }) => (
                    <button key={id} data-testid={`sandbox-tab-${id}`} onClick={() => setActiveTab(id)} className={activeTab === id ? 'tab-link active' : 'tab-link'}>
                      {label}
                    </button>
                  ))}
                  {result && (
                    <button
                      onClick={() => setTabFullscreen(true)}
                      data-testid="sandbox-analysis-fullscreen"
                      title="View Fullscreen"
                      style={{
                        marginLeft: 'auto', marginRight: '8px', padding: '4px 10px', borderRadius: '6px',
                        border: '1px solid rgba(88,166,255,0.3)', background: 'rgba(88,166,255,0.08)',
                        color: '#58a6ff', fontSize: '11px', fontWeight: '700', cursor: 'pointer',
                        fontFamily: 'IBM Plex Mono, monospace', letterSpacing: '0.4px',
                        display: 'flex', alignItems: 'center', gap: '5px',
                        flexShrink: 0, whiteSpace: 'nowrap', transition: 'all 0.2s',
                      }}
                    >
                      ⛶ FULL
                    </button>
                  )}
                </div>
                <div className="tab-content" style={{ flex: 1, overflow: 'hidden', minHeight: 0 }}>
                  {activeTab === 'lexical' && (
                    <div className="tab-view-scroll">
                      {result?.tokens ? (
                        <div className="token-integration">
                          <TokenChart tokens={result.tokens} />
                          <div className="token-action-footer">
                            <button onClick={() => setIsTokenDrawerOpen(true)} className="view-all-tokens-btn">Open Token Drawer →</button>
                          </div>
                        </div>
                      ) : <div className="placeholder-text">Run analysis to view token distribution.</div>}
                    </div>
                  )}
                  {activeTab === 'syntactic' && (
                    <div className="tab-view-scroll">
                      {result?.ast ? <ASTViewer ast={result.ast} /> : <div className="placeholder-text">Run analysis to view AST.</div>}
                    </div>
                  )}
                  {activeTab === 'symbols' && (
                    <div className="tab-view-scroll">
                      {symbols.length > 0 ? (
                        <table className="symbol-table">
                          <thead><tr><th>Type</th><th>Variable</th><th style={{ textAlign: 'right' }}>Line</th></tr></thead>
                          <tbody>{symbols.map((s, i) => <tr key={i}><td className="symbol-type">{s.type}</td><td className="symbol-name">{s.name}</td><td className="symbol-line">{s.line}</td></tr>)}</tbody>
                        </table>
                      ) : <div className="placeholder-text">No symbols detected.</div>}
                    </div>
                  )}
                  {activeTab === 'math' && (
                    <div className="tab-view-scroll">
                      <MathTab safetyChecks={result?.safetyChecks} symbolicExecution={result?.symbolicExecution} />
                    </div>
                  )}
                  {activeTab === 'logs' && (
                    <div className="tab-view-scroll" style={{ height: '100%' }}>
                      <LogsTab explanations={result?.explanations} errors={result?.errors} warnings={result?.warnings} success={result?.success} cognitiveComplexity={result?.cognitiveComplexity} cyclomaticComplexity={result?.cyclomaticComplexity} />
                    </div>
                  )}
                </div>
              </div>
            </AccordionPanel>
          </div>

          <div className="right-column">
            <div className="section-title cfg-title">Control Flow Graph</div>
            {result?.success && cfg && <SafetyBanner total={totalNodes} unsafe={unsafeCount} />}
            <div className="visualizer-container">
              {result?.success && cfg ? (
                <FlowGraph key={analysisRunKey} cfg={cfg} safetyChecks={safetyChecks} onNodeClick={handleNodeClick} isDrawerOpen={isTokenDrawerOpen} />
              ) : (
                <div className="placeholder-msg">Run ANALYZE CODE to generate<br />the Control Flow Graph</div>
              )}
            </div>
          </div>
        </>)}

        {mode === 'build' && (<>
          <aside className={`build-side-rail ${buildRailOpen ? 'open' : 'closed'}`}>
            {buildRailOpen && (
              <div
                className="build-rail-resizer"
                onMouseDown={handleBuildRailResizeMouseDown}
                title="Drag to resize generated output and manual panel"
              />
            )}
            <button
              type="button"
              onClick={() => setBuildRailOpen(open => !open)}
              className="build-rail-toggle"
              title={buildRailOpen ? 'Collapse generated output and manual' : 'Open generated output and manual'}
            >
              {buildRailOpen ? '<' : '>'}
            </button>
            {buildRailOpen ? (
              <>
                <section className="editor-section build-output-section" style={{ flex: `0 0 ${buildOutputHeight}px` }}>
                  <div className="section-title build-title">Generated C++ Output</div>
                  <div className="editor-container build-code-container" style={{ padding: '16px', display: 'flex', flexDirection: 'column' }}>
                    <GeneratedCodeViewer code={builtCode} onLoadInEditor={handleLoadGeneratedCode} />
                  </div>
                </section>
                <div
                  className="build-output-resizer"
                  onMouseDown={handleBuildOutputResizeMouseDown}
                  onDoubleClick={() => setBuildOutputHeight(420)}
                  title="Drag to resize generated code preview. Double-click to reset."
                />
                <BuildModeManual />
              </>
            ) : (
              <div className="build-rail-collapsed-label">
                <span>Output</span>
                <span>Manual</span>
              </div>
            )}
          </aside>

          <div className="right-column build-canvas-column">
            <div className="section-title build-title">
              <span>Flowchart Canvas</span>
              <span style={{ marginLeft: 'auto', color: '#484f58', fontSize: 10, textTransform: 'none', letterSpacing: 0 }}>
                More room for building. Use the Guide button inside the canvas for quick help.
              </span>
            </div>
            <div className="visualizer-container">
              <FlowGraph onCodeGenerated={setBuiltCode} />
            </div>
          </div>
        </>)}
      </main>

      {mode === 'analyze' && (
        <TokenDrawer tokens={result?.tokens || []} isOpen={isTokenDrawerOpen} onClose={() => setIsTokenDrawerOpen(false)} />
      )}

      {tabFullscreen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(1,4,9,0.92)', backdropFilter: 'blur(6px)', display: 'flex', flexDirection: 'column', padding: '24px' }}
          onClick={(e) => { if (e.target === e.currentTarget) setTabFullscreen(false); }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#0d1117', border: '1px solid rgba(88,166,255,0.25)', borderRadius: '14px', overflow: 'hidden', boxShadow: '0 0 0 1px rgba(88,166,255,0.1), 0 32px 80px rgba(0,0,0,0.6)', minHeight: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', padding: '0 16px', height: '52px', borderBottom: '1px solid rgba(88,166,255,0.15)', background: 'linear-gradient(90deg, rgba(88,166,255,0.06) 0%, transparent 100%)', flexShrink: 0, gap: '6px' }}>
              <div style={{ width: '3px', height: '18px', borderRadius: '2px', background: '#58a6ff', flexShrink: 0 }} />
              <span style={{ fontSize: '14px', flexShrink: 0 }}>🔬</span>
              <div style={{ display: 'flex', gap: '2px', flex: 1, overflowX: 'auto' }}>
                {TABS.map(({ id, label }) => (
                  <button key={id} onClick={() => setActiveTab(id)} style={{ padding: '5px 14px', borderRadius: '6px', border: activeTab === id ? '1px solid rgba(88,166,255,0.45)' : '1px solid transparent', background: activeTab === id ? 'rgba(88,166,255,0.14)' : 'transparent', color: activeTab === id ? '#58a6ff' : '#484f58', fontSize: '11px', fontWeight: '700', cursor: 'pointer', fontFamily: 'IBM Plex Mono, monospace', letterSpacing: '0.4px', whiteSpace: 'nowrap', transition: 'all 0.15s', flexShrink: 0 }}>
                    {label}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: '10px', fontFamily: 'IBM Plex Mono, monospace', color: result?.success ? '#3fb950' : '#f85149', background: result?.success ? 'rgba(63,185,80,0.1)' : 'rgba(248,81,73,0.1)', border: `1px solid ${result?.success ? 'rgba(63,185,80,0.3)' : 'rgba(248,81,73,0.3)'}`, borderRadius: '5px', padding: '3px 8px', flexShrink: 0 }}>
                {result?.success ? '● PASS' : '● FAIL'}
              </span>
              <button type="button" onMouseDown={(e) => { e.stopPropagation(); setTabFullscreen(false); }} style={{ padding: '6px 16px', borderRadius: '7px', border: '1px solid rgba(248,81,73,0.4)', background: 'rgba(248,81,73,0.1)', color: '#f85149', fontSize: '12px', fontWeight: '700', cursor: 'pointer', fontFamily: 'IBM Plex Mono, monospace', letterSpacing: '0.3px', flexShrink: 0 }}>
                ✕ CLOSE
              </button>
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0, padding: '16px' }}>
              <div style={{ flex: 1, overflow: 'auto', minHeight: 0, height: '100%' }}>
                {activeTab === 'lexical' && (result?.tokens ? <div className="token-integration"><TokenChart tokens={result.tokens} /><div className="token-action-footer"><button onClick={() => { setTabFullscreen(false); setIsTokenDrawerOpen(true); }} className="view-all-tokens-btn">Open Token Drawer →</button></div></div> : <div className="placeholder-text">Run analysis to view token distribution.</div>)}
                {activeTab === 'syntactic' && (result?.ast ? <ASTViewer ast={result.ast} /> : <div className="placeholder-text">Run analysis to view AST.</div>)}
                {activeTab === 'symbols' && (symbols.length > 0 ? <table className="symbol-table"><thead><tr><th>Type</th><th>Variable</th><th style={{ textAlign: 'right' }}>Line</th></tr></thead><tbody>{symbols.map((s, i) => <tr key={i}><td className="symbol-type">{s.type}</td><td className="symbol-name">{s.name}</td><td className="symbol-line">{s.line}</td></tr>)}</tbody></table> : <div className="placeholder-text">No symbols detected.</div>)}
                {activeTab === 'math' && <MathTab safetyChecks={result?.safetyChecks} symbolicExecution={result?.symbolicExecution} />}
                {activeTab === 'logs' && <LogsTab explanations={result?.explanations} errors={result?.errors} warnings={result?.warnings} success={result?.success} cognitiveComplexity={result?.cognitiveComplexity} cyclomaticComplexity={result?.cyclomaticComplexity} />}
              </div>
            </div>
          </div>
        </div>
      )}

      {editorFullscreen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(1,4,9,0.92)', backdropFilter: 'blur(6px)', display: 'flex', flexDirection: 'column', padding: '24px' }}
          onClick={(e) => { if (e.target === e.currentTarget) setEditorFullscreen(false); }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#0d1117', border: '1px solid rgba(63,185,80,0.25)', borderRadius: '14px', overflow: 'hidden', boxShadow: '0 0 0 1px rgba(63,185,80,0.1), 0 32px 80px rgba(0,0,0,0.6)', minHeight: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', padding: '0 16px', height: '52px', borderBottom: '1px solid rgba(63,185,80,0.15)', background: 'linear-gradient(90deg, rgba(63,185,80,0.06) 0%, transparent 100%)', flexShrink: 0, gap: '10px' }}>
              <div style={{ width: '3px', height: '18px', borderRadius: '2px', background: '#3fb950', flexShrink: 0 }} />
              <span style={{ fontSize: '14px' }}>📝</span>
              <span style={{ color: '#e6edf3', fontSize: '12px', fontWeight: '700', letterSpacing: '0.5px', fontFamily: 'IBM Plex Mono, monospace', textTransform: 'uppercase', flex: 1 }}>Source Code — Full View</span>
              <span style={{ fontSize: '10px', fontFamily: 'IBM Plex Mono, monospace', color: '#8b949e', background: '#1c2128', border: '1px solid #2d333b', borderRadius: '5px', padding: '3px 8px', flexShrink: 0 }}>main.cpp</span>
              <button type="button" onMouseDown={(e) => { e.stopPropagation(); setEditorFullscreen(false); }} style={{ padding: '6px 16px', borderRadius: '7px', border: '1px solid rgba(248,81,73,0.4)', background: 'rgba(248,81,73,0.1)', color: '#f85149', fontSize: '12px', fontWeight: '700', cursor: 'pointer', fontFamily: 'IBM Plex Mono, monospace', letterSpacing: '0.3px', flexShrink: 0 }}>✕ CLOSE</button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <CodeEditor code={code} onChange={handleCodeChange} onEditorMount={e => (editorRef.current = e)} />
            </div>
            <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(63,185,80,0.15)', background: 'rgba(13,17,23,0.8)', flexShrink: 0, display: 'flex', gap: '10px' }}>
              <MagneticButton onClick={() => { setEditorFullscreen(false); handleAnalyze(); }} disabled={isAnalyzing} className="magnetic-button-wide" faceClassName="analyze-btn" data-testid="sandbox-fullscreen-analyze">
                {isAnalyzing ? '⟳ Analyzing…' : 'ANALYZE CODE'}
              </MagneticButton>
              {!isGuest && !isPreview && (!teachingPreview || teaching?.lesson) && <SupabaseQuotaWarning id="sandbox-fullscreen-save-quota" notice={analysisQuota} />}
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes xpFloat {
          0%   { opacity: 1; transform: translateY(0);    }
          70%  { opacity: 1; transform: translateY(-18px);}
          100% { opacity: 0; transform: translateY(-28px);}
        }
        @keyframes shimmer {
          0%, 100% { opacity: 0.3; }
          50%       { opacity: 0.8; }
        }
      `}</style>
    </div>
  );
};
