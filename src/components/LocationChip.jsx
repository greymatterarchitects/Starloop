import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { useLocal } from '../api.js';

// Offline city table: coordinates never leave the browser, we just pick the nearest one.
const CITIES = [
  ['Hyderabad', 17.385, 78.487], ['Vijayawada', 16.506, 80.648], ['Visakhapatnam', 17.686, 83.218], ['Tirupati', 13.628, 79.419],
  ['Guntur', 16.306, 80.436], ['Warangal', 17.968, 79.594], ['Nellore', 14.443, 79.986], ['Rajahmundry', 17.0, 81.804],
  ['Kurnool', 15.828, 78.037], ['Chennai', 13.083, 80.271], ['Coimbatore', 11.017, 76.956], ['Madurai', 9.925, 78.12],
  ['Tiruchirappalli', 10.79, 78.705], ['Salem', 11.664, 78.146], ['Bengaluru', 12.972, 77.595], ['Mysuru', 12.296, 76.639],
  ['Mangaluru', 12.915, 74.856], ['Hubballi', 15.365, 75.124], ['Kochi', 9.931, 76.267], ['Thiruvananthapuram', 8.524, 76.937],
  ['Kozhikode', 11.259, 75.78], ['Thrissur', 10.527, 76.214], ['Mumbai', 19.076, 72.878], ['Pune', 18.52, 73.857],
  ['Nagpur', 21.146, 79.088], ['Ahmedabad', 23.023, 72.571], ['Surat', 21.17, 72.831], ['Delhi', 28.704, 77.102],
  ['Jaipur', 26.912, 75.787], ['Lucknow', 26.847, 80.947], ['Kolkata', 22.573, 88.364], ['Bhubaneswar', 20.296, 85.825],
  ['Patna', 25.594, 85.138], ['Bhopal', 23.26, 77.413], ['Indore', 22.72, 75.858], ['Chandigarh', 30.733, 76.779],
  ['Guwahati', 26.144, 91.736], ['Goa', 15.491, 73.828], ['Dubai', 25.205, 55.271], ['Singapore', 1.352, 103.82],
  ['London', 51.507, -0.128], ['New York', 40.713, -74.006], ['Dallas', 32.777, -96.797], ['San Francisco', 37.775, -122.419],
  ['Los Angeles', 34.052, -118.244], ['Chicago', 41.878, -87.63], ['Toronto', 43.653, -79.383], ['Sydney', -33.869, 151.209],
  ['Melbourne', -37.814, 144.963], ['Kuala Lumpur', 3.139, 101.687], ['Colombo', 6.927, 79.861], ['Doha', 25.285, 51.531],
];

function nearestCity(lat, lon) {
  const r = Math.PI / 180;
  let best = null, bestD = Infinity;
  for (const [name, la, lo] of CITIES) {
    const x = (lo - lon) * r * Math.cos(((la + lat) / 2) * r), y = (la - lat) * r;
    const d = x * x + y * y;
    if (d < bestD) { bestD = d; best = name; }
  }
  const km = Math.sqrt(bestD) * 6371;
  return km < 40 ? best : `Near ${best}`;
}

// Small "Use my location" pill under the logo. Asks for browser permission only when tapped.
export default function LocationChip() {
  const [city, setCity] = useLocal('starloop:city', null);
  const [state, setState] = useState('idle'); // idle | busy | denied

  const ask = () => {
    if (!navigator.geolocation || state === 'busy') return;
    setState('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setCity(nearestCity(coords.latitude, coords.longitude)); setState('idle'); },
      () => setState('denied'),
      { timeout: 10000, maximumAge: 3600_000 },
    );
  };

  const label = state === 'busy' ? 'Locating…' : state === 'denied' ? 'Location blocked' : city || 'Use my location';
  return (
    <button type="button" className={`loc-chip${city ? ' is-set' : ''}`} onClick={ask} title={city ? 'Update location' : 'Use my location'}>
      <MapPin size={12} strokeWidth={2.2} />
      <span>{label}</span>
    </button>
  );
}
