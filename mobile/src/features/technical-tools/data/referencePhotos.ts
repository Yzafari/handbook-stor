import type { ImageSourcePropType } from 'react-native';

export type ReferencePhoto = {
  title: string;
  /** File name inside assets/photos/tools, used by the screen caption. */
  fileName: string;
  source: ImageSourcePropType;
};

/**
 * Information-only tools whose entire content is one reference image.
 *
 * Metro resolves `require` at build time, so each file must exist under
 * assets/photos/tools/ with exactly the name used here. Replace the bundled
 * placeholder with the final photo, keeping the file name, and the tool shows
 * the new image without any code change.
 */
export const REFERENCE_PHOTOS: Record<string, ReferencePhoto> = {
  'electrical.transformer-formulas': {
    title: 'فرمول‌های ترانسفورماتور',
    fileName: 'transformer-formulas.png',
    source: require('../../../../assets/photos/tools/transformer-formulas.png'),
  },
  'electrical.phase-control-relay': {
    title: 'تنظیمات و چراغ‌های کنترل فاز',
    fileName: 'phase-control-relay.png',
    source: require('../../../../assets/photos/tools/phase-control-relay.png'),
  },
  'electrical.grounding-systems': {
    title: 'انواع سیستم‌های ارت',
    fileName: 'grounding-systems.png',
    source: require('../../../../assets/photos/tools/grounding-systems.png'),
  },
  'electrical.mcb-types': {
    title: 'تفاوت فیوزهای مینیاتوری',
    fileName: 'mcb-types.png',
    source: require('../../../../assets/photos/tools/mcb-types.png'),
  },
  'electrical.mcb-markings': {
    title: 'مشخصات فیوز مینیاتوری',
    fileName: 'mcb-markings.png',
    source: require('../../../../assets/photos/tools/mcb-markings.png'),
  },
  'electrical.mv-faults': {
    title: 'خطاهای شبکه فشار متوسط',
    fileName: 'mv-faults.png',
    source: require('../../../../assets/photos/tools/mv-faults.png'),
  },
  'electrical.reactance-vs-impedance': {
    title: 'تفاوت راکتانس و امپدانس',
    fileName: 'reactance-vs-impedance.png',
    source: require('../../../../assets/photos/tools/reactance-vs-impedance.png'),
  },
  'electrical.induction-motor-formulas': {
    title: 'فرمول‌های موتور القایی سه‌فاز',
    fileName: 'induction-motor-formulas.png',
    source: require('../../../../assets/photos/tools/induction-motor-formulas.png'),
  },
  'electrical.rms-vs-peak': {
    title: 'ولتاژ موثر و ولتاژ پیک',
    fileName: 'rms-vs-peak.png',
    source: require('../../../../assets/photos/tools/rms-vs-peak.png'),
  },
  'electrical.ct-vs-pt': {
    title: 'تفاوت CT و PT',
    fileName: 'ct-vs-pt.png',
    source: require('../../../../assets/photos/tools/ct-vs-pt.png'),
  },
  'electrical.transformer-uk': {
    title: 'مفهوم Uk% و امپدانس ترانس',
    fileName: 'transformer-uk.png',
    source: require('../../../../assets/photos/tools/transformer-uk.png'),
  },
  'electrical.distribution-transformer-structure': {
    title: 'ساختار ترانسفورماتور توزیع',
    fileName: 'distribution-transformer-structure.png',
    source: require('../../../../assets/photos/tools/distribution-transformer-structure.png'),
  },
  'electrical.step-up-vs-step-down': {
    title: 'ترانس افزاینده و کاهنده',
    fileName: 'step-up-vs-step-down.png',
    source: require('../../../../assets/photos/tools/step-up-vs-step-down.png'),
  },
};
