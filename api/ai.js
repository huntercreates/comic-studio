const KEY = process.env.GEMINI_API_KEY;
const APP = process.env.APP_KEY;
const TEXT_MODEL = process.env.TEXT_MODEL || 'gemini-3.6-flash';
const IMAGE_MODEL = process.env.IMAGE_MODEL || 'gemini-3.1-flash-image';
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

function parts(prompt, images) {
  const p = [{ text: prompt }];
  for (const u of images || []) {
    const m = /^data:(.+?);base64,(.+)$/.exec(u || '');
    if (m) p.push({ inline_data: { mime_type: m[1], data: m[2] } });
  }
  return p;
}

async function gem(model, body) {
  const r = await fetch(BASE + model + ':generateContent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) {
    const e = new Error((d.error && d.error.message) || 'Gemini error ' + r.status);
    e.status = r.status;
    throw e;
  }
  return d;
}

const firstParts = (d) =>
  (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!APP || req.headers['x-app-key'] !== APP) return res.status(401).json({ error: 'Wrong or missing app key' });
  if (!KEY) return res.status(500).json({ error: 'GEMINI_API_KEY is not set on the server' });
  const { action, prompt, images } = req.body || {};
  if (!prompt) return res.status(400).json({ error: 'Missing prompt' });
  try {
    if (action === 'image') {
      const text =
        'Draw this as one comic panel. Match every attached reference image exactly for that character\'s face, hair, build, and outfit. Do not add any text or lettering.\n\n' +
        prompt;
      const d = await gem(IMAGE_MODEL, {
        contents: [{ parts: parts(text, images) }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      });
      const im = firstParts(d).map((p) => p.inlineData || p.inline_data).find(Boolean);
      if (!im) return res.status(502).json({ error: 'The model returned no image. A safety filter may have blocked it.' });
      return res.status(200).json({
        image: 'data:' + (im.mimeType || im.mime_type || 'image/png') + ';base64,' + im.data,
      });
    }
    const d = await gem(TEXT_MODEL, {
      contents: [{ parts: parts(prompt, images) }],
      generationConfig: action === 'json' ? { responseMimeType: 'application/json' } : undefined,
    });
    const text = firstParts(d).map((p) => p.text || '').join('');
    return res.status(200).json({ text });
  } catch (e) {
    return res.status(e.status === 429 ? 429 : 500).json({ error: e.message });
  }
};
