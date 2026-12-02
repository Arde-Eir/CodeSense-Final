import { learningProgressQuery } from '@/services/classrooms';
import { useClassroom, useLearningProfile } from '@/components/ClassroomState';
// Completing every quest in a phase unlocks the next; first_completed_at survives retakes.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/components/AuthContext';
import { supabase } from '@/services/supabase';
import type { Phase } from '@/types/campaign';
import { isCampaignPhase, levelForPhase, phaseForLevel } from '@/types/campaign';
import { CampaignHeader } from './CampaignHeader';

interface LevelCardConfig {
  id:        number;
  phase:     Phase;
  title:     string;
  subtitle:  string;
  blurb:     string;
  color:     string;
  glowColor: string;
  icon:      string;
}

const LEVELS: LevelCardConfig[] = [
  {
    id: 1, phase: 'beginner', title: 'LEVEL 1', subtitle: 'Beginner',
    blurb: 'Variables, I/O, basic control flow.',
    color: '#3fb950', glowColor: 'rgba(63,185,80,0.35)', icon: '🌱',
  },
  {
    id: 2, phase: 'intermediate', title: 'LEVEL 2', subtitle: 'Intermediate',
    blurb: 'Loops, functions, arrays, references.',
    color: '#e3b341', glowColor: 'rgba(227,179,65,0.35)', icon: '⚔️',
  },
  {
    id: 3, phase: 'advanced', title: 'LEVEL 3', subtitle: 'Advanced',
    blurb: 'Pointers, recursion, dynamic memory.',
    color: '#f85149', glowColor: 'rgba(248,81,73,0.35)', icon: '🔥',
  },
];

interface PhaseProgress {
  total:    number;
  finished: number;
}

type LevelStatus = 'locked' | 'next' | 'in-progress' | 'complete';

const CORE_PROGRESS: Record<string, PhaseProgress> = {
  beginner:     { total: 0, finished: 0 },
  intermediate: { total: 0, finished: 0 },
  advanced:     { total: 0, finished: 0 },
};

const emptyProgress = (): Record<string, PhaseProgress> => ({ ...CORE_PROGRESS });

interface LevelInfoRow {
  phase:        string;
  title:        string;
  subtitle:     string | null;
  description:  string | null;
  accent_color: string | null;
  banner_url:   string | null;
}

function hexToRgba(hex: string, alpha: number): string {
  const c = hex.replace('#', '');
  return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${alpha})`;
}

export const CampaignPage: React.FC = () => {
  const navigate = useNavigate();
  const { user: accountUser } = useAuth();
  const user = useLearningProfile(accountUser);
  const { section } = useClassroom();
  const sectionId = section?.id ?? null;

  const [visible,   setVisible]   = useState(false);
  const [progress,  setProgress]  = useState<Record<string, PhaseProgress>>(emptyProgress);
  const [progressLoaded, setProgressLoaded] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [levelInfo, setLevelInfo] = useState<Record<string, LevelInfoRow>>({});
  const [levelInfoError, setLevelInfoError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fetchLevelInfo = async () => {
      try {
        const { data, error } = await supabase
          .from('level_info')
          .select('phase, title, subtitle, description, accent_color, banner_url');
        if (cancelled) return;
        if (error) throw error;
        if (!data) throw new Error('The level details query returned no data.');
        const map: Record<string, LevelInfoRow> = {};
        for (const row of data) map[row.phase] = row as LevelInfoRow;
        setLevelInfo(map);
      } catch (error) {
        if (!cancelled) setLevelInfoError(`Campaign level details could not be loaded: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    fetchLevelInfo();
    return () => { cancelled = true; };
  }, []);

  const userXP = user?.totalXP ?? 0;

  const dynamicLevels = useMemo(() => {
    const levels = new Map<number, LevelCardConfig>();
    for (const level of LEVELS) levels.set(level.id, level);

    for (const phase of Object.keys(progress)) {
      if (!isCampaignPhase(phase)) continue;
      const id = levelForPhase(phase);
      if (!levels.has(id)) {
        levels.set(id, {
          id,
          phase: phaseForLevel(id),
          title: `LEVEL ${id}`,
          subtitle: `Custom Level ${id}`,
          blurb: 'New learning material and quests.',
          color: '#a371f7',
          glowColor: 'rgba(163,113,247,0.35)',
          icon: '◆',
        });
      }
    }

    for (const row of Object.values(levelInfo)) {
      if (!isCampaignPhase(row.phase)) continue;
      const id = levelForPhase(row.phase);
      if (!levels.has(id)) {
        levels.set(id, {
          id,
          phase: phaseForLevel(id),
          title: `LEVEL ${id}`,
          subtitle: row.title ?? `Custom Level ${id}`,
          blurb: row.description ?? 'New learning material and quests.',
          color: row.accent_color ?? '#a371f7',
          glowColor: row.accent_color ? hexToRgba(row.accent_color, 0.35) : 'rgba(163,113,247,0.35)',
          icon: '◆',
        });
      }
    }

    return Array.from(levels.values()).sort((a, b) => a.id - b.id);
  }, [levelInfo, progress]);

  useEffect(() => {
    const els = [document.documentElement, document.body, document.getElementById('root')];
    els.forEach(el => { if (el) { el.style.overflow = 'auto'; el.style.height = 'auto'; } });
    const t = setTimeout(() => setVisible(true), 30);
    return () => {
      clearTimeout(t);
      els.forEach(el => { if (el) { el.style.overflow = ''; el.style.height = ''; } });
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;

    const fetchProgress = async () => {
      setProgressLoaded(false);
      setProgressError(null);
      try {
        const { data: quests, error: questError } = await supabase
          .from('quests')
          .select('id, phase')
          .eq('isactive', true)
          .eq('mode', 'campaign');
        if (cancelled) return;
        if (questError) throw questError;
        if (!quests) throw new Error('The quest query returned no data.');

        const idsByPhase: Record<string, string[]> = {
          beginner: [],
          intermediate: [],
          advanced: [],
        };
        for (const q of quests) {
          const phase = isCampaignPhase(q.phase) ? q.phase : null;
          if (!phase) continue;
          if (!idsByPhase[phase]) idsByPhase[phase] = [];
          idsByPhase[phase].push(q.id);
        }

        const allIds = quests.map(q => q.id);
        const { data: mp, error: progressQueryError } = allIds.length
          ? await learningProgressQuery(sectionId, 'questid, first_completed_at')
              .eq('userid', user.id)
              .in('questid', allIds)
          : { data: [] as { questid: string; first_completed_at: string | null }[], error: null };
        if (cancelled) return;
        if (progressQueryError) throw progressQueryError;
        if (!mp) throw new Error('The progress query returned no data.');

        const finishedIds = new Set(
          mp.filter(r => r.first_completed_at != null).map(r => r.questid)
        );

        const next: Record<string, PhaseProgress> = emptyProgress();
        Object.keys(idsByPhase).forEach(phase => {
          const ids = idsByPhase[phase];
          next[phase] = {
            total:    ids.length,
            finished: ids.filter(id => finishedIds.has(id)).length,
          };
        });

        setProgress(next);
        setProgressLoaded(true);
      } catch (error) {
        if (!cancelled) setProgressError(`Campaign progress could not be loaded: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    fetchProgress();
    return () => { cancelled = true; };
  }, [user?.id, sectionId]);

  const isLevelComplete = useCallback((phase: Phase): boolean => {
    const p = progress[phase] ?? { total: 0, finished: 0 };
    return progressLoaded && p.total > 0 && p.finished >= p.total;
  }, [progress, progressLoaded]);
  const isLevelUnlocked = useCallback((id: number): boolean => {
    if (id === 1) return true;
    const previous = dynamicLevels.find(level => level.id === id - 1);
    return previous ? isLevelComplete(previous.phase) : false;
  }, [dynamicLevels, isLevelComplete]);

  const nextLevelId: number | null = useMemo(() => {
    for (const lvl of dynamicLevels) {
      if (isLevelUnlocked(lvl.id) && !isLevelComplete(lvl.phase)) return lvl.id;
    }
    return null;
  }, [dynamicLevels, isLevelComplete, isLevelUnlocked]);

  const statusFor = (lvl: LevelCardConfig): LevelStatus => {
    if (!isLevelUnlocked(lvl.id))      return 'locked';
    if (isLevelComplete(lvl.phase))    return 'complete';
    if (lvl.id === nextLevelId)        return 'next';
    return 'in-progress';
  };

  const handleLevelClick = (lvl: LevelCardConfig, el: HTMLElement) => {
    if (!isLevelUnlocked(lvl.id)) {
      // Replay the shake by reflowing — re-adding the class on an already-
      // shaking element wouldn't restart the animation otherwise.
      el.classList.remove('shake');
      void el.offsetWidth;
      el.classList.add('shake');
      return;
    }
    navigate(`/campaign/inside/${lvl.phase}`);
  };

  return (
    <>
      <style>{STYLE_CSS}</style>

      <div className="campaign-bg">
        <div className="grid" />
        <div className="scanline" />
      </div>

      <div
        className="campaign-root"
        style={{ opacity: visible ? 1 : 0, transition: 'opacity 0.4s ease' }}
      >
        <CampaignHeader userXP={userXP} />

        <main className="campaign-main">
          <HeroBanner />

          {(progressError || levelInfoError) && (
            <div role="alert" style={{ color: '#f85149', marginBottom: 20 }}>
              {progressError ?? levelInfoError} Refresh the page to retry.
            </div>
          )}

          <div className="level-grid">
            {dynamicLevels.map((level, i) => {
              const db = levelInfo[level.phase];
              const color = db?.accent_color ?? level.color;
              const merged: LevelCardConfig = {
                ...level,
                subtitle:  db?.title        ?? level.subtitle,
                blurb:     db?.description  ?? level.blurb,
                color,
                glowColor: db?.accent_color ? hexToRgba(color, 0.35) : level.glowColor,
              };
              return (
                <LevelCard
                  key={level.id}
                  config={merged}
                  index={i}
                  status={statusFor(level)}
                  progress={progress[level.phase] ?? { total: 0, finished: 0 }}
                  isProgressLoading={!progressLoaded}
                  onClick={(el) => handleLevelClick(level, el)}
                />
              );
            })}
          </div>
        </main>
      </div>
    </>
  );
};

const HeroBanner: React.FC = () => (
  <div className="hero">
    <div className="hero-grid-overlay" />
    <div className="hero-glow" />
    <div className="hero-text">
      <div className="hero-eyebrow">Choose Your Path</div>
      <h1 className="hero-title">Three levels.</h1>
      <h1 className="hero-title hero-title--accent">One programmer.</h1>
    </div>
  </div>
);

const LevelCard: React.FC<{
  config:   LevelCardConfig;
  index:    number;
  status:   LevelStatus;
  progress: PhaseProgress;
  isProgressLoading: boolean;
  onClick:  (el: HTMLElement) => void;
}> = ({ config, index, status, progress, isProgressLoading, onClick }) => {
  const unlocked = status !== 'locked';
  const accent   = status === 'complete' ? '#3fb950' : config.color;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!unlocked) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const rx = ((y / rect.height) - 0.5) * -6;
    const ry = ((x / rect.width)  - 0.5) *  6;
    e.currentTarget.style.transform =
      `perspective(800px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(0)`;
  };
  const resetTilt = (e: React.MouseEvent<HTMLDivElement>) => {
    e.currentTarget.style.transform = '';
  };

  const badge: Record<LevelStatus, { label: string; bg: string; fg: string }> = {
    locked:        { label: '🔒 LOCKED',     bg: 'rgba(72,79,88,0.18)',  fg: '#6e7681' },
    next:          { label: '▶ NEXT UP',     bg: `${accent}26`,          fg: accent     },
    'in-progress': { label: '◐ IN PROGRESS', bg: `${accent}22`,          fg: accent     },
    complete:      { label: '✓ COMPLETE',    bg: 'rgba(63,185,80,0.18)', fg: '#3fb950' },
  };

  const cta: Record<LevelStatus, string> = {
    locked:        `Finish Level ${config.id - 1} to unlock`,
    next:          progress.finished === 0 ? `Begin Level ${config.id} →` : `Continue Level ${config.id} →`,
    'in-progress': `Continue Level ${config.id} →`,
    complete:      'Replay quests',
  };

  return (
    <div
      className={`level-card status-${status}`}
      style={{
        ['--accent' as any]: accent,
        ['--glow' as any]:   config.glowColor,
        animationDelay: `${index * 80}ms`,
      }}
      onClick={(e) => onClick(e.currentTarget)}
      onMouseMove={handleMouseMove}
      onMouseLeave={resetTilt}
      role="button"
      tabIndex={unlocked ? 0 : -1}
      onKeyDown={event => {
        if (unlocked && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onClick(event.currentTarget);
        }
      }}
      aria-disabled={!unlocked}
      aria-label={`${config.title} — ${config.subtitle}, ${badge[status].label.replace(/^[^\w]+/, '').trim()}`}
    >
      <div className="level-card-accent" />

      <div className="level-card-badge" style={{ background: badge[status].bg, color: badge[status].fg }}>
        {badge[status].label}
      </div>

      <div className="level-card-head">
        <div>
          <div className="level-card-title">
            <span className="level-card-arrow">▶</span>
            {config.title}
          </div>
          <div className="level-card-subtitle">{config.subtitle}</div>
          <div className="level-card-blurb">{config.blurb}</div>
        </div>
        <div className="level-card-icon-slot" aria-hidden>{unlocked ? config.icon : '🔒'}</div>
      </div>

      <div className="level-card-foot">
        <div className="level-card-quest-count">
          {isProgressLoading ? (
            <span style={{ color: '#6e7681' }}>Loading quests...</span>
          ) : progress.total > 0 ? (
            <>
              <span className="level-card-icon-mini" aria-hidden>{unlocked ? config.icon : '🔒'}</span>
              <span>
                <strong>{progress.finished}</strong>
                <span style={{ color: '#6e7681' }}> / {progress.total}</span> quests
              </span>
            </>
          ) : (
            <span style={{ color: '#6e7681' }}>No active quests</span>
          )}
        </div>
        <div className="level-card-cta" style={{ color: unlocked ? accent : '#6e7681' }}>
          {cta[status]}
        </div>
      </div>
    </div>
  );
};

const STYLE_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap');

  @keyframes scanline    { 0% { transform: translateY(-100%); } 100% { transform: translateY(100vh); } }
  @keyframes drift       { 0% { transform: translate(0,0) scale(1); } 33% { transform: translate(12px,-8px) scale(1.04); } 66% { transform: translate(-8px,12px) scale(0.97); } 100% { transform: translate(0,0) scale(1); } }
  @keyframes card-in     { from { opacity: 0; transform: translateY(28px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes lock-shake  { 0%,100% { transform: translateX(0); } 20% { transform: translateX(-6px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(4px); } }
  @keyframes pulse-glow  {
    0%,100% { box-shadow: 0 4px 16px rgba(0,0,0,0.35), 0 0 0 0 var(--glow); }
    50%     { box-shadow: 0 4px 16px rgba(0,0,0,0.35), 0 0 0 10px transparent; }
  }

  .campaign-root {
    position: relative; z-index: 1; min-height: 100vh; width: 100%;
    background: transparent; font-family: 'IBM Plex Sans', system-ui, sans-serif;
    color: #e6edf3; overflow-x: hidden;
  }
  .campaign-bg {
    position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden;
    background: #080b10;
  }
  .campaign-bg .grid {
    position: absolute; inset: 0; opacity: 0.2;
    background-image:
      linear-gradient(rgba(227,179,65,0.5) 1px, transparent 1px),
      linear-gradient(90deg, rgba(227,179,65,0.5) 1px, transparent 1px);
    background-size: 50px 50px; animation: drift 20s ease-in-out infinite;
  }
  .campaign-bg .scanline {
    position: absolute; left: 0; right: 0; height: 2px;
    background: linear-gradient(90deg, transparent, rgba(227,179,65,0.18), transparent);
    animation: scanline 6s linear infinite;
  }
  .campaign-main {
    max-width: 1400px; margin: 0 auto;
    padding: 28px clamp(16px, 4vw, 48px) 60px;
  }

  .campaign-header {
    height: 58px; background: rgba(8,11,16,0.65); backdrop-filter: blur(12px);
    border-bottom: 1px solid #2d333b;
    display: flex; align-items: center; justify-content: space-between;
    padding: 0 24px; position: sticky; top: 0; z-index: 100;
    box-shadow: 0 4px 20px rgba(0,0,0,0.5);
  }
  .campaign-header-brand, .campaign-header-actions { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .campaign-header-actions { flex-shrink: 0; }
  .xp-pill {
    display: flex; align-items: center; gap: 8px;
    background: rgba(63,185,80,0.1); border: 1px solid rgba(63,185,80,0.25);
    border-radius: 8px; padding: 5px 12px;
    font-family: 'IBM Plex Mono', monospace; font-size: 12px; color: #3fb950; font-weight: 700;
  }
  .campaign-exit-link {
    display: inline-flex; align-items: center; justify-content: center; min-height: 44px;
    flex-shrink: 0; text-decoration: none; touch-action: manipulation;
    background: transparent; border: 1px solid #444c56; color: #8b949e;
    padding: 7px 14px; border-radius: 6px; font-weight: 600; font-size: 11px;
    letter-spacing: 0.5px; cursor: pointer;
    font-family: 'IBM Plex Mono', monospace; transition: color 0.15s, border-color 0.15s;
  }
  .campaign-exit-link:hover { border-color: #f85149; color: #f85149; }

  .hero {
    position: relative; border-radius: 16px; overflow: hidden;
    margin-bottom: 28px; padding: 28px clamp(20px, 3vw, 36px);
    display: flex; align-items: center;
    background: linear-gradient(135deg, #1a1500 0%, #241c00 50%, #0d1117 100%);
    border: 1px solid rgba(227,179,65,0.2);
    box-shadow: 0 8px 32px rgba(0,0,0,0.5);
    min-height: 140px;
  }
  .hero-grid-overlay {
    position: absolute; inset: 0; opacity: 0.1; pointer-events: none;
    background-image:
      linear-gradient(rgba(227,179,65,0.6) 1px, transparent 1px),
      linear-gradient(90deg, rgba(227,179,65,0.6) 1px, transparent 1px);
    background-size: 40px 40px;
  }
  .hero-glow {
    position: absolute; inset: 0; pointer-events: none;
    background: radial-gradient(circle at 28% 50%, rgba(227,179,65,0.1), transparent 60%);
  }
  .hero-text { position: relative; z-index: 1; min-width: 0; }
  .hero-eyebrow {
    font-size: 11px; color: #e3b341; font-family: 'IBM Plex Mono', monospace;
    font-weight: 700; letter-spacing: 3px; text-transform: uppercase; margin-bottom: 12px;
  }
  .hero-title {
    font-size: clamp(24px, 3vw, 32px); font-weight: 800; color: #f0f6fc;
    letter-spacing: -0.8px; line-height: 1.1; margin: 0;
  }
  .hero-title--accent { color: #e3b341; font-style: italic; margin-top: 4px; }

  .level-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 20px;
  }

  .level-card {
    --accent: #3fb950;
    --glow:   rgba(63,185,80,0.35);
    position: relative; border-radius: 16px; padding: 22px 22px 18px;
    background: linear-gradient(160deg, #161b22 0%, #1c2128 100%);
    border: 1px solid #21262d;
    cursor: pointer; overflow: hidden;
    min-height: 220px;
    display: flex; flex-direction: column; justify-content: space-between;
    transform-style: preserve-3d;
    transition: transform 0.18s ease, box-shadow 0.25s ease, border-color 0.25s ease;
    box-shadow: 0 4px 16px rgba(0,0,0,0.35);
    animation: card-in 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  .level-card.status-locked {
    cursor: not-allowed; opacity: 0.55;
    background: #0d1117; border-color: #21262d;
  }
  .level-card.status-next {
    border-color: var(--accent);
    animation: card-in 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) both,
               pulse-glow 2.6s ease-in-out 0.6s infinite;
  }
  .level-card:not(.status-locked):hover {
    border-color: color-mix(in srgb, var(--accent) 60%, transparent);
    box-shadow: 0 12px 40px var(--glow), inset 0 0 24px rgba(255,255,255,0.02);
  }
  .level-card.shake { animation: lock-shake 0.42s ease; }

  .level-card-accent {
    position: absolute; top: 0; left: 18px; right: 18px; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), transparent);
    border-radius: 0 0 2px 2px;
    opacity: 0; transition: opacity 0.25s;
  }
  .level-card:not(.status-locked) .level-card-accent { opacity: 0.85; }

  .level-card-badge {
    position: absolute; top: 12px; right: 12px;
    border-radius: 6px; padding: 3px 8px; font-size: 10px; font-weight: 700;
    letter-spacing: 0.6px; font-family: 'IBM Plex Mono', monospace;
    border: 1px solid currentColor;
  }

  .level-card-head {
    display: flex; align-items: flex-start; justify-content: space-between;
    gap: 14px; margin-top: 18px;
  }
  .level-card-title {
    display: flex; align-items: center; gap: 8px; margin-bottom: 4px;
    font-family: 'IBM Plex Mono', monospace;
    font-weight: 700; font-size: 16px; letter-spacing: 0.3px;
    color: #e6edf3;
  }
  .level-card.status-locked .level-card-title { color: #484f58; }
  .level-card-arrow { color: var(--accent); font-size: 13px; }
  .level-card.status-locked .level-card-arrow { color: #3d444d; }
  .level-card-subtitle {
    font-size: 13px; color: #8b949e; margin-left: 21px;
  }
  .level-card-blurb {
    font-size: 11px; color: #6e7681; margin-left: 21px; margin-top: 8px; line-height: 1.5;
    max-width: 240px;
  }
  .level-card-icon-slot {
    width: 56px; height: 56px; border-radius: 14px;
    display: flex; align-items: center; justify-content: center;
    font-size: 26px; flex-shrink: 0;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
    transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  .level-card:not(.status-locked):hover .level-card-icon-slot {
    transform: rotate(-6deg) scale(1.1);
  }
  .level-card.status-locked .level-card-icon-slot {
    background: rgba(255,255,255,0.02); border-color: #21262d;
  }

  .level-card-foot {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; margin-top: 18px; padding-top: 14px;
    border-top: 1px solid rgba(255,255,255,0.04);
  }
  .level-card-quest-count {
    display: flex; align-items: center; gap: 8px;
    font-family: 'IBM Plex Mono', monospace; font-size: 12px; color: #8b949e;
  }
  .level-card-quest-count strong { color: var(--accent); font-weight: 700; }
  .level-card-icon-mini {
    width: 22px; height: 22px; border-radius: 6px; font-size: 12px;
    display: flex; align-items: center; justify-content: center;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
  }
  .level-card-cta {
    font-family: 'IBM Plex Mono', monospace; font-size: 11px; font-weight: 700;
    letter-spacing: 0.5px;
    transition: transform 0.2s ease;
  }
  .level-card:not(.status-locked):hover .level-card-cta { transform: translateX(3px); }

  @media (max-width: 768px) {
    .campaign-header {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      height: auto !important;
      padding: 12px 16px !important;
      flex-wrap: wrap !important;
      gap: 8px !important;
      min-height: 56px !important;
    }
    .campaign-main {
      padding: 16px 14px 40px !important;
    }
    .hero {
      flex-direction: column !important;
      align-items: flex-start !important;
      padding: 20px 18px !important;
      min-height: 0 !important;
      gap: 10px !important;
    }
    .hero-eyebrow {
      font-size: 10px !important;
      letter-spacing: 2px !important;
      margin-bottom: 8px !important;
    }
    .hero-title {
      font-size: clamp(22px, 6vw, 28px) !important;
    }
    .xp-pill {
      padding: 8px 14px !important;
      font-size: 13px !important;
      min-height: 40px !important;
    }
    .campaign-exit-link {
      padding: 8px 14px !important;
      font-size: 12px !important;
      min-height: 44px !important;
    }
    .level-grid {
      grid-template-columns: minmax(0, 1fr) !important;
      gap: 16px !important;
    }
    .level-card {
      padding: 20px 18px 16px !important;
      min-height: 0 !important;
    }
    .level-card-title {
      font-size: 15px !important;
    }
    .level-card-subtitle {
      font-size: 13px !important;
    }
    .level-card-blurb {
      font-size: 14px !important;
      color: #8b949e;
      max-width: 100% !important;
    }
    .level-card-icon-slot {
      width: 48px !important;
      height: 48px !important;
      font-size: 22px !important;
    }
    .level-card-foot {
      flex-direction: column !important;
      align-items: flex-start !important;
      gap: 10px !important;
    }
    .level-card-quest-count {
      font-size: 13px !important;
    }
    .level-card-cta {
      font-size: 12px !important;
      word-break: break-word !important;
    }
    .hero-title {
      font-size: clamp(20px, 5vw, 26px) !important;
    }
    .level-card-head {
      gap: 10px !important;
    }
    .campaign-header > div { min-width: 0; flex-wrap: wrap; }
    .campaign-header-actions { width: 100%; justify-content: space-between; }
    .level-card { overflow-wrap: anywhere; touch-action: manipulation; }
    .level-card-head > div:first-child { min-width: 0; }
    .level-card-title { flex-wrap: wrap; }
  }
  .level-card:focus-visible, .campaign-exit-link:focus-visible { outline: 2px solid #58a6ff; outline-offset: 3px; }
  @media (hover: none) { .level-card { transform: none !important; } }
`;

export default CampaignPage;
