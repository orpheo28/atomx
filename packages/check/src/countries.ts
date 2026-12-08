// Where AtomX delivers (decided 3 Dec. 2026). Three statuses, published in
// /specs/frame.json and applied the same way by the quote page and the MCP server:
//   open        EU, United Kingdom, Switzerland, Norway, United States, Canada;
//   on_request  every other country not excluded: firm once the factory confirms, no immediate guaranteed price;
//   excluded    countries and territories under EU or US sanctions that apply to boards and electronic parts.
// An excluded destination blocks the quote request with a clear message: nothing is recorded.
// The excluded list is to be validated by AtomX's lawyer. For Ukraine the region is asked: Crimea,
// Sevastopol and the four partly occupied oblasts are excluded as a whole, out of caution, until the lawyer says
// otherwise (EU sanctions target the areas not controlled by the Ukrainian government).

export type CountryStatus = 'open' | 'on_request' | 'excluded';

/** ISO 3166-1 alpha-2: the 249 assigned codes, and XK (Kosovo, user-assigned but in common use). */
export const ISO_COUNTRIES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ');

export const EU_MEMBERS: readonly string[] = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');

/** Open at launch: the EU (member states; their overseas territories with their own code are on request), the UK, Switzerland, Norway, the US and Canada. */
export const OPEN_COUNTRIES: readonly string[] = [...EU_MEMBERS, 'GB', 'CH', 'NO', 'US', 'CA'];

export interface ExcludedPlace {
  code: string;
  name_en: string;
  name_fr: string;
  reason: string;
}

/** Excluded at least (decision of 3 Dec. 2026); to be validated by the lawyer. */
export const EXCLUDED_COUNTRIES: readonly ExcludedPlace[] = [
  { code: 'RU', name_en: 'Russia', name_fr: 'Russie', reason: 'EU and US sanctions' },
  { code: 'BY', name_en: 'Belarus', name_fr: 'Biélorussie', reason: 'EU and US sanctions' },
  { code: 'IR', name_en: 'Iran', name_fr: 'Iran', reason: 'EU and US sanctions' },
  { code: 'KP', name_en: 'North Korea', name_fr: 'Corée du Nord', reason: 'EU, UN and US sanctions' },
  { code: 'CU', name_en: 'Cuba', name_fr: 'Cuba', reason: 'US embargo (parts and boards going through the United States)' },
];

/** Ukrainian regions (ISO 3166-2) excluded as a whole: Crimea, Sevastopol and the four partly occupied oblasts. */
export const EXCLUDED_REGIONS: readonly ExcludedPlace[] = [
  { code: 'UA-43', name_en: 'Crimea', name_fr: 'Crimée', reason: 'EU and US sanctions (occupied territory)' },
  { code: 'UA-40', name_en: 'Sevastopol', name_fr: 'Sébastopol', reason: 'EU and US sanctions (occupied territory)' },
  { code: 'UA-14', name_en: 'Donetsk oblast', name_fr: 'oblast de Donetsk', reason: 'EU and US sanctions on the areas not controlled by the government; whole oblast excluded out of caution' },
  { code: 'UA-09', name_en: 'Luhansk oblast', name_fr: 'oblast de Louhansk', reason: 'EU and US sanctions on the areas not controlled by the government; whole oblast excluded out of caution' },
  { code: 'UA-23', name_en: 'Zaporizhzhia oblast', name_fr: 'oblast de Zaporijjia', reason: 'EU sanctions on the areas not controlled by the government; whole oblast excluded out of caution' },
  { code: 'UA-65', name_en: 'Kherson oblast', name_fr: 'oblast de Kherson', reason: 'EU sanctions on the areas not controlled by the government; whole oblast excluded out of caution' },
];

/** The 27 regions of Ukraine (ISO 3166-2:UA), asked when the delivery country is Ukraine. */
export const UKRAINE_REGIONS: readonly { code: string; name_fr: string; name_en: string }[] = [
  ['UA-71', 'Tcherkassy', 'Cherkasy'], ['UA-74', 'Tchernivtsi', 'Chernivtsi'], ['UA-77', 'Tchernihiv', 'Chernihiv'],
  ['UA-43', 'Crimée', 'Crimea'], ['UA-12', 'Dnipropetrovsk', 'Dnipropetrovsk'], ['UA-14', 'Donetsk', 'Donetsk'],
  ['UA-26', 'Ivano-Frankivsk', 'Ivano-Frankivsk'], ['UA-63', 'Kharkiv', 'Kharkiv'], ['UA-65', 'Kherson', 'Kherson'],
  ['UA-68', 'Khmelnytskyï', 'Khmelnytskyi'], ['UA-35', 'Kirovohrad', 'Kirovohrad'], ['UA-30', 'Kyiv (ville)', 'Kyiv city'],
  ['UA-32', 'Kyiv (oblast)', 'Kyiv oblast'], ['UA-09', 'Louhansk', 'Luhansk'], ['UA-46', 'Lviv', 'Lviv'],
  ['UA-48', 'Mykolaïv', 'Mykolaiv'], ['UA-51', 'Odessa', 'Odesa'], ['UA-53', 'Poltava', 'Poltava'], ['UA-56', 'Rivne', 'Rivne'],
  ['UA-40', 'Sébastopol', 'Sevastopol'], ['UA-59', 'Soumy', 'Sumy'], ['UA-61', 'Ternopil', 'Ternopil'],
  ['UA-21', 'Transcarpatie', 'Zakarpattia'], ['UA-05', 'Vinnytsia', 'Vinnytsia'], ['UA-07', 'Volhynie', 'Volyn'],
  ['UA-23', 'Zaporijjia', 'Zaporizhzhia'], ['UA-18', 'Jytomyr', 'Zhytomyr'],
].map(([code, name_fr, name_en]) => ({ code, name_fr, name_en }));

/** Countries for which the delivery region must be given (an excluded region lies inside). */
export const REGION_REQUIRED: readonly string[] = ['UA'];

export interface DeliveryVerdict {
  country: string;
  region: string | null;
  status: CountryStatus | 'unknown' | 'region_required';
  /** One sentence for the client: message_en (page and MCP), message_fr (the original French text). */
  message_fr: string;
  message_en: string;
}

function countryLabel(code: string, lang: 'fr' | 'en'): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export const ON_REQUEST_TEXT_FR = 'Livraison sur demande : le prix devient ferme quand l’usine le confirme, sans prix garanti immédiat.';
export const ON_REQUEST_TEXT_EN = 'Delivery on request: firm once the factory confirms its price, no immediate guaranteed price.';
export const OPEN_TEXT_FR = 'Pays ouvert : transport et droits de douane estimés quand une source existe, inconnus sinon, avec la raison.';
export const OPEN_TEXT_EN = 'Open country: shipping and duties are estimates when a source exists, otherwise unknown with the reason.';

/** The status of a delivery destination. `region`: ISO 3166-2 code, required for Ukraine. */
export function deliveryStatus(country: string, region?: string | null): DeliveryVerdict {
  const c = (country ?? '').trim().toUpperCase();
  const r = region?.trim().toUpperCase() || null;
  const base = { country: c, region: r };
  if (!ISO_COUNTRIES.includes(c)) {
    return { ...base, status: 'unknown', message_fr: 'Pays de livraison inconnu : choisissez-le dans la liste.', message_en: 'Unknown delivery country: give an ISO 3166-1 alpha-2 code.' };
  }
  const ex = EXCLUDED_COUNTRIES.find((x) => x.code === c);
  if (ex) {
    return {
      ...base, status: 'excluded',
      message_fr: `AtomX ne livre pas en ${ex.name_fr} : pays sous sanctions de l’Union européenne ou des États-Unis. La demande n’est pas enregistrée et vos fichiers ne sont envoyés à aucune usine.`,
      message_en: `AtomX does not deliver to ${ex.name_en}: ${ex.reason}. No request is recorded and your files go to no factory.`,
    };
  }
  if (REGION_REQUIRED.includes(c)) {
    if (!r) {
      return { ...base, status: 'region_required', message_fr: `Pour une livraison en ${countryLabel(c, 'fr')}, indiquez la région.`, message_en: `For delivery to ${countryLabel(c, 'en')}, give the region (delivery_region, ISO 3166-2 code such as UA-30).` };
    }
    const exr = EXCLUDED_REGIONS.find((x) => x.code === r);
    if (exr) {
      return {
        ...base, status: 'excluded',
        message_fr: `AtomX ne livre pas en ${exr.name_fr} : territoire sous sanctions de l’Union européenne ou des États-Unis. La demande n’est pas enregistrée et vos fichiers ne sont envoyés à aucune usine.`,
        message_en: `AtomX does not deliver to ${exr.name_en}: ${exr.reason}. No request is recorded and your files go to no factory.`,
      };
    }
    if (!UKRAINE_REGIONS.some((x) => x.code === r)) {
      return { ...base, status: 'region_required', message_fr: 'Région de livraison inconnue : choisissez-la dans la liste.', message_en: `Unknown region ${r}: give an ISO 3166-2 code of ${c}, such as UA-30.` };
    }
  }
  if (OPEN_COUNTRIES.includes(c)) return { ...base, region: r, status: 'open', message_fr: OPEN_TEXT_FR, message_en: OPEN_TEXT_EN };
  return { ...base, status: 'on_request', message_fr: ON_REQUEST_TEXT_FR, message_en: ON_REQUEST_TEXT_EN };
}
