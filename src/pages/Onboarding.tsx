import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { updateUserProfile } from '../services/userService';
import { User, Store, Settings as SettingsIcon, ChevronRight, ChevronLeft, Check } from 'lucide-react';

type Step = 1 | 2 | 3;

export default function Onboarding() {
  const { user, profile, setProfile } = useAuthStore();
  const navigate = useNavigate();
  
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');


  // Form State
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  
  const [storeName, setStoreName] = useState(profile?.storeName || '');
  const [storeAddress, setStoreAddress] = useState(profile?.storeAddress || '');
  const [storeCity, setStoreCity] = useState(profile?.storeCity || '');
  const [storeCountry, setStoreCountry] = useState(profile?.storeCountry || '');
  
  const [currency, setCurrency] = useState(profile?.currency || 'EUR');
  const [timezone, setTimezone] = useState(profile?.timezone || 'Europe/Paris');

  useEffect(() => {
    if (profile) {
      if (profile.fullName) setFullName(profile.fullName);
      if (profile.phone) setPhone(profile.phone);
      if (profile.storeName) setStoreName(profile.storeName);
      if (profile.storeAddress) setStoreAddress(profile.storeAddress);
      if (profile.storeCity) setStoreCity(profile.storeCity);
      if (profile.storeCountry) setStoreCountry(profile.storeCountry);
      if (profile.currency) setCurrency(profile.currency);
      if (profile.timezone) setTimezone(profile.timezone);
    }
  }, [profile]);
  // If they somehow get here after completing onboarding, send them home
  useEffect(() => {
    if (profile?.onboardingCompleted) {
      navigate('/');
    }
  }, [profile, navigate]);

  if (profile?.onboardingCompleted) return null;

  const handleNext = () => {
    if (step === 1) {
      if (!fullName) {
        setError("Veuillez saisir votre nom complet.");
        return;
      }
    } else if (step === 2) {
      if (!storeName) {
        setError("Veuillez saisir le nom de votre magasin.");
        return;
      }
    }
    setError('');
    setStep((prev) => (prev + 1) as Step);
  };

  const handlePrev = () => {
    setError('');
    setStep((prev) => (prev - 1) as Step);
  };

  const handleComplete = async () => {
    if (!user) return;
    setError('');
    setLoading(true);
    
    try {
      const updateData = {
        fullName,
        phone,
        storeName,
        storeAddress,
        storeCity,
        storeCountry,
        currency,
        timezone,
        onboardingCompleted: true
      };
      
      await updateUserProfile(user.uid, updateData);
      
      // Update local store so protected route passes
      if (profile) {
        setProfile({ ...profile, ...updateData });
      }
      
      navigate('/');
    } catch (err: any) {
      setError("Erreur lors de la sauvegarde de votre profil.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl w-full bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        
        {/* Header */}
        <div className="bg-indigo-600 px-8 py-8 text-center text-white relative">
          <img src="/logo.png" alt="DEVICIO Logo" className="h-10 w-auto mx-auto object-contain mb-4 filter brightness-0 invert" />
          <h2 className="text-2xl font-bold">Bienvenue sur DEVICIO</h2>
          <p className="text-indigo-100 mt-2">Configurons votre espace professionnel</p>
        </div>

        <div className="px-8 py-8">
          {/* Progress Steps */}
          <div className="mb-8">
            <div className="flex items-center justify-between relative">
              <div className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-1 bg-slate-100 rounded-full z-0"></div>
              <div 
                className="absolute left-0 top-1/2 -translate-y-1/2 h-1 bg-indigo-500 rounded-full z-0 transition-all duration-300"
                style={{ width: `${((step - 1) / 2) * 100}%` }}
              ></div>
              
              {[1, 2, 3].map((num) => (
                <div 
                  key={num}
                  className={`relative z-10 flex items-center justify-center w-10 h-10 rounded-full border-2 bg-white transition-colors duration-300 ${
                    step >= num ? 'border-indigo-500 text-indigo-600' : 'border-slate-200 text-slate-400'
                  }`}
                >
                  {step > num ? <Check className="w-5 h-5" /> : <span className="font-medium">{num}</span>}
                </div>
              ))}
            </div>
            <div className="flex justify-between mt-2 text-xs font-medium text-slate-500">
              <span className={step >= 1 ? 'text-indigo-600' : ''}>Informations</span>
              <span className={step >= 2 ? 'text-indigo-600' : ''}>Magasin</span>
              <span className={step >= 3 ? 'text-indigo-600' : ''}>Paramètres</span>
            </div>
          </div>

          {error && (
            <div className="mb-6 bg-red-50 text-red-700 p-3 rounded-lg text-sm border border-red-100">
              {error}
            </div>
          )}

          {/* Form Content */}
          <div className="min-h-[250px]">
            {step === 1 && (
              <div className="space-y-5 animate-fade-in">
                <div className="flex items-center gap-2 mb-4 text-slate-800">
                  <User className="w-5 h-5 text-indigo-500" />
                  <h3 className="text-lg font-semibold">Informations personnelles</h3>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Nom complet <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Jean Dupont"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Téléphone</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="+33 6 12 34 56 78"
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5 animate-fade-in">
                <div className="flex items-center gap-2 mb-4 text-slate-800">
                  <Store className="w-5 h-5 text-indigo-500" />
                  <h3 className="text-lg font-semibold">Informations du magasin</h3>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Nom du magasin <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Fix Mon Mobile"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Adresse</label>
                  <input
                    type="text"
                    value={storeAddress}
                    onChange={(e) => setStoreAddress(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="123 rue de la Réparation"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Ville</label>
                    <input
                      type="text"
                      value={storeCity}
                      onChange={(e) => setStoreCity(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="Paris"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Pays</label>
                    <input
                      type="text"
                      value={storeCountry}
                      onChange={(e) => setStoreCountry(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="France"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5 animate-fade-in">
                <div className="flex items-center gap-2 mb-4 text-slate-800">
                  <SettingsIcon className="w-5 h-5 text-indigo-500" />
                  <h3 className="text-lg font-semibold">Paramètres</h3>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Devise</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="EUR">Euro (€)</option>
                    <option value="DZD">Dinar Algérien (DZD)</option>
                    <option value="USD">Dollar US ($)</option>
                    <option value="CAD">Dollar Canadien (CAD)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Fuseau horaire</label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="Europe/Paris">Heure d'Europe Centrale (Paris)</option>
                    <option value="Africa/Algiers">Heure d'Afrique de l'Ouest (Alger)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Navigation Buttons */}
          <div className="mt-8 flex justify-between pt-6 border-t border-slate-100">
            {step > 1 ? (
              <button
                type="button"
                onClick={handlePrev}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                <ChevronLeft className="w-4 h-4" />
                Retour
              </button>
            ) : (
              <div></div> // Empty div for flex spacing
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={handleNext}
                className="flex items-center gap-2 px-5 py-2 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
              >
                Continuer
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleComplete}
                disabled={loading}
                className="flex items-center gap-2 px-5 py-2 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-green-600 hover:bg-green-700 transition-colors disabled:opacity-50"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <Check className="w-4 h-4" />
                )}
                Terminer
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
