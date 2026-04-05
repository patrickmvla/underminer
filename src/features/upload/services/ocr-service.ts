/**
 * OCR text extraction — deferred, not in the upload hot path.
 *
 * Architecture decision: OCR runs asynchronously after upload via one of:
 * - Vercel Cron polling pending memes → Cloudflare Workers AI REST API
 * - R2 event notification → Cloudflare Queue → Consumer Worker → Workers AI
 *
 * Model: @cf/meta/llama-3.2-11b-vision-instruct
 * Free tier: ~1,100 meme analyses/day (10,000 Neurons/day)
 *
 * Why not Tesseract.js:
 * - 30MB WASM binary exceeds Vercel Hobby 50MB function limit
 * - 3-8s cold start + 10s Vercel timeout = unviable
 * - Poor accuracy on meme fonts (Impact, distorted, deep-fried)
 * - No production meme platform uses it (Imgur, Reddit don't do OCR at all)
 *
 * Why Workers AI:
 * - Runs on Cloudflare GPU, no Vercel constraints
 * - Vision LLM understands context (can infer distorted text)
 * - Already in our Cloudflare account (R2)
 * - $0/month at low volume
 */

const WORKERS_AI_URL = `https://api.cloudflare.com/client/v4/accounts/${process.env.R2_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`

export async function extractTextViaWorkersAI(
  imageBuffer: Buffer,
): Promise<string> {
  try {
    const base64 = imageBuffer.toString('base64')

    const res = await fetch(WORKERS_AI_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.CF_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: `data:image/webp;base64,${base64}` },
              },
              {
                type: 'text',
                text: 'Extract all text visible in this image. Return only the text exactly as it appears. If no text is visible, return an empty string.',
              },
            ],
          },
        ],
      }),
    })

    if (!res.ok) {
      console.warn(`[OCR] Workers AI returned ${res.status}`)
      return ''
    }

    const data = (await res.json()) as { result?: { response?: string } }
    return data.result?.response?.trim() || ''
  } catch {
    console.warn('[OCR] Workers AI call failed, continuing without text')
    return ''
  }
}
