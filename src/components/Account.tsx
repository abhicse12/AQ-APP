import { useState } from 'react'
import { Modal } from './Modal'

type Step = 'Sign in' | 'Create account' | 'Verify email' | 'Forgot password' | 'Change password'
export function Account({
  close,
  connected,
  configured,
}: {
  close: () => void
  connected: () => Promise<void>
  configured: boolean
}) {
  const [step, go] = useState<Step>('Sign in')
  const [username, user] = useState('')
  const [password, pass] = useState('')
  const [confirmationCode, code] = useState('')
  const [error, fail] = useState('')
  const [note, say] = useState('')
  const [busy, wait] = useState(false)
  const verifying = step === 'Verify email' || step === 'Change password'
  function move(next: Step, message = '') {
    fail('')
    say(message)
    code('')
    pass('')
    go(next)
  }
  async function submit() {
    wait(true)
    fail('')
    say('')
    try {
      const auth = await import('../services/cloud')
      if (step === 'Create account') {
        const result = await auth.signUp({
          username,
          password,
          options: { userAttributes: { email: username } },
        })
        if (result.isSignUpComplete) move('Sign in', 'Account created. Sign in to continue.')
        else move('Verify email', 'Check your inbox for a verification code.')
      } else if (step === 'Verify email') {
        await auth.confirmSignUp({ username, confirmationCode })
        move('Sign in', 'Email verified. Sign in to continue.')
      } else if (step === 'Forgot password') {
        await auth.resetPassword({ username })
        move('Change password', 'Enter your email code and a new password.')
      } else if (step === 'Change password') {
        await auth.confirmResetPassword({ username, confirmationCode, newPassword: password })
        move('Sign in', 'Password changed. Sign in again.')
      } else {
        const result = await auth.signIn({ username, password })
        if (result.isSignedIn) await connected()
        else if (result.nextStep.signInStep === 'CONFIRM_SIGN_UP') {
          await auth.resendSignUpCode({ username })
          move('Verify email', 'Check your email for a new code.')
        } else move('Forgot password', 'Reset your password to continue.')
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  if (!configured)
    return (
      <Modal title="Local demo" close={close}>
        <p>
          Your grounds and practice settings stay in this browser. Captain sign-in requires an Amplify
          backend.
        </p>
        <button className="primary" onClick={close}>
          Continue in demo
        </button>
      </Modal>
    )
  return (
    <Modal title={step} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label>
          Email
          <input
            type="email"
            required
            autoComplete="username"
            value={username}
            onChange={(e) => user(e.target.value.trim())}
            readOnly={verifying}
          />
        </label>
        {verifying && (
          <label>
            Confirmation code
            <input
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              value={confirmationCode}
              onChange={(e) => code(e.target.value.trim())}
            />
          </label>
        )}
        {step !== 'Verify email' && step !== 'Forgot password' && (
          <label>
            {step === 'Change password' ? 'New password' : 'Password'}
            <input
              required
              type="password"
              autoComplete={step === 'Sign in' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => pass(e.target.value)}
            />
          </label>
        )}
        {note && <p role="status">{note}</p>}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {step === 'Forgot password' ? 'Send reset code' : step}
        </button>
      </form>
      <div className="row">
        {step === 'Sign in' ? (
          <>
            <button className="link" onClick={() => move('Create account')}>
              Create account
            </button>
            <button className="link" onClick={() => move('Forgot password')}>
              Forgot password?
            </button>
          </>
        ) : (
          <button className="link" onClick={() => move('Sign in')}>
            Back to sign in
          </button>
        )}
      </div>
    </Modal>
  )
}
