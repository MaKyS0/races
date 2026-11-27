import type { Catalog, Company } from './catalog';

/**
 * The price list a fresh install starts with. Prices are a plausible starting point for Kazakhstan
 * (carpet washing 400–800 ₸/m², a 3-seat sofa from ~6 000 ₸); the owner changes them in the cabinet.
 */
export const demoCatalog: Catalog = {
  currency: '₸',
  categories: [
    { id: 'carpets', name: { ru: 'Ковры', kk: 'Кілемдер' }, icon: 'carpet' },
    { id: 'furniture', name: { ru: 'Мягкая мебель', kk: 'Жұмсақ жиһаз' }, icon: 'sofa' },
    { id: 'mattresses', name: { ru: 'Матрасы', kk: 'Матрастар' }, icon: 'mattress' },
    { id: 'other', name: { ru: 'Подушки и детское', kk: 'Жастық және балалар заттары' }, icon: 'stroller' },
  ],
  tariffs: [
    {
      id: 'std',
      name: { ru: 'Стандарт', kk: 'Стандарт' },
      description: {
        ru: 'Удаляем пыль, моем шампунем, ополаскиваем.',
        kk: 'Шаңын кетіреміз, сусабынмен жуамыз, шаямыз.',
      },
    },
    {
      id: 'deep',
      name: { ru: 'Глубокая', kk: 'Терең' },
      description: {
        ru: 'Стандарт, плюс экстракторная мойка до основы и выведение обычных пятен.',
        kk: 'Стандарт, оған қоса негізіне дейін экстракторлы жуу және қарапайым дақтарды кетіру.',
      },
    },
    {
      id: 'premium',
      name: { ru: 'Премиум', kk: 'Премиум' },
      description: {
        ru: 'Глубокая чистка, антибактериальная обработка и ускоренная сушка.',
        kk: 'Терең тазалау, бактерияға қарсы өңдеу және жылдам кептіру.',
      },
    },
  ],
  services: [
    { id: 'carpet_synthetic', categoryId: 'carpets', name: { ru: 'Синтетика', kk: 'Синтетика' }, unit: 'm2', prices: { std: 600, deep: 900, premium: 1200 }, minCharge: 3000, active: true },
    { id: 'carpet_wool', categoryId: 'carpets', name: { ru: 'Шерсть', kk: 'Жүн' }, unit: 'm2', prices: { std: 900, deep: 1300, premium: 1700 }, minCharge: 3500, active: true },
    { id: 'carpet_shaggy', categoryId: 'carpets', name: { ru: 'Длинный ворс', kk: 'Ұзын түк' }, unit: 'm2', prices: { std: 1000, deep: 1400, premium: 1800 }, minCharge: 3500, active: true },
    {
      id: 'carpet_silk',
      categoryId: 'carpets',
      name: { ru: 'Шёлк, вискоза, ручная работа', kk: 'Жібек, вискоза, қол тоқыма' },
      description: { ru: 'Только глубокая чистка в цеху.', kk: 'Тек цехта терең тазалау.' },
      unit: 'm2',
      prices: { deep: 2200, premium: 2800 },
      minCharge: 5000,
      active: true,
    },
    {
      id: 'carpet_wall',
      categoryId: 'carpets',
      name: { ru: 'Ковролин на месте', kk: 'Ковролин, орнында' },
      unit: 'm2',
      prices: { std: 500, deep: 750, premium: 1000 },
      minCharge: 5000,
      active: true,
    },
    { id: 'sofa_straight', categoryId: 'furniture', name: { ru: 'Диван прямой', kk: 'Тік диван' }, unit: 'seat', prices: { std: 2500, deep: 3500, premium: 4500 }, minCharge: 0, active: true },
    { id: 'sofa_corner', categoryId: 'furniture', name: { ru: 'Диван угловой', kk: 'Бұрыштық диван' }, unit: 'seat', prices: { std: 2500, deep: 3500, premium: 4500 }, minCharge: 10000, active: true },
    { id: 'armchair', categoryId: 'furniture', name: { ru: 'Кресло', kk: 'Кресло' }, unit: 'piece', prices: { std: 3500, deep: 5000, premium: 6500 }, minCharge: 0, active: true },
    { id: 'chair', categoryId: 'furniture', name: { ru: 'Стул с мягким сиденьем', kk: 'Жұмсақ орындық' }, unit: 'piece', prices: { std: 1000, deep: 1500, premium: 2000 }, minCharge: 0, active: true },
    { id: 'pouf', categoryId: 'furniture', name: { ru: 'Пуф, банкетка', kk: 'Пуф, банкетка' }, unit: 'piece', prices: { std: 1500, deep: 2000, premium: 2500 }, minCharge: 0, active: true },
    { id: 'headboard', categoryId: 'furniture', name: { ru: 'Мягкое изголовье', kk: 'Жұмсақ бас тақтай' }, unit: 'piece', prices: { std: 3000, deep: 4000, premium: 5000 }, minCharge: 0, active: true },
    { id: 'mattress_single', categoryId: 'mattresses', name: { ru: 'Односпальный', kk: 'Бір кісілік' }, unit: 'piece', prices: { std: 5000, deep: 7000, premium: 9000 }, minCharge: 0, active: true },
    { id: 'mattress_double', categoryId: 'mattresses', name: { ru: 'Двуспальный', kk: 'Екі кісілік' }, unit: 'piece', prices: { std: 8000, deep: 11000, premium: 14000 }, minCharge: 0, active: true },
    { id: 'mattress_kids', categoryId: 'mattresses', name: { ru: 'Детский', kk: 'Балалар' }, unit: 'piece', prices: { std: 3500, deep: 5000, premium: 6500 }, minCharge: 0, active: true },
    { id: 'pillow', categoryId: 'other', name: { ru: 'Подушка', kk: 'Жастық' }, unit: 'piece', prices: { std: 1000, deep: 1500 }, minCharge: 0, active: true },
    { id: 'stroller', categoryId: 'other', name: { ru: 'Детская коляска', kk: 'Бала арбасы' }, unit: 'piece', prices: { std: 5000, deep: 7000 }, minCharge: 0, active: true },
    { id: 'car_seat', categoryId: 'other', name: { ru: 'Детское автокресло', kk: 'Балалар автокреслосы' }, unit: 'piece', prices: { std: 4000, deep: 5500 }, minCharge: 0, active: true },
  ],
  extras: [
    { id: 'stains', name: { ru: 'Сложные пятна', kk: 'Күрделі дақтар' }, mode: 'perItem', price: 1500, categoryIds: [], active: true },
    { id: 'odor_carpet', name: { ru: 'Запах животных', kk: 'Жануарлар иісі' }, mode: 'perUnit', price: 300, categoryIds: ['carpets'], active: true },
    { id: 'odor_soft', name: { ru: 'Запах животных', kk: 'Жануарлар иісі' }, mode: 'perItem', price: 2500, categoryIds: ['furniture', 'mattresses'], active: true },
    { id: 'pet_hair', name: { ru: 'Вычёсывание шерсти', kk: 'Жүнді тарап алу' }, mode: 'perItem', price: 1000, categoryIds: ['carpets', 'furniture'], active: true },
    { id: 'antiallergen', name: { ru: 'Антиаллергенная обработка', kk: 'Аллергияға қарсы өңдеу' }, mode: 'perItem', price: 1000, categoryIds: [], active: true },
    { id: 'protect', name: { ru: 'Защитная пропитка', kk: 'Қорғаныш сіңдіру' }, mode: 'perUnit', price: 250, categoryIds: ['carpets'], active: true },
  ],
  options: [
    {
      id: 'pickup',
      name: { ru: 'Забрать и привезти ковры', kk: 'Кілемдерді алып кету және жеткізу' },
      description: { ru: 'Заберём из дома и привезём чистыми.', kk: 'Үйден алып кетеміз, таза күйінде әкелеміз.' },
      mode: 'fixed',
      value: 2000,
      active: true,
    },
    { id: 'urgent', name: { ru: 'Срочно, в день заказа', kk: 'Шұғыл, тапсырыс күні' }, mode: 'percent', value: 30, active: true },
    { id: 'outside', name: { ru: 'Выезд за город', kk: 'Қала сыртына шығу' }, mode: 'fixed', value: 3000, active: true },
  ],
  cities: [
    { id: 'almaty', name: { ru: 'Алматы', kk: 'Алматы' }, markupPercent: 0, active: true },
    { id: 'astana', name: { ru: 'Астана', kk: 'Астана' }, markupPercent: 10, active: true },
    { id: 'shymkent', name: { ru: 'Шымкент', kk: 'Шымкент' }, markupPercent: -10, active: true },
    { id: 'karaganda', name: { ru: 'Караганда', kk: 'Қарағанды' }, markupPercent: -10, active: true },
  ],
  timeSlots: ['09:00–12:00', '12:00–15:00', '15:00–18:00', '18:00–21:00'],
  minOrder: 5000,
};

export const demoCompany: Company = {
  name: 'Тазала',
  tagline: {
    ru: 'Химчистка ковров и мягкой мебели с выездом на дом',
    kk: 'Кілем мен жұмсақ жиһазды үйге барып тазалаймыз',
  },
  phone: '77000000000',
  whatsapp: '77000000000',
  hours: { ru: 'Каждый день с 9:00 до 21:00', kk: 'Күн сайын 9:00–21:00' },
  accent: '#0B6E78',
  logoVersion: null,
  instagram: '',
};
