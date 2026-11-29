const DIGIT_MAP = {
  // Devanagari
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  // Bengali
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  // Odia
  '୦': '0', '୧': '1', '୨': '2', '୩': '3', '୪': '4',
  '୫': '5', '୬': '6', '୭': '7', '୮': '8', '୯': '9',
  // Telugu
  '౦': '0', '౧': '1', '౨': '2', '౩': '3', '౪': '4',
  '౫': '5', '౬': '6', '౭': '7', '౮': '8', '౯': '9',
  // Tamil
  '௦': '0', '௧': '1', '௨': '2', '௩': '3', '௪': '4',
  '௫': '5', '௬': '6', '௭': '7', '௮': '8', '௯': '9',
  // Malayalam
  '൦': '0', '൧': '1', '൨': '2', '൩': '3', '൪': '4',
  '൫': '5', '൬': '6', '൭': '7', '൮': '8', '൯': '9',
  // Kannada
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4',
  '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
  // Gujarati
  '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4',
  '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9',
  // Gurmukhi (Punjabi)
  '੦': '0', '੧': '1', '੨': '2', '੩': '3', '੪': '4',
  '੫': '5', '੬': '6', '੭': '7', '੮': '8', '੯': '9',
};

export function normaliseDigits(text) {
  if (!text) return '';
  return String(text).replace(/[०-९০-৯୦-୯౦-౯௦-௯൦-൯೦-೯૦-૯੦-੯]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

// Phonetic transliteration from Devanagari, Bengali, and Odia to ASCII Latin
const CHAR_MAP = {
  // Devanagari vowels & matras
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': '', 'ृ': 'ri',
  // Devanagari consonants
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ड़': 'r', 'ढ़': 'rh', 'ज़': 'z', 'फ़': 'f',

  // Bengali vowels & matras
  'অ': 'a', 'আ': 'aa', 'ই': 'i', 'ঈ': 'ee', 'উ': 'u', 'ঊ': 'oo', 'এ': 'e', 'ঐ': 'ai', 'ও': 'o', 'ঔ': 'au',
  'া': 'a', 'ি': 'i', 'ী': 'ee', 'ু': 'u', 'ূ': 'oo', 'ে': 'e', 'ৈ': 'ai', 'ো': 'o', 'ৌ': 'au',
  'ং': 'ng', 'ঁ': 'n', 'ঃ': 'h', '্': '', 'ৃ': 'ri',
  // Bengali consonants
  'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'চ': 'ch', 'ছ': 'chh', 'জ': 'j', 'ঝ': 'jh',
  'ট': 't', 'ঠ': 'th', 'ড': 'd', 'ঢ': 'dh', 'ণ': 'n', 'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n',
  'প': 'p', 'ফ': 'ph', 'ব': 'b', 'ভ': 'bh', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l',
  'শ': 'sh', 'ষ': 'sh', 'স': 's', 'হ': 'h', 'ড়': 'r', 'ঢ়': 'rh', 'য়': 'y', 'ৎ': 't',

  // Odia vowels & matras
  'ଅ': 'a', 'ଆ': 'aa', 'ଇ': 'i', 'ଈ': 'ee', 'ଉ': 'u', 'ଊ': 'oo', 'ଏ': 'e', 'ଐ': 'ai', 'ଓ': 'o', 'ଔ': 'au',
  'ା': 'a', 'ି': 'i', 'ୀ': 'ee', 'ୁ': 'u', 'ୂ': 'oo', 'େ': 'e', 'ୈ': 'ai', 'ୋ': 'o', 'ୌ': 'au',
  'ଂ': 'n', 'ଁ': 'n', 'ଃ': 'h', '୍': '', 'ୃ': 'ri',
  // Odia consonants
  'କ': 'k', 'ଖ': 'kh', 'ଗ': 'g', 'ଘ': 'gh', 'ଚ': 'ch', 'ଛ': 'chh', 'ଜ': 'j', 'ଝ': 'jh',
  'ଟ': 't', 'ଠ': 'th', 'ଡ': 'd', 'ଢ': 'dh', 'ଣ': 'n', 'ତ': 't', 'ଥ': 'th', 'ଦ': 'd', 'ଧ': 'dh', 'ନ': 'n',
  'ପ': 'p', 'ଫ': 'ph', 'ବ': 'b', 'ଭ': 'bh', 'ମ': 'm', 'ଯ': 'j', 'ର': 'r', 'ଲ': 'l', 'ଳ': 'l', 'ୱ': 'w',
  'ଶ': 'sh', 'ଷ': 'sh', 'ସ': 's', 'ହ': 'h', 'ଡ଼': 'r', 'ଢ଼': 'rh', 'ୟ': 'y',
};

const CONSONANTS = new Set([
  'क','ख','ग','घ','च','छ','ज','झ','ट','ठ','ड','ढ','ण','त','थ','द','ध','न','प','फ','ब','भ','म','य','र','ल','व','श','ष','स','ह','ड़','ढ़','ज़','फ़',
  'ক','খ','গ','ঘ','চ','ছ','জ','ঝ','ট','ঠ','ড','ঢ','ণ','ত','থ','দ','ধ','ন','প','ফ','ব','ভ','ম','য','র','ল','শ','ষ','স','হ','ড়','ঢ়','য়',
  'କ','ଖ','ଗ','ଘ','ଚ','ଛ','ଜ','ଝ','ଟ','ଠ','ଡ','ଢ','ଣ','ତ','ଥ','ଦ','ଧ','ନ','ପ','ଫ','ବ','ଭ','ମ','ଯ','ର','ଲ','ଳ','ୱ','ଶ','ଷ','ସ','ହ','ଡ଼','ଢ଼','ୟ',
]);

const MATRAS_OR_VIRAMA = new Set([
  'ा','ि','ी','ु','ू','े','ै','ो','ौ','्','ृ',
  'া','ি','ী','ু','ূ','ে','ৈ','ো','ৌ','্','ৃ',
  'ା','ି','ୀ','ୁ','ୂ','େ','ୈ','ୋ','ୌ','୍','ୃ',
]);

export function transliterateToLatin(text) {
  if (!text) return '';
  const str = normaliseDigits(String(text));
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (CHAR_MAP[ch] !== undefined) {
      out += CHAR_MAP[ch];
      // Add inherent 'a' after a consonant if followed by another Indic consonant (not matra/virama/end of word)
      if (CONSONANTS.has(ch)) {
        const next = str[i + 1];
        if (next && CONSONANTS.has(next) && !MATRAS_OR_VIRAMA.has(next)) {
          out += 'a';
        }
      }
    } else {
      out += ch;
    }
  }
  return out;
}

export function normaliseText(text) {
  return transliterateToLatin(text)
    .toLowerCase()
    .replace(/[₹,।|!?.'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normaliseContractorKey(name) {
  if (!name) return '';
  let s = normaliseText(name)
    .replace(/\b(thekedar|thekadar|contractor|babu|bhai|ji|sir|se|ko|ke|ka|saath|with|from)\b/g, ' ')
    .replace(/\s+/g, '')
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/bh/g, 'b')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/ph/g, 'f')
    .replace(/v/g, 'w')
    .replace(/[^a-z0-9]/g, '');
  return s;
}
