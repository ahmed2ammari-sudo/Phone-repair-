import { useState, useEffect, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuthStore } from '../store/authStore';
import { otpService } from '../services/otpService';
import { Mail, LogOut, RefreshCw, KeyRound } from 'lucide-react';

export default function VerifyEmail() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown > 0) {
      const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);

  const handleResend = async () => {
    if (!user || cooldown > 0) return;
    setError('');
    setSuccess('');
    setLoading(true);
    
    try {
      await otpService.requestOtp(user);
      setSuccess('Un nouveau code a été envoyé.');
      setCooldown(60);
    } catch (err: any) {
      setError(err.message || "Erreur lors de l'envoi du code.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!user || code.length !== 6) return;
    
    setError('');
    setSuccess('');
    setLoading(true);
    
    try {
      await otpService.verifyOtp(user, code);
      await user.reload(); // Reload user to get latest emailVerified status
      if (auth.currentUser?.emailVerified) {
        navigate('/onboarding');
      }
    } catch (err: any) {
      setError(err.message || "Code invalide.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    navigate('/');
  };

  useEffect(() => {
    if (user?.emailVerified) {
      navigate('/onboarding');
    }
  }, [user, navigate]);

  if (user?.emailVerified) return null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 bg-white p-8 rounded-2xl shadow-sm border border-slate-100">
        
        <div className="text-center">
          <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-indigo-100 mb-6">
            <Mail className="h-8 w-8 text-indigo-600" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Vérifiez votre adresse e-mail</h2>
          <p className="text-slate-600 text-sm">
            Entrez le code à 6 chiffres envoyé à :<br/>
            <span className="font-medium text-slate-900 mt-1 block">{user?.email}</span>
          </p>
        </div>

        <form onSubmit={handleVerify} className="space-y-4 pt-4">
          {error && (
            <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm border border-red-100 text-center">
              {error}
            </div>
          )}
          {success && (
            <div className="bg-green-50 text-green-700 p-3 rounded-lg text-sm border border-green-100 text-center">
              {success}
            </div>
          )}
          
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Code de vérification</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <KeyRound className="h-5 w-5 text-slate-400" />
              </div>
              <input
                type="text"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="pl-10 block w-full rounded-lg border border-slate-300 px-3 py-2 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 sm:text-lg tracking-widest font-mono text-center"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || code.length !== 6}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 transition-colors"
          >
            {loading ? <RefreshCw className="w-5 h-5 animate-spin" /> : null}
            Valider le code
          </button>
          
          <button
            type="button"
            onClick={handleResend}
            disabled={loading || cooldown > 0}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 transition-colors"
          >
            {cooldown > 0 ? `Renvoyer le code (${cooldown}s)` : 'Renvoyer le code'}
          </button>
        </form>

        <div className="pt-4 text-center">
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-700 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Se déconnecter
          </button>
        </div>
      </div>
    </div>
  );
}
