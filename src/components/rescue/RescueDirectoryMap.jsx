import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { loadGoogleMaps } from '@/lib/googleMaps';
import { geocodeCityState } from '@/lib/geocode';

export default function RescueDirectoryMap({ rescues }) {
  const mapRef = useRef(null);
  const [geocoded, setGeocoded] = useState({});
  const [mapsReady, setMapsReady] = useState(false);

  useEffect(() => {
    loadGoogleMaps().then(() => setMapsReady(true));
  }, []);

  useEffect(() => {
    const needsGeocode = rescues.filter(r => !(r.latitude && r.longitude) && r.address);
    Promise.all(
      needsGeocode.map(async (r) => {
        const coords = await geocodeCityState(r.address, '');
        return [r.id, coords];
      })
    ).then(entries => setGeocoded(Object.fromEntries(entries.filter(([, v]) => v))));
  }, [rescues]);

  const withCoords = useMemo(() =>
    rescues.map(r => ({
      ...r,
      _lat: r.latitude || geocoded[r.id]?.lat,
      _lng: r.longitude || geocoded[r.id]?.lng,
    })).filter(r => r._lat && r._lng),
  [rescues, geocoded]);

  useEffect(() => {
    if (!mapsReady || !mapRef.current || withCoords.length === 0) return;
    const google = window.google;

    const center = { lat: withCoords[0]._lat, lng: withCoords[0]._lng };
    const map = new google.maps.Map(mapRef.current, {
      center,
      zoom: 5,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });

    const bounds = new google.maps.LatLngBounds();
    withCoords.forEach(rescue => {
      const marker = new google.maps.Marker({
        position: { lat: rescue._lat, lng: rescue._lng },
        map,
        title: rescue.name,
      });

      const logoHtml = rescue.logo_url
        ? `<img src="${rescue.logo_url}" alt="${rescue.name}" style="width:100%;height:80px;object-fit:cover;border-radius:4px;margin-bottom:8px"/>`
        : '';

      const iw = new google.maps.InfoWindow({
        content: `
          <div style="min-width:160px;font-family:sans-serif;padding:4px">
            ${logoHtml}
            <strong style="font-size:13px;color:#1e293b">${rescue.name}</strong>
            ${rescue.address ? `<div style="font-size:11px;color:#64748b;margin:2px 0">${rescue.address}</div>` : ''}
            <a href="${createPageUrl('RescueProfile')}?email=${rescue.email}"
               style="font-size:12px;color:#2563eb;font-weight:600">
              View Profile →
            </a>
          </div>`,
      });

      marker.addListener('click', () => iw.open(map, marker));
      bounds.extend({ lat: rescue._lat, lng: rescue._lng });
    });

    if (withCoords.length > 1) map.fitBounds(bounds, 40);
  }, [mapsReady, withCoords]);

  if (withCoords.length === 0) {
    return (
      <div className="text-center py-20">
        <div className="text-6xl mb-4">🗺️</div>
        <p className="text-slate-500 text-lg">No rescues with location data to display on the map.</p>
        <p className="text-slate-400 text-sm mt-1">Add an address to rescues to see them here.</p>
      </div>
    );
  }

  return <div ref={mapRef} className="rounded-xl overflow-hidden border border-slate-200 shadow-sm" style={{ height: 560 }} />;
}
