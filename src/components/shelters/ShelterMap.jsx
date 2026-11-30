import { useMemo, useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { loadGoogleMaps } from '@/lib/googleMaps';
import { geocodeCityState } from '@/lib/geocode';

export default function ShelterMap({ shelters, pets }) {
  const navigate = useNavigate();
  const mapRef = useRef(null);
  const [geocoded, setGeocoded] = useState({});
  const [mapsReady, setMapsReady] = useState(false);

  useEffect(() => {
    loadGoogleMaps().then(() => setMapsReady(true));
  }, []);

  useEffect(() => {
    const needsGeocode = shelters.filter(s => !(s.latitude && s.longitude));
    Promise.all(
      needsGeocode.map(async (s) => {
        const query = s.address || s.shelter_name;
        const coords = await geocodeCityState(query, '');
        return [s.id, coords];
      })
    ).then(entries => {
      setGeocoded(Object.fromEntries(entries.filter(([, v]) => v)));
    });
  }, [shelters]);

  const sheltersWithCoords = useMemo(() =>
    shelters.map(s => ({
      ...s,
      _lat: s.latitude || geocoded[s.id]?.lat,
      _lng: s.longitude || geocoded[s.id]?.lng,
    })).filter(s => s._lat && s._lng),
  [shelters, geocoded]);

  const getPetCount = (shelterName) =>
    pets.filter(p => p.source === shelterName && p.adoption_status !== 'Adopted' && p.adoption_status !== 'Transferred').length;

  useEffect(() => {
    if (!mapsReady || !mapRef.current || sheltersWithCoords.length === 0) return;
    const google = window.google;

    const center = { lat: sheltersWithCoords[0]._lat, lng: sheltersWithCoords[0]._lng };
    const map = new google.maps.Map(mapRef.current, {
      center,
      zoom: 6,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });

    const bounds = new google.maps.LatLngBounds();
    sheltersWithCoords.forEach(shelter => {
      const marker = new google.maps.Marker({
        position: { lat: shelter._lat, lng: shelter._lng },
        map,
        title: shelter.shelter_name,
      });

      const count = getPetCount(shelter.shelter_name);
      const iw = new google.maps.InfoWindow({
        content: `
          <div style="min-width:160px;font-family:sans-serif">
            <strong style="font-size:13px">${shelter.shelter_name}</strong>
            <div style="font-size:12px;color:#666;margin:4px 0">🐾 ${count} pets available</div>
            <button data-shelter="${encodeURIComponent(shelter.shelter_name)}"
              style="font-size:12px;color:#2563eb;background:none;border:none;cursor:pointer;padding:0">
              View shelter →
            </button>
          </div>`,
      });

      marker.addListener('click', () => iw.open(map, marker));
      google.maps.event.addListener(iw, 'domready', () => {
        const btn = document.querySelector(`[data-shelter="${encodeURIComponent(shelter.shelter_name)}"]`);
        if (btn) btn.addEventListener('click', () => navigate(`/ShelterDetail?name=${encodeURIComponent(shelter.shelter_name)}`));
      });

      bounds.extend({ lat: shelter._lat, lng: shelter._lng });
    });

    if (sheltersWithCoords.length > 1) map.fitBounds(bounds, 40);
  }, [mapsReady, sheltersWithCoords]);

  if (sheltersWithCoords.length === 0) {
    return (
      <div className="h-96 flex items-center justify-center bg-slate-100 rounded-xl border text-muted-foreground text-sm">
        No shelters with location data available for map view.
      </div>
    );
  }

  return <div ref={mapRef} className="h-[500px] rounded-xl overflow-hidden border" />;
}
