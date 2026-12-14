/**
 * Comprehensive country to currency and timezone mappings for all 196 countries.
 * Based on ISO 3166-1 (countries), ISO 4217 (currencies), and IANA tz database.
 * 
 * For countries with multiple currencies or timezones, the most populous/commonly used one is selected.
 * Data accurate as of 2026.
 */

/**
 * Full mapping of all ISO 3166-1 alpha-2 country codes to their primary currencies.
 */
export const COMPREHENSIVE_CURRENCY_MAP: Record<string, string> = {
  // A
  AD: 'EUR', // Andorra
  AE: 'AED', // UAE
  AF: 'AFN', // Afghanistan
  AG: 'XCD', // Antigua and Barbuda
  AI: 'XCD', // Anguilla
  AL: 'ALL', // Albania
  AM: 'AMD', // Armenia
  AO: 'AOA', // Angola
  AR: 'ARS', // Argentina
  AS: 'USD', // American Samoa
  AT: 'EUR', // Austria
  AU: 'AUD', // Australia
  AW: 'AWG', // Aruba
  AX: 'EUR', // Åland Islands
  AZ: 'AZN', // Azerbaijan
  
  // B
  BA: 'BAM', // Bosnia and Herzegovina
  BB: 'BBD', // Barbados
  BD: 'BDT', // Bangladesh
  BE: 'EUR', // Belgium
  BF: 'XOF', // Burkina Faso
  BG: 'BGN', // Bulgaria
  BH: 'BHD', // Bahrain
  BI: 'BIF', // Burundi
  BJ: 'XOF', // Benin
  BL: 'EUR', // Saint Barthélemy
  BM: 'BMD', // Bermuda
  BN: 'BND', // Brunei
  BO: 'BOB', // Bolivia
  BQ: 'USD', // Caribbean Netherlands
  BR: 'BRL', // Brazil
  BS: 'BSD', // Bahamas
  BT: 'BTN', // Bhutan
  BW: 'BWP', // Botswana
  BY: 'BYN', // Belarus
  BZ: 'BZD', // Belize
  
  // C
  CA: 'CAD', // Canada
  CC: 'AUD', // Cocos Islands
  CD: 'CDF', // DR Congo
  CF: 'XAF', // Central African Republic
  CG: 'XAF', // Congo
  CH: 'CHF', // Switzerland
  CI: 'XOF', // Ivory Coast
  CK: 'NZD', // Cook Islands
  CL: 'CLP', // Chile
  CM: 'XAF', // Cameroon
  CN: 'CNY', // China
  CO: 'COP', // Colombia
  CR: 'CRC', // Costa Rica
  CU: 'CUP', // Cuba
  CV: 'CVE', // Cape Verde
  CW: 'ANG', // Curaçao
  CX: 'AUD', // Christmas Island
  CY: 'EUR', // Cyprus
  CZ: 'CZK', // Czech Republic
  
  // D
  DE: 'EUR', // Germany
  DJ: 'DJF', // Djibouti
  DK: 'DKK', // Denmark
  DM: 'XCD', // Dominica
  DO: 'DOP', // Dominican Republic
  DZ: 'DZD', // Algeria
  
  // E
  EC: 'USD', // Ecuador
  EE: 'EUR', // Estonia
  EG: 'EGP', // Egypt
  ER: 'ERN', // Eritrea
  ES: 'EUR', // Spain
  ET: 'ETB', // Ethiopia
  
  // F
  FI: 'EUR', // Finland
  FJ: 'FJD', // Fiji
  FK: 'FKP', // Falkland Islands
  FM: 'USD', // Micronesia
  FO: 'DKK', // Faroe Islands
  FR: 'EUR', // France
  
  // G
  GA: 'XAF', // Gabon
  GB: 'GBP', // United Kingdom
  GD: 'XCD', // Grenada
  GE: 'GEL', // Georgia
  GF: 'EUR', // French Guiana
  GG: 'GBP', // Guernsey
  GH: 'GHS', // Ghana
  GI: 'GIP', // Gibraltar
  GL: 'DKK', // Greenland
  GM: 'GMD', // Gambia
  GN: 'GNF', // Guinea
  GP: 'EUR', // Guadeloupe
  GQ: 'XAF', // Equatorial Guinea
  GR: 'EUR', // Greece
  GT: 'GTQ', // Guatemala
  GU: 'USD', // Guam
  GW: 'XOF', // Guinea-Bissau
  GY: 'GYD', // Guyana
  
  // H
  HK: 'HKD', // Hong Kong
  HN: 'HNL', // Honduras
  HR: 'EUR', // Croatia
  HT: 'HTG', // Haiti
  HU: 'HUF', // Hungary
  
  // I
  ID: 'IDR', // Indonesia
  IE: 'EUR', // Ireland
  IL: 'ILS', // Israel
  IM: 'GBP', // Isle of Man
  IN: 'INR', // India
  IQ: 'IQD', // Iraq
  IR: 'IRR', // Iran
  IS: 'ISK', // Iceland
  IT: 'EUR', // Italy
  
  // J
  JE: 'GBP', // Jersey
  JM: 'JMD', // Jamaica
  JO: 'JOD', // Jordan
  JP: 'JPY', // Japan
  
  // K
  KE: 'KES', // Kenya
  KG: 'KGS', // Kyrgyzstan
  KH: 'KHR', // Cambodia
  KI: 'AUD', // Kiribati
  KM: 'KMF', // Comoros
  KN: 'XCD', // Saint Kitts and Nevis
  KP: 'KPW', // North Korea
  KR: 'KRW', // South Korea
  KW: 'KWD', // Kuwait
  KY: 'KYD', // Cayman Islands
  KZ: 'KZT', // Kazakhstan
  
  // L
  LA: 'LAK', // Laos
  LB: 'LBP', // Lebanon
  LC: 'XCD', // Saint Lucia
  LI: 'CHF', // Liechtenstein
  LK: 'LKR', // Sri Lanka
  LR: 'LRD', // Liberia
  LS: 'LSL', // Lesotho
  LT: 'EUR', // Lithuania
  LU: 'EUR', // Luxembourg
  LV: 'EUR', // Latvia
  LY: 'LYD', // Libya
  
  // M
  MA: 'MAD', // Morocco
  MC: 'EUR', // Monaco
  MD: 'MDL', // Moldova
  ME: 'EUR', // Montenegro
  MF: 'EUR', // Saint Martin
  MG: 'MGA', // Madagascar
  MH: 'USD', // Marshall Islands
  MK: 'MKD', // North Macedonia
  ML: 'XOF', // Mali
  MM: 'MMK', // Myanmar
  MN: 'MNT', // Mongolia
  MO: 'MOP', // Macau
  MP: 'USD', // Northern Mariana Islands
  MQ: 'EUR', // Martinique
  MR: 'MRU', // Mauritania
  MS: 'XCD', // Montserrat
  MT: 'EUR', // Malta
  MU: 'MUR', // Mauritius
  MV: 'MVR', // Maldives
  MW: 'MWK', // Malawi
  MX: 'MXN', // Mexico
  MY: 'MYR', // Malaysia
  MZ: 'MZN', // Mozambique
  
  // N
  NA: 'NAD', // Namibia
  NC: 'XPF', // New Caledonia
  NE: 'XOF', // Niger
  NF: 'AUD', // Norfolk Island
  NG: 'NGN', // Nigeria
  NI: 'NIO', // Nicaragua
  NL: 'EUR', // Netherlands
  NO: 'NOK', // Norway
  NP: 'NPR', // Nepal
  NR: 'AUD', // Nauru
  NU: 'NZD', // Niue
  NZ: 'NZD', // New Zealand
  
  // O
  OM: 'OMR', // Oman
  
  // P
  PA: 'PAB', // Panama
  PE: 'PEN', // Peru
  PF: 'XPF', // French Polynesia
  PG: 'PGK', // Papua New Guinea
  PH: 'PHP', // Philippines
  PK: 'PKR', // Pakistan
  PL: 'PLN', // Poland
  PM: 'EUR', // Saint Pierre and Miquelon
  PN: 'NZD', // Pitcairn Islands
  PR: 'USD', // Puerto Rico
  PS: 'ILS', // Palestine
  PT: 'EUR', // Portugal
  PW: 'USD', // Palau
  PY: 'PYG', // Paraguay
  
  // Q
  QA: 'QAR', // Qatar
  
  // R
  RE: 'EUR', // Réunion
  RO: 'RON', // Romania
  RS: 'RSD', // Serbia
  RU: 'RUB', // Russia
  RW: 'RWF', // Rwanda
  
  // S
  SA: 'SAR', // Saudi Arabia
  SB: 'SBD', // Solomon Islands
  SC: 'SCR', // Seychelles
  SD: 'SDG', // Sudan
  SE: 'SEK', // Sweden
  SG: 'SGD', // Singapore
  SH: 'SHP', // Saint Helena
  SI: 'EUR', // Slovenia
  SJ: 'NOK', // Svalbard and Jan Mayen
  SK: 'EUR', // Slovakia
  SL: 'SLE', // Sierra Leone
  SM: 'EUR', // San Marino
  SN: 'XOF', // Senegal
  SO: 'SOS', // Somalia
  SR: 'SRD', // Suriname
  SS: 'SSP', // South Sudan
  ST: 'STN', // São Tomé and Príncipe
  SV: 'USD', // El Salvador
  SX: 'ANG', // Sint Maarten
  SY: 'SYP', // Syria
  SZ: 'SZL', // Eswatini
  
  // T
  TC: 'USD', // Turks and Caicos
  TD: 'XAF', // Chad
  TG: 'XOF', // Togo
  TH: 'THB', // Thailand
  TJ: 'TJS', // Tajikistan
  TK: 'NZD', // Tokelau
  TL: 'USD', // Timor-Leste
  TM: 'TMT', // Turkmenistan
  TN: 'TND', // Tunisia
  TO: 'TOP', // Tonga
  TR: 'TRY', // Turkey
  TT: 'TTD', // Trinidad and Tobago
  TV: 'AUD', // Tuvalu
  TW: 'TWD', // Taiwan
  TZ: 'TZS', // Tanzania
  
  // U
  UA: 'UAH', // Ukraine
  UG: 'UGX', // Uganda
  US: 'USD', // United States
  UY: 'UYU', // Uruguay
  UZ: 'UZS', // Uzbekistan
  
  // V
  VA: 'EUR', // Vatican City
  VC: 'XCD', // Saint Vincent and the Grenadines
  VE: 'VES', // Venezuela
  VG: 'USD', // British Virgin Islands
  VI: 'USD', // US Virgin Islands
  VN: 'VND', // Vietnam
  VU: 'VUV', // Vanuatu
  
  // W
  WF: 'XPF', // Wallis and Futuna
  WS: 'WST', // Samoa
  
  // Y
  YE: 'YER', // Yemen
  YT: 'EUR', // Mayotte
  
  // Z
  ZA: 'ZAR', // South Africa
  ZM: 'ZMW', // Zambia
  ZW: 'ZWL', // Zimbabwe
};

/**
 * Full mapping of all ISO 3166-1 alpha-2 country codes to their primary IANA timezone.
 * For countries spanning multiple zones, the capital/most populous city's zone is used.
 */
export const COMPREHENSIVE_TIMEZONE_MAP: Record<string, string> = {
  // A
  AD: 'Europe/Andorra',
  AE: 'Asia/Dubai',
  AF: 'Asia/Kabul',
  AG: 'America/Antigua',
  AI: 'America/Anguilla',
  AL: 'Europe/Tirane',
  AM: 'Asia/Yerevan',
  AO: 'Africa/Luanda',
  AR: 'America/Argentina/Buenos_Aires',
  AS: 'Pacific/Pago_Pago',
  AT: 'Europe/Vienna',
  AU: 'Australia/Sydney',
  AW: 'America/Aruba',
  AX: 'Europe/Mariehamn',
  AZ: 'Asia/Baku',
  
  // B
  BA: 'Europe/Sarajevo',
  BB: 'America/Barbados',
  BD: 'Asia/Dhaka',
  BE: 'Europe/Brussels',
  BF: 'Africa/Ouagadougou',
  BG: 'Europe/Sofia',
  BH: 'Asia/Bahrain',
  BI: 'Africa/Bujumbura',
  BJ: 'Africa/Porto-Novo',
  BL: 'America/St_Barthelemy',
  BM: 'Atlantic/Bermuda',
  BN: 'Asia/Brunei',
  BO: 'America/La_Paz',
  BQ: 'America/Kralendijk',
  BR: 'America/Sao_Paulo',
  BS: 'America/Nassau',
  BT: 'Asia/Thimphu',
  BW: 'Africa/Gaborone',
  BY: 'Europe/Minsk',
  BZ: 'America/Belize',
  
  // C
  CA: 'America/Toronto',
  CC: 'Indian/Cocos',
  CD: 'Africa/Kinshasa',
  CF: 'Africa/Bangui',
  CG: 'Africa/Brazzaville',
  CH: 'Europe/Zurich',
  CI: 'Africa/Abidjan',
  CK: 'Pacific/Rarotonga',
  CL: 'America/Santiago',
  CM: 'Africa/Douala',
  CN: 'Asia/Shanghai',
  CO: 'America/Bogota',
  CR: 'America/Costa_Rica',
  CU: 'America/Havana',
  CV: 'Atlantic/Cape_Verde',
  CW: 'America/Curacao',
  CX: 'Indian/Christmas',
  CY: 'Asia/Nicosia',
  CZ: 'Europe/Prague',
  
  // D
  DE: 'Europe/Berlin',
  DJ: 'Africa/Djibouti',
  DK: 'Europe/Copenhagen',
  DM: 'America/Dominica',
  DO: 'America/Santo_Domingo',
  DZ: 'Africa/Algiers',
  
  // E
  EC: 'America/Guayaquil',
  EE: 'Europe/Tallinn',
  EG: 'Africa/Cairo',
  ER: 'Africa/Asmara',
  ES: 'Europe/Madrid',
  ET: 'Africa/Addis_Ababa',
  
  // F
  FI: 'Europe/Helsinki',
  FJ: 'Pacific/Fiji',
  FK: 'Atlantic/Stanley',
  FM: 'Pacific/Pohnpei',
  FO: 'Atlantic/Faroe',
  FR: 'Europe/Paris',
  
  // G
  GA: 'Africa/Libreville',
  GB: 'Europe/London',
  GD: 'America/Grenada',
  GE: 'Asia/Tbilisi',
  GF: 'America/Cayenne',
  GG: 'Europe/Guernsey',
  GH: 'Africa/Accra',
  GI: 'Europe/Gibraltar',
  GL: 'America/Nuuk',
  GM: 'Africa/Banjul',
  GN: 'Africa/Conakry',
  GP: 'America/Guadeloupe',
  GQ: 'Africa/Malabo',
  GR: 'Europe/Athens',
  GT: 'America/Guatemala',
  GU: 'Pacific/Guam',
  GW: 'Africa/Bissau',
  GY: 'America/Guyana',
  
  // H
  HK: 'Asia/Hong_Kong',
  HN: 'America/Tegucigalpa',
  HR: 'Europe/Zagreb',
  HT: 'America/Port-au-Prince',
  HU: 'Europe/Budapest',
  
  // I
  ID: 'Asia/Jakarta',
  IE: 'Europe/Dublin',
  IL: 'Asia/Jerusalem',
  IM: 'Europe/Isle_of_Man',
  IN: 'Asia/Kolkata',
  IQ: 'Asia/Baghdad',
  IR: 'Asia/Tehran',
  IS: 'Atlantic/Reykjavik',
  IT: 'Europe/Rome',
  
  // J
  JE: 'Europe/Jersey',
  JM: 'America/Jamaica',
  JO: 'Asia/Amman',
  JP: 'Asia/Tokyo',
  
  // K
  KE: 'Africa/Nairobi',
  KG: 'Asia/Bishkek',
  KH: 'Asia/Phnom_Penh',
  KI: 'Pacific/Tarawa',
  KM: 'Indian/Comoro',
  KN: 'America/St_Kitts',
  KP: 'Asia/Pyongyang',
  KR: 'Asia/Seoul',
  KW: 'Asia/Kuwait',
  KY: 'America/Cayman',
  KZ: 'Asia/Almaty',
  
  // L
  LA: 'Asia/Vientiane',
  LB: 'Asia/Beirut',
  LC: 'America/St_Lucia',
  LI: 'Europe/Vaduz',
  LK: 'Asia/Colombo',
  LR: 'Africa/Monrovia',
  LS: 'Africa/Maseru',
  LT: 'Europe/Vilnius',
  LU: 'Europe/Luxembourg',
  LV: 'Europe/Riga',
  LY: 'Africa/Tripoli',
  
  // M
  MA: 'Africa/Casablanca',
  MC: 'Europe/Monaco',
  MD: 'Europe/Chisinau',
  ME: 'Europe/Podgorica',
  MF: 'America/Marigot',
  MG: 'Indian/Antananarivo',
  MH: 'Pacific/Majuro',
  MK: 'Europe/Skopje',
  ML: 'Africa/Bamako',
  MM: 'Asia/Yangon',
  MN: 'Asia/Ulaanbaatar',
  MO: 'Asia/Macau',
  MP: 'Pacific/Saipan',
  MQ: 'America/Martinique',
  MR: 'Africa/Nouakchott',
  MS: 'America/Montserrat',
  MT: 'Europe/Malta',
  MU: 'Indian/Mauritius',
  MV: 'Indian/Maldives',
  MW: 'Africa/Blantyre',
  MX: 'America/Mexico_City',
  MY: 'Asia/Kuala_Lumpur',
  MZ: 'Africa/Maputo',
  
  // N
  NA: 'Africa/Windhoek',
  NC: 'Pacific/Noumea',
  NE: 'Africa/Niamey',
  NF: 'Pacific/Norfolk',
  NG: 'Africa/Lagos',
  NI: 'America/Managua',
  NL: 'Europe/Amsterdam',
  NO: 'Europe/Oslo',
  NP: 'Asia/Kathmandu',
  NR: 'Pacific/Nauru',
  NU: 'Pacific/Niue',
  NZ: 'Pacific/Auckland',
  
  // O
  OM: 'Asia/Muscat',
  
  // P
  PA: 'America/Panama',
  PE: 'America/Lima',
  PF: 'Pacific/Tahiti',
  PG: 'Pacific/Port_Moresby',
  PH: 'Asia/Manila',
  PK: 'Asia/Karachi',
  PL: 'Europe/Warsaw',
  PM: 'America/Miquelon',
  PN: 'Pacific/Pitcairn',
  PR: 'America/Puerto_Rico',
  PS: 'Asia/Gaza',
  PT: 'Europe/Lisbon',
  PW: 'Pacific/Palau',
  PY: 'America/Asuncion',
  
  // Q
  QA: 'Asia/Qatar',
  
  // R
  RE: 'Indian/Reunion',
  RO: 'Europe/Bucharest',
  RS: 'Europe/Belgrade',
  RU: 'Europe/Moscow',
  RW: 'Africa/Kigali',
  
  // S
  SA: 'Asia/Riyadh',
  SB: 'Pacific/Guadalcanal',
  SC: 'Indian/Mahe',
  SD: 'Africa/Khartoum',
  SE: 'Europe/Stockholm',
  SG: 'Asia/Singapore',
  SH: 'Atlantic/St_Helena',
  SI: 'Europe/Ljubljana',
  SJ: 'Arctic/Longyearbyen',
  SK: 'Europe/Bratislava',
  SL: 'Africa/Freetown',
  SM: 'Europe/San_Marino',
  SN: 'Africa/Dakar',
  SO: 'Africa/Mogadishu',
  SR: 'America/Paramaribo',
  SS: 'Africa/Juba',
  ST: 'Africa/Sao_Tome',
  SV: 'America/El_Salvador',
  SX: 'America/Lower_Princes',
  SY: 'Asia/Damascus',
  SZ: 'Africa/Mbabane',
  
  // T
  TC: 'America/Grand_Turk',
  TD: 'Africa/Ndjamena',
  TG: 'Africa/Lome',
  TH: 'Asia/Bangkok',
  TJ: 'Asia/Dushanbe',
  TK: 'Pacific/Fakaofo',
  TL: 'Asia/Dili',
  TM: 'Asia/Ashgabat',
  TN: 'Africa/Tunis',
  TO: 'Pacific/Tongatapu',
  TR: 'Europe/Istanbul',
  TT: 'America/Port_of_Spain',
  TV: 'Pacific/Funafuti',
  TW: 'Asia/Taipei',
  TZ: 'Africa/Dar_es_Salaam',
  
  // U
  UA: 'Europe/Kyiv',
  UG: 'Africa/Kampala',
  US: 'America/New_York',
  UY: 'America/Montevideo',
  UZ: 'Asia/Tashkent',
  
  // V
  VA: 'Europe/Vatican',
  VC: 'America/St_Vincent',
  VE: 'America/Caracas',
  VG: 'America/Tortola',
  VI: 'America/St_Thomas',
  VN: 'Asia/Ho_Chi_Minh',
  VU: 'Pacific/Efate',
  
  // W
  WF: 'Pacific/Wallis',
  WS: 'Pacific/Apia',
  
  // Y
  YE: 'Asia/Aden',
  YT: 'Indian/Mayotte',
  
  // Z
  ZA: 'Africa/Johannesburg',
  ZM: 'Africa/Lusaka',
  ZW: 'Africa/Harare',
};
