import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';

export default function PetMap({ pets = [], shelterLocMap = {} }) {
  const [selectedLocation, setSelectedLocation] = useState(null);

  // Group pets by city/state, falling back to shelter profile location
  const groups = useMemo(() => {
    const map = {};
    for (const pet of pets) {
      const shelterKey = (pet.rescue_name || pet.source || '').toLowerCase();
      const shelter = shelterLocMap[shelterKey] || {};
      const city = pet.rescue_city || shelter.city || pet.location || '';
      const state = pet.rescue_state || shelter.state || '';
      if (!city && !state) continue;
      const key = [city, state].filter(Boolean).join(', ').toLowerCase();
      const label = city && state ? `${city}, ${state}` : city || state;
      if (!map[key]) map[key] = { key, label, city, state, lat: shelter.lat || null, lng: shelter.lng || null, pets: [] };
      map[key].pets.push(pet);
    }
    return Object.values(map).sort((a, b) => b.pets.length - a.pets.length);
  }, [pets, shelterLocMap]);

  if (groups.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 min-h-[400px] flex items-center justify-center">
        <div className="text-center space-y-2 text-muted-foreground">
          <MapPin className="w-10 h-10 mx-auto text-slate-300" />
          <p className="text-sm">No location data available</p>
          <p className="text-xs text-slate-400">Pets need a city and state to appear on the map</p>
        </div>
      </div>
    );
  }

  // Build a static map URL with markers for each location (up to 20 — Static Maps limit per style)
  const topGroups = groups.slice(0, 20);
  const markerParams = topGroups
    .map(g => {
      // Prefer lat/lng when stored; fall back to address string
      const location = (g.lat && g.lng)
        ? `${g.lat},${g.lng}`
        : `${g.city}${g.state ? ', ' + g.state : ''}, USA`;
      // Encode only the location string, keep | and : unencoded (Static Maps API requires them)
      return `markers=color:0xb1511d|label:${String(g.pets.length).charAt(0)}|${encodeURIComponent(location)}`;
    })
    .join('&');
  const staticMapSrc = `/api/static-map?width=800&height=400&zoom=4&lat=38&lng=-96&${markerParams}`;

  const mapped = groups.reduce((n, g) => n + g.pets.length, 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 pt-4 pb-2 flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-800">Pets by Location</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Mapped by rescue organization city/state</p>
        </div>
        <span className="text-sm font-semibold bg-orange-100 text-orange-700 px-3 py-1 rounded-full">
          {mapped} of {pets.length} mapped
        </span>
      </div>

      {/* Static map image */}
      <img
        src={staticMapSrc}
        alt="Pets by location map"
        className="w-full"
        style={{ height: 400, objectFit: 'cover' }}
      />

      {/* Location list below the map */}
      <div className="px-5 py-4 border-t border-slate-100">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Locations</p>
        <div className="flex flex-wrap gap-2">
          {groups.map(g => (
            <button
              key={g.key}
              onClick={() => setSelectedLocation(selectedLocation?.key === g.key ? null : g)}
              className={`text-xs px-3 py-1.5 rounded-full font-medium transition ${
                selectedLocation?.key === g.key
                  ? 'bg-orange-600 text-white'
                  : 'bg-orange-50 text-orange-700 hover:bg-orange-100'
              }`}
            >
              {g.label} ({g.pets.length})
            </button>
          ))}
        </div>

        {selectedLocation && (
          <div className="mt-4 p-3 bg-slate-50 rounded-lg">
            <p className="text-xs font-semibold text-slate-700 mb-2">{selectedLocation.label}</p>
            <div className="flex flex-wrap gap-1.5">
              {selectedLocation.pets.slice(0, 10).map(p => (
                <span key={p.id} className="text-xs bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full">{p.name}</span>
              ))}
              {selectedLocation.pets.length > 10 && (
                <span className="text-xs text-slate-500">+{selectedLocation.pets.length - 10} more</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
