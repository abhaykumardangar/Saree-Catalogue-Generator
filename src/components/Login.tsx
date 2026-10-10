import React, { useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { LogIn, UserPlus, AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';

interface LoginProps {
  onLoginSuccess?: () => void;
}

export const Login: React.FC<LoginProps> = ({ onLoginSuccess }) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setErrorMsg('Please configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (mode === 'signin') {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes('email not confirmed')) {
          setErrorMsg('Email not confirmed yet. Click "Confirm user" in your Supabase Auth dashboard, or check your inbox.');
        } else {
          setErrorMsg(error.message);
        }
      } else if (data?.session) {
        if (onLoginSuccess) {
          onLoginSuccess();
        }
      }
    } else {
      // Sign Up fresh account
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMsg(error.message);
      } else if (data?.session) {
        // Logged in immediately
        setSuccessMsg('Account created successfully! Logging you in...');
        if (onLoginSuccess) {
          setTimeout(() => onLoginSuccess(), 600);
        }
      } else {
        // Confirmation required by project settings
        setSuccessMsg('Account created! If your Supabase project requires confirmation, click "Confirm user" in your Supabase Auth dashboard or check your inbox.');
      }
    }

    setLoading(false);
  };

  return (
    <div className="flex-1 flex flex-col justify-center px-6 py-10 max-w-[430px] mx-auto w-full">
      <div className="mb-6 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-indigo-600/20 text-indigo-400 mb-3 border border-indigo-500/30">
          {mode === 'signin' ? <LogIn className="w-8 h-8" /> : <UserPlus className="w-8 h-8" />}
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Saree Catalogue</h1>
        <p className="text-xs text-neutral-400 mt-1">
          {mode === 'signin'
            ? 'Sign in to access your saree photo library'
            : 'Create a fresh account to get started'}
        </p>
      </div>

      {/* Tab Switcher: Sign In vs Create Account */}
      <div className="flex p-1 mb-5 bg-neutral-900 border border-neutral-800 rounded-2xl">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setErrorMsg(null);
            setSuccessMsg(null);
          }}
          className={`flex-1 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            mode === 'signin'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setErrorMsg(null);
            setSuccessMsg(null);
          }}
          className={`flex-1 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            mode === 'signup'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          Create Account
        </button>
      </div>

      {!isSupabaseConfigured && (
        <div className="mb-5 p-4 rounded-xl bg-amber-950/60 border border-amber-600/40 text-amber-200 text-xs flex gap-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-amber-400 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-300">Supabase keys not configured</p>
            <p className="mt-1 text-xs text-amber-200/80">
              Update <code className="bg-black/40 px-1 py-0.5 rounded">.env</code> with your Supabase URL & Anon Key.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="mb-5 p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex gap-2.5 items-start">
          <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400 mt-0.5" />
          <p className="text-xs leading-relaxed">{errorMsg}</p>
        </div>
      )}

      {successMsg && (
        <div className="mb-5 p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex gap-2.5 items-start">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400 mt-0.5" />
          <p className="text-xs leading-relaxed">{successMsg}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-[11px] font-semibold text-neutral-300 mb-1.5 uppercase tracking-wider">
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            className="w-full h-12 px-4 rounded-xl bg-neutral-900 border border-neutral-700 text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500 text-sm"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-neutral-300 mb-1.5 uppercase tracking-wider">
            Password
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              className="w-full h-12 pl-4 pr-11 rounded-xl bg-neutral-900 border border-neutral-700 text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              title={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-0 top-0 h-12 w-11 flex items-center justify-center text-neutral-400 hover:text-white transition-colors focus:outline-none"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full h-12 mt-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-semibold text-sm transition-all flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-indigo-600/30"
        >
          {loading ? (
            'Processing...'
          ) : mode === 'signin' ? (
            'Sign In'
          ) : (
            'Create Account & Start'
          )}
        </button>
      </form>

      <div className="mt-6 text-center">
        {mode === 'signin' ? (
          <p className="text-xs text-neutral-400">
            Don't have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className="text-indigo-400 hover:text-indigo-300 font-medium underline underline-offset-2 ml-1"
            >
              Create one here
            </button>
          </p>
        ) : (
          <p className="text-xs text-neutral-400">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className="text-indigo-400 hover:text-indigo-300 font-medium underline underline-offset-2 ml-1"
            >
              Sign In
            </button>
          </p>
        )}
      </div>
    </div>
  );
};
