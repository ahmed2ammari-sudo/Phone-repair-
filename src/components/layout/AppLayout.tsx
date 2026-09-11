import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';

export default function AppLayout() {
  return (
    <div className="flex h-screen w-full bg-slate-50 text-slate-900 print:bg-white print:h-auto">
      <div className="no-print h-full">
        <Sidebar />
      </div>
      <main className="flex-1 overflow-auto p-8 print:p-0 print:overflow-visible">
        <div className="mx-auto max-w-7xl print:max-w-none print:w-full">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
