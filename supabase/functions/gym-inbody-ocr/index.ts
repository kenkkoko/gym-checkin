// Reads an InBody result sheet with a vision model and returns the numbers as JSON.
// Secrets (set one): ANTHROPIC_API_KEY or GEMINI_API_KEY. Optional: OCR_MODEL.
// The caller must be signed in; Supabase checks the JWT before this runs.
const PROMPT = `You read an InBody body-composition result sheet. Reply with JSON only, no prose:
{"measured_on":"YYYY-MM-DD or null","device":"model name or null","weight_kg":number|null,"smm_kg":number|null,
"body_fat_kg":number|null,"pbf_pct":number|null,"bmi":number|null,"score":number|null,"visceral_level":number|null,
"bmr_kcal":number|null,"whr":number|null}
Use the measured value for this test, not the normal range. If a value is not printed, use null.`

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function withAnthropic(key: string, images: string[]) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('OCR_MODEL') || 'claude-sonnet-5-5',
      max_tokens: 600,
      messages: [{ role: 'user', content: [
        ...images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
        { type: 'text', text: PROMPT },
      ] }],
    }),
  })
  if (!res.ok) throw new Error(`model ${res.status}`)
  const out = await res.json()
  return out.content?.find((c: { type: string }) => c.type === 'text')?.text ?? ''
}

async function withGemini(key: string, images: string[]) {
  const model = Deno.env.get('OCR_MODEL') || 'gemini-2.5-flash'
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [...images.map(data => ({ inline_data: { mime_type: 'image/jpeg', data } })), { text: PROMPT }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  })
  if (!res.ok) throw new Error(`model ${res.status}`)
  const out = await res.json()
  return out.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const anthropic = Deno.env.get('ANTHROPIC_API_KEY')
  const gemini = Deno.env.get('GEMINI_API_KEY')
  if (!anthropic && !gemini) return json({ error: 'OCR is not set up' }, 503)

  let images: string[] = []
  try { images = (await req.json()).images } catch { /* handled below */ }
  if (!Array.isArray(images) || !images.length || images.length > 2) return json({ error: 'send 1 or 2 images' }, 400)
  if (images.some(i => typeof i !== 'string' || i.length > 7_000_000)) return json({ error: 'image too large' }, 413)

  try {
    const text = anthropic ? await withAnthropic(anthropic, images) : await withGemini(gemini!, images)
    const match = text.match(/\{[\s\S]*\}/)
    return json(match ? JSON.parse(match[0]) : {})
  } catch (err) {
    return json({ error: String(err instanceof Error ? err.message : err) }, 502)
  }
})
