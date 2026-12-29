import { useMemo, useState, useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import { loadGoogleMaps } from '@/lib/googleMaps';
import { geocodeAll } from '@/lib/geocode';

export default function PetMap({ pets = [], shelterLocMap = {}, onPetSelect }) {
  const mapRef = useRef(null);
  const googleMapRef = useRef(null);
  const markersRef = useRef([]);
  const [coordsMap, setCoordsMap] = useState({});
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState(null);

  const getLocation = (pet) => {
    const shelterKey = (pet.rescue_name || pet.source || '').toLowerCase();
    if (shelterKey && shelterLocMap[shelterKey]) return shelterLocMap[shelterKey];
    if (pet.rescue_city || pet.rescue_state) {
      return { city: pet.rescue_city || '', state: pet.rescue_state || '' };
    }
    const loc = pet.location || '';
    if (!loc) return { city: '', state: '' };
    const parts = loc.split(',').map(s => s.trim());
    return parts.length >= 2
      ? { city: parts[0], state: parts[parts.length - 1] }
      : { city: loc, state: '' };
  };

  const pairs = useMemo(() => {
    const seen = new Set();
    const result = [];
    for (const pet of pets) {
      const loc = getLocation(pet);
      const { city, state } = loc;
      if (loc.lat && loc.lng) continue;
      const key = [city, state].filter(Boolean).join(', ').toLowerCase();
      if (key && !seen.has(key)) { seen.add(key); result.push({ city, state }); }
    }
    return result;
  }, [pets, shelterLocMap]);

  useEffect(() => {
    if (pairs.length === 0) return;
    geocodeAll(pairs).then(setCoordsMap);
  }, [pairs]);

  useEffect(() => {
    loadGoogleMaps().then(() => setMapsReady(true)).catch(err => setMapsError(err.message));
  }, []);

  const markers = useMemo(() => {
    const groups = {};
    for (const pet of pets) {
      const loc = getLocation(pet);
      const { city, state } = loc;
      const key = [city, state].filter(Boolean).join(', ').toLowerCase();
      const coords = (pet._lat && pet._lng)
        ? { lat: pet._lat, lng: pet._lng }
        : (loc.lat && loc.lng ? { lat: loc.lat, lng: loc.lng } : coordsMap[key]);
      if (!coords) continue;
      if (!groups[key]) {
        groups[key] = { lat: coords.lat, lng: coords.lng, label: state ? `${city}, ${state}` : city, pets: [] };
      }
      groups[key].pets.push(pet);
    }
    return Object.values(groups);
  }, [pets, coordsMap, shelterLocMap]);

  useEffect(() => {
    if (!mapsReady || !mapRef.current || markers.length === 0) return;

    const google = window.google;

    if (!googleMapRef.current) {
      googleMapRef.current = new google.maps.Map(mapRef.current, {
        center: { lat: 38, lng: -96 },
        zoom: 4,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
    }

    markersRef.current.forEach(m => m.setMap(null));
    markersRef.current = [];

    const bounds = new google.maps.LatLngBounds();

    markers.forEach(({ lat, lng, label, pets: locationPets }) => {
      const size = 12 + Math.round((locationPets.length / Math.max(...markers.map(m => m.pets.length), 1)) * 24);
      const marker = new google.maps.Marker({
        position: { lat, lng },
        map: googleMapRef.current,
        title: label,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: size,
          fillColor: '#b1511d',
          fillOpacity: 0.85,
          strokeColor: '#fff',
          strokeWeight: 2,
        },
        label: {
          text: String(locationPets.length),
          color: '#fff',
          fontSize: '11px',
          fontWeight: 'bold',
        },
      });

      const infoContent = `
        <div style="min-width:160px;font-family:sans-serif">
          <div style="font-weight:600;margin-bottom:4px">${label}</div>
          <div style="color:#666;font-size:12px;margin-bottom:6px">${locationPets.length} pet${locationPets.length !== 1 ? 's' : ''}</div>
          <div style="display:flex;flex-wrap:wrap;gap:4px">
            ${locationPets.slice(0, 5).map(p => `
              <button data-pet-id="${p.id}" style="font-size:11px;background:#fde8d8;color:#b1511d;border:none;border-radius:4px;padding:2px 6px;cursor:pointer">
                ${p.name}
              </button>`).join('')}
            ${locationPets.length > 5 ? `<span style="font-size:11px;color:#999">+${locationPets.length - 5} more</span>` : ''}
          </div>
        </div>`;

      const infoWindow = new google.maps.InfoWindow({ content: infoContent });

      marker.addListener('click', () => {
        markersRef.current.forEach(m => m._iw?.close());
        infoWindow.open(googleMapRef.current, marker);
        marker._iw = infoWindow;

        google.maps.event.addListenerOnce(infoWindow, 'domready', () => {
          document.querySelectorAll('[data-pet-id]').forEach(btn => {
            const pet = locationPets.find(p => p.id === btn.dataset.petId);
            if (pet) btn.addEventListener('click', () => onPetSelect?.(pet));
          });
        });
      });

      markersRef.current.push(marker);
      bounds.extend({ lat, lng });
    });

    if (markers.length === 1) {
      googleMapRef.current.setCenter({ lat: markers[0].lat, lng: markers[0].lng });
      googleMapRef.current.setZoom(8);
    } else {
      googleMapRef.current.fitBounds(bounds, 40);
    }
  }, [mapsReady, markers]);

  const noData = mapsReady && markers.length === 0;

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

      {/* Always render the map div so mapRef is mounted and Google Maps can initialize */}
      <div className="relative">
        <div ref={mapRef} style={{ height: '480px', width: '100%' }} />
        {(mapsError || !mapsReady || noData) && (
          <div className="absolute inset-0 bg-slate-50 flex items-center justify-center">
            <div className="text-center space-y-2 text-muted-foreground">
              <MapPin className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-sm">
                {mapsError ? 'Map unavailable' : noData ? 'No location data available' : 'Loading map…'}
              </p>
              {mapsError && <p className="text-xs text-slate-400">{mapsError}</p>}
              {noData && <p className="text-xs text-slate-400">Pets need a city and state to appear on the map</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
