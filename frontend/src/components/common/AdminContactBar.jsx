export default function AdminContactBar() {
  return (
    <div className="rounded-xl border border-slate-200 bg-blue-50 px-4 py-2 text-sm text-blue-800 dark:border-slate-700 dark:bg-blue-950/40 dark:text-blue-200">
      <span className="font-bold">تماس با پشتیبانی فروشگاه:</span>{' '}
      <a href="tel:08346524465" className="font-bold underline" dir="ltr">
        08346524465
      </a>
    </div>
  );
}