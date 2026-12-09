/**
 * Safety message catalogue and the matcher that ties a free-text operation
 * description to a relevant message. Pure module (no React Native imports) so
 * the matching and the random choice can be unit tested.
 */

export type SafetyTopic =
  | 'electrical'
  | 'height'
  | 'excavation'
  | 'weather'
  | 'traffic'
  | 'hotWork'
  | 'general';

/** How the message is presented: text card, spoken audio or an animated poster. */
export type SafetyChannel = 'text' | 'audio' | 'poster';

export type SafetyMessage = {
  id: string;
  topic: SafetyTopic;
  title: string;
  text: string;
};

export const SAFETY_TOPIC_LABELS: Record<SafetyTopic, string> = {
  electrical: 'کار روی شبکه برقدار و مانور',
  height: 'کار در ارتفاع و روی پایه',
  excavation: 'حفاری و چاله',
  weather: 'شرایط جوی',
  traffic: 'کار در مسیر و ترافیک',
  hotWork: 'جوشکاری و کار گرم',
  general: 'عملیات عمومی',
};

export const SAFETY_CHANNEL_LABELS: Record<SafetyChannel, string> = {
  text: 'متن',
  audio: 'پخش صوتی',
  poster: 'پوستر تصویری',
};

const TOPIC_ORDER: SafetyTopic[] = [
  'electrical',
  'height',
  'excavation',
  'weather',
  'traffic',
  'hotWork',
];

export const SAFETY_KEYWORDS: Record<Exclude<SafetyTopic, 'general'>, string[]> = {
  electrical: [
    'برق',
    'برقدار',
    'ولتاژ',
    'فیدر',
    'کلید',
    'ترانس',
    'اتصال کوتاه',
    'ارت',
    'خط گرم',
    'مانور',
    'پست',
    'کابل',
    'شبکه',
    'فشار متوسط',
    'فشار ضعیف',
    'توزیع',
    'کنتور',
    'قبض',
    'خازن',
  ],
  height: [
    'ارتفاع',
    'پایه',
    'نردبان',
    'بالا',
    'داربست',
    'طناب',
    'صعود',
    'تیر',
    'سقف',
    'بام',
    'کرین',
    'جرثقیل',
  ],
  excavation: [
    'حفاری',
    'چاله',
    'کندن',
    'خاک',
    'ترانشه',
    'گود',
    'بیل',
    'ماشین حفاری',
    'لوله',
    'کابل کشی',
    'بستر',
    'سنگ',
  ],
  weather: [
    'باران',
    'رعد',
    'صاعقه',
    'باد',
    'طوفان',
    'برف',
    'یخ',
    'گرما',
    'سرما',
    'دما',
    'مه',
    'گرد و خاک',
  ],
  traffic: [
    'جاده',
    'خیابان',
    'ترافیک',
    'مسیر',
    'تابلو',
    'علائم',
    'شب',
    'روشنایی',
    'عبور',
    'بزرگراه',
    'رفوژ',
    'خیابان اصلی',
  ],
  hotWork: [
    'جوش',
    'برش',
    'جرقه',
    'آتش',
    'شعله',
    'سنگ زنی',
    'سنگ‌زنی',
    'الکترود',
    'کار گرم',
    'سیلندر',
  ],
};

export const SAFETY_MESSAGES: SafetyMessage[] = [
  {
    id: 'el-1',
    topic: 'electrical',
    title: 'بی‌برقی را با دستگاه تأیید کنید، نه با چراغ',
    text: 'پیش از هر تماس با هادی، بی‌برقی را با آشکارساز ولتاژ سالم و آزمون‌شده در نقطه کار تأیید کنید. چراغ نشانگر یا اطمینان همکار، جای آزمون بی‌برقی را نمی‌گیرد.',
  },
  {
    id: 'el-2',
    topic: 'electrical',
    title: 'فاصله ایمن، حتی بدون تماس',
    text: 'نزدیک‌شدن غیرمجاز به هادی برقدار می‌تواند قوس و سوختگی شدید ایجاد کند. فاصله ایمن سطح ولتاژ را رعایت کنید و ابزار بلند را کنترل‌شده نگه دارید.',
  },
  {
    id: 'el-3',
    topic: 'electrical',
    title: 'قطع کامل و قفل و برچسب',
    text: 'منبع را از همه سوها قطع کنید، قفل و برچسب بزنید و از وصل مجدد جلوگیری کنید. مانور ناقص، شایع‌ترین علت برق‌گرفتگی در کارهای توزیع است.',
  },
  {
    id: 'height-1',
    topic: 'height',
    title: 'کمربند و طناب نجات، پیش از اولین پله',
    text: 'پیش از بالا رفتن از پایه، کمربند ایمنی را کامل ببندید و نقطه اتصال را بررسی کنید. بالا رفتن بدون اتصال، یک خطای جبران‌نشدنی است.',
  },
  {
    id: 'height-2',
    topic: 'height',
    title: 'ابزار را بیندازید، خودتان را نه',
    text: 'برای انتقال ابزار از طناب یا سبد استفاده کنید. پرت کردن ابزار از ارتفاع هم به همکار پایین آسیب می‌زند و هم تعادل شما را روی پایه به خطر می‌اندازد.',
  },
  {
    id: 'height-3',
    topic: 'height',
    title: 'پایه سالم را انتخاب کنید',
    text: 'پایه ترک‌خورده، کج یا با پی نامناسب برای بالا رفتن مناسب نیست. تردید درباره سلامت پایه را پیش از صعود با مسئول فنی مطرح کنید.',
  },
  {
    id: 'exc-1',
    topic: 'excavation',
    title: 'پیش از بیل زدن، مسیر تأسیسات را بگیرید',
    text: 'شماره‌گذاری و استعلام مسیر کابل، گاز و آب را پیش از حفاری انجام دهید. برخورد بیل مکانیکی با کابل برقدار، حادثه‌ای مرگبار است.',
  },
  {
    id: 'exc-2',
    topic: 'excavation',
    title: 'چاله بی‌حفاظ، تله است',
    text: 'اطراف چاله باز را با نرده، نوار هشدار و علائم در شب مشخص کنید. عمق بیش از یک متر بدون حفاظ‌بندی، برای همکار و عابر خطر جدی است.',
  },
  {
    id: 'exc-3',
    topic: 'excavation',
    title: 'دیواره چاله را زیر نظر بگیرید',
    text: 'خاک ریزشی در چاله‌های عمیق، بدون هشدار قبلی رخ می‌دهد. شیب ایمن دیواره، شمع‌بندی و خروج آب را جدی بگیرید.',
  },
  {
    id: 'wea-1',
    topic: 'weather',
    title: 'رعد و برق، توقف کار روی خط هوایی',
    text: 'در رعد و برق و باران شدید، کار روی خط هوایی و بالای پایه متوقف می‌شود. بازگشت به کار فقط پس از بهبود شرایط و تأیید مسئول کار مجاز است.',
  },
  {
    id: 'wea-2',
    topic: 'weather',
    title: 'باد شدید، کشش و فلش را عوض می‌کند',
    text: 'در باد بیش از حد مجاز، هادی و پایه بار بیشتری تحمل می‌کنند. سیم‌کشی و کشش هادی را به شرایط آرام موکول کنید.',
  },
  {
    id: 'wea-3',
    topic: 'weather',
    title: 'گرما و کم‌آبی، خطای انسانی می‌سازد',
    text: 'در گرمای شدید، برنامه کار را کوتاه کنید، آب آشامیدنی همراه داشته باشید و کار سنگین را به ساعات خنک‌تر منتقل کنید.',
  },
  {
    id: 'tra-1',
    topic: 'traffic',
    title: 'محدوده کار را از ترافیک جدا کنید',
    text: 'مخروط، تابلو و تابلوهای هشدار را در فاصله کافی پیش از محدوده کار بچینید. راننده باید پیش از رسیدن به شما، محدودیت را ببیند.',
  },
  {
    id: 'tra-2',
    topic: 'traffic',
    title: 'جلیقه شب‌نما، حداقلِ کار در مسیر',
    text: 'در کارهای کنار جاده و شب، لباس و جلیقه با نوار شب‌نما بپوشید و چراغ چشمک‌زن داشته باشید؛ دیده شدن، اولین سطح حفاظت است.',
  },
  {
    id: 'tra-3',
    topic: 'traffic',
    title: 'از پشت سر، مراقب باشید',
    text: 'هنگام کار در مسیر، یک نفر مراقب ترافیک باشد و همه اعضای گروه رو به ترافیک بایستند. غافلگیری از پشت، بیشترین سهم حوادث جاده‌ای کارگاهی را دارد.',
  },
  {
    id: 'hot-1',
    topic: 'hotWork',
    title: 'مجوز کار گرم و خاموش‌کننده',
    text: 'پیش از جوشکاری یا برش، مجوز کار گرم بگیرید، مواد قابل اشتعال را دور کنید و خاموش‌کننده آماده در محل داشته باشید.',
  },
  {
    id: 'hot-2',
    topic: 'hotWork',
    title: 'جرقه، مسیر خودش را پیدا می‌کند',
    text: 'جرقه از درز و سوراخ عبور می‌کند. اطراف و طبقات پایین محل کار را بازرسی کنید و بعد از پایان کار، نقطه داغ را کنترل کنید.',
  },
  {
    id: 'hot-3',
    topic: 'hotWork',
    title: 'تجهیزات حفاظت فردی کار گرم',
    text: 'ماسک، دستکش چرمی، پیش‌بند و حفاظ صورت برای جوشکاری الزامی است. لنز تیره مناسب، از چشم در برابر پرتو محافظت می‌کند.',
  },
  {
    id: 'gen-1',
    topic: 'general',
    title: 'کار بدون مجوز، کار بدون حفاظت است',
    text: 'شماره رکورد عملیات و مجوز کار را پیش از شروع ثبت کنید. کار برنامه‌ریزی‌نشده، بیشترین سهم را در حوادث شبکه توزیع دارد.',
  },
  {
    id: 'gen-2',
    topic: 'general',
    title: 'تجهیزات حفاظت فردی کامل',
    text: 'کلاه، دستکش عایق متناسب با سطح ولتاژ، لباس ضدقوس و کفش عایق بخشی از کار هستند، نه تشریفات. نقص تجهیزات را پیش از شروع گزارش کنید.',
  },
  {
    id: 'gen-3',
    topic: 'general',
    title: 'هر نزدیک‌به‌حادثه را گزارش کنید',
    text: 'رخداد بدون آسیب هم باید ثبت شود؛ همین گزارش‌ها منشأ بیشتر اصلاحات ایمنی‌اند. گزارش دادن، نشانه دقت است نه ضعف.',
  },
  {
    id: 'gen-4',
    topic: 'general',
    title: 'کار تیمی، دو چشم بیشتر',
    text: 'در عملیات پرخطر، نفر دوم فقط مراقب ایمنی باشد. یک نگاه دوم، بسیاری از خطاهای پرهزینه را پیش از وقوع می‌گیرد.',
  },
];

const CHANNELS: SafetyChannel[] = ['text', 'audio', 'poster'];

/** Normalizes Persian letters/digits so keyword matching ignores spelling variants. */
export function normalizePersian(text: string): string {
  return text
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ۀة]/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Chooses the topic with the most keyword hits. Ties fall back to the declared
 * topic order, so the same description always yields the same topic.
 */
export function detectSafetyTopic(description: string): SafetyTopic {
  const normalized = normalizePersian(description);
  if (!normalized) return 'general';

  let bestTopic: SafetyTopic = 'general';
  let bestHits = 0;

  for (const topic of TOPIC_ORDER) {
    const hits = SAFETY_KEYWORDS[topic].filter((keyword) =>
      normalized.includes(normalizePersian(keyword))
    ).length;

    if (hits > bestHits) {
      bestHits = hits;
      bestTopic = topic;
    }
  }

  return bestHits > 0 ? bestTopic : 'general';
}

export type PickedSafetyMessage = {
  topic: SafetyTopic;
  channel: SafetyChannel;
  message: SafetyMessage;
};

/**
 * Picks a random message of the detected topic (falling back to the general
 * topic) and a random presentation channel. `random` is injectable for tests.
 */
export function pickSafetyMessage(
  description: string,
  random: () => number = Math.random
): PickedSafetyMessage {
  const topic = detectSafetyTopic(description);
  let pool = SAFETY_MESSAGES.filter((message) => message.topic === topic);
  if (pool.length === 0) pool = SAFETY_MESSAGES.filter((message) => message.topic === 'general');

  // Guard against a random() that returns exactly 1.
  const messageIndex = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  const channelIndex = Math.min(CHANNELS.length - 1, Math.floor(random() * CHANNELS.length));

  return { topic, channel: CHANNELS[channelIndex], message: pool[messageIndex] };
}
