import { useMemo, useState, useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import { loadGoogleMaps } from '@/lib/googleMaps';
import { geocodeAll } from '@/lib/geocode';

export default function PetMap({ pets = [] }) {
  const mapRef = useRef(null);
  const [coordsMap, setCoordsMap] = useState({});
  const [mapsReady, setMapsReady] = useState(false);

  useEffect(() => {
    loadGoogleMaps().then(() => setMapsReady(true));
  }, []);

  const keyFor = (pet) => {
    const city = pet.rescue_city || pet.location || '';
    const state = pet.rescue_state || '';
    return [city, state].filter(Boolean).join(', ').toLowerCase();
  };

  const pairs = useMemo(() => {
    const seen = new Set();
    const result = [];
    for (const pet of pets) {
      const city = pet.rescue_city || pet.location || '';
      const state = pet.rescue_state || '';
      const key = [city, state].filter(Boolean).join(', ').toLowerCase();
      if (key && !seen.has(key)) { seen.add(key); result.push({ city, state }); }
    }
    return result;
  }, [pets]);

  useEffect(() => {
    if (pairs.length === 0) return;
    geocodeAll(pairs).then(setCoordsMap);
  }, [pairs]);

  const markers = useMemo(() => {
    const groups = {};
    for (const pet of pets) {
      const city = pet.rescue_city || pet.location || '';
      const state = pet.rescue_state || '';
      const key = keyFor(pet);
      const coords = (pet._lat && pet._lng)
        ? { lat: pet._lat, lng: pet._lng }
        : coordsMap[key];
      if (!coords) continue;
      const label = state ? `${city}, ${state}` : city || 'Unknown';
      if (!groups[key]) groups[key] = { lat: coords.lat, lng: coords.lng, location: label, pets: [] };
      groups[key].pets.push(pet);
    }
    return Object.values(groups);
  }, [pets, coordsMap]);

  useEffect(() => {
    if (!mapsReady || !mapRef.current || markers.length === 0) return;
    const google = window.google;
    const maxCount = Math.max(...markers.map(m => m.pets.length), 1);

    const map = new google.maps.Map(mapRef.current, {
      center: { lat: 38, lng: -96 },
      zoom: 4,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });

    const bounds = new google.maps.LatLngBounds();
    markers.forEach(({ lat, lng, location, pets: locationPets }) => {
      const size = 10 + Math.round((locationPets.length / maxCount) * 20);
      const marker = new google.maps.Marker({
        position: { lat, lng },
        map,
        title: location,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: size,
          fillColor: '#b1511d',
          fillOpacity: 0.75,
          strokeColor: '#fff',
          strokeWeight: 1.5,
        },
        label: {
          text: String(locationPets.length),
          color: '#fff',
          fontSize: '11px',
          fontWeight: 'bold',
        },
      });

      const iw = new google.maps.InfoWindow({
        content: `
          <div style="font-family:sans-serif">
            <strong style="font-size:13px">${location}</strong>
            <div style="font-size:11px;color:#666;margin:4px 0">${locationPets.length} pet${locationPets.length !== 1 ? 's' : ''}</div>
            <div style="display:flex;flex-wrap:wrap;gap:3px;max-width:180px">
              ${locationPets.slice(0, 5).map(p => `<span style="font-size:11px;background:#fde8d8;color:#b1511d;padding:2px 6px;border-radius:4px">${p.name}</span>`).join('')}
              ${locationPets.length > 5 ? `<span style="font-size:11px;color:#999">+${locationPets.length - 5} more</span>` : ''}
            </div>
          </div>`,
      });
      marker.addListener('click', () => iw.open(map, marker));
      bounds.extend({ lat, lng });
    });

    if (markers.length > 1) map.fitBounds(bounds, 40);
    else { map.setCenter({ lat: markers[0].lat, lng: markers[0].lng }); map.setZoom(8); }
  }, [mapsReady, markers]);

  if (!mapsReady || markers.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 min-h-[400px] flex items-center justify-center">
        <div className="text-center space-y-2 text-muted-foreground">
          <MapPin className="w-10 h-10 mx-auto text-slate-300" />
          <p className="text-sm">{!mapsReady ? 'Loading map…' : 'No location data available'}</p>
          {mapsReady && <p className="text-xs text-slate-400">Pets need a city and state to appear on the map</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 pt-4 pb-2 flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-800">Pets by Location</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Mapped by rescue organization city/state</p>
        </div>
        <span className="text-sm font-semibold bg-orange-100 text-orange-700 px-3 py-1 rounded-full">
          {markers.reduce((n, m) => n + m.pets.length, 0)} of {pets.length} mapped
        </span>
      </div>
      <div ref={mapRef} style={{ height: '480px', width: '100%' }} />
    </div>
  );
}
