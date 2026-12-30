import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const auth = req.headers.get('Authorization')
  if (!auth) return json({ error: 'Sign in before generating a board.' }, 401)
  const apiKey = Deno.env.get('OPENAI_API_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  if (!apiKey || !serviceKey || !supabaseUrl) return json({ error: 'Generation is not configured. Set OPENAI_API_KEY and Supabase Edge Function secrets.' }, 503)

  const client = createClient(supabaseUrl, serviceKey)
  const token = auth.replace(/^Bearer\s+/i, '')
  const { data: { user }, error: authError } = await client.auth.getUser(token)
  if (authError || !user) return json({ error: 'Your session expired. Sign in again.' }, 401)
  let payload: { goals?: { category: string; text: string; deadline?: string }[]; dream?: string; aesthetic?: string }
  try { payload = await req.json() } catch { return json({ error: 'Request body must be JSON.' }, 400) }
  if (!Array.isArray(payload.goals) || payload.goals.length < 1 || payload.goals.length > 12) return json({ error: 'Provide between 1 and 12 goals.' }, 400)

  try {
    const descriptions = payload.goals.map((g) => `${g.category}: ${g.text}${g.deadline ? ` (target ${g.deadline})` : ''}`)
    const textResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini', temperature: 0.8, response_format: { type: 'json_object' }, messages: [
        { role: 'system', content: 'Write a concise, warm, first-person affirmation for each user goal. Return JSON only as {"affirmations":["..."]} in the same order. Avoid guarantees and make each affirmation specific to its goal.' },
        { role: 'user', content: JSON.stringify({ goals: descriptions, dreamLife: payload.dream, aesthetic: payload.aesthetic }) }
      ] })
    })
    if (!textResponse.ok) throw new Error(`Affirmation generation failed (${textResponse.status}).`)
    const textData = await textResponse.json()
    const affirmations: string[] = JSON.parse(textData.choices?.[0]?.message?.content || '{}').affirmations || []
    const items = await Promise.all(payload.goals.map(async (goal, index) => {
      const imageResponse = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gpt-image-1', size: '1024x1024', quality: 'medium', n: 1, output_format: 'png', prompt: `Create a tasteful, photorealistic editorial lifestyle photograph for a personal 2027 vision board. Depict this specific aspiration: ${goal.text}. Category: ${goal.category}. Target timing: ${goal.deadline || 'open-ended'}. Dream-life context: ${payload.dream || 'a fulfilling, balanced life'}. Visual mood: ${payload.aesthetic || 'Pinterest Aesthetic'}. Use natural light and a composed, premium magazine look. Show a specific believable scene that represents this goal. No text, lettering, logos, borders or collage layout.` })
      })
      if (!imageResponse.ok) throw new Error(`Image generation failed for goal ${index + 1} (${imageResponse.status}).`)
      const imageData = await imageResponse.json()
      const raw = imageData.data?.[0]?.b64_json
      if (!raw) throw new Error(`Image provider returned no image for goal ${index + 1}.`)
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))
      const path = `${user.id}/${crypto.randomUUID()}.png`
      const { error: uploadError } = await client.storage.from('vision-images').upload(path, bytes, { contentType: 'image/png', upsert: false })
      if (uploadError) throw new Error(`Could not store image ${index + 1}: ${uploadError.message}`)
      const { data: signed, error: signedError } = await client.storage.from('vision-images').createSignedUrl(path, 60 * 60 * 24 * 365)
      if (signedError || !signed?.signedUrl) throw new Error(`Could not prepare generated image ${index + 1}.`)
      return { image_url: signed.signedUrl, affirmation: affirmations[index] || 'I am taking a meaningful step toward the life I want.' }
    }))
    return json({ items })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Generation failed. Please try again.' }, 502)
  }
})
