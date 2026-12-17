import { Link, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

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
import { PoleMechanicalTool } from '../features/technical-tools/PoleMechanicalTool.jsx';
import { NetworkWeightsTool } from '../features/technical-tools/NetworkWeightsTool.jsx';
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

  return (
    <div className="space-y-5">
      <div>
        <Link to="/tools" className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-600">
          <ArrowRight className="size-4" /> فهرست ابزارها
        </Link>
        <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">{tool.name}</h1>
        <p className="mt-1 text-sm leading-6 text-slate-500 dark:text-slate-400">{tool.description}</p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        {id === 'civil.pole-codes' ? (
          <PoleCodesTool />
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
  );
}
