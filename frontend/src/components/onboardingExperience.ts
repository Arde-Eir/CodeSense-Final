import type { ExplorerProfile } from '@/types'

export interface StartingExperience {
  label: string
  signupDescription: string
  introduction: string
  primaryAction: { label: string; path: '/campaign' | '/sandbox' }
  secondaryAction: { label: string; path: '/tutorials' | '/campaign' }
}

/** Profile categories suggest starting activities independently of skill and teaching permissions. */
export const STARTING_EXPERIENCES: Readonly<Record<NonNullable<ExplorerProfile['userType']>, StartingExperience>> = {
  student: {
    label: 'Student',
    signupDescription: 'Start with guided lessons and Campaign practice.',
    introduction: 'Build your C++ understanding step by step with lessons, guided quests and saved progress.',
    primaryAction: { label: 'Start guided practice', path: '/campaign' },
    secondaryAction: { label: 'Read the tutorials', path: '/tutorials' },
  },
  professional: {
    label: 'Professional',
    signupDescription: 'Start with Sandbox analysis and independent practice.',
    introduction: 'Bring your C++ code into Sandbox to inspect its control flow and safety findings, then use Campaign for focused practice.',
    primaryAction: { label: 'Open Sandbox', path: '/sandbox' },
    secondaryAction: { label: 'Practice in Campaign', path: '/campaign' },
  },
}
