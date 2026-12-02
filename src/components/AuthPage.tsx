import { useEffect, useState } from 'react';
import { backendReady, googleEnabled, sendPasswordReset, signIn, signInWithGoogle, signUp } from '../lib/api';

export function Avatar({ emoji, color, size = 40 }: { emoji: string; color: number; size?: number }) {
  return (
    <span className="avatar-badge" style={{ width: size, height: size, fontSize: size * 0.55, background: `hsl(${color} 45% 32%)` }}>
      {emoji}
    </span>
  );
}

export function AuthPage({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [google, setGoogle] = useState(false);
  useEffect(() => { googleEnabled().then(setGoogle); }, []);

  if (!backendReady) return <SetupNeeded />;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(''); setInfo('');
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'signin') run(async () => { await signIn(email, password); onDone(); });
    else if (mode === 'reset') run(async () => { await sendPasswordReset(email); setInfo('Check your email for a reset link.'); });
    else run(async () => {
      if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error('Username: 3–20 characters, lowercase letters, numbers or _');
      if (password.length < 8) throw new Error('Password must be at least 8 characters.');
      const { needsConfirm } = await signUp(email, password, displayName.trim(), username);
      if (needsConfirm) setInfo('Almost there! Check your email and click the confirmation link, then sign in.');
      else onDone();
    });
  };

  return (
    <div className="auth-wrap">
      <form className="panel-card auth-card" onSubmit={submit}>
        <h2>{mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back 👋'}</h2>
        <p className="muted">
          {mode === 'signup' ? 'Save your streaks, make friends, and sync across devices.' : 'Sign in to sync your study data and see your friends.'}
        </p>

        {mode !== 'reset' && google && (
          <>
            <button type="button" className="google-btn" disabled={busy} onClick={() => run(signInWithGoogle)}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
              Continue with Google
            </button>
            <div className="or"><span>or with email</span></div>
          </>
        )}

        {mode === 'signup' && (
          <>
            <label className="field"><span>Display name</span>
              <input required maxLength={40} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Meghna" />
            </label>
            <label className="field"><span>Username</span>
              <input required maxLength={20} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} placeholder="meghna_studies" />
              <small className="muted">Friends find you with this.</small>
            </label>
          </>
        )}
        <label className="field"><span>Email</span>
          <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'reset' && (
          <label className="field"><span>Password</span>
            <input required type="password" minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}

        {error && <p className="form-error">{error}</p>}
        {info && <p className="form-info">{info}</p>}

        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}
        </button>

        <div className="auth-switch">
          {mode === 'signin' && <>
            <button type="button" className="link" onClick={() => setMode('signup')}>New here? Create an account</button>
            <button type="button" className="link" onClick={() => setMode('reset')}>Forgot password?</button>
          </>}
          {mode !== 'signin' && <button type="button" className="link" onClick={() => setMode('signin')}>Back to sign in</button>}
        </div>
      </form>
    </div>
  );
}

function SetupNeeded() {
  return (
    <div className="auth-wrap">
      <div className="panel-card auth-card">
        <h2>Accounts aren't connected yet</h2>
        <p className="muted">StudyNest is running in guest mode. Your data is saved on this device only. To turn on accounts:</p>
        <ol className="steps">
          <li>Create a free project at <strong>supabase.com</strong>.</li>
          <li>In the project, open <strong>SQL Editor</strong>, paste the contents of <code>supabase/schema.sql</code>, and press Run.</li>
          <li>Copy <code>.env.example</code> to <code>.env.local</code> and fill in the Project URL and anon key (Project Settings → API).</li>
          <li>Restart the app.</li>
        </ol>
        <p className="muted">Google sign-in also needs Authentication → Providers → Google switched on in Supabase.</p>
      </div>
    </div>
  );
}
