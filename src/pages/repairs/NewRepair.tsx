import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { createNewRepair } from '../../services/repairService';

export default function NewRepair() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    deviceBrand: '',
    deviceModel: '',
    imei: '',
    serialNumber: '',
    deviceCondition: '',
    accessoriesReceived: '',
    problemReported: '',
    repairPrice: ''
  });

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const price = parseFloat(formData.repairPrice) || 0;
      const repairId = await createNewRepair({
        ...formData,
        repairPrice: price
      });
      navigate(`/repairs/${repairId}`);
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la création de la réparation');
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">Nouvelle Réparation</h1>
        <button onClick={() => navigate('/repairs')} className="text-slate-500 hover:text-slate-700">
          Retour
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && <p className="text-red-500 text-sm">{error}</p>}
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">L'Appareil</h2>
              
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Marque *</label>
                <input
                  required
                  name="deviceBrand"
                  value={formData.deviceBrand}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="ex: Samsung, Apple"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Modèle *</label>
                <input
                  required
                  name="deviceModel"
                  value={formData.deviceModel}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="ex: Galaxy A52, iPhone 13"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">IMEI (Optionnel)</label>
                <input
                  name="imei"
                  value={formData.imei}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">La Réception</h2>
              
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">État de l'appareil</label>
                <input
                  name="deviceCondition"
                  value={formData.deviceCondition}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="ex: Écran fissuré, rayures au dos"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Accessoires reçus avec</label>
                <input
                  name="accessoriesReceived"
                  value={formData.accessoriesReceived}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="ex: Coque rouge, carte SIM"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4 pt-4 border-t border-slate-100">
            <h2 className="text-lg font-bold text-slate-900 border-b border-slate-100 pb-2">Le Problème & Devis</h2>
            
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Problème déclaré par le client *</label>
              <textarea
                required
                name="problemReported"
                value={formData.problemReported}
                onChange={handleChange}
                rows={3}
                className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none"
                placeholder="Décrire le problème..."
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Prix convenu (DA) *</label>
              <input
                required
                type="number"
                min="0"
                step="100"
                name="repairPrice"
                value={formData.repairPrice}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 outline-none max-w-[200px]"
                placeholder="0.00"
              />
            </div>
          </div>

          <div className="pt-6 flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="bg-indigo-600 text-white px-6 py-2 rounded-md font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {loading ? 'Création...' : 'Créer le ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
