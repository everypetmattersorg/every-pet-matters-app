export default function RescueMap({ latitude, longitude, rescueName, address }) {
  if (!latitude || !longitude) {
    return (
      <div className="w-full h-80 bg-slate-100 rounded-2xl flex items-center justify-center">
        <p className="text-slate-500">Location not available</p>
      </div>
    );
  }

  const params = new URLSearchParams({
    lat: latitude,
    lng: longitude,
    width: 800,
    height: 320,
    zoom: 15,
    ...(rescueName ? { name: rescueName } : {}),
  });
  const src = `/api/static-map?${params}`;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

  return (
    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="block">
      <img
        src={src}
        alt={rescueName ? `Map showing location of ${rescueName}` : 'Location map'}
        className="w-full h-80 rounded-2xl overflow-hidden border border-slate-200 object-cover"
      />
    </a>
  );
}
