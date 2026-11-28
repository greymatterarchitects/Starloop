import { MapPin } from 'lucide-react';
import { useCity } from '../location.js';
import { useT } from '../i18n.js';

// Small "Use my location" pill in the Home header. Asks for browser permission only when tapped.
export default function LocationChip() {
  const { city, state, ask } = useCity();
  const { t } = useT();
  const label = state === 'busy' ? t('Locating…') : state === 'denied' ? t('Location blocked') : city || t('Use my location');
  return (
    <button type="button" className={`loc-chip${city ? ' is-set' : ''}`} onClick={ask} title={city ? 'Update location' : 'Use my location'}>
      <MapPin size={12} strokeWidth={2.2} />
      <span>{label}</span>
    </button>
  );
}
