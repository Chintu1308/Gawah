import { normaliseText, normaliseContractorKey } from './normalise.js';
import { extractNumbers } from './numbers.js';
import { parseDateMention } from './dates.js';

const YES_RE = /^(haan|han|ha|yes|yeah|yep|ok|okay|sahi|sahi hai|theek|theek hai|thik|thik hai|hye|hanji|ji|hjan|hjaan|hyan|haanji|hoya|hoy|1)$/;
const NO_RE = /^(nahi|nahin|naheen|na|no|nope|galat|galat hai|naa|2)$/;
const NATIVE_YES_RE = /(అవును|ஆம்|അതെ|ಹೌದು|होय|હા|ਹਾਂ|হ্যাঁ|हाँ|ହଁ)/;
const NATIVE_NO_RE = /(కాదు|இல்லை|ഇല്ല|ಇಲ್ಲ|नाही|ના|ਨਹੀਂ|না|नहीं|ନା)/;

export function parseUtterance({ text = '', alternatives = [], today = '2026-11-11', expected = null } = {}) {
  const norm = normaliseText(text);
  const numbers = extractNumbers(text);
  const dateInfo = parseDateMention(text, today);
  const ambiguities = [];

  // Check alternatives for conflicting numbers (e.g. "do sau" vs "dus sau")
  if (Array.isArray(alternatives) && alternatives.length > 1) {
    const altNumbers = new Set();
    for (const alt of alternatives) {
      const nums = extractNumbers(alt);
      if (nums.length > 0) altNumbers.add(nums[0]);
    }
    if (altNumbers.size > 1) {
      ambiguities.push({
        type: 'NUMBER_ALTERNATIVES',
        options: Array.from(altNumbers).sort((a, b) => a - b),
      });
    }
  }

  // Voice commands: repeat & slower
  if (/\b(phir se|dobara|repeat|again|aabar|au thare)\b/.test(norm)) {
    return { intent: 'REPEAT', slots: {}, ambiguities };
  }
  if (/\b(dheere|dhire|slow|slower|aaste|aste)\b/.test(norm)) {
    return { intent: 'SLOWER', slots: {}, ambiguities };
  }

  // Pure yes/no (Latin + all 11 Indic scripts)
  if (YES_RE.test(norm) || (NATIVE_YES_RE.test(text) && text.trim().length <= 15)) {
    return { intent: 'CONFIRM_YES', slots: {}, ambiguities };
  }
  if ((NO_RE.test(norm) && norm.split(' ').length <= 2) || (NATIVE_NO_RE.test(text) && text.trim().length <= 15)) {
    return { intent: 'CONFIRM_NO', slots: {}, ambiguities };
  }

  // Statement / PDF request
  if (
    /\b(poora hisaab|pura hisab|hisaab chahiye|hisab chahiye|statement|pdf|bayan|poora hisab|hisaab do)\b/.test(norm) ||
    /(లెక్క|கணக்கு|കണക്ക്|ಲೆಕ್ಕ|हिशोब|હિસાબ|ਹਿਸਾਬ|হিসাব)/.test(text)
  ) {
    return { intent: 'STATEMENT', slots: {}, ambiguities };
  }

  // New engagement ("kal se Suresh thekedar, Gachibowli, saat sau roz")
  if (
    dateInfo.dateScope === 'from_tomorrow' ||
    /\b(naya thekedar|new contractor|thekedar badalna|kal se)\b/.test(norm)
  ) {
    const wage = numbers.length > 0 ? numbers[numbers.length - 1] : null;
    // Try to extract contractor & site from comma-separated or "thekedar" pattern
    const parts = String(text)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let contractorName = null;
    let site = null;
    if (parts.length >= 2) {
      contractorName = parts[0]
        .replace(/^(kal se|from tomorrow|naya thekedar)\s+/i, '')
        .replace(/\b(thekedar|contractor)\b/gi, '')
        .trim();
      site = parts[1].replace(/\b(site|wali)\b/gi, '').trim();
    }
    return {
      intent: 'NEW_ENGAGEMENT',
      slots: {
        startDate: dateInfo.date,
        contractorName,
        contractorKey: contractorName ? normaliseContractorKey(contractorName) : null,
        site,
        dailyWage: wage,
      },
      ambiguities,
    };
  }

  // Queries ("Kitna baaki hai?", "Maine kitne din kaam kiya?", "Ramesh se kitna lena hai?")
  if (
    /\b(kitna baaki|kitna baki|kitne din|kitna lena|baaki|baki|balance|how many days|how much|koto baki|kete baki)\b/.test(norm) ||
    /(బాకీ|பாக்கி|ബാക്കി|ಬಾಕಿ|बाकी|બાકી|ਬਾਕੀ)/.test(text)
  ) {
    let queryTargetContractor = null;
    const seMatch = norm.match(/\b([a-z]+)\s+(se|theke|tharu)\b/);
    if (seMatch && !['kitna', 'kab', 'kahan', 'kal', 'aaj'].includes(seMatch[1])) {
      queryTargetContractor = normaliseContractorKey(seMatch[1]);
    }
    return {
      intent: 'QUERY_BALANCE',
      slots: { queryTargetContractor },
      ambiguities,
    };
  }

  // Extract dayKind (Latin + all 11 Indic scripts)
  let dayKind = null;
  let hours = 0;
  if (
    /\b(poora din|pura din|full day|puro din|pura dina|full|poorna|puro)\b/.test(norm) ||
    /(పూర్తి|முழு|മുഴുവൻ|ಪೂರ್ತಿ|पूर्ण|પૂરો|ਪੂਰਾ|पूरा|পুরো|ପୂରା)/.test(text)
  ) {
    dayKind = 'full';
  } else if (
    /\b(aadha din|adha din|half day|ardha|half)\b/.test(norm) ||
    /(సగం|అర|அரை|പകുതി|ಅರ್ಧ|अर्धा|અડધો|ਅੱਧਾ|आधा|অর্ধেক|ଅଧା)/.test(text)
  ) {
    dayKind = 'half';
  } else if (
    /\b(kaam nahi|chhutti|chutti|no work|band|off|absent|kaaj hoyni)\b/.test(norm) ||
    /(పని లేదు|வேலை இல்லை|ജോലിയില്ല|ಕೆಲಸವಿಲ್ಲ|काम नाही|કામ નથી|ਕੰਮ ਨਹੀਂ)/.test(text)
  ) {
    dayKind = 'none';
  }

  // Overtime
  let overtimeHours = 0;
  if (/\b(overtime|ot|ghante|ghanta|hours|hour)\b/.test(norm)) {
    // find number near overtime/ghante
    const otMatch = norm.match(/(\d+|ek|do|teen|chaar|paanch|chhe|saat|aath)\s+(ghante|ghanta|hours|hour|overtime)/);
    if (otMatch) {
      const n = extractNumbers(otMatch[1]);
      if (n.length > 0) overtimeHours = n[0];
    } else if (numbers.length > 0 && !dayKind) {
      overtimeHours = numbers[0];
    }
  }

  // Money kind (advance / payment / deduction)
  let moneyKind = null;
  let moneyAmount = null;
  const hasAdvance = /\b(advance|peshgi|udhaar|agrim)\b/.test(norm) || /(అడ్వాన్స్|முன்பணம்|അഡ്വാൻസ്|ಮುಂಗಡ|अ‍ॅडव्हान्स|એડવાન્સ|ਐਡਵਾਂਸ|অগ্রিম|ଅଗ୍ରିम|एडवांस)/.test(text);
  const hasPayment = /\b(bhugtaan|bhugtan|payment|tankha|mazdoori mili|paise mile|mila|paid|diya)\b/.test(norm);
  const hasDeduction = /\b(kaata|kata|deduction|cut|jurmana|fine)\b/.test(norm);

  if (hasAdvance) moneyKind = 'advance';
  else if (hasPayment) moneyKind = 'payment';
  else if (hasDeduction) moneyKind = 'deduction';

  // Pick money amount (exclude overtime hours if both present)
  if (numbers.length > 0) {
    if (overtimeHours > 0 && numbers.length > 1) {
      moneyAmount = numbers.find((n) => n !== overtimeHours) ?? null;
    } else if (overtimeHours === 0) {
      moneyAmount = numbers[numbers.length - 1];
    }
  }

  // "Teen sau liya" with no keyword -> ambiguous!
  if (moneyAmount !== null && !moneyKind && !dayKind && expected !== 'WAGE' && expected !== 'PIN' && expected !== 'PHONE') {
    if (/\b(liya|liye|mila|mile|rupaye|rupee|rs|taka)\b/.test(norm) || numbers.length > 0) {
      ambiguities.push({
        type: 'AMOUNT_KIND_AMBIGUOUS',
        amount: moneyAmount,
      });
    }
  }

  // Correction ("Kal wala galat hai, kal aadha din tha" or "Nahi, aadha din")
  const isCorrection =
    /\b(galat|badlo|badal|change|correction|theek karo|nahi)\b/.test(norm) &&
    (dayKind !== null || moneyAmount !== null || dateInfo.dateScope === 'yesterday' || dateInfo.dateScope === 'weekday');

  if (isCorrection) {
    return {
      intent: 'CORRECTION',
      slots: {
        date: dateInfo.date,
        isFutureDate: dateInfo.isFutureDate,
        dayKind,
        amount: moneyAmount,
        moneyKind,
      },
      ambiguities,
    };
  }

  if (dayKind || overtimeHours > 0 || moneyAmount !== null || moneyKind) {
    return {
      intent: 'LOG_WORK_OR_MONEY',
      slots: {
        date: dateInfo.date,
        isFutureDate: dateInfo.isFutureDate,
        dayKind,
        overtimeHours,
        moneyKind,
        amount: moneyAmount,
      },
      ambiguities,
    };
  }

  return {
    intent: 'UNKNOWN',
    slots: {
      date: dateInfo.date,
      isFutureDate: dateInfo.isFutureDate,
      numbers,
    },
    ambiguities,
  };
}
