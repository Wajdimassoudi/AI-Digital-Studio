import type { LocaleCode } from '../types/studio';

export const TRANSLATIONS: Record<
  LocaleCode,
  {
    dir: 'ltr' | 'rtl';
    label: string;
    nav: {
      features: string;
      tools: string;
      pricing: string;
      about: string;
      contact: string;
      launch: string;
      dashboard: string;
    };
    hero: {
      headline: string;
      subheadline: string;
      primaryCta: string;
      secondaryCta: string;
    };
  }
> = {
  en: {
    dir: 'ltr',
    label: 'English',
    nav: {
      features: 'Features',
      tools: 'AI Tools',
      pricing: 'Pricing',
      about: 'About Us',
      contact: 'Contact',
      launch: 'Launch Studio',
      dashboard: 'Open Dashboard',
    },
    hero: {
      headline: 'Eight production AI studios under one unified billing and routing layer.',
      subheadline:
        'Generate long-form copy, localized translations, ATS resumes, analyzed PDF/DOCX reports, studio imagery, and vertical short videos with multi-provider failover.',
      primaryCta: 'Start Free Workspace',
      secondaryCta: 'Explore AI Tools',
    },
  },
  fr: {
    dir: 'ltr',
    label: 'Français',
    nav: {
      features: 'Fonctionnalités',
      tools: 'Outils IA',
      pricing: 'Tarifs',
      about: 'À propos',
      contact: 'Contact',
      launch: 'Ouvrir le Studio',
      dashboard: 'Tableau de bord',
    },
    hero: {
      headline: 'Huit studios de production IA réunis sur une seule plateforme unifiée.',
      subheadline:
        'Rédigez des articles, traduisez des documents, créez des CV, analysez des fichiers PDF/DOCX, générez des images et des vidéos courtes avec bascule multi-fournisseurs.',
      primaryCta: 'Démarrer gratuitement',
      secondaryCta: 'Découvrir les outils',
    },
  },
  ar: {
    dir: 'rtl',
    label: 'العربية',
    nav: {
      features: 'المميزات',
      tools: 'أدوات الذكاء',
      pricing: 'الأسعار',
      about: 'من نحن',
      contact: 'تواصل معنا',
      launch: 'دخول الاستوديو',
      dashboard: 'لوحة التحكم',
    },
    hero: {
      headline: 'ثماني منصات إنتاج بالذكاء الاصطناعي في بيئة عمل موحدة.',
      subheadline:
        'أنشئ المقالات والترجمات الاحترافية والسير الذاتية وتحليل ملفات PDF وDOCX والصور والفيديوهات القصيرة مع نظام توجيه متعدد المزودين.',
      primaryCta: 'ابدأ مجاناً',
      secondaryCta: 'استكشف الأدوات',
    },
  },
};
