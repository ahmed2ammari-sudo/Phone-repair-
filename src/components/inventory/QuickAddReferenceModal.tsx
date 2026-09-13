import { useState, useEffect, type FormEvent } from 'react';
import { X, Plus, AlertCircle, Loader2 } from 'lucide-react';
import {
  ReferenceType,
  REFERENCE_LABELS,
  createReferenceOption,
} from '../../services/referenceService';

interface QuickAddReferenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: ReferenceType;
  existingNames?: string[];
  onSuccess: (newId: string, name: string) => void;
}

export default function QuickAddReferenceModal({
  isOpen,
  onClose,
  type,
  existingNames = [],
  onSuccess,
}: QuickAddReferenceModalProps) {
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const meta = REFERENCE_LABELS[type];

  useEffect(() => {
    if (isOpen) {
      setName('');
      setError('');
      setLoading(false);
    }
  }, [isOpen, type]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      setError('Le nom ne peut pas être vide.');
      return;
    }

    // Frontend immediate case-insensitive duplicate check
    const isDuplicate = existingNames.some(
      (n) => n.trim().replace(/\s+/g, ' ').toLowerCase() === trimmed.toLowerCase()
    );
    if (isDuplicate) {
      setError(`${meta.pronoun} « ${trimmed} » existe déjà pour votre compte.`);
      return;
    }

    setLoading(true);
    try {
      const newId = await createReferenceOption(type, trimmed);
      onSuccess(newId, trimmed);
      onClose();
    } catch (err: any) {
      setError(err.message || `Impossible de créer ${meta.article} ${meta.singular}.`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600">
              <Plus className="w-4 h-4" />
            </div>
            <h3 className="font-semibold text-slate-900">
              Ajouter {meta.article} {meta.singular}
            </h3>
          </div>
          <button
            onClick={onClose}
            disabled={loading}
            className="text-slate-400 hover:text-slate-600 transition-colors p-1 rounded-md"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-lg text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Nom de la {meta.singular} *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder={meta.placeholder}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-slate-900"
            />
            <p className="text-xs text-slate-500 mt-1">
              L'option sera immédiatement enregistrée et sélectionnée dans le formulaire.
            </p>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Ajout...' : 'Ajouter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
