import { useTranslation } from 'react-i18next';
import { FileText, TrendingUp, Package, Wrench } from 'lucide-react';

export default function Reports() {
  const { t } = useTranslation();

  const reports = [
    { id: 'sales', name: 'Rapport des Ventes', icon: TrendingUp, desc: 'Analyse des ventes, revenus et bénéfices.' },
    { id: 'repairs', name: 'Rapport des Réparations', icon: Wrench, desc: 'Statistiques des réparations et pièces utilisées.' },
    { id: 'inventory', name: 'État du Stock', icon: Package, desc: 'Valeur du stock, produits en rupture, mouvements.' },
    { id: 'profit', name: 'Bilan Financier', icon: FileText, desc: 'Bénéfice net, coûts des achats et marges.' },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">{t('nav.reports')}</h1>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {reports.map(report => (
          <div key={report.id} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow cursor-pointer">
            <div className="flex items-center space-x-4">
              <div className="p-3 bg-indigo-50 rounded-lg">
                <report.icon className="w-6 h-6 text-indigo-600" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">{report.name}</h3>
                <p className="text-sm text-slate-500 mt-1">{report.desc}</p>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 flex justify-end">
              <button className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
                Générer &rarr;
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
