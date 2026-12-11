// What the globe's close-up offers to learn (PolyBot, later): each language, its own name for itself, and the
// countries where it is the main language, by their names in world-atlas (Natural Earth). A language's first
// country is the one the globe turns to when it is chosen from the list. Pure data and lookups, tested in Node.

export const LANGUAGES = [
  ['English', 'English', ['United Kingdom', 'United States of America', 'Canada', 'Australia', 'New Zealand', 'Ireland', 'Jamaica', 'Bahamas', 'Barbados',
    'Trinidad and Tobago', 'Belize', 'Guyana', 'Antigua and Barb.', 'Dominica', 'Grenada', 'Saint Lucia', 'St. Kitts and Nevis', 'St. Vin. and Gren.', 'Bermuda',
    'Cayman Is.', 'British Virgin Is.', 'U.S. Virgin Is.', 'Turks and Caicos Is.', 'Anguilla', 'Montserrat', 'Falkland Is.', 'S. Geo. and the Is.', 'Saint Helena',
    'Pitcairn Is.', 'Isle of Man', 'Guernsey', 'Jersey', 'Guam', 'N. Mariana Is.', 'American Samoa', 'Liberia', 'Sierra Leone', 'Ghana', 'Nigeria', 'Gambia',
    'Uganda', 'Zambia', 'Zimbabwe', 'Botswana', 'Namibia', 'Malawi', 'S. Sudan', 'Lesotho', 'eSwatini', 'Seychelles', 'Singapore', 'Fiji', 'Papua New Guinea',
    'Solomon Is.', 'Vanuatu', 'Kiribati', 'Nauru', 'Marshall Is.', 'Micronesia', 'Palau', 'Cook Is.', 'Niue', 'Norfolk Island', 'Ashmore and Cartier Is.',
    'Heard I. and McDonald Is.', 'Indian Ocean Ter.', 'Br. Indian Ocean Ter.']],
  ['Spanish', 'Español', ['Spain', 'Mexico', 'Guatemala', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama', 'Cuba', 'Dominican Rep.', 'Puerto Rico',
    'Colombia', 'Venezuela', 'Ecuador', 'Peru', 'Bolivia', 'Chile', 'Argentina', 'Uruguay', 'Paraguay', 'Eq. Guinea']],
  ['French', 'Français', ['France', 'Belgium', 'Luxembourg', 'Monaco', "Côte d'Ivoire", 'Senegal', 'Mali', 'Burkina Faso', 'Niger', 'Guinea', 'Benin', 'Togo',
    'Gabon', 'Congo', 'Dem. Rep. Congo', 'Central African Rep.', 'Cameroon', 'Chad', 'Djibouti', 'Comoros', 'Mauritius', 'New Caledonia', 'Fr. Polynesia',
    'Wallis and Futuna Is.', 'St. Pierre and Miquelon', 'St-Barthélemy', 'St-Martin', 'Fr. S. Antarctic Lands']],
  ['Portuguese', 'Português', ['Portugal', 'Brazil', 'Angola', 'Mozambique', 'Guinea-Bissau', 'Cabo Verde', 'São Tomé and Principe', 'Timor-Leste']],
  ['German', 'Deutsch', ['Germany', 'Austria', 'Switzerland', 'Liechtenstein']],
  ['Italian', 'Italiano', ['Italy', 'San Marino', 'Vatican']],
  ['Dutch', 'Nederlands', ['Netherlands', 'Suriname', 'Aruba', 'Curaçao', 'Sint Maarten']],
  ['Arabic', 'العربية', ['Saudi Arabia', 'Egypt', 'Iraq', 'Syria', 'Jordan', 'Lebanon', 'Palestine', 'Kuwait', 'Qatar', 'Bahrain', 'United Arab Emirates', 'Oman',
    'Yemen', 'Libya', 'Tunisia', 'Algeria', 'Morocco', 'W. Sahara', 'Mauritania', 'Sudan']],
  ['Mandarin Chinese', '中文', ['China', 'Taiwan']],
  ['Cantonese', '廣東話', ['Hong Kong', 'Macao']],
  ['Japanese', '日本語', ['Japan']],
  ['Korean', '한국어', ['South Korea', 'North Korea']],
  ['Hindi', 'हिन्दी', ['India']],
  ['Urdu', 'اردو', ['Pakistan']],
  ['Bengali', 'বাংলা', ['Bangladesh']],
  ['Russian', 'Русский', ['Russia', 'Belarus']],
  ['Ukrainian', 'Українська', ['Ukraine']],
  ['Polish', 'Polski', ['Poland']],
  ['Czech', 'Čeština', ['Czechia']],
  ['Slovak', 'Slovenčina', ['Slovakia']],
  ['Hungarian', 'Magyar', ['Hungary']],
  ['Romanian', 'Română', ['Romania', 'Moldova']],
  ['Bulgarian', 'Български', ['Bulgaria']],
  ['Serbian', 'Српски', ['Serbia', 'Montenegro']],
  ['Croatian', 'Hrvatski', ['Croatia']],
  ['Bosnian', 'Bosanski', ['Bosnia and Herz.']],
  ['Slovenian', 'Slovenščina', ['Slovenia']],
  ['Macedonian', 'Македонски', ['Macedonia']],
  ['Albanian', 'Shqip', ['Albania', 'Kosovo']],
  ['Greek', 'Ελληνικά', ['Greece', 'Cyprus']],
  ['Turkish', 'Türkçe', ['Turkey', 'N. Cyprus']],
  ['Swedish', 'Svenska', ['Sweden', 'Åland']],
  ['Norwegian', 'Norsk', ['Norway']],
  ['Danish', 'Dansk', ['Denmark', 'Greenland', 'Faeroe Is.']],
  ['Finnish', 'Suomi', ['Finland']],
  ['Icelandic', 'Íslenska', ['Iceland']],
  ['Estonian', 'Eesti', ['Estonia']],
  ['Latvian', 'Latviešu', ['Latvia']],
  ['Lithuanian', 'Lietuvių', ['Lithuania']],
  ['Maltese', 'Malti', ['Malta']],
  ['Catalan', 'Català', ['Andorra']],
  ['Hebrew', 'עברית', ['Israel']],
  ['Persian', 'فارسی', ['Iran', 'Afghanistan']],
  ['Georgian', 'ქართული', ['Georgia']],
  ['Armenian', 'Հայերեն', ['Armenia']],
  ['Azerbaijani', 'Azərbaycanca', ['Azerbaijan']],
  ['Kazakh', 'Қазақша', ['Kazakhstan']],
  ['Uzbek', "O'zbekcha", ['Uzbekistan']],
  ['Kyrgyz', 'Кыргызча', ['Kyrgyzstan']],
  ['Tajik', 'Тоҷикӣ', ['Tajikistan']],
  ['Turkmen', 'Türkmençe', ['Turkmenistan']],
  ['Mongolian', 'Монгол', ['Mongolia']],
  ['Thai', 'ไทย', ['Thailand']],
  ['Vietnamese', 'Tiếng Việt', ['Vietnam']],
  ['Lao', 'ລາວ', ['Laos']],
  ['Khmer', 'ខ្មែរ', ['Cambodia']],
  ['Burmese', 'မြန်မာ', ['Myanmar']],
  ['Malay', 'Bahasa Melayu', ['Malaysia', 'Brunei']],
  ['Indonesian', 'Bahasa Indonesia', ['Indonesia']],
  ['Filipino', 'Filipino', ['Philippines']],
  ['Nepali', 'नेपाली', ['Nepal']],
  ['Sinhala', 'සිංහල', ['Sri Lanka']],
  ['Dzongkha', 'རྫོང་ཁ', ['Bhutan']],
  ['Dhivehi', 'ދިވެހި', ['Maldives']],
  ['Swahili', 'Kiswahili', ['Tanzania', 'Kenya']],
  ['Amharic', 'አማርኛ', ['Ethiopia']],
  ['Tigrinya', 'ትግርኛ', ['Eritrea']],
  ['Somali', 'Soomaali', ['Somalia', 'Somaliland']],
  ['Kinyarwanda', 'Ikinyarwanda', ['Rwanda']],
  ['Kirundi', 'Ikirundi', ['Burundi']],
  ['Malagasy', 'Malagasy', ['Madagascar']],
  ['Zulu', 'isiZulu', ['South Africa']],
  ['Haitian Creole', 'Kreyòl ayisyen', ['Haiti']],
  ['Samoan', 'Gagana Sāmoa', ['Samoa']],
  ['Tongan', 'Lea faka-Tonga', ['Tonga']],
].map(([name, own, countries]) => ({name, own, countries}));

// world-atlas shortens some names to fit a map; people type and read the full ones
const FULL = {
  'Antigua and Barb.': 'Antigua and Barbuda', 'Ashmore and Cartier Is.': 'Ashmore and Cartier Islands', 'Bosnia and Herz.': 'Bosnia and Herzegovina',
  'Br. Indian Ocean Ter.': 'British Indian Ocean Territory', 'British Virgin Is.': 'British Virgin Islands', 'Cayman Is.': 'Cayman Islands',
  'Central African Rep.': 'Central African Republic', 'Congo': 'Republic of the Congo', 'Cook Is.': 'Cook Islands', 'Dem. Rep. Congo': 'Democratic Republic of the Congo',
  'Dominican Rep.': 'Dominican Republic', 'Eq. Guinea': 'Equatorial Guinea', 'eSwatini': 'Eswatini', 'Faeroe Is.': 'Faroe Islands', 'Falkland Is.': 'Falkland Islands',
  'Fr. Polynesia': 'French Polynesia', 'Fr. S. Antarctic Lands': 'French Southern Territories', 'Heard I. and McDonald Is.': 'Heard Island and McDonald Islands',
  'Indian Ocean Ter.': 'Australian Indian Ocean Territories', 'Macedonia': 'North Macedonia', 'Marshall Is.': 'Marshall Islands', 'N. Cyprus': 'Northern Cyprus',
  'N. Mariana Is.': 'Northern Mariana Islands', 'Pitcairn Is.': 'Pitcairn Islands', 'S. Geo. and the Is.': 'South Georgia and the South Sandwich Islands',
  'S. Sudan': 'South Sudan', 'Solomon Is.': 'Solomon Islands', 'St. Kitts and Nevis': 'Saint Kitts and Nevis', 'St. Pierre and Miquelon': 'Saint Pierre and Miquelon',
  'St. Vin. and Gren.': 'Saint Vincent and the Grenadines', 'St-Barthélemy': 'Saint Barthélemy', 'St-Martin': 'Saint Martin',
  'Turks and Caicos Is.': 'Turks and Caicos Islands', 'U.S. Virgin Is.': 'U.S. Virgin Islands', 'United States of America': 'United States',
  'W. Sahara': 'Western Sahara', 'Wallis and Futuna Is.': 'Wallis and Futuna',
};
// other names people type for a country
const ALSO = {
  'United States of America': ['USA', 'US', 'America'], 'United Kingdom': ['UK', 'Britain', 'Great Britain', 'England', 'Scotland', 'Wales'],
  'Netherlands': ['Holland'], 'Czechia': ['Czech Republic'], 'Côte d\'Ivoire': ['Ivory Coast'], 'Myanmar': ['Burma'], 'eSwatini': ['Swaziland'],
  'South Korea': ['Korea'], 'Macedonia': ['Macedonia'], 'Timor-Leste': ['East Timor'], 'Cabo Verde': ['Cape Verde'], 'Vatican': ['Holy See'],
};

export const countryName = atlasName => FULL[atlasName] ?? atlasName;
const byCountry = new Map(LANGUAGES.flatMap(language => language.countries.map(country => [country, language])));
// the language to learn for a country (world-atlas name), or null where nobody lives (Antarctica)
export const languageOf = atlasName => byCountry.get(atlasName) ?? null;
export const getLanguage = name => LANGUAGES.find(language => language.name === name) ?? null;

const fold = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Typed text to choices: languages first, then countries. A choice is {kind: 'language', language} or
// {kind: 'country', country (world-atlas name), language}. Words that start a name rank above words inside one.
export function search(query, countries = [...byCountry.keys()], limit = 12) {
  const q = fold(query);
  const score = names => {
    let best = 0;
    for (const name of names) {
      const n = fold(name);
      if (!q) best = Math.max(best, 1);
      else if (n === q) best = Math.max(best, 4);
      else if (n.startsWith(q)) best = Math.max(best, 3);
      else if (n.split(' ').some(word => word.startsWith(q))) best = Math.max(best, 2);
    }
    return best;
  };
  const languages = LANGUAGES.map(language => ({kind: 'language', language, score: score([language.name, language.own])}));
  const places = countries.filter(languageOf).map(country => ({kind: 'country', country, language: languageOf(country), score: score([country, countryName(country), ...(ALSO[country] ?? [])])}));
  const label = choice => choice.kind === 'language' ? choice.language.name : countryName(choice.country);
  const rank = list => list.filter(choice => choice.score).sort((a, b) => b.score - a.score || label(a).localeCompare(label(b)));
  return q ? [...rank(languages), ...rank(places)].slice(0, limit) : rank(languages);
}
