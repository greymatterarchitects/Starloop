import { useEffect, useState } from 'react';
import { INDUSTRY_CHIPS, useLocal } from './api.js';
import { baseCity, useCity } from './location.js';

/* Which film industry a fan is closest to, from their city (if they shared location) or,
   before that, the Indian state their connection comes from (sent by our own server; no third party). */
export const BASE_ORDER = ['tollywood', 'bollywood', 'kollywood', 'mollywood', 'sandalwood', 'hollywood'];

const CITY_INDUSTRY = {
  tollywood: ['Hyderabad', 'Vijayawada', 'Visakhapatnam', 'Tirupati', 'Guntur', 'Warangal', 'Nellore', 'Rajahmundry', 'Kurnool'],
  kollywood: ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem'],
  sandalwood: ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi'],
  mollywood: ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur'],
  bollywood: ['Mumbai', 'Pune', 'Nagpur', 'Ahmedabad', 'Surat', 'Delhi', 'Jaipur', 'Lucknow', 'Kolkata', 'Bhubaneswar', 'Patna', 'Bhopal', 'Indore', 'Chandigarh', 'Guwahati', 'Goa'],
};
const REGION_INDUSTRY = { TG: 'tollywood', AP: 'tollywood', TN: 'kollywood', PY: 'kollywood', KA: 'sandalwood', KL: 'mollywood' };

export function industryForCity(city) {
  const c = baseCity(city);
  if (!c) return null;
  for (const [id, list] of Object.entries(CITY_INDUSTRY)) if (list.includes(c)) return id;
  return 'hollywood'; // a city outside India
}

function industryForRegion(r) {
  if (!r?.country) return null;
  if (r.country !== 'IN') return 'hollywood';
  return REGION_INDUSTRY[r.region] || 'bollywood';
}

let regionPromise = null;
function useRegion() {
  const [region, setRegion] = useLocal('starloop:region', null);
  useEffect(() => {
    if (region) return;
    regionPromise ||= fetch('/api/region').then((r) => r.json()).catch(() => null);
    regionPromise.then((r) => r?.country && setRegion(r));
  }, [region]);
  return region;
}

/** The industry shown on Home and Clubs (one shared choice), plus the chips in location order. */
export function useIndustry({ allowAll = false } = {}) {
  const { city } = useCity();
  const region = useRegion();
  const home = industryForCity(city) || industryForRegion(region) || 'tollywood';
  const order = [home, ...BASE_ORDER.filter((x) => x !== home)];
  const chips = order.map((id) => INDUSTRY_CHIPS.find((c) => c[0] === id)).filter(Boolean);
  const [picked, setPicked] = useLocal('starloop:industry', null);
  // A newly shared location shows that place's industry again.
  const [seenHome, setSeenHome] = useLocal('starloop:industryHome', null);
  useEffect(() => { if (seenHome !== home) { setSeenHome(home); if (seenHome) setPicked(null); } }, [home]);
  const industry = picked && (allowAll || picked !== 'all') ? picked : home;
  return { industry, setIndustry: setPicked, chips, home };
}
