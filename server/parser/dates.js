import { normaliseText } from './normalise.js';

function addDays(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

const WEEKDAYS = {
  ravivaar: 0, sunday: 0, itwaar: 0, robibar: 0,
  somvaar: 1, monday: 1, sombar: 1,
  mangalvaar: 2, tuesday: 2, mangalbar: 2,
  budhvaar: 3, wednesday: 3, budhbar: 3,
  guruvaar: 4, thursday: 4, brihaspativar: 4,
  shukravaar: 5, friday: 5, shukrobar: 5,
  shanivaar: 6, saturday: 6, shonibar: 6,
};

/**
 * Resolves date mentions in an utterance relative to `today` (YYYY-MM-DD).
 * Rules:
 * - "kal se" / "from tomorrow" -> today + 1 (dateScope: 'from_tomorrow', isFutureDate: true)
 * - "kal" (without "se") / "yesterday" / "gotokal" -> today - 1
 * - "aaj" / "today" / "aj" / "aji" -> today
 * - "parso" -> today - 2
 * - "tomorrow" / "aane wala kal" -> today + 1 (isFutureDate: true)
 * - Explicit ISO date YYYY-MM-DD -> parsed & checked if > today
 */
export function parseDateMention(text, today) {
  const norm = normaliseText(text);

  // Explicit YYYY-MM-DD
  const isoMatch = norm.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const d = isoMatch[1];
    return {
      date: d,
      isFutureDate: d > today,
      dateScope: d > today ? 'future' : 'past_or_today',
    };
  }

  // "kal se" / "kal theke" / "from tomorrow"
  if (/\b(kal se|kal theke|kali tharu|from tomorrow)\b/.test(norm)) {
    return {
      date: addDays(today, 1),
      isFutureDate: true,
      dateScope: 'from_tomorrow',
    };
  }

  // "tomorrow" / "aane wala kal" / "agale din"
  if (/\b(tomorrow|aane wala kal|agle din|agla din)\b/.test(norm)) {
    return {
      date: addDays(today, 1),
      isFutureDate: true,
      dateScope: 'future',
    };
  }

  // "parso" / "porshu"
  if (/\b(parso|parson|porshu|day before yesterday)\b/.test(norm)) {
    return {
      date: addDays(today, -2),
      isFutureDate: false,
      dateScope: 'past',
    };
  }

  // "kal" (yesterday) / "yesterday" / "gotokal" / "gata kali"
  if (/\b(kal|kali|yesterday|gotokal|gatakal|kal wala|kal ka|kal ki)\b/.test(norm)) {
    return {
      date: addDays(today, -1),
      isFutureDate: false,
      dateScope: 'yesterday',
    };
  }

  // Weekday mention -> most recent occurrence <= today
  for (const [word, targetDow] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b${word}\\b`).test(norm)) {
      const todayDow = new Date(`${today}T00:00:00Z`).getUTCDay();
      let diff = todayDow - targetDow;
      if (diff < 0) diff += 7;
      return {
        date: addDays(today, -diff),
        isFutureDate: false,
        dateScope: 'weekday',
      };
    }
  }

  // Default: today ("aaj", "aj", "today", or unspecified)
  return {
    date: today,
    isFutureDate: false,
    dateScope: 'today',
  };
}
