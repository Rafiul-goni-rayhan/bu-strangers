// খারাপ শব্দ আর ব্যক্তিগত তথ্য (ফোন নম্বর, লিংক, আইডি) আটকানোর ফিল্টার
// সার্ভার (server.js) আর ব্রাউজার (page.js) দুই জায়গাতেই এটা ব্যবহার হয়।
//
// নতুন খারাপ শব্দ যোগ করতে চাইলে নিচের তালিকাগুলোতে ছোট হাতের অক্ষরে লিখে দাও।

// ১) পুরো শব্দ হুবহু মিললে আটকাবে (ইংরেজি আর বাংলিশ)
const EXACT_WORDS = [
  // ইংরেজি
  'shit', 'bitch', 'bitches', 'bastard', 'asshole', 'ass', 'dick', 'dickhead', 'pussy',
  'cunt', 'slut', 'whore', 'nigga', 'nigger', 'porn', 'sex', 'sexy', 'nude', 'nudes',
  'boobs', 'horny', 'xxx', 'rape', 'fuk', 'fck', 'fock', 'fcuk', 'phuck', 'wtf', 'stfu',
  // বাংলিশ
  'magi', 'magir', 'khanki', 'khankir', 'kanki', 'kankir', 'bal', 'baal', 'baler', 'baaler',
  'harami', 'haramjada', 'haramzada', 'haramjade', 'haramzade', 'gandu', 'randi', 'rendi',
  'beshya', 'beissa', 'dhon', 'dhoner', 'voda', 'bhoda', 'nunu', 'shuor', 'suor',
];

// ২) শব্দের ভেতরে কোথাও থাকলেই আটকাবে (মূল অংশ)
const STEM_WORDS = [
  // ইংরেজি/বাংলিশ
  'fuck', 'chod', 'chud', 'khanki', 'kanki', 'haramjad', 'haramzad', 'motherf',
  // বাংলা
  'চুদ', 'চোদ', 'খানকি', 'খানকী', 'মাগি', 'মাগী', 'ভোদা', 'হারামজাদা', 'হারামি', 'হারামী',
  'গান্ডু', 'রেন্ডি', 'বেশ্যা', 'ধোন', 'বালের', 'বালছাল',
];

// ৩) দুই শব্দের বাক্যাংশ
const PHRASES = [
  'kuttar bacha', 'kuttar baccha', 'kuttar bachcha', 'shuorer bacha', 'shuorer baccha',
  'suorer bacha', 'suorer baccha', 'boka choda', 'tor maire', 'tor mare', 'tor maa re', 'tor ma re',
  'কুত্তার বাচ্চা', 'শুয়োরের বাচ্চা', 'শুওরের বাচ্চা', 'তোর মারে', 'তোর মাকে',
];

// বাংলা "বাল" আলাদা শব্দ হিসেবে থাকলে
const BN_EXACT = ['বাল', 'মাগি', 'মাগী', 'হারামি', 'হারামী'];

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

const exactSet = new Set(EXACT_WORDS);

// বাংলা সংখ্যাকে ইংরেজি সংখ্যায় বদলানো
function toLatinDigits(text) {
  return text.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

// fuuuuck → fuck
const collapse = (w) => w.replace(/(.)\1+/g, '$1');
// fuuuuck → fuuck (তিন বা তার বেশি একই অক্ষর হলে দুটো রাখে)
const squeeze3 = (w) => w.replace(/(.)\1{2,}/g, '$1$1');

function hasBadWord(original) {
  const lower = original.toLowerCase();

  // লিট-স্পিক ঠিক করা: f0ck → fock, b!tch → bitch
  const leet = lower.replace(/[013457@$!]/g, (c) => LEET[c]);
  const tokens = leet.split(/[^a-z\u0980-\u09ff]+/).filter(Boolean);

  // f u c k বা f.u.c.k — আলাদা আলাদা অক্ষর জোড়া লাগানো
  const joined = [];
  let run = '';
  for (const t of tokens) {
    if (t.length === 1 && /[a-z]/.test(t)) run += t;
    else {
      if (run.length >= 3) joined.push(run);
      run = '';
    }
  }
  if (run.length >= 3) joined.push(run);

  for (const t of [...tokens, ...joined]) {
    if (exactSet.has(t) || exactSet.has(squeeze3(t))) return true;
    if (BN_EXACT.includes(t)) return true;
    const c = collapse(t);
    if (STEM_WORDS.some((s) => t.includes(s) || c.includes(s))) return true;
  }

  const spaced = ' ' + tokens.join(' ') + ' ';
  if (PHRASES.some((p) => spaced.includes(' ' + p + ' ') || spaced.includes(' ' + p))) return true;

  return false;
}

function hasPersonalInfo(original) {
  const text = toLatinDigits(original.toLowerCase());

  // ফোন নম্বর: ৮ বা তার বেশি সংখ্যা (মাঝে স্পেস, ড্যাশ, ডট থাকলেও)
  const digitsJoined = text.replace(/(\d)[\s\-.()_/,]+(?=\d)/g, '$1');
  if (/\d{8,}/.test(digitsJoined)) return true;
  if (/\+\s*8\s*8\s*0/.test(text)) return true;

  // ইমেইল
  if (/[a-z0-9._%+-]+\s*@\s*[a-z0-9.-]+\.[a-z]{2,}/.test(text)) return true;
  if (/\b(gmail|yahoo|hotmail|outlook)\b/.test(text)) return true;

  // লিংক
  if (/(https?:\/\/|www\.)/.test(text)) return true;
  if (/\b[a-z0-9-]+\s*\.\s*(com|net|org|me|io|bd|xyz|info|co|in|app|link|ly|gg)\b/.test(text)) return true;

  // @username
  if (/(^|\s)@[a-z0-9_.]{3,}/.test(text)) return true;

  // সোশ্যাল মিডিয়া আইডি/নম্বর চাওয়া বা দেওয়া
  const apps =
    '(fb|facebook|face book|insta|instagram|ig|whats\\s*app|wp|imo|telegram|tg|snap|snapchat|tiktok|messenger|discord|ফেসবুক|ফেবু|ইনস্টা|ইনস্টাগ্রাম|হোয়াটসঅ্যাপ|হোয়াটস্যাপ|ইমো|টেলিগ্রাম|মেসেঞ্জার)';
  const ids = '(id|ide|aidi|i\\.d|number|nmbr|num|no|link|acc|account|user\\s*name|আইডি|নাম্বার|নম্বর|লিংক)';
  if (new RegExp(apps + '\\s*(e|er|a|এ|এর)?\\s*' + ids).test(text)) return true;

  // "নাম্বার দাও", "number dao", "phn number den"
  const num = '(number|nmbr|nambar|numbar|phn|phone|fon|nmbr|নাম্বার|নম্বর|ফোন)';
  const give = '(dao|dau|den|diba|dibi|diben|dew|deo|de|daw|দাও|দেন|দিবা|দিবি|দিবেন|দে)';
  if (new RegExp(num + '\\s*(ta|টা)?\\s*' + give + '(\\s|$|[?!.])').test(text + ' ')) return true;

  return false;
}

// মেসেজ চেক করে ফলাফল দেয়
// { ok: true } অথবা { ok: false, reason: 'bad' | 'personal' }
function checkMessage(text) {
  if (typeof text !== 'string') return { ok: false, reason: 'bad' };
  if (hasBadWord(text)) return { ok: false, reason: 'bad' };
  if (hasPersonalInfo(text)) return { ok: false, reason: 'personal' };
  return { ok: true };
}

const BLOCK_MESSAGES = {
  bad: '🚫 এই মেসেজে খারাপ বা অশালীন শব্দ আছে, তাই পাঠানো হয়নি',
  personal: '🔒 নিরাপত্তার জন্য ফোন নম্বর, লিংক, ইমেইল বা সোশ্যাল মিডিয়া আইডি শেয়ার করা যাবে না',
};

module.exports = { checkMessage, BLOCK_MESSAGES };
