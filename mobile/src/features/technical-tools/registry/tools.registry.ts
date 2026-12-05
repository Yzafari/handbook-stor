import {
  Activity,
  Anchor,
  ArrowUpDown,
  BatteryCharging,
  BatteryFull,
  Cable,
  CircuitBoard,
  FileText,
  Gauge,
  Layers,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Signal,
  Table,
  ToggleLeft,
  Waves,
  Zap,
  type LucideIcon,
} from 'lucide-react-native';

export type ToolType = 'dynamic' | 'static';

export type ToolStatus = 'available' | 'under_development';

export type ToolCategory = 'electrical' | 'mechanical' | 'civil';

export type ToolDefinition = {
  id: string;
  name: string;
  description: string;
  type: ToolType;
  category: ToolCategory;
  icon: LucideIcon;
  status: ToolStatus;
};

/**
 * Invariant: every entry with `status: 'available'` must have a matching
 * branch in `app/tools/[id].tsx`. Tools without a screen stay
 * `under_development` so the card badge never promises a working screen.
 */
export const TOOLS: ToolDefinition[] = [
  {
    id: 'electrical.voltage-drop',
    name: 'افت ولتاژ',
    description: 'محاسبه افت ولتاژ کابل‌ها بر اساس جریان، سطح مقطع و طول مسیر.',
    type: 'dynamic',
    category: 'electrical',
    icon: Zap,
    status: 'available',
  },
  {
    id: 'electrical.ohm-law',
    name: 'قانون اهم و توان',
    description:
      'محاسبه ولتاژ، جریان، امپدانس و توان‌های اکتیو/راکتیو در شبکه تک‌فاز، سه‌فاز و فشار متوسط.',
    type: 'dynamic',
    category: 'electrical',
    icon: Zap,
    status: 'available',
  },
  {
    id: 'electrical.capacitor-bank',
    name: 'محاسبه بانک خازنی',
    description: 'تعیین ظرفیت خازن، توان راکتیو جبرانی و جریان بانک برای اصلاح ضریب توان.',
    type: 'dynamic',
    category: 'electrical',
    icon: BatteryCharging,
    status: 'available',
  },
  {
    id: 'electrical.capacitor-from-bill',
    name: 'خازن از قبض برق',
    description: 'محاسبه ضریب توان از ضریب زیان قبض و تعیین خازن مورد نیاز.',
    type: 'dynamic',
    category: 'electrical',
    icon: BatteryFull,
    status: 'available',
  },
  {
    id: 'electrical.harmonics',
    name: 'بررسی هارمونیک‌ها',
    description: 'محاسبه THD جریان و جریان مؤثر کل از دامنه هارمونیک‌ها.',
    type: 'dynamic',
    category: 'electrical',
    icon: Activity,
    status: 'available',
  },
  {
    id: 'electrical.transformer-formulas',
    name: 'فرمول‌های ترانسفورماتور',
    description: 'روابط کاربردی ترانسفورماتور شامل نسبت تبدیل، جریان و امپدانس.',
    type: 'static',
    category: 'electrical',
    icon: Signal,
    status: 'available',
  },
  {
    id: 'electrical.phase-control-relay',
    name: 'تنظیمات و چراغ‌های کنترل فاز',
    description: 'تنظیمات رله کنترل فاز و معنی چراغ‌های نشانگر آن.',
    type: 'static',
    category: 'electrical',
    icon: ToggleLeft,
    status: 'available',
  },
  {
    id: 'electrical.grounding-systems',
    name: 'انواع سیستم‌های ارت',
    description: 'معرفی مختصر سیستم‌های اتصال زمین TN، TT و IT.',
    type: 'static',
    category: 'electrical',
    icon: Cable,
    status: 'available',
  },
  {
    id: 'electrical.mcb-types',
    name: 'تفاوت فیوزهای مینیاتوری',
    description: 'تفاوت تیپ‌های B، C و D در کلیدهای مینیاتوری و کاربرد هر کدام.',
    type: 'static',
    category: 'electrical',
    icon: ShieldCheck,
    status: 'available',
  },
  {
    id: 'electrical.mcb-markings',
    name: 'مشخصات فیوز مینیاتوری',
    description: 'اطلاعات ثبت‌شده روی بدنه کلید مینیاتوری و معنی هر مورد.',
    type: 'static',
    category: 'electrical',
    icon: FileText,
    status: 'available',
  },
  {
    id: 'electrical.mv-faults',
    name: 'خطاهای شبکه فشار متوسط',
    description: 'انواع خطاهای متعارف در شبکه‌های ۲۰ و ۳۳ کیلوولت.',
    type: 'static',
    category: 'electrical',
    icon: ShieldAlert,
    status: 'available',
  },
  {
    id: 'electrical.reactance-vs-impedance',
    name: 'تفاوت راکتانس و امپدانس',
    description: 'مقایسه راکتانس با امپدانس و نقش هر کدام در مدار.',
    type: 'static',
    category: 'electrical',
    icon: CircuitBoard,
    status: 'available',
  },
  {
    id: 'electrical.induction-motor-formulas',
    name: 'فرمول‌های موتور القایی سه‌فاز',
    description: 'روابط لغزش، توان، گشتاور و جریان موتور القایی سه‌فاز.',
    type: 'static',
    category: 'electrical',
    icon: Gauge,
    status: 'available',
  },
  {
    id: 'electrical.rms-vs-peak',
    name: 'ولتاژ موثر و ولتاژ پیک',
    description: 'تفاوت مقدار مؤثر (RMS) با مقدار پیک و ضریب √۲.',
    type: 'static',
    category: 'electrical',
    icon: Waves,
    status: 'available',
  },
  {
    id: 'electrical.ct-vs-pt',
    name: 'تفاوت CT و PT',
    description: 'کاربرد و مشخصات ترانسفورماتورهای جریان و ولتاژ.',
    type: 'static',
    category: 'electrical',
    icon: Radio,
    status: 'available',
  },
  {
    id: 'electrical.transformer-uk',
    name: 'مفهوم Uk% و امپدانس ترانس',
    description: 'معنی Uk درصد و تأثیر آن بر امپدانس و جریان اتصال کوتاه ترانس.',
    type: 'static',
    category: 'electrical',
    icon: Signal,
    status: 'available',
  },
  {
    id: 'electrical.distribution-transformer-structure',
    name: 'ساختار ترانسفورماتور توزیع',
    description: 'اجزای اصلی ترانسفورماتور توزیع و وظیفه هر بخش.',
    type: 'static',
    category: 'electrical',
    icon: Layers,
    status: 'available',
  },
  {
    id: 'electrical.step-up-vs-step-down',
    name: 'ترانس افزاینده و کاهنده',
    description: 'تفاوت ترانسفورماتور افزاینده و کاهنده در نسبت تبدیل.',
    type: 'static',
    category: 'electrical',
    icon: ArrowUpDown,
    status: 'available',
  },
  {
    id: 'electrical.feeder-analyzer',
    name: 'تحلیل فیدر',
    description:
      'پخش بار مقدماتی فیدر شعاعی سه‌فاز متعادل: جریان هر قطعه، پروفیل ولتاژ، تلفات خط و برداشت‌های مهندسی.',
    type: 'dynamic',
    category: 'electrical',
    icon: Signal,
    status: 'available',
  },
  {
    id: 'electrical.transformer',
    name: 'حفاظت ترانسفورماتور',
    description: 'جدول جریان‌ها، کلید حفاظتی و کابل ورودی ترانسفورماتورهای توزیع.',
    type: 'static',
    category: 'electrical',
    icon: Zap,
    status: 'available',
  },
  {
    id: 'mechanical.sag-tension',
    name: 'فلش و کشش هادی',
    description:
      'فلش، کشش و تنش یک اسپن هادی با دمای هوا، باد و کشش مبنا (EDS) و جدول فلش در دماهای مختلف.',
    type: 'dynamic',
    category: 'mechanical',
    icon: Anchor,
    status: 'available',
  },
  {
    id: 'mechanical.clearances',
    name: 'حریم هوایی هادی',
    description: 'جدول فواصل هوایی مجاز هادی خطوط از تاسیسات بر اساس سطح ولتاژ.',
    type: 'static',
    category: 'mechanical',
    icon: Table,
    status: 'available',
  },
  {
    id: 'mechanical.acsr',
    name: 'هادی‌های ACSR',
    description: 'مشخصات فنی هادی‌های ACSR شامل سطح مقطع، جریان مجاز و وزن.',
    type: 'static',
    category: 'mechanical',
    icon: Activity,
    status: 'available',
  },
  {
    id: 'mechanical.pole-check',
    name: 'بررسی مکانیکی پایه های شبکه',
    description:
      'کشش، فلش، فاصله پایه‌ها، بار پایه، باد، بارگذاری متقاطع و تنش هادی برای پایه‌های فشار ضعیف و متوسط به‌صورت زنده.',
    type: 'dynamic',
    category: 'mechanical',
    icon: Gauge,
    status: 'available',
  },
  {
    id: 'mechanical.network-weights',
    name: 'محاسبه وزن متعلقات شبکه',
    description:
      'وزن و حجم همهٔ متعلقات شبکهٔ توزیع — مقره، نبشی، ناودانی، تسمه، میلگرد، پیچ، مهره و واشر — در این بخش ثبت شده است و برای هر قلم و جمع کل محاسبه می‌شود.',
    type: 'dynamic',
    category: 'mechanical',
    icon: Layers,
    status: 'available',
  },
  {
    id: 'civil.pole-codes',
    name: 'کدهای پایه بتنی',
    description:
      'کد محاسباتی «طول/مقاومت» پایه‌های بتنی با قطر نوک و کف، عمق نصب و ارتفاع آزاد؛ کد رسمی کارخانه یا شرکت توزیع نیست و آن را از پلاک پایه و کاتالوگ سازنده بردارید.',
    type: 'static',
    category: 'civil',
    icon: FileText,
    status: 'available',
  },
  {
    id: 'civil.pit-volume',
    name: 'محاسبه حجم چاله قبل و بعد از نصب پایه',
    description:
      'حجم کندن چاله، حجم پایهٔ مخروطی، سنگ لاشه، ملات، سیمان و ماسه برای چند چاله با اندازه‌گیری واقعی قطر پایه.',
    type: 'dynamic',
    category: 'civil',
    icon: Layers,
    status: 'available',
  },
];

export const TOOL_CATEGORY_LABELS: Record<ToolCategory, string> = {
  electrical: 'الکتریکی',
  mechanical: 'مکانیکی',
  civil: 'عمرانی',
};
