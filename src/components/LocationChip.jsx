import { MapPin } from 'lucide-react';
import { useCity } from '../location.js';

// Small "Use my location" pill in the Home header. Asks for browser permission only when tapped.
export default function LocationChip() {
  const { city, state, ask } = useCity();
  const label = state === 'busy' ? 'Locating…' : state === 'denied' ? 'Location blocked' : city || 'Use my location';
  return (
    <button type="button" className={`loc-chip${city ? ' is-set' : ''}`} onClick={ask} title={city ? 'Update location' : 'Use my location'}>
      <MapPin size={12} strokeWidth={2.2} />
      <span>{label}</span>
    </button>
  );
}
