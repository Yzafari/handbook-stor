import { Link, useParams } from 'react-router-dom';
import { ArrowRight, BookOpen, FileDown } from 'lucide-react';
import { PhotoReferenceTool } from '../features/technical-tools/PhotoReferenceTool.jsx';

import { findTool } from '../features/technical-tools/registry.js';
import {
  CapacitorBankTool,
  CapacitorBillTool,
  FeederTool,
  HarmonicsTool,
  OhmLawTool,
  PitVolumeTool,
  PoleCodesTool,
  SagTensionTool,
  StaticTableTool,
  STATIC_TOOL_DATA,
  VoltageDropTool,
} from '../features/technical-tools/ToolPanels.jsx';
import RowCivilTool from '../features/technical-tools/RowCivilTool.jsx';
import RowRoadsUtilitiesTool from '../features/technical-tools/RowRoadsUtilitiesTool.jsx';
import { PoleMechanicalTool } from '../features/technical-tools/PoleMechanicalTool.jsx';
import { NetworkWeightsTool } from '../features/technical-tools/NetworkWeightsTool.jsx';
import {
  AdvanceDepreciationTool,
  AdvancePaymentTool,
  ClearanceTool,
  ContractAdjustmentTool,
  ContractCalculatorTool,
  ContractDeadlinesTool,
  ContractPercentTool,
  EidiSenavatTool,
  InsuranceTool,
  LeaveBalanceTool,
  ObligationsCalendarTool,
  PercentAnalysisTool,
  PettyCashTool,
  WarehouseTool,
} from '../features/technical-tools/financial/FinancialTools.jsx';
import FloatingCalculator from '../features/technical-tools/FloatingCalculator.tsx';
import { printElementToPdf } from '../features/technical-tools/utils/printElement.ts';
import { EmptyState } from '../components/common/PageState.jsx';

const DYNAMIC_PANELS = {
  'electrical.voltage-drop': VoltageDropTool,
  'electrical.ohm-law': OhmLawTool,
  'electrical.capacitor-bank': CapacitorBankTool,
  'electrical.capacitor-from-bill': CapacitorBillTool,
  'electrical.harmonics': HarmonicsTool,
  'electrical.feeder-analyzer': FeederTool,
  'mechanical.pole-check': PoleMechanicalTool,
  'mechanical.network-weights': NetworkWeightsTool,
  'mechanical.sag-tension': SagTensionTool,
  'civil.pit-volume': PitVolumeTool,
  'financial.contract-percent': ContractPercentTool,
  'financial.insurance': InsuranceTool,
  'financial.clearance': ClearanceTool,
  'financial.petty-cash': PettyCashTool,
  'financial.contract-deadlines': ContractDeadlinesTool,
  'financial.obligations-calendar': ObligationsCalendarTool,
  'financial.contract-calculator': ContractCalculatorTool,
  'financial.percent-analysis': PercentAnalysisTool,
  'financial.warehouse': WarehouseTool,
  'financial.contract-adjustment': ContractAdjustmentTool,
  'financial.advance-payment': AdvancePaymentTool,
  'financial.advance-depreciation': AdvanceDepreciationTool,
  'financial.eidi-senavat': EidiSenavatTool,
  'financial.leave-balance': LeaveBalanceTool,
};

export default function ToolDetail() {
  const { id } = useParams();
  const tool = findTool(id);

  if (!tool) {
    return (
      <EmptyState
        title="ابزار یافت نشد"
        description="شناسه ابزار معتبر نیست."
        action={<Link to="/tools" className="text-sm font-bold text-violet-600">بازگشت به فهرست ابزارها</Link>}
      />
    );
  }

  const Panel = DYNAMIC_PANELS[id];
  const staticData = STATIC_TOOL_DATA[id];

  const handlePrint = () => {
    try {
      printElementToPdf(document.getElementById('tool-print-root'), tool.name);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'تهیه فایل PDF ناموفق بود.');
    }
  };

  return (
    <div className="tools-scale space-y-5 pb-28">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link to="/tools" className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-600">
          <ArrowRight className="size-4" /> فهرست ابزارها
        </Link>
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-violet-700"
        >
          <FileDown className="size-4" /> دریافت PDF
        </button>
      </div>

      <div id="tool-print-root" className="space-y-5">
        <div className="border-b-2 border-violet-600 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex size-10 items-center justify-center rounded-xl bg-violet-600 text-white">
              <BookOpen className="size-5" />
            </span>
            <span className="text-2xl font-black text-slate-950 dark:text-white">نرم افزار هندبوک توزیع</span>
          </div>
          <h1 className="mt-3 text-xl font-black text-slate-950 dark:text-white">{tool.name}</h1>
          <p className="mt-1 text-base font-semibold leading-7 text-slate-950 dark:text-white">{tool.description}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          {tool?.photo ? (
            <PhotoReferenceTool id={id} title={tool.name} />
          ) : id === 'civil.pole-codes' ? (
            <PoleCodesTool />
          ) : id === 'civil.row' ? (
            <RowCivilTool />
          ) : id === 'civil.row-roads-utilities' ? (
            <RowRoadsUtilitiesTool />
          ) : Panel ? (
            <Panel />
          ) : staticData ? (
            <StaticTableTool data={staticData} />
          ) : (
            <EmptyState
              title="این ابزار در نسخه وب فعال نیست"
              description="موتور این ابزار در نسخه وب پیاده‌سازی نشده است. برای مشاهده قابلیت‌های فعال به فهرست ابزارها برگردید."
            />
          )}
        </div>
      </div>

      <FloatingCalculator />
    </div>
  );
}
