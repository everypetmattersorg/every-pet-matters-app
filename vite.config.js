import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import path from 'path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [
      react(),
      {
        name: 'api-dev-middleware',
        configureServer(server) {
          // Runs api/walks.js locally. Needs SUPABASE_SERVICE_ROLE_KEY in .env.local
          // (and RESEND_API_KEY / TWILIO_* if you want real messages in dev).
          server.middlewares.use('/api/walks', async (req, res) => {
            for (const [k, v] of Object.entries(env)) if (!(k in process.env)) process.env[k] = v;
            let raw = '';
            for await (const chunk of req) raw += chunk;
            req.url = `/api/walks${req.url === '/' ? '' : req.url}`;
            req.query = Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
            req.body = raw ? JSON.parse(raw) : {};
            res.status = (code) => { res.statusCode = code; return res; };
            res.json = (obj) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); return res; };
            const mod = await server.ssrLoadModule('/api/walks.js');
            await mod.default(req, res);
          });
          server.middlewares.use('/api/maps-config', (req, res) => {
            const key = env.GOOGLE_MAPS_API_KEY;
            if (!key) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: 'GOOGLE_MAPS_API_KEY not set in .env.local' }));
            } else {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ key }));
            }
          });
          server.middlewares.use('/api/eventbrite-events', async (req, res) => {
            const apiKey = env.EVENTBRITE_API_KEY;
            const organizerId = env.EVENTBRITE_ORGANIZER_ID;
            if (!apiKey || !organizerId) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'EVENTBRITE_API_KEY and EVENTBRITE_ORGANIZER_ID must be set in .env.local' }));
              return;
            }
            try {
              const url = `https://www.eventbriteapi.com/v3/organizers/${organizerId}/events/?status=live&order_by=start_asc&expand=venue,logo&time_filter=current_future`;
              const response = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
              const data = await response.json();
              const events = (data.events || []).map(e => ({
                id: e.id, name: e.name?.text || '', description: e.description?.text?.slice(0, 200) || e.summary || '',
                url: e.url, start: e.start?.local, end: e.end?.local, timezone: e.start?.timezone,
                image: e.logo?.url || null,
                venue: e.venue ? { name: e.venue.name, city: e.venue.address?.city, state: e.venue.address?.region, address: e.venue.address?.localized_address_display } : null,
                is_free: e.is_free, is_online: e.online_event,
              }));
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ events }));
            } catch (err) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message }));
            }
          });
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  };
});
