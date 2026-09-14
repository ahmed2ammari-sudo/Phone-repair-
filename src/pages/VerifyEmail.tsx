import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { sendEmailVerification, signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuthStore } from '../store/authStore';
import { Mail, ArrowRight, LogOut, RefreshCw } from 'lucide-react';

export default function VerifyEmail() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleResend = async () => {
    if (!user) return;
    setError('');
    setSuccess('');
    setLoading(true);
    
    try {
      await sendEmailVerification(user);
      setSuccess('Un e-mail de vérification a été renvoyé.');
    } catch (err: any) {
      if (err.code === 'auth/too-many-requests') {
        setError('Veuillez patienter quelques instants avant de demander un nouvel e-mail.');
      } else {
        setError(err.message || "Erreur lors de l'envoi de l'e-mail.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerified = async () => {
    if (!user) return;
    setLoading(true);
    try {
      await user.reload(); // Reload the user to get the latest emailVerified status
      if (user.emailVerified) {
        navigate('/onboarding');
      } else {
        setError("Votre adresse e-mail n'est pas encore vérifiée.");
      }
    } catch (err: any) {
      setError("Erreur lors de la vérification du statut.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    navigate('/login');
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
            Nous avons envoyé un e-mail de vérification à :<br/>
            <span className="font-medium text-slate-900 mt-1 block">{user?.email}</span>
          </p>
        </div>

        <div className="space-y-4 pt-4">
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

          <button
            onClick={handleCheckVerified}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 transition-colors"
          >
            {loading ? <RefreshCw className="w-5 h-5 animate-spin" /> : <ArrowRight className="w-5 h-5" />}
            J'ai vérifié mon e-mail
          </button>

          <button
            onClick={handleResend}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 transition-colors"
          >
            Renvoyer l'e-mail
          </button>
        </div>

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
