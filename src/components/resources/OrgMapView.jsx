import { useEffect, useRef } from 'react';
import { loadGoogleMaps } from '@/lib/googleMaps';

export default function OrgMapView({ orgs }) {
  const mapRef = useRef(null);

  useEffect(() => {
    const withCoords = orgs.filter(o => o.latitude && o.longitude);
    if (!mapRef.current) return;

    loadGoogleMaps().then((google) => {
      const center = withCoords.length > 0
        ? { lat: parseFloat(withCoords[0].latitude), lng: parseFloat(withCoords[0].longitude) }
        : { lat: 39.5, lng: -98.35 };
      const zoom = withCoords.length > 0 ? 10 : 4;

      const map = new google.maps.Map(mapRef.current, {
        center,
        zoom,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });

      withCoords.forEach(org => {
        const marker = new google.maps.Marker({
          position: { lat: parseFloat(org.latitude), lng: parseFloat(org.longitude) },
          map,
          title: org.org_name || org.title,
        });

        const services = (org.org_services || [])
          .map(s => `<span style="font-size:11px;background:#f3e8ff;color:#7c3aed;padding:2px 6px;border-radius:4px">${s}</span>`)
          .join('');

        const iw = new google.maps.InfoWindow({
          content: `
            <div style="min-width:180px;font-family:sans-serif">
              <strong style="font-size:14px">${org.org_name || org.title || ''}</strong>
              ${org.org_address ? `<div style="font-size:11px;color:#666;margin-top:2px">${org.org_address}</div>` : ''}
              ${org.org_city ? `<div style="font-size:11px;color:#666">${org.org_city}, ${org.org_state}</div>` : ''}
              ${org.org_phone ? `<div style="font-size:11px;color:#444;margin-top:4px">📞 ${org.org_phone}</div>` : ''}
              ${org.org_website ? `<a href="${org.org_website}" target="_blank" style="font-size:11px;color:#7c3aed;display:block;margin-top:4px">Visit website</a>` : ''}
              ${services ? `<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:6px">${services}</div>` : ''}
            </div>`,
        });
        marker.addListener('click', () => iw.open(map, marker));
      });

      if (withCoords.length > 1) {
        const bounds = new google.maps.LatLngBounds();
        withCoords.forEach(o => bounds.extend({ lat: parseFloat(o.latitude), lng: parseFloat(o.longitude) }));
        map.fitBounds(bounds, 40);
      }
    });
  }, [orgs]);

  return (
    <div ref={mapRef} className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm" style={{ height: 400 }} />
  );
}
