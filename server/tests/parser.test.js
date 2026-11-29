import { describe, it, expect } from 'vitest';
import {
  normaliseDigits,
  normaliseContractorKey,
  extractNumbers,
  parseDateMention,
  parseUtterance,
} from '../parser/index.js';

const TODAY = '2026-11-11';

describe('Parser: digits & normalisation', () => {
  it('1. normalises Devanagari digits', () => {
    expect(normaliseDigits('६५०')).toBe('650');
  });
  it('2. normalises Bengali digits', () => {
    expect(normaliseDigits('৩০০')).toBe('300');
  });
  it('3. normalises Odia digits', () => {
    expect(normaliseDigits('୭୦୦')).toBe('700');
  });
  it('4. matches contractor Ramesh across Latin, Devanagari, Bengali, Odia', () => {
    const kLat = normaliseContractorKey('Ramesh thekedar');
    const kDev = normaliseContractorKey('रमेश ठेकेदार');
    const kBen = normaliseContractorKey('রমেশ');
    const kOdi = normaliseContractorKey('ରମେଶ');
    expect(kLat).toBe('ramesh');
    expect(kDev).toBe(kLat);
    expect(kBen).toBe(kLat);
    expect(kOdi).toBe(kLat);
  });
  it('5. matches contractor Suresh across scripts', () => {
    expect(normaliseContractorKey('सुरेश')).toBe(normaliseContractorKey('Suresh'));
  });
});

describe('Parser: Indian & multilingual number forms', () => {
  it('6. saade chhe sau = 650', () => {
    expect(extractNumbers('saade chhe sau')).toEqual([650]);
  });
  it('7. dedh hazaar = 1500', () => {
    expect(extractNumbers('dedh hazaar')).toEqual([1500]);
  });
  it('8. dhai sau = 250', () => {
    expect(extractNumbers('dhai sau')).toEqual([250]);
  });
  it('9. tinsho = 300', () => {
    expect(extractNumbers('tinsho')).toEqual([300]);
  });
  it('10. teen sau = 300', () => {
    expect(extractNumbers('teen sau')).toEqual([300]);
  });
  it('11. tees sau = 3000', () => {
    expect(extractNumbers('tees sau')).toEqual([3000]);
  });
  it('12. six fifty = 650', () => {
    expect(extractNumbers('six fifty')).toEqual([650]);
  });
  it('13. seven hundred = 700', () => {
    expect(extractNumbers('seven hundred')).toEqual([700]);
  });
  it('14. saade saat sau = 750', () => {
    expect(extractNumbers('saade saat sau')).toEqual([750]);
  });
  it('15. dedh sau = 150', () => {
    expect(extractNumbers('dedh sau')).toEqual([150]);
  });
  it('16. dhai hazaar = 2500', () => {
    expect(extractNumbers('dhai hazaar')).toEqual([2500]);
  });
  it('17. ek hazaar paanch sau = 1500', () => {
    expect(extractNumbers('ek hazaar paanch sau')).toEqual([1500]);
  });
  it('18. Devanagari words तीन सौ = 300', () => {
    expect(extractNumbers('तीन सौ')).toEqual([300]);
  });
  it('19. Bengali words তিনশো = 300', () => {
    expect(extractNumbers('তিনশো')).toEqual([300]);
  });
  it('20. Odia digits ୬୫୦ = 650', () => {
    expect(extractNumbers('୬୫୦')).toEqual([650]);
  });
  it('21. Bengali digits ৫০০ = 500', () => {
    expect(extractNumbers('৫০০')).toEqual([500]);
  });
  it('22. paanch sau = 500', () => {
    expect(extractNumbers('paanch sau')).toEqual([500]);
  });
  it('23. do sau = 200', () => {
    expect(extractNumbers('do sau')).toEqual([200]);
  });
  it('24. dus sau = 1000', () => {
    expect(extractNumbers('dus sau')).toEqual([1000]);
  });
});

describe('Parser: dates (kal vs kal se & future-date refusal)', () => {
  it('25. aaj resolves to today', () => {
    expect(parseDateMention('aaj poora din', TODAY)).toMatchObject({ date: TODAY, isFutureDate: false });
  });
  it('26. kal means yesterday', () => {
    expect(parseDateMention('kal aadha din tha', TODAY)).toMatchObject({
      date: '2026-11-10',
      isFutureDate: false,
      dateScope: 'yesterday',
    });
  });
  it('27. kal se means from tomorrow', () => {
    expect(parseDateMention('kal se Suresh thekedar', TODAY)).toMatchObject({
      date: '2026-11-12',
      isFutureDate: true,
      dateScope: 'from_tomorrow',
    });
  });
  it('28. tomorrow is flagged as future date', () => {
    expect(parseDateMention('tomorrow full day', TODAY)).toMatchObject({
      date: '2026-11-12',
      isFutureDate: true,
    });
  });
  it('29. explicit future ISO date is flagged as future date', () => {
    expect(parseDateMention('2026-11-20 full day', TODAY)).toMatchObject({
      date: '2026-11-20',
      isFutureDate: true,
    });
  });
  it('30. parso resolves to 2 days ago', () => {
    expect(parseDateMention('parso chhutti thi', TODAY)).toMatchObject({
      date: '2026-11-09',
      isFutureDate: false,
    });
  });
});

describe('Parser: intents, mixed scripts, and ambiguities', () => {
  it('31. Hindi full day + advance', () => {
    const res = parseUtterance({ text: 'Aaj poora din kaam kiya, teen sau rupaye advance liya', today: TODAY });
    expect(res.intent).toBe('LOG_WORK_OR_MONEY');
    expect(res.slots.dayKind).toBe('full');
    expect(res.slots.moneyKind).toBe('advance');
    expect(res.slots.amount).toBe(300);
    expect(res.ambiguities).toEqual([]);
  });
  it('32. Bengali + English code-mixed "আজ full day"', () => {
    const res = parseUtterance({ text: 'আজ full day', today: TODAY });
    expect(res.intent).toBe('LOG_WORK_OR_MONEY');
    expect(res.slots.dayKind).toBe('full');
  });
  it('33. Hindi + English "teen sau advance"', () => {
    const res = parseUtterance({ text: 'teen sau advance', today: TODAY });
    expect(res.intent).toBe('LOG_WORK_OR_MONEY');
    expect(res.slots.moneyKind).toBe('advance');
    expect(res.slots.amount).toBe(300);
  });
  it('34. half day in Hindi', () => {
    const res = parseUtterance({ text: 'Aaj aadha din', today: TODAY });
    expect(res.slots.dayKind).toBe('half');
  });
  it('35. no work / chhutti', () => {
    const res = parseUtterance({ text: 'Aaj kaam nahi tha, chhutti', today: TODAY });
    expect(res.slots.dayKind).toBe('none');
  });
  it('36. overtime "do ghante overtime"', () => {
    const res = parseUtterance({ text: 'do ghante overtime', today: TODAY });
    expect(res.intent).toBe('LOG_WORK_OR_MONEY');
    expect(res.slots.overtimeHours).toBe(2);
  });
  it('37. "Teen sau liya" with no keyword emits AMOUNT_KIND_AMBIGUOUS', () => {
    const res = parseUtterance({ text: 'Teen sau liya', today: TODAY });
    expect(res.ambiguities).toContainEqual({ type: 'AMOUNT_KIND_AMBIGUOUS', amount: 300 });
  });
  it('38. conflicting recogniser alternatives ("do sau" vs "dus sau") emits NUMBER_ALTERNATIVES', () => {
    const res = parseUtterance({
      text: 'do sau advance',
      alternatives: ['do sau advance', 'dus sau advance'],
      today: TODAY,
    });
    expect(res.ambiguities).toContainEqual({ type: 'NUMBER_ALTERNATIVES', options: [200, 1000] });
  });
  it('39. correction "Kal wala galat hai, kal aadha din tha"', () => {
    const res = parseUtterance({ text: 'Kal wala galat hai, kal aadha din tha', today: TODAY });
    expect(res.intent).toBe('CORRECTION');
    expect(res.slots.date).toBe('2026-11-10');
    expect(res.slots.dayKind).toBe('half');
  });
  it('40. query "Ramesh se kitna lena hai?"', () => {
    const res = parseUtterance({ text: 'Ramesh se kitna lena hai?', today: TODAY });
    expect(res.intent).toBe('QUERY_BALANCE');
    expect(res.slots.queryTargetContractor).toBe('ramesh');
  });
  it('41. new engagement "Kal se Suresh thekedar, Gachibowli, saat sau roz"', () => {
    const res = parseUtterance({ text: 'Kal se Suresh thekedar, Gachibowli, saat sau roz', today: TODAY });
    expect(res.intent).toBe('NEW_ENGAGEMENT');
    expect(res.slots.startDate).toBe('2026-11-12');
    expect(res.slots.contractorKey).toBe('suresh');
    expect(res.slots.site).toBe('Gachibowli');
    expect(res.slots.dailyWage).toBe(700);
  });
  it('42. statement request "Mera poora hisaab chahiye"', () => {
    const res = parseUtterance({ text: 'Mera poora hisaab chahiye', today: TODAY });
    expect(res.intent).toBe('STATEMENT');
  });
  it('43. repeat & slower commands', () => {
    expect(parseUtterance({ text: 'phir se boliye', today: TODAY }).intent).toBe('REPEAT');
    expect(parseUtterance({ text: 'dheere boliye', today: TODAY }).intent).toBe('SLOWER');
  });
  it('44. yes/no recognition across scripts', () => {
    expect(parseUtterance({ text: 'हाँ', today: TODAY }).intent).toBe('CONFIRM_YES');
    expect(parseUtterance({ text: 'হ্যাঁ', today: TODAY }).intent).toBe('CONFIRM_YES');
    expect(parseUtterance({ text: 'नहीं', today: TODAY }).intent).toBe('CONFIRM_NO');
  });
});
