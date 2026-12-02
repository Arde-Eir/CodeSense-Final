import { useState, type ComponentPropsWithoutRef, type ReactElement } from 'react'
import './PasswordInput.css'

type PasswordInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'id'> & {
  id: string
  visibilityLabel: string
}

export function PasswordInput({ id, visibilityLabel, style, disabled, ...inputProps }: PasswordInputProps): ReactElement {
  const [visible, setVisible] = useState(false)

  return <div className="password-input" data-support-private>
    <input {...inputProps} id={id} type={visible ? 'text' : 'password'} disabled={disabled}
      style={{ ...style, boxSizing: 'border-box', paddingRight: 78 }} />
    <button type="button" className="password-input-toggle" data-testid={`${id}-visibility-toggle`}
      aria-label={`${visible ? 'Hide' : 'Show'} ${visibilityLabel}`} aria-controls={id} aria-pressed={visible}
      disabled={disabled} onClick={() => setVisible(previous => !previous)}>{visible ? 'Hide' : 'Show'}</button>
  </div>
}
