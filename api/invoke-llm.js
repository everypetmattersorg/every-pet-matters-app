import { getCaller, visitorKey, underLimit, HOUR, DAY } from './_lib/guard.js';

// Visitors get enough for the chatbot and photo matching; everyone's visits together have a daily cap
const USER_HOURLY = 60;
const VISITOR_HOURLY = 20;
const ALL_VISITORS_DAILY = 500;
const MAX_PROMPT = { user: 300000, visitor: 60000 };
const TOO_MANY = { error: 'Too many AI requests. Please try again later.' };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end('Method not allowed');

  const { prompt, response_json_schema, file_urls } = req.body || {};
  if (!prompt || typeof prompt !== 'string') return res.status(400).json({ error: 'prompt is required' });

  const caller = await getCaller(req);
  if (prompt.length > (caller ? MAX_PROMPT.user : MAX_PROMPT.visitor)) return res.status(413).json({ error: 'prompt is too long' });

  // Only photos uploaded to our own storage
  const uploads = `${process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL}/storage/v1/object/public/uploads/`;
  if (file_urls && (!Array.isArray(file_urls) || file_urls.length > 4 || !file_urls.every((u) => typeof u === 'string' && u.startsWith(uploads)))) {
    return res.status(400).json({ error: 'file_urls must be photos uploaded to this site' });
  }

  if (caller) {
    if (!(await underLimit(`ai:${caller.id}`, USER_HOURLY, HOUR, { allowOnError: true }))) return res.status(429).json(TOO_MANY);
  } else {
    if (!(await underLimit(`ai:${visitorKey(req)}`, VISITOR_HOURLY, HOUR))) return res.status(429).json(TOO_MANY);
    if (!(await underLimit('ai:all-visitors', ALL_VISITORS_DAILY, DAY))) return res.status(429).json(TOO_MANY);
  }

  const systemPrompt = response_json_schema
    ? 'You are a helpful assistant. Respond with valid JSON only — no markdown, no explanation, just the JSON object.'
    : 'You are a helpful assistant.';

  const userContent = [];
  if (file_urls?.length) {
    for (const url of file_urls) {
      userContent.push({ type: 'image', source: { type: 'url', url } });
    }
  }
  userContent.push({ type: 'text', text: prompt });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured in Vercel environment' });
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5',
        max_tokens: 1024,
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      console.error('invoke-llm error:', err);
      return res.status(502).json({ error: 'The AI service had a problem. Please try again.' });
    }

    const data = await response.json();
    const text = data.content?.[0]?.text ?? '';

    if (response_json_schema) {
      try {
        return res.status(200).json({ result: JSON.parse(text) });
      } catch {
        return res.status(200).json({ result: text });
      }
    }

    return res.status(200).json({ result: text });
  } catch (err) {
    console.error('invoke-llm error:', err.message, err.cause ?? '');
    return res.status(500).json({ error: 'The AI service had a problem. Please try again.' });
  }
}
