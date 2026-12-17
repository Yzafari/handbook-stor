import prisma from '../src/config/database.js';

const items = [
  // 1. خدمات دولت، هویت و حقوقی
  ['government', 'دولت هوشمند', 'https://my.gov.ir'],
  ['government', 'ورود یکپارچه دولت هوشمند', 'https://sso.my.gov.ir'],
  ['government', 'ثبت احوال', 'https://sabteahval.ir'],
  ['government', 'سازمان امور مالیاتی', 'https://intamedia.ir'],
  ['government', 'تأمین اجتماعی', 'https://tamin.ir'],
  ['government', 'عدل ایران', 'https://adliran.ir'],
  ['government', 'پلیس فتا', 'https://cyberpolice.ir'],
  ['government', 'درگاه ملی مجوزها', 'https://mojavez.ir'],
  ['government', 'سازمان نظام مهندسی ساختمان', 'https://irceo.ir'],
  ['government', 'سامانه IMS نظام مهندسی', 'https://ims.irceo.ir'],
  ['government', 'راهداری ۱۴۱', 'https://141.ir'],
  // 2. مناقصات و معاملات
  ['tenders', 'سامانه تدارکات الکترونیکی دولت', 'https://setadiran.ir'],
  ['tenders', 'آریاتندر', 'https://ariatender.net'],
  ['tenders', 'ایسپکس', 'https://ispx.ir'],
  // 3. زمین، املاک و اسناد
  ['land', 'پنجره واحد مدیریت زمین', 'https://zamin.gov.ir'],
  ['land', 'ایران‌لند', 'https://iranland.ir'],
  ['land', 'سازمان ثبت اسناد و املاک کشور', 'https://ssaa.ir'],
  // 4. خدمات پستی
  ['postal', 'پست من', 'https://my.post.ir'],
  ['postal', 'شرکت ملی پست', 'https://post.ir'],
  ['postal', 'سامانه GNAF', 'https://gnaf.post.ir'],
  // 5. خدمات تحصیلی و دانشگاهی
  ['education', 'سامانه سجاد', 'https://portal.saorg.ir'],
  ['education', 'سامانه تحصیلات تکمیلی', 'https://grad.saorg.ir'],
  ['education', 'استعلام وزارت علوم', 'https://estelam.msrt.ir'],
  // 6. خدمات خودرو و راهور
  ['vehicle', 'راهور ۱۲۰', 'https://rahvar120.ir'],
  // 7. خدمات هویت و استعلام
  ['identity', 'ثبت احوال', 'https://sabteahval.ir'],
  ['identity', 'درگاه ملی اطلاعات هویتی', 'https://ncr.ir'],
  ['identity', 'سرویس استعلام هویت', 'https://estelamwebservice.nocrservices.org'],
];

async function main() {
  let created = 0;
  for (let i = 0; i < items.length; i++) {
    const [category, title, url] = items[i];
    const exists = await prisma.serviceItem.findFirst({ where: { title, url } });
    if (exists) continue;
    await prisma.serviceItem.create({
      data: { category, title, url, kind: 'LINK', sortOrder: i, isActive: true },
    });
    created++;
  }
  console.log('Seeded service items. Created:', created, 'Total attempted:', items.length);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });