import { useState } from 'react'

type Props = {
  onSignIn: (name: string, password: string) => Promise<void>
}

/** The page before every other, once the hub has accounts. */
export function SignIn({ onSignIn }: Props) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  const submit = async (event: Event) => {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      await onSignIn(name.trim(), password)
    } catch (failure) {
      setError((failure as Error).message)
      setPassword('')
      setSending(false)
    }
  }

  return (
    <main className="sign-in">
      <span className="brand">
        xteam
        <span className="brand-mark" aria-hidden="true">
          ///
        </span>
      </span>
      <form className="sign-in-fields" onSubmit={submit}>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            value={name}
            required
            autoFocus
            autoComplete="username"
            autoCapitalize="off"
            spellcheck={false}
            onInput={(event) => setName(event.currentTarget.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input
            type="password"
            value={password}
            required
            autoComplete="current-password"
            onInput={(event) => setPassword(event.currentTarget.value)}
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button type="submit" className="btn btn--primary" disabled={sending}>
          {sending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
