/**
 * فهرست استانداردها و دستورالعمل‌های قابل دانلود.
 *
 * `fileName` مسیر نسبی فایل در فضای ذخیره‌سازی سکوکلاود است. آدرس کامل در
 * `standards.service.js` از روی `SAKOOCLOUD_STORAGE_BASE_URL` ساخته می‌شود،
 * پس برای اضافه کردن فایل جدید فقط همین ردیف‌ها را به‌روز کنید.
 */
export const STANDARDS_CATALOG = Object.freeze([
  {
    id: 'tavanir-distribution-design',
    category: 'طراحی',
    code: 'نشریهٔ طراحی شبکه‌های توزیع',
    title: 'ضوابط طراحی شبکه‌های توزیع نیروی برق',
    summary:
      'چارچوب انتخاب سطح ولتاژ، ساختار شعاعی، محل نصب پست و ظرفیت‌یابی شبکه بر اساس بار پیش‌بینی‌شده.',
    fileName: 'standards/tavanir-distribution-design.pdf',
  },
  {
    id: 'tavanir-overhead-clearance',
    category: 'طراحی',
    code: 'ضوابط خطوط هوایی ۲۰ کیلوولت',
    title: 'حریم و فواصل ایمنی خطوط هوایی',
    summary:
      'حداقل فواصل هادی از زمین، ساختمان، درخت و تأسیسات مجاور بر اساس سطح ولتاژ و نوع منطقه.',
    fileName: 'standards/tavanir-overhead-clearance.pdf',
  },
  {
    id: 'protection-coordination',
    category: 'طراحی',
    code: 'هماهنگی حفاظت',
    title: 'هماهنگی فیوز و ریکلوزر',
    summary:
      'اصل انتخاب منحنی و رتبهٔ حفاظتی به‌گونه‌ای که خطای نزدیک به منبع سریع‌تر قطع شود.',
    fileName: 'standards/protection-coordination.pdf',
  },
  {
    id: 'iec-60364',
    category: 'تجهیزات',
    code: 'IEC 60364',
    title: 'تأسیسات الکتریکی فشار ضعیف',
    summary:
      'الزامات حفاظت در برابر برق‌گرفتگی، سیستم‌های اتصال زمین و همبندی، و شرایط قطع مدار.',
    fileName: 'standards/iec-60364.pdf',
  },
  {
    id: 'iec-60076',
    category: 'تجهیزات',
    code: 'IEC 60076',
    title: 'ترانسفورماتورهای قدرت',
    summary:
      'مشخصات، آزمون‌ها و حدود گرمایش ترانسفورماتور؛ مبنای انتخاب ظرفیت و گروه برداری.',
    fileName: 'standards/iec-60076.pdf',
  },
  {
    id: 'cable-ampacity',
    category: 'تجهیزات',
    code: 'IEC 60287 / 60502',
    title: 'ظرفیت جریان و مشخصات کابل',
    summary:
      'محاسبهٔ جریان مجاز کابل با توجه به روش نصب، دمای محیط و گروه‌بندی؛ مشخصات کابل‌های فشار متوسط.',
    fileName: 'standards/cable-ampacity.pdf',
  },
  {
    id: 'iec-61936',
    category: 'ایمنی',
    code: 'IEC 61936',
    title: 'تأسیسات الکتریکی با ولتاژ بالاتر از ۱ کیلوولت',
    summary:
      'الزامات طراحی ایمنی، فاصله‌های عایقی و دسترسی برای تأسیسات فشار متوسط و قوی.',
    fileName: 'standards/iec-61936.pdf',
  },
  {
    id: 'safety-golden-rules',
    category: 'ایمنی',
    code: 'مقررات ایمنی کار با برق',
    title: 'پنج قاعدهٔ طلایی قطع ایمن',
    summary:
      'قطع کامل، تأیید بی‌برقی، ارت کردن، حفاظت در برابر وصل مجدد و علامت‌گذاری محدودهٔ کار.',
    fileName: 'standards/safety-golden-rules.pdf',
  },
  {
    id: 'ppe-required',
    category: 'ایمنی',
    code: 'تجهیزات حفاظت فردی',
    title: 'لباس، کلاه و دستکش عایق',
    summary:
      'انتخاب کلاس عایقی دستکش و ابزار بر اساس سطح ولتاژ و الزام استفادهٔ همیشگی از لباس ضدقوس.',
    fileName: 'standards/ppe-required.pdf',
  },
  {
    id: 'arc-flash',
    category: 'ایمنی',
    code: 'IEEE 1584',
    title: 'محاسبهٔ انرژی قوس الکتریکی',
    summary:
      'روش برآورد انرژی حادثهٔ قوس و تعیین لباس و فاصلهٔ کاری ایمن.',
    fileName: 'standards/ieee-1584-arc-flash.pdf',
  },
  {
    id: 'metering',
    category: 'توانیر',
    code: 'دستورالعمل اندازه‌گیری',
    title: 'نصب و قرائت کنتور',
    summary:
      'الزامات نصب کنتور، سیم‌بندی، مهر و موم و رویهٔ ثبت قرائت و رسیدگی به اعتراض مشترک.',
    fileName: 'standards/tavanir-metering.pdf',
  },
  {
    id: 'grounding',
    category: 'طراحی',
    code: 'مبحث ۱۳ مقررات ملی',
    title: 'طرح و اجرای تأسیسات برقی ساختمان',
    summary:
      'الزامات زمین‌کردن، حفاظت جان و تجهیزات اضافه‌جریان در تأسیسات ساختمانی.',
    fileName: 'standards/regulation-13-grounding.pdf',
  },
]);

export default STANDARDS_CATALOG;
