import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, TrendingUp, Package, Wrench, X, Loader2 } from 'lucide-react';
import { 
  generateSalesReport, 
  generateRepairsReport, 
  generateInventoryReport, 
  generateProfitReport 
} from '../services/reportService';
import { formatCurrency } from '../lib/utils';

export default function Reports() {
  const { t } = useTranslation();
  const [loadingReport, setLoadingReport] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [activeReportData, setActiveReportData] = useState<any>(null);
  const [activeReportId, setActiveReportId] = useState<string | null>(null);

  const reports = [
    { id: 'sales', name: 'Rapport des Ventes', icon: TrendingUp, desc: 'Analyse des ventes, revenus et bénéfices.' },
    { id: 'repairs', name: 'Rapport des Réparations', icon: Wrench, desc: 'Statistiques des réparations et pièces utilisées.' },
    { id: 'inventory', name: 'État du Stock', icon: Package, desc: 'Valeur du stock, produits en rupture, mouvements.' },
    { id: 'profit', name: 'Bilan Financier', icon: FileText, desc: 'Bénéfice net, coûts des achats et marges.' },
  ];

  const handleGenerate = async (reportId: string) => {
    setLoadingReport(reportId);
    setReportError(null);
    setActiveReportData(null);
    setActiveReportId(reportId);

    try {
      let data;
      switch (reportId) {
        case 'sales':
          data = await generateSalesReport();
          break;
        case 'repairs':
          data = await generateRepairsReport();
          break;
        case 'inventory':
          data = await generateInventoryReport();
          break;
        case 'profit':
          data = await generateProfitReport();
          break;
      }
      setActiveReportData(data);
    } catch (err: any) {
      console.error(`Error generating report ${reportId}:`, err);
      setReportError("Impossible de générer le rapport. Veuillez réessayer.");
      setActiveReportId(null);
    } finally {
      setLoadingReport(null);
    }
  };

  const closeReport = () => {
    setActiveReportData(null);
    setActiveReportId(null);
    setReportError(null);
  };

  return (
    <div className="space-y-6 relative">
      <h1 className="text-2xl font-bold text-slate-900">{t('nav.reports')}</h1>
      
      {reportError && (
        <div className="p-4 bg-red-50 text-red-700 rounded-md border border-red-200">
          {reportError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {reports.map(report => (
          <div key={report.id} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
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
              <button 
                onClick={() => handleGenerate(report.id)}
                disabled={loadingReport === report.id}
                className="text-sm font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50 flex items-center"
              >
                {loadingReport === report.id ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Génération...
                  </>
                ) : (
                  <>Générer &rarr;</>
                )}
              </button>
            </div>
          </div>
        ))}
      </div>

      {activeReportData && activeReportId && (
        <div className="mt-8 bg-white p-6 rounded-xl border border-slate-200 shadow-lg">
          <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
            <h2 className="text-xl font-bold text-slate-900">
              Résultat : {reports.find(r => r.id === activeReportId)?.name}
            </h2>
            <button onClick={closeReport} className="text-slate-400 hover:text-slate-600">
              <X className="w-6 h-6" />
            </button>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {activeReportId === 'sales' && (
              <>
                <ReportMetric title="Total Ventes" value={activeReportData.count} />
                <ReportMetric title="Revenus" value={formatCurrency(activeReportData.totalRevenue)} />
                <ReportMetric title="Coût des pièces" value={formatCurrency(activeReportData.totalCost)} />
                <ReportMetric title="Bénéfice Net" value={formatCurrency(activeReportData.totalProfit)} highlight />
              </>
            )}
            
            {activeReportId === 'repairs' && (
              <>
                <ReportMetric title="Total Réparations" value={activeReportData.count} />
                <ReportMetric title="Revenus" value={formatCurrency(activeReportData.totalRevenue)} />
                <ReportMetric title="Coût des pièces" value={formatCurrency(activeReportData.totalPartsCost)} />
                <ReportMetric title="Bénéfice Net" value={formatCurrency(activeReportData.totalProfit)} highlight />
                
                <div className="col-span-full mt-4 bg-slate-50 p-4 rounded-lg">
                  <h4 className="font-semibold text-slate-700 mb-2">État des réparations</h4>
                  <div className="flex gap-6 text-sm">
                    <div>Nouveau : <span className="font-bold">{activeReportData.statusCounts.NEW}</span></div>
                    <div>En cours : <span className="font-bold">{activeReportData.statusCounts.IN_PROGRESS}</span></div>
                    <div>Terminé/Livré : <span className="font-bold">{activeReportData.statusCounts.DELIVERED}</span></div>
                  </div>
                </div>
              </>
            )}

            {activeReportId === 'inventory' && (
              <>
                <ReportMetric title="Variantes Actives" value={activeReportData.count} />
                <ReportMetric title="Unités en Stock" value={activeReportData.totalItems} />
                <ReportMetric title="Valeur du Stock (Coût)" value={formatCurrency(activeReportData.totalStockValue)} />
                <ReportMetric title="En Rupture" value={activeReportData.outOfStockCount} isWarning={activeReportData.outOfStockCount > 0} />
                <ReportMetric title="Stock Faible" value={activeReportData.lowStockCount} isWarning={activeReportData.lowStockCount > 0} />
              </>
            )}

            {activeReportId === 'profit' && (
              <>
                <ReportMetric title="Revenus Globaux" value={formatCurrency(activeReportData.overallRevenue)} />
                <ReportMetric title="Coûts Globaux (Ventes+Rép)" value={formatCurrency(activeReportData.overallCost)} />
                <ReportMetric title="Bénéfice Global" value={formatCurrency(activeReportData.overallProfit)} highlight />
                <ReportMetric title="Total Dépensé (Achats)" value={formatCurrency(activeReportData.totalPurchases)} />
              </>
            )}
          </div>

          {Object.keys(activeReportData).length === 0 && (
             <div className="text-center text-slate-500 py-8">
               Aucune donnée disponible pour ce rapport.
             </div>
          )}
        </div>
      )}
    </div>
  );
}

function ReportMetric({ title, value, highlight, isWarning }: { title: string, value: string | number, highlight?: boolean, isWarning?: boolean }) {
  return (
    <div className={`p-4 rounded-lg border ${highlight ? 'bg-indigo-50 border-indigo-100' : isWarning ? 'bg-orange-50 border-orange-100' : 'bg-slate-50 border-slate-100'}`}>
      <div className="text-sm text-slate-500 mb-1">{title}</div>
      <div className={`text-xl font-bold ${highlight ? 'text-indigo-700' : isWarning ? 'text-orange-600' : 'text-slate-900'}`}>
        {value}
      </div>
    </div>
  );
}
