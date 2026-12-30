// Reads an MCACC priority "Details" page and pulls out the facts and the shelter's notes.
// Facts come straight from the page.

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n) => NAMED[n]);
}

export function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<img\b[^>]*>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|li|h\d|section|tr)>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
  )
    .replace(/\r/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n[ \n]*/g, '\n')
    .trim();
}

function field(html, label) {
  const m = html.match(new RegExp(`>\\s*${label}\\s*<span[^>]*>([^<]*)<`, 'i'));
  return m ? decodeEntities(m[1]).trim() : '';
}

export function parseDetail(html) {
  // Drop embedded photos first; they are hundreds of KB
  const clean = html.replace(/src="data:image\/[^"]*"/g, '');
  const main = (clean.match(/<main\b[\s\S]*?<\/main>/i) || [clean])[0];
  const text = htmlToText(main);

  const start = text.search(/^\s*Memo\b/im);
  // The page ends with the shelter's pull-request form, which is the same for every dog
  const notes = start >= 0 ? text.slice(start).split(/^\s*Pull Animal Request\b/im)[0].trim() : '';
  const bite = notes.match(/^Bite History\s*\n([\s\S]*)$/im);

  const age = field(main, 'Age').match(/(\d+)\s*Y\s*(\d+)\s*M/i);
  const weight = parseFloat(field(main, 'Weight'));
  return {
    facts: {
      breed: field(main, 'Breed') || null,
      level: field(main, 'Level') || null,
      sex: field(main, 'Sex') || null,
      weight_lbs: Number.isFinite(weight) && weight > 0 ? weight : null,
      age_years: age ? Number(age[1]) : null,
      age_months: age ? Number(age[2]) : null,
      deadline: field(main, 'Deadline Date') || null,
      bite_history: bite ? bite[1].trim().slice(0, 1500) : null,
    },
    notes,
  };
}

export const MCACC_GLOSSARY = `PUFA = pick up for adoption; never write "PUFA", say "public adoption". NHO / New Hope = the shelter's rescue partner program.`;
