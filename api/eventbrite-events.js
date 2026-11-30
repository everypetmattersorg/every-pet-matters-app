export default async function handler(req, res) {
  const apiKey = process.env.EVENTBRITE_API_KEY;
  const organizerId = process.env.EVENTBRITE_ORGANIZER_ID;

  if (!apiKey || !organizerId) {
    return res.status(500).json({ error: 'EVENTBRITE_API_KEY and EVENTBRITE_ORGANIZER_ID must be set' });
  }

  try {
    const url = `https://www.eventbriteapi.com/v3/organizers/${organizerId}/events/?status=live&order_by=start_asc&expand=venue,logo&time_filter=current_future`;
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!response.ok) {
      const err = await response.text();
      return res.status(response.status).json({ error: err });
    }

    const data = await response.json();

    const events = (data.events || []).map(e => ({
      id: e.id,
      name: e.name?.text || '',
      description: e.description?.text?.slice(0, 200) || e.summary || '',
      url: e.url,
      start: e.start?.local,
      end: e.end?.local,
      timezone: e.start?.timezone,
      image: e.logo?.url || null,
      venue: e.venue ? {
        name: e.venue.name,
        city: e.venue.address?.city,
        state: e.venue.address?.region,
        address: e.venue.address?.localized_address_display,
      } : null,
      is_free: e.is_free,
      is_online: e.online_event,
    }));

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate');
    return res.status(200).json({ events });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
