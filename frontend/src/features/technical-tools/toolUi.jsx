function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function ChoiceChips({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            onClick={() => onChange(option.value)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              active
                ? 'border-violet-600 bg-violet-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const PILL_TONES = {
  0: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  1: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  2: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
  3: 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200',
};

function StatusPill({ label, level }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${PILL_TONES[level] ?? PILL_TONES[2]}`}>{label}</span>;
}

export { Field, inputClass, ChoiceChips, StatusPill };
