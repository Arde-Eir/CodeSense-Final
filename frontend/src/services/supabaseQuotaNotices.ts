export interface SupabaseQuotaNotice {
  readonly title: string
  readonly description: string
  readonly allowance: string
  readonly guidance: string
  readonly source: string
}

const billingSource = 'https://supabase.com/docs/guides/platform/billing-on-supabase'
const databaseAllowance = 'Free plan: 500 MB database per project.'
const realtimeAllowance = 'Free plan: 2 million Realtime messages per month and 200 peak connections across the organization; 100 messages per second per project.'
const egressAllowance = 'Free plan: 5 GB uncached egress and a separate 5 GB cached egress per month across the organization.'
const storageAllowance = 'Free plan: 1 GB file storage across the organization, shared by recordings, avatars and backgrounds. Uploads are limited to 50 MB per file; bucket and application limits can be lower.'

export const recordingQuota: SupabaseQuotaNotice = {
  title: 'Live teaching & recording',
  description: 'Recording uploads use file storage; saved examples and lesson records use the database. Live lesson signaling uses Realtime; live video travels directly between browsers.',
  allowance: `${storageAllowance} ${databaseAllowance} ${realtimeAllowance}`,
  guidance: 'Record only the teaching time you need, stop when finished, and delete obsolete lessons from the recording library. Open live lessons only while watching.',
  source: billingSource,
}
export const playbackQuota: SupabaseQuotaNotice = {
  title: 'Recording playback & downloads',
  description: 'Every student replay or download transfers stored video from Supabase.',
  allowance: egressAllowance,
  guidance: 'Avoid unnecessary replays and leaving recordings playing unattended. Deleting a recording frees storage but does not reset monthly transfer usage.',
  source: 'https://supabase.com/docs/guides/platform/manage-your-usage/egress',
}
export const profileQuota: SupabaseQuotaNotice = {
  title: 'Profile images & settings',
  description: 'Avatar and background uploads use file storage; viewing images transfers data. Saved profile settings use database space.',
  allowance: `${storageAllowance} ${egressAllowance}`,
  guidance: 'Use small, compressed images and avoid unnecessary uploads. The recording library storage estimate also includes profile image files in this project.',
  source: billingSource,
}
export const analysisQuota: SupabaseQuotaNotice = {
  title: 'Saved Sandbox analyses',
  description: 'Signed-in analyses save code and reports to the database. During a live teaching lesson, successful professor analyses save classroom examples.',
  allowance: databaseAllowance,
  guidance: 'Avoid repeated identical runs that create unnecessary records. Guest and public preview analyses do not save account records.',
  source: billingSource,
}
export const campaignQuota: SupabaseQuotaNotice = {
  title: 'Campaign saves & updates',
  description: 'Attempts, hints, completion and XP are saved to the database; live quest updates use Realtime. Professor preview progress stays local, while shared teaching examples are saved.',
  allowance: `${databaseAllowance} ${realtimeAllowance}`,
  guidance: 'Avoid unnecessary resets and duplicate teaching examples. Close unused Campaign tabs to release their live subscriptions.',
  source: billingSource,
}
export const campaignOverviewQuota: SupabaseQuotaNotice = {
  title: 'Campaign level overview',
  description: 'Opening the Campaign map loads level information, available quests and the learner’s completion status. This view reads existing progress.',
  allowance: egressAllowance,
  guidance: 'Keep one Campaign map open and avoid repeatedly reopening it to check unchanged progress. Student attempts are saved from the activity itself.',
  source: billingSource,
}
export const campaignLevelQuota: SupabaseQuotaNotice = {
  title: 'Campaign quest list',
  description: 'Opening a level loads its quests and completion records. In personal practice, progress and XP updates also use a live subscription.',
  allowance: `${egressAllowance} ${realtimeAllowance}`,
  guidance: 'Close duplicate level tabs after choosing an activity. Use the activity page to save answers; reopening the quest list does not create a new attempt.',
  source: billingSource,
}
export const questPublishingQuota: SupabaseQuotaNotice = {
  title: 'Publishing Campaign quests',
  description: 'Each saved quest stores its theory, questions, answers and hints in the database. Learners loading that content use data transfer.',
  allowance: `${databaseAllowance} ${egressAllowance}`,
  guidance: 'Update the existing quest when revising a lesson. Save as New creates another stored quest; review imported content before publishing.',
  source: billingSource,
}
export const userManagementQuota: SupabaseQuotaNotice = {
  title: 'Managing user accounts',
  description: 'Searches and account pages load profile data. Ban and permission changes also create administrative history; viewing an account does not sign in as that user.',
  allowance: `${databaseAllowance} ${egressAllowance}`,
  guidance: 'Search for the required account before opening its records. Avoid repeating the same permission change; open Live Help only when assistance is needed.',
  source: billingSource,
}
export const recentActivityQuota: SupabaseQuotaNotice = {
  title: 'Recent administrator activity',
  description: 'This dashboard preview reads the existing audit entries. Displaying the preview does not create a second copy of those records.',
  allowance: egressAllowance,
  guidance: 'Use the audit log when you need more detail instead of repeatedly refreshing the dashboard preview.',
  source: billingSource,
}
export const auditQuota: SupabaseQuotaNotice = {
  title: 'Administrator audit history',
  description: 'Administrative actions add audit records to the database. Opening or refreshing the audit log transfers the latest entries to this page.',
  allowance: `${databaseAllowance} ${egressAllowance}`,
  guidance: 'Review the loaded entries before refreshing. Reversing an administrative action can add another history entry; it does not erase the original action.',
  source: billingSource,
}
export const announcementQuota: SupabaseQuotaNotice = {
  title: 'Publishing announcements',
  description: 'Published announcement text is stored in the database. Delivery to open notification inboxes uses Realtime, and account read/dismissal receipts are stored separately.',
  allowance: `${databaseAllowance} ${realtimeAllowance}`,
  guidance: 'Edit an existing announcement when updating the same information. Avoid publishing duplicate announcements to every open inbox.',
  source: billingSource,
}
export const teachingExamplesQuota: SupabaseQuotaNotice = {
  title: 'Saving teaching examples',
  description: 'Successful Sandbox analyses during a live lesson save source snapshots. Sharing a Campaign example stores its theory snapshot. These examples use database space separately from the video files.',
  allowance: databaseAllowance,
  guidance: 'Share distinct examples instead of repeatedly saving the same demonstration. Deleting a lesson also removes its examples, so review them before removing an obsolete lesson.',
  source: billingSource,
}
export const classroomQuota: SupabaseQuotaNotice = {
  title: 'Classrooms & preserved records',
  description: 'Sections, enrollments, saved analyses and student progress share database space. Preserving a section keeps all of its records.',
  allowance: databaseAllowance,
  guidance: 'Reuse an existing section when appropriate. Review obsolete sections and their recordings before deleting data you no longer need.',
  source: billingSource,
}
export const standingsQuota: SupabaseQuotaNotice = {
  title: 'Classroom standings and student controls',
  description: 'Student searches, pages and Refresh standings load this section’s rankings. XP and leaderboard-visibility changes save adjustment history in the database.',
  allowance: `${egressAllowance} ${databaseAllowance}`,
  guidance: 'Search for the student you need and review current XP before saving an adjustment. Hiding a student from rankings preserves their learning records.',
  source: billingSource,
}
export const classroomInsightsQuota: SupabaseQuotaNotice = {
  title: 'Classroom learning insights',
  description: 'This report reads Campaign topic completion, attempts, hints and weekly Sandbox activity for the selected classroom. Opening it does not save another copy of student work.',
  allowance: egressAllowance,
  guidance: 'Refresh after students have completed new work. Review the current topic page before loading another page of insights.',
  source: billingSource,
}
export const teachingLibraryQuota: SupabaseQuotaNotice = {
  title: 'Browsing the teaching library',
  description: 'The open library checks lesson status every five seconds. Selecting a lesson also loads its saved examples and recording-part list; playing a recording transfers the video separately.',
  allowance: egressAllowance,
  guidance: 'Close the library when you finish reviewing lessons. Minimizing a section keeps its page and player mounted, so pause video separately when you want playback to stop.',
  source: billingSource,
}
export const leaderboardQuota: SupabaseQuotaNotice = {
  title: 'Global leaderboard updates',
  description: 'Global ranking queries read active player profiles and activity. Profile changes notify open personal-practice leaderboard views and trigger refreshed rankings.',
  allowance: `${realtimeAllowance} ${egressAllowance}`,
  guidance: 'Keep one global leaderboard tab open. Close duplicate ranking views rather than manually refreshing them repeatedly.',
  source: billingSource,
}
export const progressQuota: SupabaseQuotaNotice = {
  title: 'Personal progress report',
  description: 'The report loads the learner’s analysis history, quest progress and profile. In personal practice, live changes trigger another report refresh.',
  allowance: `${egressAllowance} ${realtimeAllowance}`,
  guidance: 'Use the existing history in the report and close duplicate progress-report tabs. Refresh after new work has finished saving.',
  source: billingSource,
}
export const dashboardProgressQuota: SupabaseQuotaNotice = {
  title: 'Dashboard progress summary',
  description: 'This card loads section or personal XP, completed-quest counts and the latest saved code snippet. The dashboard summary does not create new learning records.',
  allowance: egressAllowance,
  guidance: 'Open the full progress report when you need detailed history instead of repeatedly reloading the whole dashboard.',
  source: billingSource,
}
export const notificationQuota: SupabaseQuotaNotice = {
  title: 'Notifications & announcements',
  description: 'Notification updates use Realtime and data transfer. Account read and dismissal receipts are stored in the database; hiding a notification does not delete its announcement.',
  allowance: `${databaseAllowance} ${realtimeAllowance}`,
  guidance: 'Close unused dashboard tabs. Administrators should review obsolete announcements before deleting them.',
  source: billingSource,
}
export const supportQuota: SupabaseQuotaNotice = {
  title: 'Live help & chat',
  description: 'Live help uses Supabase Realtime for private connection setup and session heartbeats, and the database for session/action records. Video, cursor actions and chat travel directly between browsers using WebRTC.',
  allowance: `${realtimeAllowance} ${databaseAllowance}`,
  guidance: 'Keep help sessions short and end sharing as soon as help is finished. This session chat is temporary; session records still use database space.',
  source: 'https://supabase.com/docs/guides/realtime/limits',
}
export const chatQuota: SupabaseQuotaNotice = {
  title: 'Live-help chat messages',
  description: 'Live-help chat travels through the encrypted WebRTC connection. Supabase Realtime maintains private session signaling; chat history stays in memory and clears when the session closes.',
  allowance: realtimeAllowance,
  guidance: 'End the help session when the conversation is finished. Minimizing the chat only hides it and keeps the session connected.',
  source: 'https://supabase.com/docs/guides/realtime/limits',
}
export const authQuota: SupabaseQuotaNotice = {
  title: 'Account access',
  description: 'Distinct accounts using authentication count toward the shared monthly active user allowance; repeated sign-ins by one account in the same month do not create extra active users.',
  allowance: 'Free plan: 50,000 monthly active users across the organization. Authentication endpoints also have request rate limits.',
  guidance: 'Use your existing account and wait before retrying if sign-in is rate limited.',
  source: billingSource,
}
export const signupQuota: SupabaseQuotaNotice = {
  title: 'Registration & confirmation emails',
  description: 'New accounts use authentication and database resources. If email confirmation is enabled, signup also uses your configured email provider.',
  allowance: 'Free plan: 50,000 monthly active users. Supabase’s built-in email sender allows only 2 emails per hour per project, restricted to authorized team addresses. Custom SMTP has its own configured limits.',
  guidance: 'Avoid duplicate registrations or repeated confirmation requests. Ask the administrator to check email configuration when confirmation cannot be delivered.',
  source: 'https://supabase.com/docs/guides/auth/auth-smtp',
}
export const recoveryRequestQuota: SupabaseQuotaNotice = {
  title: 'Secret-code recovery requests',
  description: 'A recovery request stores account-identification and administrator-review history in the database. This recovery flow does not send a reset email.',
  allowance: databaseAllowance,
  guidance: 'Review the existing recovery request before submitting another. Administrators verify the owner and issue a private reset link from the recovery queue.',
  source: billingSource,
}
export const adminAccessRequestQuota: SupabaseQuotaNotice = {
  title: 'Administrator-access requests',
  description: 'Access requests store the applicant’s reason, review note and decision. Rejected and approved requests remain as permission-review history.',
  allowance: databaseAllowance,
  guidance: 'Review the latest request status before submitting another application. Selecting the Professional profile category does not itself grant administrator or professor privileges.',
  source: billingSource,
}
