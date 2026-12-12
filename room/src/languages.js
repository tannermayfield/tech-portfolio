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
  ['Hawaiian', 'ʻŌlelo Hawaiʻi', ['Hawaii']],
  // spoken widely, though not the first language anywhere on the map: offered by the countries that speak them (EXTRA)
  ['Hawaiian Pidgin', 'Pidgin', []], ['Romansh', 'Rumantsch', []], ['Luxembourgish', 'Lëtzebuergesch', []], ['Telugu', 'తెలుగు', []],
  ['Marathi', 'मराठी', []], ['Tamil', 'தமிழ்', []], ['Gujarati', 'ગુજરાતી', []], ['Kannada', 'ಕನ್ನಡ', []], ['Malayalam', 'മലയാളം', []],
  ['Punjabi', 'ਪੰਜਾਬੀ', []], ['Basque', 'Euskara', []], ['Galician', 'Galego', []], ['Shanghainese', '上海话', []], ['Taiwanese Hokkien', '台語', []],
  ['Xhosa', 'isiXhosa', []], ['Afrikaans', 'Afrikaans', []], ['Hausa', 'Hausa', []], ['Yoruba', 'Yorùbá', []], ['Igbo', 'Igbo', []],
  ['Nigerian Pidgin', 'Naijá', []], ['Cebuano', 'Cebuano', []], ['Irish', 'Gaeilge', []], ['Welsh', 'Cymraeg', []], ['Scottish Gaelic', 'Gàidhlig', []],
  ['Belarusian', 'Беларуская', []], ['Pashto', 'پښتو', []], ['Guarani', "Avañe'ẽ", []], ['Quechua', 'Runasimi', []], ['Aymara', 'Aymar aru', []],
  ['Māori', 'Te reo Māori', []], ['Tamazight', 'ⵜⴰⵎⴰⵣⵉⵖⵜ', []], ['Wolof', 'Wolof', []], ['Oromo', 'Afaan Oromoo', []], ['Fijian', 'Na Vosa Vakaviti', []],
  ['Fiji Hindi', 'Fiji Baat', []], ['Greenlandic', 'Kalaallisut', []], ['Nahuatl', 'Nāhuatl', []], ['Sotho', 'Sesotho', []],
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

// How each country's people are called, for the kind of a language spoken there ("Chilean Spanish")
const DEMONYM = {
  'United States of America': 'American', 'Canada': 'Canadian', 'Australia': 'Australian', 'New Zealand': 'New Zealand', 'Ireland': 'Irish', 'Jamaica': 'Jamaican',
  'Bahamas': 'Bahamian', 'Barbados': 'Barbadian', 'Trinidad and Tobago': 'Trinidadian', 'Belize': 'Belizean', 'Guyana': 'Guyanese', 'Liberia': 'Liberian',
  'Sierra Leone': 'Sierra Leonean', 'Ghana': 'Ghanaian', 'Nigeria': 'Nigerian', 'Gambia': 'Gambian', 'Uganda': 'Ugandan', 'Zambia': 'Zambian', 'Zimbabwe': 'Zimbabwean',
  'Botswana': 'Botswanan', 'Namibia': 'Namibian', 'Malawi': 'Malawian', 'S. Sudan': 'South Sudanese', 'Singapore': 'Singaporean', 'Fiji': 'Fijian',
  'Papua New Guinea': 'Papua New Guinean', 'Mexico': 'Mexican', 'Guatemala': 'Guatemalan', 'Honduras': 'Honduran', 'El Salvador': 'Salvadoran',
  'Nicaragua': 'Nicaraguan', 'Costa Rica': 'Costa Rican', 'Panama': 'Panamanian', 'Cuba': 'Cuban', 'Dominican Rep.': 'Dominican', 'Puerto Rico': 'Puerto Rican',
  'Colombia': 'Colombian', 'Venezuela': 'Venezuelan', 'Ecuador': 'Ecuadorian', 'Peru': 'Peruvian', 'Bolivia': 'Bolivian', 'Chile': 'Chilean', 'Argentina': 'Argentine',
  'Uruguay': 'Uruguayan', 'Paraguay': 'Paraguayan', 'Eq. Guinea': 'Equatoguinean', 'Belgium': 'Belgian', 'Luxembourg': 'Luxembourgish', 'Monaco': 'Monégasque',
  "Côte d'Ivoire": 'Ivorian', 'Senegal': 'Senegalese', 'Mali': 'Malian', 'Burkina Faso': 'Burkinabé', 'Niger': 'Nigerien', 'Guinea': 'Guinean', 'Benin': 'Beninese',
  'Togo': 'Togolese', 'Gabon': 'Gabonese', 'Congo': 'Congolese', 'Dem. Rep. Congo': 'Congolese', 'Central African Rep.': 'Central African', 'Cameroon': 'Cameroonian',
  'Chad': 'Chadian', 'Djibouti': 'Djiboutian', 'Comoros': 'Comorian', 'Mauritius': 'Mauritian', 'New Caledonia': 'New Caledonian', 'Fr. Polynesia': 'Tahitian',
  'Brazil': 'Brazilian', 'Angola': 'Angolan', 'Mozambique': 'Mozambican', 'Guinea-Bissau': 'Bissau-Guinean', 'Cabo Verde': 'Cape Verdean',
  'São Tomé and Principe': 'São Toméan', 'Timor-Leste': 'Timorese', 'Austria': 'Austrian', 'Switzerland': 'Swiss', 'Liechtenstein': 'Liechtenstein',
  'Suriname': 'Surinamese', 'Aruba': 'Aruban', 'Curaçao': 'Curaçaoan', 'Belarus': 'Belarusian', 'Moldova': 'Moldovan', 'Montenegro': 'Montenegrin',
  'Cyprus': 'Cypriot', 'N. Cyprus': 'Cypriot', 'Kosovo': 'Kosovar', 'Greenland': 'Greenlandic', 'Faeroe Is.': 'Faroese', 'Malaysia': 'Malaysian', 'Brunei': 'Bruneian',
  'Kenya': 'Kenyan', 'Tanzania': 'Tanzanian', 'Somaliland': 'Somaliland', 'Taiwan': 'Taiwanese', 'Hong Kong': 'Hong Kong', 'Macao': 'Macanese',
  'South Korea': 'South Korean', 'North Korea': 'North Korean', 'Åland': 'Åland',
};
// names a kind of a language goes by that are not "<people> <language>"
const NAMED = {
  'English|United Kingdom': 'British English', 'Spanish|Spain': 'Castilian Spanish', 'Portuguese|Portugal': 'European Portuguese', 'French|France': 'Metropolitan French',
  'German|Germany': 'Standard German', 'Italian|Italy': 'Standard Italian', 'Dutch|Netherlands': 'Netherlands Dutch', 'Dutch|Sint Maarten': 'Caribbean Dutch',
  'Mandarin Chinese|China': 'Mainland Mandarin', 'Russian|Russia': 'Russian', 'Serbian|Serbia': 'Serbian', 'Greek|Greece': 'Greek', 'Turkish|Turkey': 'Turkish',
  'Swedish|Sweden': 'Swedish', 'Danish|Denmark': 'Danish', 'Romanian|Romania': 'Romanian', 'Albanian|Albania': 'Albanian', 'Somali|Somalia': 'Somali',
  'Persian|Iran': 'Persian (Farsi)', 'Persian|Afghanistan': 'Dari', 'Italian|San Marino': 'Sammarinese Italian', 'Italian|Vatican': 'Vatican Italian',
  ...Object.fromEntries([
    ['Gulf Arabic', ['Saudi Arabia', 'United Arab Emirates', 'Kuwait', 'Qatar', 'Bahrain', 'Oman']], ['Egyptian Arabic', ['Egypt']], ['Iraqi Arabic', ['Iraq']],
    ['Levantine Arabic', ['Syria', 'Jordan', 'Lebanon', 'Palestine']], ['Yemeni Arabic', ['Yemen']], ['Libyan Arabic', ['Libya']], ['Tunisian Arabic', ['Tunisia']],
    ['Algerian Arabic', ['Algeria']], ['Moroccan Arabic (Darija)', ['Morocco']], ['Hassaniya Arabic', ['W. Sahara', 'Mauritania']], ['Sudanese Arabic', ['Sudan']],
  ].flatMap(([name, places]) => places.map(place => [`Arabic|${place}`, name]))),
};
// the other languages a country speaks, each as [language, the name of its kind there]
const EXTRA = {
  'Hawaii': [['Hawaiian Pidgin', 'Hawaiian Pidgin'], ['English', 'American English']],
  'United States of America': [['Spanish', 'U.S. Spanish']],
  'Canada': [['French', 'Canadian French (Québécois)']],
  'United Kingdom': [['Welsh', 'Welsh'], ['Scottish Gaelic', 'Scottish Gaelic']],
  'Ireland': [['Irish', 'Irish']],
  'Switzerland': [['French', 'Swiss French'], ['Italian', 'Swiss Italian'], ['Romansh', 'Romansh']],
  'Belgium': [['Dutch', 'Flemish'], ['German', 'Belgian German']],
  'Luxembourg': [['Luxembourgish', 'Luxembourgish'], ['German', 'Luxembourg German']],
  'Spain': [['Catalan', 'Catalan'], ['Basque', 'Basque'], ['Galician', 'Galician']],
  'Finland': [['Swedish', 'Finland Swedish']],
  'Greenland': [['Greenlandic', 'Greenlandic']],
  'Belarus': [['Belarusian', 'Belarusian']],
  'Israel': [['Arabic', 'Levantine Arabic']],
  'Morocco': [['Tamazight', 'Tamazight'], ['French', 'Moroccan French']],
  'Algeria': [['Tamazight', 'Tamazight'], ['French', 'Algerian French']],
  'Tunisia': [['French', 'Tunisian French']], 'Lebanon': [['French', 'Lebanese French']],
  'India': [['English', 'Indian English'], ['Bengali', 'Bengali'], ['Telugu', 'Telugu'], ['Marathi', 'Marathi'], ['Tamil', 'Tamil'], ['Urdu', 'Urdu'],
    ['Gujarati', 'Gujarati'], ['Kannada', 'Kannada'], ['Malayalam', 'Malayalam'], ['Punjabi', 'Punjabi']],
  'Pakistan': [['Punjabi', 'Punjabi (Shahmukhi)'], ['English', 'Pakistani English'], ['Pashto', 'Pashto']],
  'Afghanistan': [['Pashto', 'Pashto']],
  'Sri Lanka': [['Tamil', 'Sri Lankan Tamil']],
  'Singapore': [['Mandarin Chinese', 'Singaporean Mandarin'], ['Malay', 'Singaporean Malay'], ['Tamil', 'Singaporean Tamil']],
  'Malaysia': [['Mandarin Chinese', 'Malaysian Mandarin'], ['Tamil', 'Malaysian Tamil'], ['English', 'Malaysian English']],
  'China': [['Cantonese', 'Cantonese'], ['Shanghainese', 'Shanghainese']],
  'Taiwan': [['Taiwanese Hokkien', 'Taiwanese Hokkien']],
  'Hong Kong': [['English', 'Hong Kong English']], 'Macao': [['Portuguese', 'Macanese Portuguese']],
  'Philippines': [['Cebuano', 'Cebuano'], ['English', 'Philippine English']],
  'South Africa': [['Xhosa', 'Xhosa'], ['Afrikaans', 'Afrikaans'], ['English', 'South African English'], ['Sotho', 'Sotho']],
  'Namibia': [['Afrikaans', 'Namibian Afrikaans']], 'Lesotho': [['Sotho', 'Sotho']],
  'Nigeria': [['Hausa', 'Hausa'], ['Yoruba', 'Yoruba'], ['Igbo', 'Igbo'], ['Nigerian Pidgin', 'Nigerian Pidgin']],
  'Niger': [['Hausa', 'Hausa']], 'Senegal': [['Wolof', 'Wolof']],
  'Kenya': [['English', 'Kenyan English']], 'Tanzania': [['English', 'Tanzanian English']],
  'Ethiopia': [['Oromo', 'Oromo'], ['Tigrinya', 'Ethiopian Tigrinya']],
  'Rwanda': [['English', 'Rwandan English'], ['French', 'Rwandan French']], 'Burundi': [['French', 'Burundian French']],
  'Madagascar': [['French', 'Malagasy French']], 'Haiti': [['French', 'Haitian French']],
  'Cameroon': [['English', 'Cameroonian English']], 'Malta': [['English', 'Maltese English']],
  'Paraguay': [['Guarani', 'Guarani']], 'Peru': [['Quechua', 'Quechua']], 'Bolivia': [['Quechua', 'Quechua'], ['Aymara', 'Aymara']],
  'Mexico': [['Nahuatl', 'Nahuatl']], 'Puerto Rico': [['English', 'Puerto Rican English']],
  'New Zealand': [['Māori', 'Māori']], 'Fiji': [['Fijian', 'Fijian'], ['Fiji Hindi', 'Fiji Hindi']],
  'Samoa': [['English', 'Samoan English']], 'Tonga': [['English', 'Tongan English']],
  'Cyprus': [['Turkish', 'Cypriot Turkish']], 'Kazakhstan': [['Russian', 'Kazakhstani Russian']], 'Kyrgyzstan': [['Russian', 'Kyrgyzstani Russian']],
};

export const countryName = atlasName => FULL[atlasName] ?? atlasName;
const byCountry = new Map(LANGUAGES.flatMap(language => language.countries.map(country => [country, language])));
// the language to learn for a country (world-atlas name), or null where nobody lives (Antarctica)
export const languageOf = atlasName => byCountry.get(atlasName) ?? null;
export const getLanguage = name => LANGUAGES.find(language => language.name === name) ?? null;

// A kind of a language, as spoken in one country: {language, country (world-atlas name), name}. Where a language is
// the main one of several countries, each has its own kind ("Chilean Spanish", "British English"); where it is the main
// language of only one, it is just the language ("Japanese").
function kindName(language, country) {
  const named = NAMED[`${language.name}|${country}`];
  if (named) return named;
  if (language.countries.length < 2) return language.name;
  return DEMONYM[country] ? `${DEMONYM[country]} ${language.name}` : `${language.name} (${countryName(country)})`;
}
// what a country offers to learn, its main language first
export function kindsIn(atlasName) {
  const main = languageOf(atlasName);
  if (!main) return [];
  return [{language: main, country: atlasName, name: kindName(main, atlasName)},
    ...(EXTRA[atlasName] ?? []).map(([name, kind]) => ({language: getLanguage(name), country: atlasName, name: kind}))];
}
// the kinds of a language around the world, the first where it is the main language; one entry per name ("Gulf Arabic"
// is six countries, the first of them stands for it) and none that only says "(country)" when there are named ones
export function kindsOf(language) {
  const all = [...language.countries.map(country => ({language, country, name: kindName(language, country)})),
    ...Object.entries(EXTRA).flatMap(([country, extras]) => extras.filter(([name]) => name === language.name).map(([, kind]) => ({language, country, name: kind})))];
  const seen = new Set(), unique = all.filter(kind => !seen.has(kind.name) && seen.add(kind.name));
  const named = unique.filter(kind => !kind.name.endsWith(`(${countryName(kind.country)})`));
  return named.length ? named : unique;
}
const KINDS = LANGUAGES.flatMap(kindsOf).filter(kind => kind.name !== kind.language.name);

const fold = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Typed text to choices: languages first, then the kinds of them ("Chilean Spanish"), then countries. A choice is
// {kind: 'language', language}, {kind: 'variant', variant: {language, country, name}} or {kind: 'country', country
// (world-atlas name), language}. Words that start a name rank above words inside one.
// The whole list, for the open dropdown before anything is typed: every language, or every country with a language.
export function browse(kind, countries = [...byCountry.keys()]) {
  if (kind === 'country') return countries.filter(languageOf).map(country => ({kind: 'country', country, language: languageOf(country)}))
    .sort((a, b) => countryName(a.country).localeCompare(countryName(b.country)));
  return [...LANGUAGES].sort((a, b) => a.name.localeCompare(b.name)).map(language => ({kind: 'language', language}));
}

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
  const variants = KINDS.map(variant => ({kind: 'variant', variant, score: score([variant.name])}));
  const places = countries.filter(languageOf).map(country => ({kind: 'country', country, language: languageOf(country), score: score([country, countryName(country), ...(ALSO[country] ?? [])])}));
  const label = choice => choice.kind === 'language' ? choice.language.name : choice.kind === 'variant' ? choice.variant.name : countryName(choice.country);
  const rank = list => list.filter(choice => choice.score).sort((a, b) => b.score - a.score || label(a).localeCompare(label(b)));
  if (!q) return rank(languages);
  // a language's own kinds only when they were asked for by a word of their own ("chilean", not "spanish")
  const asked = rank(variants).filter(choice => choice.score > 2 || !fold(choice.variant.language.name).split(' ').some(word => word.startsWith(q)));
  const all = [...rank(languages), ...asked, ...rank(places)];
  return [...all.filter(choice => choice.score === 4), ...all.filter(choice => choice.score < 4)].slice(0, limit);   // a name typed in full first
}
