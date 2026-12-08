import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { campaignLevelQuota } from '@/services/supabaseQuotaNotices'
import { learningProgressQuery, learningProfileQuery } from '@/services/classrooms';
import { useClassroom, useLearningProfile } from '@/components/ClassroomState';
import { ClassroomTeachingControls } from '@/components/ClassroomTeachingControls';
// Quest access depends on the previous quest's first_completed_at, which survives retakes.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/components/AuthContext';
import { MagneticButton } from '@/components/MagneticButton';
import { BackIcon } from '@/components/NavigationIcons';
import { supabase } from '@/services/supabase';
import type {
  Phase, Quest, MissionProgress, QuestRow,
  LevelInfo, LevelStats,
} from '@/types/campaign';
import { defaultLevelInfoForPhase, isCampaignPhase, levelForPhase, phaseForLevel } from '@/types/campaign';
import { buildQuests } from '@/campaign/buildQuests';
import { computeActivityXP, requireXpAmount } from '@/campaign/retakeXp';
import { readLevelXpCap } from '@/services/campaignXpSettings';

const ACTIVITY_ICON: Record<string, string> = {
  drag_drop:       '🃏',
  code_fill:       '💻',
  ordering:        '🔢',
  multiple_choice: '🧠',
  pop_balloon:     '🎈',
};

const ACTIVITY_LABEL: Record<string, string> = {
  drag_drop:       'Drag & Drop',
  code_fill:       'Code Fill',
  ordering:        'Ordering',
  multiple_choice: 'Quiz',
  pop_balloon:     'Balloon Pop',
};

const ACTIVITY_DESC: Record<string, string> = {
  drag_drop:       'Match terms to definitions',
  code_fill:       'Fill in the missing code',
  ordering:        'Arrange steps in sequence',
  multiple_choice: 'Pick the right answer',
  pop_balloon:     'Pop the correct balloon',
};

const questTypeLabel = (t: string | null): string =>
  (t && ACTIVITY_LABEL[t]) ?? 'Lesson';

const isMultipleChoiceType = (t: string | null | undefined): boolean => {
  const n = String(t ?? '').trim().toLowerCase();
  return n === 'multiple_choice' || n === 'multiple-choice' || n === 'mc' || n === 'mcq' || n === 'quiz';
};

const activityTypesForQuest = (q: QuestRow): string[] => {
  const types: string[] = [];
  if (q.game_items?.length && q.drop_zones?.length) types.push('drag_drop');
  if (q.code_fill_items?.length)                    types.push('code_fill');
  if (q.ordering_items?.length)                     types.push('ordering');
  if (q.mc_questions?.length) {
    const hasMode = q.mc_questions.some(item => item.mode === 'balloon' || item.mode === 'mc');
    if (hasMode) {
      if (q.mc_questions.some(item => item.mode === 'balloon')) types.push('pop_balloon');
      if (q.mc_questions.some(item => item.mode !== 'balloon'))  types.push('multiple_choice');
    } else {
      types.push(isMultipleChoiceType(q.question_type) ? 'multiple_choice' : 'pop_balloon');
    }
  }
  return types;
};

const lessonPathForQuest = (quest: QuestRow): string => `/lesson/${quest.id}`;

const StatBar: React.FC<{
  icon: string; label: string; current: number; total: number; color: string; maxed?: boolean;
}> = ({ icon, label, current, total, color, maxed }) => {
  const pct = total > 0 ? Math.min((current / total) * 100, 100) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0' }}>
      <span style={{ fontSize: 18, flexShrink: 0, width: 24, textAlign: 'center' }}>{icon}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
          <span className="ci-stat-label" style={{ fontSize: 11, color: '#c9d1d9', fontWeight: 600, fontFamily: "'IBM Plex Sans', sans-serif" }}>{label}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {maxed && (
              <span style={{ fontSize: 9, fontWeight: 800, color: '#e3b341', background: 'rgba(227,179,65,0.15)', border: '1px solid rgba(227,179,65,0.4)', borderRadius: 4, padding: '1px 5px', fontFamily: "'JetBrains Mono',monospace", letterSpacing: '0.5px' }}>MAX</span>
            )}
            <span className="ci-stat-value" style={{ fontSize: 11, color, fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>{current}/{total}</span>
          </div>
        </div>
        <div style={{ height: 6, background: 'rgba(255,255,255,0.06)', borderRadius: 3, overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: maxed ? 'linear-gradient(90deg,#e3b341,#facc15)' : `linear-gradient(90deg,${color}cc,${color})`, borderRadius: 3, transition: 'width 0.9s cubic-bezier(0.4,0,0.2,1)' }} />
        </div>
      </div>
    </div>
  );
};

const SubTopicItem: React.FC<{ title: string; isDone: boolean }> = ({ title, isDone }) => (
  <div style={{
    display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0',
    borderBottom: '1px solid rgba(255,255,255,0.03)',
  }}>
    <div style={{
      width: 16, height: 16, flexShrink: 0, borderRadius: 4,
      border: `1.5px solid ${isDone ? '#3fb950' : '#484f58'}`,
      background: isDone ? '#3fb95033' : 'transparent',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10,
    }}>
      {isDone && '✓'}
    </div>
    <span className="ci-subtopic" style={{ fontSize: 11, color: isDone ? '#8b949e' : '#e6edf3', fontFamily: "'Inter', sans-serif" }}>
      {title}
    </span>
  </div>
);

const QuestCard: React.FC<{
  quest: QuestRow; index: number; levelRemaining: number; onClick: () => void;
}> = ({ quest, index, levelRemaining, onClick }) => {
  const [isOpen, setIsOpen] = useState(false);
  const isDone   = quest.uiStatus === 'completed';
  const isLocked = quest.uiStatus === 'locked';
  const isActive = quest.uiStatus === 'active';
  const accent   = isDone ? '#3fb950' : isActive ? '#e3b341' : '#484f58';

  const subTopics: string[] = (() => {
    if (quest.objectives && quest.objectives.length > 0) return quest.objectives;
    if (quest.description) return [quest.description];
    return ['Foundational concepts covered in this lesson'];
  })();

  const reward = computeActivityXP({ baseXp: quest.basexp, isCompleted: quest.everCompleted, isFullCompletion: true, levelRemaining, hintsUsed: 0 });
  const cta = isDone
    ? 'Review / Retake'
    : quest.everCompleted
      ? `Resume Quest +${reward} XP`
      : `Start Quest +${reward} XP`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 12, opacity: isLocked ? 0.5 : 1 }}>
      <button
        type="button"
        className="ci-quest-toggle"
        data-testid={`quest-toggle-${quest.id}`}
        disabled={isLocked}
        aria-expanded={isOpen}
        aria-controls={`quest-details-${quest.id}`}
        onClick={() => setIsOpen(o => !o)}
        style={{
          width: '100%', textAlign: 'left', fontFamily: 'inherit',
          display: 'flex', alignItems: 'center', gap: 14, padding: '15px 20px',
          background: 'rgba(255,255,255,0.02)',
          borderTop:    `1.5px solid ${isOpen ? `${accent}66` : 'rgba(255,255,255,0.06)'}`,
          borderRight:  `1.5px solid ${isOpen ? `${accent}66` : 'rgba(255,255,255,0.06)'}`,
          borderBottom: `1.5px solid ${isOpen ? `${accent}66` : 'rgba(255,255,255,0.06)'}`,
          borderLeft:   `4px solid ${accent}`,
          borderRadius: isOpen ? '12px 12px 0 0' : 12,
          cursor: isLocked ? 'not-allowed' : 'pointer', transition: 'all 0.2s',
        }}
      >
        <span style={{ width: 34, height: 34, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.2)', border: `1px solid ${accent}`, color: accent, fontWeight: 800, fontSize: 12 }}>
          {isLocked ? '🔒' : isDone ? '✓' : String(index + 1).padStart(2, '0')}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="ci-quest-title" style={{ display: 'block', fontSize: 14, fontWeight: 700, color: '#e6edf3' }}>{quest.title}</span>
          <span className="ci-quest-meta" style={{ display: 'block', fontSize: 10, color: '#484f58', textTransform: 'uppercase', letterSpacing: '0.5px', marginTop: 2 }}>
            {reward} XP · {questTypeLabel(quest.question_type)}
            {quest.everCompleted && !isDone && <span style={{ color: '#3fb950', marginLeft: 8 }}>· FIRST FINISH ✓</span>}
          </span>
        </span>
        <span aria-hidden="true" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: '0.3s', opacity: 0.5 }}>▼</span>
      </button>

      {isOpen && !isLocked && (
        <div id={`quest-details-${quest.id}`} style={{ padding: 20, background: 'rgba(13,17,23,0.6)', border: '1.5px solid rgba(255,255,255,0.06)', borderTop: 'none', borderRadius: '0 0 12px 12px' }}>
          <div style={{ marginBottom: 18 }}>
            <div className="ci-panel-heading" style={{ fontSize: 10, fontWeight: 800, color: '#484f58', textTransform: 'uppercase', marginBottom: 10, letterSpacing: '1px' }}>Topics covered</div>
            {subTopics.map((topic, i) => (
              <SubTopicItem key={i} title={topic} isDone={isDone} />
            ))}
          </div>
          <MagneticButton className="magnetic-button-wide" data-testid={`quest-start-${quest.id}`}
            onClick={onClick}
            faceStyle={{ width: '100%', padding: 12, borderRadius: 8, background: accent, color: '#080c11', fontWeight: 900, fontSize: 12, cursor: 'pointer', border: 'none', boxShadow: `0 4px 12px ${accent}33` }}
          >
            {cta}
          </MagneticButton>
        </div>
      )}
    </div>
  );
};

const ProgressPanel: React.FC<{ stats: LevelStats; hasNextLevel: boolean }> = ({ stats, hasNextLevel }) => {
  const xpMaxed = stats.xpTotal > 0 && stats.xpEarned >= stats.xpTotal;
  return (
    <div style={{ background: 'rgba(255,255,255,.02)', border: '1.5px solid rgba(255,255,255,.06)', borderRadius: 13, padding: '18px 16px', animation: 'questIn .5s ease .15s both' }}>
      <div className="ci-panel-heading" style={{ fontSize: 9, fontWeight: 700, color: '#484f58', letterSpacing: '1.5px', textTransform: 'uppercase', marginBottom: 14, fontFamily: "'JetBrains Mono',monospace" }}>
        Your Progress
        <span style={{ marginLeft: 8, display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: '#3fb950', boxShadow: '0 0 6px #3fb950', verticalAlign: 'middle' }} title="Live" />
      </div>
      <StatBar icon="🎒" label="Lessons Done" current={stats.finished} total={stats.total}   color="#58a6ff" />
      <div style={{ height: 1, background: 'rgba(255,255,255,.04)', margin: '3px 0' }} />
      <StatBar icon="⚡" label="XP Earned"    current={stats.xpEarned} total={stats.xpTotal} color="#e3b341" maxed={xpMaxed} />
      <div style={{ height: 1, background: 'rgba(255,255,255,.04)', margin: '3px 0' }} />
      <StatBar icon="🔥" label="Streak"       current={stats.streak}   total={stats.total}   color="#f0883e" />
      {xpMaxed && (
        <div style={{ marginTop: 12, padding: '8px 12px', borderRadius: 8, background: 'rgba(227,179,65,0.08)', border: '1px solid rgba(227,179,65,0.3)', fontSize: 11, color: '#e3b341', fontFamily: "'IBM Plex Sans',sans-serif", textAlign: 'center', lineHeight: 1.5 }}>
          ⚡ Level XP maxed!{hasNextLevel ? ' Advance to the next level to earn more.' : ' You\'ve earned all available XP in this level.'}
        </div>
      )}
    </div>
  );
};

const ActivityTypesPanel: React.FC<{ quests: QuestRow[] }> = ({ quests }) => {
  const counts: Record<string, number> = {};
  const bump = (k: string) => { counts[k] = (counts[k] ?? 0) + 1; };
  for (const q of quests) activityTypesForQuest(q).forEach(bump);
  const ORDER = ['drag_drop', 'code_fill', 'ordering', 'pop_balloon', 'multiple_choice'];
  const present = ORDER.filter(t => counts[t]);

  return (
    <div style={{ background: 'rgba(255,255,255,.02)', border: '1.5px solid rgba(255,255,255,.06)', borderRadius: 13, padding: '14px 16px', animation: 'questIn .5s ease .22s both' }}>
      <div className="ci-panel-heading" style={{ fontSize: 9, fontWeight: 700, color: '#484f58', letterSpacing: '1.5px', textTransform: 'uppercase', marginBottom: 12, fontFamily: "'JetBrains Mono',monospace" }}>Activity Types</div>
      {present.length === 0
        ? <div style={{ fontSize: 11, color: '#484f58', fontFamily: 'Inter,sans-serif' }}>No activities yet.</div>
        : present.map(t => (
          <div key={t} style={{ display: 'flex', alignItems: 'flex-start', gap: 9, marginBottom: 9 }}>
            <span style={{ fontSize: 15, flexShrink: 0, marginTop: 1 }}>{ACTIVITY_ICON[t] ?? '🎮'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
                <span className="ci-activity-name" style={{ fontSize: 11, color: '#c9d1d9', fontWeight: 600, fontFamily: "'IBM Plex Sans',sans-serif" }}>{ACTIVITY_LABEL[t] ?? t}</span>
                <span style={{ fontSize: 9, color: '#484f58', fontFamily: "'JetBrains Mono',monospace" }}>×{counts[t]}</span>
              </div>
              <div className="ci-activity-description" style={{ fontSize: 10, color: '#484f58', fontFamily: "'IBM Plex Sans',sans-serif" }}>{ACTIVITY_DESC[t] ?? ''}</div>
            </div>
          </div>
        ))
      }
    </div>
  );
};

const QuestMixRow: React.FC<{ icon: string; label: string; value: string | number }> = ({ icon, label, value }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 }}>
    <span style={{ fontSize: 13, width: 18, textAlign: 'center' }}>{icon}</span>
    <span className="ci-mix-label" style={{ fontSize: 11, color: '#c9d1d9', fontFamily: "'IBM Plex Sans',sans-serif" }}>{label}</span>
    <span className="ci-mix-value" style={{ marginLeft: 'auto', fontSize: 11, color: '#e6edf3', fontWeight: 700, fontFamily: "'JetBrains Mono',monospace" }}>{value}</span>
  </div>
);

const QuestMixPanel: React.FC<{ quests: QuestRow[]; totalXP: number }> = ({ quests, totalXP }) => {
  const lessons  = quests.filter(q => activityTypesForQuest(q).some(t => t === 'drag_drop' || t === 'code_fill' || t === 'ordering')).length;
  const quizzes  = quests.filter(q => activityTypesForQuest(q).includes('multiple_choice')).length;
  const balloons = quests.filter(q => activityTypesForQuest(q).includes('pop_balloon')).length;
  const seen    = new Set<string>();
  for (const q of quests) {
    activityTypesForQuest(q).forEach(t => seen.add(t));
  }

  return (
    <div style={{ background: 'rgba(255,255,255,.02)', border: '1.5px solid rgba(255,255,255,.06)', borderRadius: 13, padding: '14px 16px', animation: 'questIn .5s ease .3s both' }}>
      <div className="ci-panel-heading" style={{ fontSize: 9, fontWeight: 700, color: '#484f58', letterSpacing: '1.5px', textTransform: 'uppercase', marginBottom: 10, fontFamily: "'JetBrains Mono',monospace" }}>Quest Mix</div>
      <QuestMixRow icon="📚" label="Lessons"    value={lessons} />
      <QuestMixRow icon="🧠" label="Quizzes"    value={quizzes} />
      {balloons > 0 && <QuestMixRow icon="🎈" label="Balloon Pop" value={balloons} />}
      <QuestMixRow icon="⚡" label="Max XP"     value={totalXP.toLocaleString()} />
      <QuestMixRow icon="🎯" label="Activities" value={seen.size} />
    </div>
  );
};

export const CampaignInside: React.FC = () => {
  const { phase: phaseParam } = useParams<{ phase: string }>();
  const navigate = useNavigate();
  const { user: accountUser } = useAuth();
  const user = useLearningProfile(accountUser);
  const { section } = useClassroom();
  const sectionId = section?.id ?? null;
  const teachingPreview = section?.can_manage === true;

  const phase: Phase = isCampaignPhase(phaseParam)
    ? phaseParam
    : 'beginner';

  const [quests,    setQuests]    = useState<QuestRow[]>([]);
  const [stats,     setStats]     = useState<LevelStats>({ finished: 0, total: 0, xpEarned: 0, xpTotal: 0, streak: 0 });
  const [levelInfo, setLevelInfo] = useState<LevelInfo>(() => defaultLevelInfoForPhase(phase));
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState<string | null>(null);
  const [userXP,    setUserXP]    = useState(0);
  const [hasNextLevel, setHasNextLevel] = useState(false);

  const fetchIdRef = useRef(0);

  const fetchAll = useCallback(async () => {
    if (!user?.id) return;
    const fetchId = ++fetchIdRef.current;
    setLoading(true); setError(null);
    setQuests([]);
    setStats({ finished: 0, total: 0, xpEarned: 0, xpTotal: 0, streak: 0 });
    setHasNextLevel(false);
    setLevelInfo(defaultLevelInfoForPhase(phase));
    try {
      const levelNumber = levelForPhase(phase);
      if (levelNumber > 1 && !teachingPreview) {
        const previousPhase = phaseForLevel(levelNumber - 1);
        const { data: previousQuests, error: previousQuestError } = await supabase
          .from('quests')
          .select('id')
          .eq('phase', previousPhase)
          .eq('mode', 'campaign')
          .eq('isactive', true);
        if (fetchId !== fetchIdRef.current) return;
        if (previousQuestError) throw previousQuestError;
        if (!previousQuests) throw new Error('The previous level quest query returned no data.');
        if (previousQuests.length === 0) {
          setError(`Level ${levelNumber} is locked because Level ${levelNumber - 1} has no active quests.`);
          return;
        }

        const { data: previousProgress, error: previousProgressError } = await learningProgressQuery(sectionId, 'questid, first_completed_at')
          .eq('userid', user.id)
          .in('questid', previousQuests.map(quest => quest.id));
        if (fetchId !== fetchIdRef.current) return;
        if (previousProgressError) throw previousProgressError;
        if (!previousProgress) throw new Error('The previous level progress query returned no data.');
        const completedIds = new Set(previousProgress.filter(row => row.first_completed_at != null).map(row => row.questid));
        if (previousQuests.some(quest => !completedIds.has(quest.id))) {
          setError(`Level ${levelNumber} is locked. Finish every active quest in Level ${levelNumber - 1} first.`);
          return;
        }
      }

      const { data: ud, error: userError } = teachingPreview ? { data: { totalxp: 0 }, error: null } : await learningProfileQuery(sectionId, 'totalxp')
        .eq('id', user.id)
        .single();
      if (fetchId !== fetchIdRef.current) return;
      if (userError) throw userError;
      if (ud?.totalxp !== undefined) setUserXP(ud.totalxp ?? 0);

      const { data: lm, error: levelInfoError } = await supabase
        .from('level_info')
        .select('*')
        .eq('phase', phase)
        .maybeSingle();
      if (fetchId !== fetchIdRef.current) return;
      if (levelInfoError) throw levelInfoError;
      if (lm) {
        const fallback = defaultLevelInfoForPhase(phase);
        setLevelInfo({
          title:        lm.title        ?? fallback.title,
          subtitle:     lm.subtitle     ?? fallback.subtitle,
          description:  lm.description  ?? null,
          banner_url:   lm.banner_url   ?? null,
          accent_color: lm.accent_color ?? fallback.accent_color,
        });
      } else {
        setLevelInfo(defaultLevelInfoForPhase(phase));
      }

      const levelXpCap = await readLevelXpCap(phase);
      if (fetchId !== fetchIdRef.current) return;

      const nextPhase = phaseForLevel(levelNumber + 1);
      const { data: nextQuests, error: nextQuestError } = await supabase
        .from('quests')
        .select('id')
        .eq('phase', nextPhase)
        .eq('mode', 'campaign')
        .eq('isactive', true)
        .limit(1);
      if (fetchId !== fetchIdRef.current) return;
      if (nextQuestError) throw nextQuestError;
      if (!nextQuests) throw new Error('The next level quest query returned no data.');

      const { data: qData, error: qErr } = await supabase
        .from('quests')
        .select('id,title,description,difficulty,level,phase,basexp,requiredxp,sortorder,isactive,question_type,objectives,hints,game_items,drop_zones,ordering_items,mc_questions,code_fill_items,tutorial_title,tutorial_body,tutorial_image,theory_sections')
        .eq('phase', phase)
        .eq('mode', 'campaign')
        .order('sortorder', { ascending: true })
        .order('id', { ascending: true });
      if (fetchId !== fetchIdRef.current) return;
      if (qErr) throw qErr;
      if (!qData) throw new Error('The current level quest query returned no data.');
      const qList = qData as unknown as Quest[];
      for (const quest of qList) requireXpAmount(quest.basexp, `XP Reward for quest ${quest.id}`);

      let mp: MissionProgress[] = [];
      if (qList.length > 0 && !teachingPreview) {
        const { data: pData, error: pErr } = await learningProgressQuery(sectionId, 'id,userid,questid,status,attempts,hintsused,startedat,completedat,first_completed_at,updatedat,xp_gained,completed_activities')
          .eq('userid', user.id)
          .in('questid', qList.map(quest => quest.id));
        if (fetchId !== fetchIdRef.current) return;
        if (pErr) throw pErr;
        if (!pData) throw new Error('The current level progress query returned no data.');
        mp = pData as MissionProgress[];
      }

      const built = buildQuests(qList.filter(quest => quest.isactive), mp, levelXpCap);
      setQuests(teachingPreview ? built.rows.map(quest => ({ ...quest, uiStatus: 'active' as const })) : built.rows);
      setStats(built.stats);
      setHasNextLevel(nextQuests.length > 0);
    } catch (err) {
      if (fetchId === fetchIdRef.current) {
        console.error('CampaignInside fetch error:', err);
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (fetchId === fetchIdRef.current) setLoading(false);
    }
  }, [user?.id, sectionId, phase, teachingPreview]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  useEffect(() => {
    if (!user?.id || sectionId !== null) return;
    const ch = supabase
      .channel(`campaign-inside-${phase}-${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'mission_progress',
        filter: `userid=eq.${user.id}`,
      }, () => { fetchAll(); })
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'users',
        filter: `id=eq.${user.id}`,
      }, payload => {
        const v = payload.new?.totalxp;
        if (typeof v === 'number') setUserXP(v);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, sectionId, phase, fetchAll]);

  const accent      = levelInfo.accent_color;
  const levelNumber = levelForPhase(phase);
  const pctDone     = stats.total > 0 ? Math.round((stats.finished / stats.total) * 100) : 0;

  const nextQuest = useMemo(
    () => quests.find(q => q.uiStatus === 'active'),
    [quests]
  );

  // Only a successfully loaded, nonempty level can be complete.
  const allDone = !loading && !error && stats.total > 0 && stats.finished >= stats.total;
  const completionCta = hasNextLevel ? 'Next Level →' : '🏠 Back to Home';

  const goToNextLevel = () => {
    navigate(hasNextLevel ? `/campaign/inside/${phaseForLevel(levelNumber + 1)}` : '/home');
  };

  return (
    <>
      <style>{STYLE_CSS}</style>

      <div className="ci-root">
        <header className="ci-header" style={{ background: 'rgba(13,17,23,0.97)', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 100, backdropFilter: 'blur(14px)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span className="ci-header-logo" style={{ fontSize: 17, flexShrink: 0 }}>🗺️</span>
            <span className="ci-header-brand" style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, fontSize: 13, flexShrink: 0 }}>CodeSense Journey</span>
            <span className="ci-header-sep" style={{ color: '#21262d', flexShrink: 0 }}>›</span>
            <span style={{ fontSize: 10, color: accent, fontFamily: "'JetBrains Mono', monospace", background: `${accent}11`, border: `1px solid ${accent}2e`, padding: '2px 9px', borderRadius: 5, flexShrink: 0 }}>
              Level {levelNumber} · {phase[0].toUpperCase() + phase.slice(1)}
            </span>
          </div>
          <div className="ci-header-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', minWidth: 0 }}>
            <div className="ci-xp-pill" style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(227,179,65,0.09)', border: '1px solid rgba(227,179,65,0.22)', borderRadius: 7, padding: '5px 12px' }}>
              <span style={{ fontSize: 11 }}>⚡</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: '#e3b341', fontWeight: 700 }}>{userXP.toLocaleString()} XP</span>
            </div>
            <Link className="cs-nav-button" to="/campaign" data-testid="level-back-to-campaign"
              aria-label="Back to all campaign levels"
            >
              <BackIcon /> Back
            </Link>
            <Link className="ci-header-link" to="/home" data-testid="level-exit-home">⌂ Home</Link>
          </div>
        </header>
        <ClassroomTeachingControls />
        <SupabaseQuotaWarning id="campaign-level-quota" notice={campaignLevelQuota} />

        <main className="ci-main">
          {error && (
            <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(218,54,51,0.1)', border: '1px solid rgba(218,54,51,0.3)', color: '#f85149', fontSize: 13, fontFamily: "'JetBrains Mono',monospace", marginBottom: 18 }}>
              ⚠️ {error} — <button onClick={fetchAll} style={{ background: 'none', border: 'none', color: '#58a6ff', cursor: 'pointer', fontSize: 13, fontFamily: "'JetBrains Mono',monospace" }}>retry</button>
            </div>
          )}

          <div className="ci-hero" style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', background: levelInfo.banner_url ? `url(${levelInfo.banner_url}) center/cover no-repeat` : `linear-gradient(135deg,${accent}18 0%, #101d28 55%, #0d1117 100%)`, border: '1px solid rgba(255,255,255,0.07)', boxShadow: '0 12px 48px rgba(0,0,0,.55)', animation: 'heroIn 0.5s ease' }}>
            <div style={{ position: 'absolute', inset: 0, opacity: 0.055, backgroundImage: `linear-gradient(${accent}99 1px,transparent 1px),linear-gradient(90deg,${accent}99 1px,transparent 1px)`, backgroundSize: '38px 38px' }} />
            <div style={{ position: 'absolute', left: 0, right: 0, height: '30%', opacity: 0.08, background: `linear-gradient(transparent,${accent}80,transparent)`, animation: 'scan 5s ease-in-out infinite', pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg,rgba(8,12,17,.88) 0%,rgba(8,12,17,.35) 55%,transparent 100%)' }} />
            <div className="ci-hero-content">
              <div>
                <div style={{ fontSize: 9, color: accent, fontFamily: "'JetBrains Mono',monospace", fontWeight: 700, letterSpacing: '2.5px', textTransform: 'uppercase', marginBottom: 8, opacity: 0.9 }}>{levelInfo.subtitle}</div>
                <h1 style={{ fontSize: 'clamp(20px,2.8vw,28px)', fontWeight: 700, color: '#f0f6fc', letterSpacing: '-0.5px', lineHeight: 1.1, fontFamily: "'IBM Plex Sans',sans-serif" }}>{levelInfo.title}</h1>
                {levelInfo.description && <p className="ci-hero-description" style={{ fontSize: 11, color: 'rgba(240,246,252,.5)', marginTop: 7, maxWidth: '65ch', lineHeight: 1.6, fontFamily: "'IBM Plex Sans',sans-serif" }}>{levelInfo.description}</p>}
              </div>
              <div className="ci-hero-actions">
                {allDone ? (
                  <button onClick={goToNextLevel}
                    style={{ padding: '7px 16px', borderRadius: 7, background: `${accent}18`, border: `1.5px solid ${accent}`, color: accent, fontSize: 11, fontWeight: 800, cursor: 'pointer', letterSpacing: '0.4px', fontFamily: "'JetBrains Mono',monospace", backdropFilter: 'blur(8px)', boxShadow: `0 0 18px ${accent}33`, transition: 'background 0.2s, box-shadow 0.2s' }}
                    onMouseEnter={e => { e.currentTarget.style.background = `${accent}30`; e.currentTarget.style.boxShadow = `0 0 24px ${accent}55`; }}
                    onMouseLeave={e => { e.currentTarget.style.background = `${accent}18`; e.currentTarget.style.boxShadow = `0 0 18px ${accent}33`; }}>
                    {completionCta}
                  </button>
                ) : (
                  <div style={{ padding: '7px 16px', borderRadius: 7, background: 'rgba(8,12,17,.55)', border: '1.5px solid rgba(255,255,255,0.1)', color: '#6e7681', fontSize: 11, fontWeight: 800, letterSpacing: '0.4px', fontFamily: "'JetBrains Mono',monospace", backdropFilter: 'blur(8px)' }}>
                    {loading ? 'Loading quests…' : '🔒 Finish all quests to advance'}
                  </div>
                )}
                <div style={{ fontSize: 10, color: 'rgba(240,246,252,.45)', fontFamily: "'JetBrains Mono',monospace", background: 'rgba(8,12,17,.6)', padding: '3px 10px', borderRadius: 5, backdropFilter: 'blur(6px)' }}>
                  {loading ? '…' : `${pctDone}% complete`}
                </div>
              </div>
            </div>
          </div>

          <div className="ci-two-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 11, color: '#484f58', fontFamily: "'JetBrains Mono',monospace", letterSpacing: '1px', textTransform: 'uppercase' }}>Lessons</span>
                <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.05)' }} />
                <span style={{ fontSize: 10, color: '#484f58', fontFamily: "'JetBrains Mono',monospace" }}>
                  {loading ? '…' : `${stats.finished}/${stats.total} done`}
                </span>
              </div>

              {loading
                ? Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} style={{ height: 64, borderRadius: 10, background: 'rgba(255,255,255,.025)', border: '1.5px solid rgba(255,255,255,.04)', animation: 'shimPulse 1.2s ease-in-out infinite', animationDelay: `${i * .08}s` }} />
                  ))
                : error
                ? null
                : quests.length === 0
                ? <div style={{ height: 200, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                    <span style={{ fontSize: 34, opacity: 0.13 }}>📭</span>
                    <span style={{ fontSize: 11, color: '#484f58', fontFamily: "'JetBrains Mono',monospace", textAlign: 'center' }}>
                      No quests yet for this level.<br />Add quests with <code>phase='{phase}'</code> in Supabase.
                    </span>
                  </div>
                : quests.map((q, i) => (
                    <QuestCard key={q.id} quest={q} index={i} levelRemaining={Math.max(0, stats.xpTotal - stats.xpEarned)} onClick={() => navigate(lessonPathForQuest(q))} />
                  ))
              }
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {!teachingPreview && <ProgressPanel stats={stats} hasNextLevel={hasNextLevel} />}
              <ActivityTypesPanel quests={quests} />
              <QuestMixPanel      quests={quests} totalXP={stats.xpTotal} />

              {!loading && !error && nextQuest && (
                <button onClick={() => navigate(lessonPathForQuest(nextQuest))} style={{ width: '100%', padding: 12, borderRadius: 10, border: 'none', background: `linear-gradient(135deg,${accent},${accent}cc)`, color: '#080c11', fontSize: 12, fontWeight: 700, cursor: 'pointer', letterSpacing: '.3px', fontFamily: "'IBM Plex Sans',sans-serif", boxShadow: `0 4px 18px ${accent}40`, transition: 'all .2s', animation: 'questIn .5s ease .38s both', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = `0 8px 26px ${accent}55`; }}
                  onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = `0 4px 18px ${accent}40`; }}>
                  <span style={{ flexShrink: 0 }}>▶ Continue —</span>
                  <span style={{ minWidth: 0 }}>{nextQuest.title}</span>
                </button>
              )}

              {!loading && allDone && (
                <div style={{ padding: '14px 14px 12px', borderRadius: 10, textAlign: 'center', background: 'rgba(63,185,80,.08)', border: '1px solid rgba(63,185,80,.3)', animation: 'questIn .5s ease .38s both' }}>
                  <div style={{ fontSize: 22, marginBottom: 6 }}>🏆</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#3fb950', fontFamily: "'IBM Plex Sans',sans-serif" }}>Level {levelNumber} Complete!</div>
                  <div style={{ fontSize: 10, color: '#484f58', marginTop: 4, fontFamily: "'JetBrains Mono',monospace" }}>Total XP earned: {stats.xpEarned}</div>
                  <div style={{ fontSize: 10, color: '#8b949e', marginTop: 8, fontFamily: "'IBM Plex Sans',sans-serif" }}>
                    Use <span style={{ color: accent, fontWeight: 700 }}>{completionCta}</span> above.
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </>
  );
};

const STYLE_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&display=swap');
  @keyframes questIn   { from { opacity: 0; transform: translateX(-10px); } to { opacity: 1; transform: translateX(0); } }
  @keyframes heroIn    { from { opacity: 0; transform: translateY(-8px); }  to { opacity: 1; transform: translateY(0); } }
  @keyframes shimPulse { 0%, 100% { opacity: .35; } 50% { opacity: .7; } }
  @keyframes scan      { 0% { transform: translateY(-80%); opacity: 0; } 20% { opacity: 1; } 80% { opacity: 1; } 100% { transform: translateY(300%); opacity: 0; } }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  .ci-root { min-height: 100vh; background: #080c11; font-family: 'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif; color: #e6edf3; }
  .ci-header { min-height: 56px; padding: 10px clamp(14px, 3vw, 48px); flex-wrap: wrap; gap: 8px; }
  .ci-header-link { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 5px 13px; border: 1px solid #30363d; border-radius: 6px; color: #8b949e; font: 600 12px 'JetBrains Mono', monospace; text-decoration: none; touch-action: manipulation; }
  .ci-header-link:focus-visible { outline: 2px solid #58a6ff; outline-offset: 3px; }
  .ci-header-link:hover { color: #e6edf3; border-color: #8b949e; }
  .ci-main { width: 100%; padding: 26px clamp(12px, 4vw, 64px) 60px; overflow-wrap: anywhere; }
  .ci-hero { margin-bottom: 26px; }
  .ci-hero-content {
    position: relative; z-index: 1; min-height: 162px; padding: 22px 28px;
    display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 24px;
  }
  .ci-hero-actions { display: flex; flex-direction: column; align-items: flex-end; align-self: start; gap: 8px; }
  .ci-hero-actions > * { max-width: 100%; }
  .ci-two-col { display: grid; grid-template-columns: minmax(0, 3fr) minmax(16rem, 1fr); gap: clamp(18px, 2vw, 32px); align-items: start; }
  .ci-two-col > div, .ci-hero-content > div { min-width: 0; }
  .ci-root button:focus-visible { outline: 2px solid #58a6ff; outline-offset: 3px; }
  @media (max-width: 56rem) {
    .ci-two-col, .ci-hero-content { grid-template-columns: minmax(0, 1fr); }
    .ci-hero-actions { align-items: flex-start; }
  }

  @media (max-width: 768px) {
    .ci-header-brand, .ci-header-sep { display: none !important; }
    .ci-header-link { font-size: 14px; }
    .ci-xp-pill { padding: 5px 10px !important; }
    .ci-xp-pill span:last-child { font-size: 12px !important; }

    .ci-main { padding: 14px 12px 48px; }
    .ci-hero { margin-bottom: 14px; }
    .ci-hero-content { min-height: 0; padding: 18px; gap: 16px; }
    .ci-two-col { gap: 14px; }
    .ci-root button, .ci-root .magnetic-button-face { min-height: 44px; font-size: 14px !important; touch-action: manipulation; }
    .ci-quest-toggle { padding: 14px !important; gap: 10px !important; }
    .ci-quest-title { font-size: 16px !important; line-height: 1.4; }
    .ci-quest-meta { font-size: 12px !important; color: #8b949e !important; line-height: 1.5; }
    .ci-hero-description, .ci-subtopic { font-size: 14px !important; line-height: 1.6; }
    .ci-stat-label, .ci-stat-value, .ci-mix-value { font-size: 13px !important; }
    .ci-activity-name, .ci-mix-label { font-size: 14px !important; }
    .ci-activity-description { font-size: 12px !important; color: #8b949e !important; line-height: 1.5; }
    .ci-panel-heading { font-size: 11px !important; color: #8b949e !important; }
    .ci-hero-actions { align-items: stretch; }
    .ci-hero-actions > div { align-self: flex-start; }

    .ci-root .ci-two-col > div:first-child > div {
      margin-bottom: 10px !important;
    }
  }

  @media (max-width: 480px) {
    .ci-header-actions { width: 100%; justify-content: space-between; }
  }
`;

export default CampaignInside;
