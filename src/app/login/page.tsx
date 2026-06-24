'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Brain, Lock, User, ArrowRight } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [userId, setUserId] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Check if user is already logged in, redirect to dashboard if so
  useEffect(() => {
    async function checkSession() {
      try {
        const response = await fetch('/api/auth/session');
        const data = await response.json();
        if (data.authenticated) {
          router.push('/');
        }
      } catch (err) {
        console.error('Failed to verify active session:', err);
      }
    }
    checkSession();
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (!userId.trim() || !pin.trim()) {
      setError('Please fill in both fields.');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userId.trim(), pin: pin.trim() }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        router.push('/');
      } else {
        setError(data.error || 'Failed to authenticate. Please check details and try again.');
      }
    } catch (err) {
      console.error('Login request error:', err);
      setError('A network error occurred. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      {/* Dynamic Background Glow Rings */}
      <div className="absolute top-1/4 left-1/3 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/3 right-1/4 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-md glass-panel rounded-2xl p-8 shadow-2xl relative z-10 border border-white/5 bg-slate-950/45 backdrop-blur-xl animate-float">
        
        {/* Brand Logo and Title */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-violet-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-violet-500/25 mb-4 border border-white/10">
            <Brain className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-200 to-slate-400">
            XRIY
          </h1>
          <p className="text-sm text-slate-400 mt-2 text-center">
            Personal Omnichannel Knowledge Vault
          </p>
        </div>

        {/* Informational Prompt Banner */}
        <div className="mb-6 p-4 rounded-xl bg-violet-950/20 border border-violet-500/10 text-xs text-slate-300 leading-relaxed">
          <p>
            ℹ️ <strong>How to log in:</strong> Message <code className="text-violet-400 bg-violet-500/10 px-1.5 py-0.5 rounded font-mono">/login</code> to your Telegram bot. It will reply with a secure, temporary 6-digit PIN. Enter your Telegram User ID and the PIN below.
          </p>
        </div>

        {/* Error Notification */}
        {error && (
          <div className="mb-6 p-3.5 rounded-xl bg-red-950/30 border border-red-500/20 text-xs text-red-300">
            ⚠️ {error}
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* User ID Field */}
          <div>
            <label htmlFor="userId" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              Telegram User ID
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-500">
                <User className="w-4.5 h-4.5" />
              </span>
              <input
                id="userId"
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="e.g. 123456789"
                disabled={loading}
                className="w-full bg-slate-900/50 border border-slate-800 rounded-xl py-3 pl-11 pr-4 text-sm text-slate-200 placeholder-slate-500 focus:border-violet-500 focus:ring-1 focus:ring-violet-500/20 focus:outline-none transition-all duration-200 glow-input"
              />
            </div>
          </div>

          {/* OTP Pin Field */}
          <div>
            <label htmlFor="pin" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              One-Time PIN Code
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-500">
                <Lock className="w-4.5 h-4.5" />
              </span>
              <input
                id="pin"
                type="text"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} // numbers only
                placeholder="6-digit passcode"
                disabled={loading}
                className="w-full bg-slate-900/50 border border-slate-800 rounded-xl py-3 pl-11 pr-4 text-sm text-slate-200 placeholder-slate-500 tracking-[0.2em] placeholder:tracking-normal font-semibold focus:border-violet-500 focus:ring-1 focus:ring-violet-500/20 focus:outline-none transition-all duration-200 glow-input"
              />
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 shadow-lg shadow-violet-950/20 hover:shadow-violet-600/15 border border-violet-500/25 cursor-pointer active:scale-[0.98] transition-all duration-200 disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading ? (
              <span className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin"></span>
            ) : (
              <>
                Sign In to My Brain
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
