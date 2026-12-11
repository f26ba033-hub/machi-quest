// Vercel Serverless Function: APIキーを隠してGeminiを呼び出す中継
const hits = new Map();
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'GEMINI_API_KEY が未設定です' });
  const ip = (req.headers['x-forwarded-for'] || 'x').split(',')[0];
  const now = Date.now(), h = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  if (h.length >= 80) return res.status(429).json({ error: '回数制限(1時間80回)' });
  h.push(now); hits.set(ip, h);
  const { prompt, image, json } = req.body || {};
  if (!prompt || prompt.length > 40000) return res.status(400).json({ error: 'bad prompt' });
  const parts = [{ text: prompt }];
  if (image && image.length < 1.5e6) parts.push({ inline_data: { mime_type: 'image/jpeg', data: image } });
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: json ? { responseMimeType: 'application/json' } : {}
      })
    });
    const d = await r.json();
    const text = d?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    if (!text) return res.status(502).json({ error: d?.error?.message || 'empty' });
    res.json({ text });
  } catch (e) { res.status(502).json({ error: String(e) }); }
}
