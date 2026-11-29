import { normaliseText } from './normalise.js';

const UNITS = {
  zero: 0, shunya: 0,
  one: 1, ek: 1, eka: 1,
  two: 2, do: 2, dui: 2,
  three: 3, teen: 3, tin: 3, tini: 3, tina: 3,
  four: 4, chaar: 4, char: 4, chari: 4,
  five: 5, paanch: 5, panch: 5, paach: 5, pancha: 5,
  six: 6, chhe: 6, che: 6, chhah: 6, chhoy: 6, chha: 6,
  seven: 7, saat: 7, sat: 7, saata: 7,
  eight: 8, aath: 8, ath: 8, atha: 8,
  nine: 9, nau: 9, no: 9, noy: 9, na: 9,
  ten: 10, das: 10, dus: 10, dosh: 10, dasa: 10,
  eleven: 11, gyarah: 11, egaro: 11, egara: 11,
  twelve: 12, barah: 12, baro: 12, bara: 12,
  thirteen: 13, terah: 13, tero: 13, tera: 13,
  fourteen: 14, chaudah: 14, choddo: 14, chauda: 14,
  fifteen: 15, pandrah: 15, ponero: 15, pandara: 15,
  sixteen: 16, solah: 16, sholo: 16, sola: 16,
  seventeen: 17, satrah: 17, shotero: 17, satara: 17,
  eighteen: 18, atharah: 18, atharo: 18, athara: 18,
  nineteen: 19, unnees: 19, unish: 19, unisa: 19,
  twenty: 20, bees: 20, bis: 20, bish: 20, kudiye: 20,
  twentyfive: 25, pachchees: 25, pachis: 25, ponchish: 25,
  thirty: 30, tees: 30, tis: 30, tirish: 30,
  forty: 40, chaalees: 40, chalis: 40, chollish: 40,
  fifty: 50, pachaas: 50, pachas: 50, ponchash: 50,
  sixty: 60, saath: 60, sath: 60, shat: 60,
  seventy: 70, sattar: 70, shottor: 70,
  eighty: 80, assi: 80, ashi: 80,
  ninety: 90, nabbe: 90, nobboi: 90,
};

const FRACTION_WORDS = {
  aadha: 0.5, adha: 0.5, half: 0.5,
  dedh: 1.5, derh: 1.5, der: 1.5,
  dhai: 2.5, adhaai: 2.5, adhai: 2.5,
};

const MULTIPLIERS = {
  sau: 100, so: 100, sho: 100, sha: 100, hundred: 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000,
};

function tokenizeNumberPhrase(text) {
  const norm = normaliseText(text)
    // Split fused Bengali/Odia forms like "tinsho", "duisho", "panchsho", "tinisha"
    .replace(/\b([a-z]+?)(sho|sau|sha|hazaar|hazar|hajar)\b/g, '$1 $2');
  return norm.split(' ').filter(Boolean);
}

/**
 * Extracts all numeric amounts from a multilingual utterance.
 * Handles:
 * - Arabic & native digits ("650", "६৫০" -> 650)
 * - "saade chhe sau" -> 650, "saade teen hazaar" -> 3500
 * - "dedh hazaar" -> 1500, "dedh sau" -> 150
 * - "dhai sau" -> 250, "dhai hazaar" -> 2500
 * - "tinsho" / "teen sau" -> 300, "tees sau" -> 3000
 * - "six fifty" -> 650, "seven hundred" -> 700
 */
export function extractNumbers(text) {
  const tokens = tokenizeNumberPhrase(text);
  const results = [];

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];

    // 1. Direct numeric token (e.g. "650", "1500")
    if (/^\d+$/.test(tok)) {
      const val = Number(tok);
      const next = tokens[i + 1];
      if (next && MULTIPLIERS[next]) {
        results.push(val * MULTIPLIERS[next]);
        i += 2;
      } else {
        results.push(val);
        i += 1;
      }
      continue;
    }

    // 2. "saade <unit> [multiplier]" -> (unit + 0.5) * multiplier (default multiplier 100 if < 10 and no mult? No, usually "saade chhe sau" or "saade paanch")
    if (tok === 'saade' || tok === 'sade' || tok === 'sare') {
      const u = tokens[i + 1];
      if (u !== undefined && (UNITS[u] !== undefined || /^\d+$/.test(u))) {
        const base = UNITS[u] !== undefined ? UNITS[u] : Number(u);
        const multTok = tokens[i + 2];
        if (multTok && MULTIPLIERS[multTok]) {
          results.push((base + 0.5) * MULTIPLIERS[multTok]);
          i += 3;
          continue;
        }
        results.push(base + 0.5);
        i += 2;
        continue;
      }
    }

    // 3. "dedh" / "dhai" [multiplier]
    if (FRACTION_WORDS[tok] !== undefined) {
      const frac = FRACTION_WORDS[tok];
      const multTok = tokens[i + 1];
      if (multTok && MULTIPLIERS[multTok]) {
        results.push(frac * MULTIPLIERS[multTok]);
        i += 2;
        continue;
      }
      // If followed by nothing, ignore 0.5 ("aadha din") unless it's dedh/dhai standalone
      if (frac > 1) {
        results.push(frac);
      }
      i += 1;
      continue;
    }

    // 4. Unit word
    if (UNITS[tok] !== undefined) {
      let val = UNITS[tok];
      const next = tokens[i + 1];

      // e.g. "six fifty" -> 650 (single digit 1..9 followed by tens 10..99)
      if (val >= 1 && val <= 9 && next && UNITS[next] !== undefined && UNITS[next] >= 10 && UNITS[next] < 100) {
        const tens = UNITS[next];
        const afterTens = tokens[i + 2];
        if (!afterTens || !MULTIPLIERS[afterTens]) {
          results.push(val * 100 + tens);
          i += 2;
          continue;
        }
      }

      // e.g. "teen sau" -> 300, "tees sau" -> 3000, "ek hazaar paanch sau" -> 1500
      if (next && MULTIPLIERS[next]) {
        let total = val * MULTIPLIERS[next];
        let j = i + 2;
        // Check for trailing "+ <unit> sau" after hazaar (e.g. "ek hazaar paanch sau" = 1500)
        if (MULTIPLIERS[next] === 1000 && tokens[j] && UNITS[tokens[j]] !== undefined) {
          const u2 = UNITS[tokens[j]];
          if (tokens[j + 1] && MULTIPLIERS[tokens[j + 1]] === 100) {
            total += u2 * 100;
            j += 2;
          } else if (u2 < 100) {
            total += u2;
            j += 1;
          }
        }
        results.push(total);
        i = j;
        continue;
      }

      // e.g. "pachaas" standalone
      results.push(val);
      i += 1;
      continue;
    }

    i += 1;
  }

  return results;
}
