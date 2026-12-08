import { createContext, useContext } from 'react'
import type { TeachingLesson } from '@/services/classroomTeaching'

export interface ClassroomTeachingValue {
  lesson: TeachingLesson | null; stream: MediaStream | null; viewers: number; savedParts: number
  sourceSize: string | null
  busy: boolean; error: string | null; warning: string | null
  startScreenLesson: (title: string) => Promise<void>
  startNarratedLesson: (title: string) => Promise<void>
  stop: () => Promise<void>
  saveSource: (source: string) => Promise<void>
  saveQuest: (questId: string, title: string) => Promise<void>
}
export const ClassroomTeachingContext = createContext<ClassroomTeachingValue | null>(null)
export function useClassroomTeaching(): ClassroomTeachingValue | null { return useContext(ClassroomTeachingContext) }
