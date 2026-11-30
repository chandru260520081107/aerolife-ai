import type { KnowledgeArticle } from '@aerolife/shared';
import type { GeminiService } from '../ai/gemini.js';
import { KNOWLEDGE_SYSTEM } from '../ai/prompts.js';
import { logger } from '../lib/logger.js';

const ARTICLES: KnowledgeArticle[] = [
  {
    slug: 'pm2-5-and-pm10',
    title: 'PM2.5 and PM10: what the numbers mean',
    summary:
      'Particulate matter is a mixture of solid particles and liquid droplets. PM2.5 is small enough to reach deep into the lungs; PM10 includes larger dust and smoke particles.',
    readingMinutes: 5,
    tags: ['pm2.5', 'pm10', 'particles', 'health', 'standards'],
    sections: [
      {
        heading: 'Size is the key difference',
        body: 'PM10 describes particles with a diameter of 10 micrometres or less; PM2.5 is 2.5 micrometres or less — roughly 1/30th the width of a human hair. PM2.5 can travel deep into the respiratory tract, while larger particles are more likely to be filtered by the nose and upper airways. PM2.5 is therefore the more closely monitored indicator for combustion-related pollution.',
      },
      {
        heading: 'Where particles come from',
        body: 'Sources include vehicle exhaust and brake wear, construction dust, road dust, industrial combustion, brick kilns, waste burning, residential cooking and heating, and secondary particles formed in the atmosphere from gases such as sulphur dioxide and nitrogen oxides. Indoor sources include cooking, incense, candles, mosquito coils and tobacco smoke.',
      },
      {
        heading: 'Reference levels',
        body: 'The WHO 2021 global air quality guideline is an annual average of 5 µg/m³ for PM2.5 and 15 µg/m³ for a 24-hour average. India’s CPCB national ambient air quality standard is 60 µg/m³ for PM2.5 over 24 hours and 100 µg/m³ for PM10. Standards differ by country and are not direct safety thresholds — lower is generally better.',
      },
      {
        heading: 'What you can do',
        body: 'Reduce outdoor exertion when PM2.5 is elevated, keep windows closed during peaks, use a correctly sized HEPA purifier indoors, and avoid indoor combustion. A mask can reduce exposure but does not eliminate it. These actions lower exposure; they do not guarantee a specific health outcome.',
      },
    ],
    sources: [
      { title: 'WHO — Ambient (outdoor) air pollution fact sheet', url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health' },
      { title: 'US EPA — Particulate Matter (PM) basics', url: 'https://www.epa.gov/pm-pollution/particulate-matter-pm-basics' },
      { title: 'CPCB — National Air Quality Index', url: 'https://cpcb.nic.in/aqi-information/' },
    ],
  },
  {
    slug: 'why-winter-smog-forms',
    title: 'Why winter smog forms — and why it lingers',
    summary:
      'Winter smog is a combination of emissions and weather that traps pollution near the ground. Cold, still air and shallow mixing layers are the usual culprits.',
    readingMinutes: 6,
    tags: ['winter', 'smog', 'inversion', 'weather', 'season'],
    sections: [
      {
        heading: 'The emissions mix',
        body: 'Winter adds residential heating, biomass and waste burning, and often more traffic congestion. Vehicles, industry and construction contribute throughout the year. Nitrogen oxides and sulphur dioxide can convert into secondary sulphate and nitrate particles, which are a large share of winter PM2.5 in many regions.',
      },
      {
        heading: 'The weather lid',
        body: 'In winter the sun is weaker, so the ground and the air near it cool. A temperature inversion can form when warmer air sits above cooler surface air, acting like a lid. The boundary layer — the part of the atmosphere that mixes pollutants — can shrink from over a kilometre to a few hundred metres or less. The same emissions are then concentrated in a much smaller volume.',
      },
      {
        heading: 'Humidity and fog',
        body: 'High humidity and fog promote particle growth and can trap pollutants in a shallow layer. Fog itself is not the cause of pollution, but it often coincides with the stagnant conditions that let pollution accumulate.',
      },
      {
        heading: 'What this means for your day',
        body: 'Winter mornings and late evenings are often the worst windows. Check the hourly forecast rather than only the daily average, and prefer the cleanest window for outdoor activity. Keep windows closed during peaks and ventilate when the forecast improves. Forecasts carry uncertainty, especially around fog and inversion break-up.',
      },
    ],
    sources: [
      { title: 'Met Office — Temperature inversions', url: 'https://www.metoffice.gov.uk/weather/learn-about/weather/how-weather-works/temperature-inversions' },
      { title: 'WHO — Ambient air pollution', url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health' },
    ],
  },
  {
    slug: 'temperature-inversions-and-boundary-layer',
    title: 'Temperature inversions and the boundary layer',
    summary:
      'An inversion stops air from mixing vertically. A shallow boundary layer plus light wind is a strong signal that pollution will accumulate.',
    readingMinutes: 4,
    tags: ['inversion', 'boundary layer', 'stagnation', 'weather'],
    sections: [
      {
        heading: 'How an inversion works',
        body: 'Normally air cools with height, so warm surface air rises and mixes pollutants upward. In an inversion, a layer of warmer air sits above cooler surface air. Vertical mixing stops, and emissions stay in the shallow layer near the ground.',
      },
      {
        heading: 'Why the boundary layer matters',
        body: 'The boundary layer is the volume of air that can mix near the surface. A deep boundary layer dilutes pollution; a shallow one concentrates it. Meteorologists forecast its height, and air-quality models use it to estimate concentrations.',
      },
      {
        heading: 'Signals AEROLIFE shows',
        body: 'Low boundary-layer height, light wind, high humidity and no rain are all accumulation signals. AEROLIFE combines them into a screening “stagnation risk” indicator. It is a heuristic, not a regulatory forecast, and it does not replace local authority warnings.',
      },
      {
        heading: 'Practical response',
        body: 'When stagnation risk is high, expect pollution to persist longer than the daily average suggests. Shift outdoor activity to the cleanest forecast window, reduce indoor combustion, and verify the live reading before exercising.',
      },
    ],
    sources: [
      { title: 'Met Office — Temperature inversions', url: 'https://www.metoffice.gov.uk/weather/learn-about/weather/how-weather-works/temperature-inversions' },
      { title: 'Open-Meteo — Air quality model documentation', url: 'https://open-meteo.com/en/docs/air-quality-api' },
    ],
  },
  {
    slug: 'indoor-versus-outdoor-air',
    title: 'Indoor versus outdoor air pollution',
    summary:
      'Indoor air is not automatically cleaner. Outdoor particles infiltrate, and cooking, candles, smoking and cleaning add their own pollution.',
    readingMinutes: 5,
    tags: ['indoor', 'outdoor', 'infiltration', 'home'],
    sections: [
      {
        heading: 'Outdoor pollution gets inside',
        body: 'Fine particles infiltrate through gaps, doors and windows. The indoor/outdoor ratio depends on building airtightness, window opening and filtration. During a severe outdoor episode, a closed home with no filtration can still have a substantial fraction of outdoor PM2.5 indoors.',
      },
      {
        heading: 'Indoor sources can dominate',
        body: 'Cooking — especially frying and biomass or gas cooking — generates fine particles and nitrogen dioxide. Incense, candles, mosquito coils and tobacco smoke add particles directly. Vacuuming without a HEPA filter and dry sweeping resuspend dust. Damp and mould add biological pollutants.',
      },
      {
        heading: 'What works',
        body: 'Source control comes first: vent cooking, avoid indoor combustion, and fix damp. Then ventilation when outdoor air is cleaner, and filtration (a HEPA purifier sized to the room) when it is not. Houseplants do not provide meaningful particle filtration.',
      },
      {
        heading: 'Measure if you can',
        body: 'An indoor PM2.5 monitor can show whether your interventions work, but low-cost sensors need calibration and should be treated as indicators rather than reference instruments. AEROLIFE’s indoor advice is based on your home profile and outdoor forecast, not on indoor measurements unless you provide them.',
      },
    ],
    sources: [
      { title: 'US EPA — Indoor air quality', url: 'https://www.epa.gov/indoor-air-quality-iaq' },
      { title: 'WHO — Household air pollution', url: 'https://www.who.int/news-room/fact-sheets/detail/household-air-pollution-and-health' },
    ],
  },
  {
    slug: 'understanding-the-aqi',
    title: 'How to read an Air Quality Index',
    summary:
      'An AQI turns pollutant concentrations into a 0–500 scale. The overall value is driven by the worst pollutant, and the averaging period matters.',
    readingMinutes: 5,
    tags: ['aqi', 'cpcb', 'us-epa', 'standards', 'dominant pollutant'],
    sections: [
      {
        heading: 'What the index represents',
        body: 'An AQI is calculated from pollutant concentrations using published breakpoints. India’s CPCB scale runs from 0 to 500 across six categories: Good, Satisfactory, Moderate, Poor, Very Poor and Severe. The US EPA scale uses different breakpoints and category names, so the same air can produce different numbers.',
      },
      {
        heading: 'The dominant pollutant',
        body: 'The overall AQI is usually the maximum of the pollutant sub-indices. The pollutant with the highest sub-index is the “dominant pollutant”. In winter, PM2.5 often dominates; in summer, ozone can dominate on sunny afternoons.',
      },
      {
        heading: 'Averaging periods matter',
        body: 'CPCB sub-indices are defined over 24-hour averages (8 hours for CO and ozone). A single hourly value can look much higher or lower than the regulatory average. AEROLIFE applies the breakpoints to current modelled concentrations and labels the result as an instantaneous estimate, not a compliance value.',
      },
      {
        heading: 'What the categories do not tell you',
        body: 'AQI categories are communication tools, not individual risk predictions. Your age, health, activity level and proximity to sources all matter. Use the index to decide whether to reduce exertion and exposure, and follow local health guidance during severe episodes.',
      },
    ],
    sources: [
      { title: 'CPCB — AQI information', url: 'https://cpcb.nic.in/aqi-information/' },
      { title: 'AirNow — AQI basics', url: 'https://www.airnow.gov/aqi/aqi-basics/' },
    ],
  },
  {
    slug: 'choosing-and-using-an-air-purifier',
    title: 'Choosing and using a HEPA air purifier',
    summary:
      'Match the clean-air delivery rate to the room, place the unit where you breathe, and maintain the filter. Avoid devices that intentionally generate ozone.',
    readingMinutes: 5,
    tags: ['purifier', 'hepa', 'cadr', 'filtration', 'indoor'],
    sections: [
      {
        heading: 'What HEPA does',
        body: 'A true HEPA filter captures a high percentage of particles in the 0.3 micrometre range and larger. It reduces airborne particles, but it does not remove gases such as NO₂ or CO unless the unit has a suitable carbon stage, and it does not replace source control.',
      },
      {
        heading: 'Size it with CADR',
        body: 'CADR (clean air delivery rate) is the volume of clean air a unit delivers, usually stated in m³/h or ft³/min. A common rule of thumb is five air changes per hour: CADR ≈ room volume × 5. For a 20 m² room with a 2.4 m ceiling, that is about 240 m³/h. Sensitive sleeping rooms may benefit from six or more.',
      },
      {
        heading: 'Placement and operation',
        body: 'Put the unit where people spend time, not in a corner behind furniture. Keep doors closed to the room you are cleaning. Run it on a speed that is tolerable for noise; a lower speed may not meet the rated CADR. Bedrooms are often the highest-value location because you spend many hours there.',
      },
      {
        heading: 'Maintenance and cautions',
        body: 'Clean pre-filters monthly and replace HEPA filters at the manufacturer interval (often 6–12 months). A clogged filter reduces airflow and performance. Avoid ozone generators and “ionisers” marketed as air cleaners; ozone is itself a respiratory irritant. Houseplants are not a substitute for filtration.',
      },
    ],
    sources: [
      { title: 'US EPA — Guide to air cleaners in the home', url: 'https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home' },
      { title: 'US EPA — What is CADR?', url: 'https://www.epa.gov/indoor-air-quality-iaq/what-cadr' },
    ],
  },
  {
    slug: 'masks-and-respirators',
    title: 'Masks and respirators: what they can and cannot do',
    summary:
      'A well-fitted N95/KN95 can reduce particle intake, but fit, leakage and time worn matter. A mask is not a substitute for reducing exposure.',
    readingMinutes: 4,
    tags: ['mask', 'n95', 'respirator', 'exposure'],
    sections: [
      {
        heading: 'Fit matters more than the label',
        body: 'Respirators are designed to seal against the face. Leakage around the edges can dominate the protection actually received. Beards, poor sizing and loose straps reduce the seal. Follow the manufacturer’s instructions and check the fit.',
      },
      {
        heading: 'What they help with',
        body: 'Well-fitted N95/KN95 respirators can reduce inhalation of particles during short outdoor exposure. They are less effective for gases such as ozone and NO₂. Surgical and cloth masks provide much less protection against fine particles.',
      },
      {
        heading: 'Limits and cautions',
        body: 'A mask does not eliminate exposure, and it can make breathing harder during vigorous activity. They are not a substitute for staying indoors or reducing exertion during severe episodes. Do not use respirators on very young children or anyone who cannot remove them safely; follow local health guidance.',
      },
      {
        heading: 'Better first steps',
        body: 'Shift activity to a cleaner window, shorten outdoor time, choose routes away from traffic, and improve indoor filtration. Use a mask as an additional layer when exposure is unavoidable.',
      },
    ],
    sources: [
      { title: 'CDC/NIOSH — Respirator information', url: 'https://www.cdc.gov/niosh/npptl/topics/respirators/default.html' },
      { title: 'WHO — Ambient air pollution', url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health' },
    ],
  },
  {
    slug: 'ventilation-strategy',
    title: 'A practical ventilation strategy for polluted cities',
    summary:
      'Ventilate when outdoor air is cleaner, purge briefly and effectively, and rely on filtration when it is not. Timing matters as much as opening a window.',
    readingMinutes: 4,
    tags: ['ventilation', 'windows', 'indoor', 'co2'],
    sections: [
      {
        heading: 'Why ventilate at all',
        body: 'Homes accumulate CO₂, moisture, cooking odours and volatile organic compounds. Some ventilation is necessary for comfort and to control damp. The goal is to ventilate efficiently when outdoor pollution is low rather than leaving windows open all day.',
      },
      {
        heading: 'Use the forecast',
        body: 'Pick a window when outdoor PM2.5 is lowest — often mid-afternoon when the boundary layer is deeper. Cross-ventilation (open windows on opposite sides) clears air faster than a single window. A short purge is often better than hours of low-level leakage during a pollution peak.',
      },
      {
        heading: 'When to keep windows closed',
        body: 'During severe episodes, at night when inversions trap pollution, and when there is visible smoke or construction dust outside. Keep windows closed and use filtration, then ventilate when the forecast improves.',
      },
      {
        heading: 'Mechanical options',
        body: 'Mechanical ventilation with filtration (MVHR) can provide fresh air without importing particles, but it requires installation and maintenance. Portable purifiers do not add oxygen or remove CO₂; they only filter particles and some gases.',
      },
    ],
    sources: [
      { title: 'US EPA — Improving indoor air quality', url: 'https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality' },
      { title: 'WHO — Household air pollution', url: 'https://www.who.int/news-room/fact-sheets/detail/household-air-pollution-and-health' },
    ],
  },
  {
    slug: 'cooking-and-household-combustion',
    title: 'Cooking, fuels and indoor combustion',
    summary:
      'Cooking is a major source of indoor particles and NO₂. Exhaust ventilation and cleaner fuels reduce exposure at the source.',
    readingMinutes: 4,
    tags: ['cooking', 'lpg', 'biomass', 'no2', 'indoor'],
    sections: [
      {
        heading: 'What cooking emits',
        body: 'Frying and grilling produce fine particles and organic compounds. Gas cooking also produces nitrogen dioxide. Biomass and coal stoves emit much more PM2.5 and carbon monoxide, especially when poorly vented.',
      },
      {
        heading: 'Ventilation that works',
        body: 'Use a kitchen exhaust hood vented outdoors, or open a window while cooking and for ten minutes afterwards. Recirculating filters reduce some grease and odour but are not equivalent to outdoor exhaust. Keep the exhaust clean.',
      },
      {
        heading: 'Cleaner fuels',
        body: 'Electric induction and LPG are cleaner than biomass or coal for indoor air. If biomass cannot be avoided, use a well-maintained improved stove with a chimney and keep combustion away from living areas. Never use charcoal or generators indoors.',
      },
      {
        heading: 'Carbon monoxide safety',
        body: 'Carbon monoxide is colourless and can be fatal. Do not use unvented combustion appliances indoors. A CO alarm is a sensible safeguard in homes with gas or solid-fuel appliances.',
      },
    ],
    sources: [
      { title: 'WHO — Household air pollution', url: 'https://www.who.int/news-room/fact-sheets/detail/household-air-pollution-and-health' },
      { title: 'US EPA — Indoor air quality and cooking', url: 'https://www.epa.gov/indoor-air-quality-iaq' },
    ],
  },
  {
    slug: 'transport-emissions-explained',
    title: 'Transport emissions: from grams per kilometre to daily choices',
    summary:
      'Vehicle emissions depend on distance, fuel, occupancy and driving conditions. Per-person emissions fall sharply when a trip is shared or shifted to transit.',
    readingMinutes: 5,
    tags: ['transport', 'emissions', 'co2', 'ev', 'carpool'],
    sections: [
      {
        heading: 'The basic calculation',
        body: 'CO₂e = distance × emission factor ÷ occupancy. A petrol car might emit roughly 170 g CO₂e per vehicle-kilometre on a lifecycle basis; with four occupants that is about 43 g per person-kilometre. A bus or metro can be far lower per passenger when well used.',
      },
      {
        heading: 'Why occupancy matters',
        body: 'A car carrying one person is inefficient per person. Carpooling with even one additional occupant nearly halves per-person emissions for the same trip. Empty or nearly empty transit is also inefficient, so real-world occupancy matters.',
      },
      {
        heading: 'Electric vehicles',
        body: 'Battery-electric vehicles have no tailpipe emissions, but their lifecycle emissions depend on the electricity grid and battery manufacturing. In a coal-heavy grid the advantage is smaller than in a low-carbon grid. AEROLIFE uses a configurable grid-intensity assumption and labels it.',
      },
      {
        heading: 'Emissions are not exposure',
        body: 'The lowest-emission trip is not automatically the lowest-exposure or safest trip. Walking and cycling increase breathing rate near traffic; a filtered car cabin can reduce particle intake but has higher emissions. Consider emissions, exposure and road safety separately.',
      },
    ],
    sources: [
      { title: 'UK DESNZ/DEFRA — Greenhouse gas reporting conversion factors', url: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024' },
      { title: 'US EPA — Greenhouse gas emissions from a typical passenger vehicle', url: 'https://www.epa.gov/greenvehicles/greenhouse-gas-emissions-typical-passenger-vehicle' },
    ],
  },
  {
    slug: 'exercise-in-polluted-air',
    title: 'Exercising when the air is polluted',
    summary:
      'Exercise increases breathing rate and the dose of pollution inhaled. Timing, intensity, location and indoor alternatives all matter.',
    readingMinutes: 4,
    tags: ['exercise', 'running', 'cycling', 'exposure', 'health'],
    sections: [
      {
        heading: 'Why exertion changes exposure',
        body: 'Breathing rate can rise from about 8 litres per minute at rest to 30–50 litres per minute during vigorous activity. For the same concentration, that means a much larger inhaled dose. Duration multiplies it further.',
      },
      {
        heading: 'Practical adjustments',
        body: 'Shift sessions to the cleanest forecast window, reduce intensity when AQI is elevated, shorten outdoor duration, and choose routes away from busy roads — traffic-related pollution can be several times higher near kerbsides. Indoor exercise with filtration is a reasonable alternative during severe episodes.',
      },
      {
        heading: 'Who should be more cautious',
        body: 'Children, older adults, pregnant people and anyone with heart or lung conditions may be more vulnerable. This is general information, not medical advice; people with symptoms or known conditions should follow their clinician’s guidance.',
      },
      {
        heading: 'Do not over-interpret the index',
        body: 'AQI is a communication tool, not a personal dose measurement. Individual exposure depends on where you go, how hard you breathe and how long you are outside. Use the forecast to make a reasonable trade-off, not to seek certainty.',
      },
    ],
    sources: [
      { title: 'US EPA — Exposure factors handbook (inhalation rates)', url: 'https://www.epa.gov/expobox/exposure-factors-handbook-chapter-6' },
      { title: 'WHO — Ambient air pollution', url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health' },
    ],
  },
  {
    slug: 'community-air-quality-action',
    title: 'Community action that actually reduces emissions',
    summary:
      'Collective challenges work best when contributions are measurable, privacy is protected and claims distinguish estimates from measurements.',
    readingMinutes: 5,
    tags: ['community', 'challenge', 'collective', 'emissions', 'privacy'],
    sections: [
      {
        heading: 'Start with a measurable metric',
        body: 'Choose a metric that participants can log honestly: trips shifted, kilometres travelled by sustainable modes, kWh saved, or estimated CO₂e avoided. Avoid composite “green points” that cannot be verified.',
      },
      {
        heading: 'Aggregate, do not expose',
        body: 'Community dashboards should show totals and progress, not individual household locations or activity histories. Aggregate only data that members explicitly contribute, and give people a way to leave and delete their data.',
      },
      {
        heading: 'Design for participation',
        body: 'Short challenges with clear targets and visible progress tend to work better than vague campaigns. Offer free actions first, then low-cost ones. Recognise participation rather than shaming non-participation.',
      },
      {
        heading: 'Be honest about impact',
        body: 'Estimated CO₂e avoided is not the same as measured reduction. State the emission factors, assumptions and confidence. Avoid claiming that a transport challenge directly reduces a person’s PM2.5 exposure — those are separate outcomes.',
      },
    ],
    sources: [
      { title: 'UNEP — Air quality action', url: 'https://www.unep.org/explore-topics/air' },
      { title: 'WHO — Air quality and health', url: 'https://www.who.int/health-topics/air-pollution' },
    ],
  },
  {
    slug: 'ozone-and-nitrogen-dioxide',
    title: 'Ozone and nitrogen dioxide: the sunny-day pollutants',
    summary:
      'Ozone forms in sunlight from traffic and industrial gases, peaking in the afternoon. Nitrogen dioxide is a traffic-related gas that also forms indoors from gas cooking.',
    readingMinutes: 4,
    tags: ['ozone', 'no2', 'summer', 'traffic'],
    sections: [
      {
        heading: 'How ozone forms',
        body: 'Nitrogen oxides and volatile organic compounds react in sunlight to form ozone. Concentrations often peak in the afternoon on hot, sunny, still days, and can be higher downwind of cities. Ozone is a respiratory irritant and can reduce lung function during exercise.',
      },
      {
        heading: 'Nitrogen dioxide',
        body: 'NO₂ comes mainly from vehicle exhaust and combustion. Concentrations are highest near busy roads and during rush hours. Indoors, unvented gas stoves and heaters can add NO₂.',
      },
      {
        heading: 'What to do',
        body: 'For ozone, prefer morning activity on hot sunny days and avoid strenuous outdoor exercise in the afternoon. For NO₂, choose quieter routes away from traffic and ventilate cooking areas. A particle filter does not remove these gases unless it has an appropriate carbon stage.',
      },
    ],
    sources: [
      { title: 'US EPA — Ground-level ozone pollution', url: 'https://www.epa.gov/ground-level-ozone-pollution' },
      { title: 'WHO — Ambient air pollution', url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health' },
    ],
  },
  {
    slug: 'how-to-read-air-quality-data',
    title: 'How to read air quality data without over-trusting it',
    summary:
      'Modelled estimates, monitoring stations and low-cost sensors have different strengths. Check the source, the averaging period and the timestamp.',
    readingMinutes: 5,
    tags: ['data', 'modelling', 'sensors', 'uncertainty', 'sources'],
    sections: [
      {
        heading: 'Three kinds of numbers',
        body: 'Observations come from regulatory monitors and are usually the most reliable locally, but stations are sparse. Modelled estimates (such as CAMS, used by Open-Meteo) provide global coverage but are not measurements at your street. Low-cost sensors are useful for trends but need calibration.',
      },
      {
        heading: 'Check the timestamp',
        body: 'Air quality changes hourly. A reading from six hours ago may not describe the air outside now. AEROLIFE shows the observation time, the provider and whether a value is live, stale or synthetic.',
      },
      {
        heading: 'AQI is derived, not measured',
        body: 'AQI is calculated from pollutant concentrations using breakpoints. The same concentration can map to different index values under CPCB and US EPA scales. Always note which standard is being used.',
      },
      {
        heading: 'Use ranges, not false precision',
        body: 'Forecasts have uncertainty, especially around inversions, rain and wind shifts. Treat a forecast as a planning aid: check again before outdoor activity, and prefer actions that are robust to error (shorter exposure, filtration, indoor alternatives).',
      },
    ],
    sources: [
      { title: 'Open-Meteo — Air quality API documentation', url: 'https://open-meteo.com/en/docs/air-quality-api' },
      { title: 'US EPA — Air Sensor Toolbox', url: 'https://www.epa.gov/air-sensor-toolbox' },
    ],
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s.-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

export function searchArticles(query: string, limit = 5): KnowledgeArticle[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return ARTICLES.slice(0, limit);
  return ARTICLES.map((article) => {
    const haystack = [
      article.title,
      article.summary,
      ...article.tags,
      ...article.sections.map((section) => `${section.heading} ${section.body}`),
    ]
      .join(' ')
      .toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (article.title.toLowerCase().includes(token)) score += 6;
      if (article.tags.some((tag) => tag.includes(token))) score += 4;
      if (article.summary.toLowerCase().includes(token)) score += 2;
      if (haystack.includes(token)) score += 1;
    }
    return { article, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.article);
}

export function listArticles(): KnowledgeArticle[] {
  return ARTICLES;
}

export function getArticle(slug: string): KnowledgeArticle | null {
  return ARTICLES.find((article) => article.slug === slug) ?? null;
}

function libraryAnswer(question: string): { answer: string; sources: KnowledgeArticle[] } {
  const matches = searchArticles(question, 2);
  const chosen = matches.length > 0 ? matches : ARTICLES.slice(0, 2);
  const tokens = tokenize(question);
  const sections = chosen
    .flatMap((article) =>
      article.sections.map((section) => ({
        article,
        section,
        score: tokens.filter((token) => `${section.heading} ${section.body}`.toLowerCase().includes(token)).length,
      })),
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const answer = [
    `**${chosen[0]?.title ?? 'Environmental knowledge'}**`,
    chosen[0]?.summary ?? '',
    '',
    ...sections.map(({ section }) => `**${section.heading}**\n${section.body}`),
    '',
    '**Sources**',
    ...chosen.flatMap((article) => article.sources.map((source) => `- ${source.title} — ${source.url}`)),
    '',
    '> The AI service is not configured, so this answer was assembled directly from the curated knowledge library.',
  ].join('\n');

  return { answer, sources: chosen };
}

export class KnowledgeService {
  constructor(private readonly gemini: GeminiService) {}

  async ask(question: string): Promise<{
    answer: string;
    source: 'gemini' | 'library';
    articles: Array<{ slug: string; title: string }>;
  }> {
    const matches = searchArticles(question, 3);
    const references = (matches.length > 0 ? matches : ARTICLES.slice(0, 3)).map((article) => ({
      title: article.title,
      summary: article.summary,
      sections: article.sections,
      sources: article.sources,
    }));

    if (!this.gemini.available) {
      const fallback = libraryAnswer(question);
      return {
        answer: fallback.answer,
        source: 'library',
        articles: fallback.sources.map((article) => ({ slug: article.slug, title: article.title })),
      };
    }

    try {
      let answer = '';
      for await (const chunk of this.gemini.streamText({
        system: `${KNOWLEDGE_SYSTEM}\n\nREFERENCE ARTICLES (authoritative for this answer):\n${JSON.stringify(references, null, 2)}`,
        contents: [{ role: 'user', parts: [{ text: question }] }],
        maxOutputTokens: 1200,
        temperature: 0.3,
      })) {
        if (chunk.text) answer += chunk.text;
      }
      if (answer.trim().length < 20) throw new Error('Empty knowledge answer');
      return {
        answer,
        source: 'gemini',
        articles: references.map((article) => ({ slug: article.title.toLowerCase().replace(/\W+/g, '-'), title: article.title })),
      };
    } catch (error) {
      logger.warn('knowledge.ai_fallback', {
        error: error instanceof Error ? error.message : String(error),
      });
      const fallback = libraryAnswer(question);
      return {
        answer: fallback.answer,
        source: 'library',
        articles: fallback.sources.map((article) => ({ slug: article.slug, title: article.title })),
      };
    }
  }
}
