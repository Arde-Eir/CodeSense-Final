import type { ReactElement } from 'react'
import { getPasswordRequirements } from '@/services/passwordPolicy'
import './PasswordRequirements.css'

export function PasswordRequirements({ id, password, confirmation }: { id: string; password: string; confirmation: string }): ReactElement {
  const requirements = getPasswordRequirements(password)
  return <div id={`${id}-requirements`} className="password-requirements" data-testid={`${id}-requirements`} data-support-private>
    <p>Use a unique secret code. Spaces and passphrases are welcome.</p>
    <ul>
      <li data-testid={`${id}-length`} data-met={requirements.longEnough}>{requirements.longEnough ? '✓' : '○'} At least 8 characters</li>
      <li data-met={requirements.withinByteLimit}>{requirements.withinByteLimit ? '✓' : '○'} Within 72 bytes (up to 72 plain letters, numbers or spaces)</li>
      <li data-testid={`${id}-common`} data-met={password.length > 0 && requirements.uncommon}>{password.length > 0 && requirements.uncommon ? '✓' : '○'} Avoid common passwords</li>
      <li data-testid={`${id}-match`} data-met={confirmation.length > 0 && password === confirmation}>{confirmation.length > 0 && password === confirmation ? '✓' : '○'} Confirmation matches</li>
    </ul>
    <p>Known breached passwords are checked when you submit.</p>
  </div>
}
