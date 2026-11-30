import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps } from '@/lib/googleMaps';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';

/**
 * Address autocomplete backed by Google Places.
 * Props:
 *   value       – controlled string value shown in the input
 *   onChange    – called with the raw string as the user types
 *   onSelect    – called with { address, city, state, zip, lat, lng } when user picks a suggestion
 *   placeholder – input placeholder
 *   className   – extra classes on the input
 */
export default function AddressAutocomplete({ value, onChange, onSelect, placeholder = 'Start typing an address…', className = '' }) {
  const inputRef = useRef(null);
  const autocompleteRef = useRef(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    loadGoogleMaps().then(() => {
      if (!alive || !inputRef.current) return;
      const ac = new window.google.maps.places.Autocomplete(inputRef.current, {
        types: ['address'],
        componentRestrictions: { country: 'us' },
        fields: ['address_components', 'formatted_address', 'geometry'],
      });
      autocompleteRef.current = ac;

      ac.addListener('place_changed', () => {
        const place = ac.getPlace();
        if (!place?.address_components) return;

        const get = (types) =>
          place.address_components.find(c => types.some(t => c.types.includes(t)))?.long_name || '';
        const getShort = (types) =>
          place.address_components.find(c => types.some(t => c.types.includes(t)))?.short_name || '';

        const streetNum = get(['street_number']);
        const route = get(['route']);
        const city =
          get(['locality']) ||
          get(['sublocality', 'sublocality_level_1']) ||
          get(['postal_town']);
        const state = getShort(['administrative_area_level_1']);
        const zip = get(['postal_code']);
        const address = [streetNum, route].filter(Boolean).join(' ') || place.formatted_address;
        const lat = place.geometry?.location?.lat();
        const lng = place.geometry?.location?.lng();

        onChange?.(place.formatted_address);
        onSelect?.({ address, city, state, zip, lat, lng });
      });

      setLoading(false);
    }).catch(() => setLoading(false));

    return () => { alive = false; };
  }, []);

  return (
    <div className="relative">
      <Input
        ref={inputRef}
        value={value}
        onChange={e => onChange?.(e.target.value)}
        placeholder={placeholder}
        className={className}
      />
      {loading && (
        <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-slate-400" />
      )}
    </div>
  );
}
