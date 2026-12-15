import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { lines } from '../src/lines.js'

if (!process.env.ELEVENLABS_API_KEY) throw Error('Use npm run audio with a local .env file')
const client = new ElevenLabsClient()
mkdirSync('public/audio', { recursive: true })
const jobs = {
  theme: () =>
    client.music.compose({
      prompt:
        'Instrumental snowboarding game theme. Spacious uplifting melodic electronica with a warm rounded pulsing bass, chiming delayed electric guitar, shimmering piano, widescreen airy pads and a crisp organic breakbeat. The rush of floating down alpine powder in bright sunshine. 120 BPM, thirty two bars, seamless loop, no vocals.',
      musicLengthMs: 64000,
      forceInstrumental: true,
      modelId: 'music_v2_5',
    }),
}
for (const [name, durationSeconds, text] of [
  [
    'snow',
    6,
    'Close foley, continuous fast snowboard carving through soft snow, crisp crystalline hiss and scraping powder.',
  ],
  [
    'air',
    12,
    'Soft continuous mountain breeze blowing through pine branches in the snowy Alps, peaceful outdoor natural ambience.',
  ],
  [
    'cable',
    7,
    'Continuous gentle mechanical whir of a ski chairlift cable rolling smoothly through pulleys with occasional metallic clacking.',
  ],
  ['cafe', 10, 'Bustling European alpine cafe, quiet crowd murmur and soft clinks of cutlery and ceramic cups.'],
  [
    'road',
    7,
    'Interior of a small car driving steadily along a mountain road, soft engine rumble and tires on slush.',
  ],
  ['land', 1, 'One solid snowboard landing on crunchy powder with a short soft spray of snow, close foley.'],
])
  jobs[name] = () =>
    client.textToSoundEffects.convert({
      text,
      durationSeconds,
      loop: name !== 'land',
      modelId: 'eleven_text_to_sound_v3',
    })
for (const [key, pair] of Object.entries(lines))
  pair.forEach((text, i) => {
    const languageCode = i ? 'fr' : 'it'
    jobs[key + i] = () =>
      client.textToSpeech.convert(
        ['tickets', 'hut', 'food'].includes(key) ? 'EXAVITQu4vr4xnSDxMaL' : 'JBFqnCBsd6RMkjVDRZzb',
        { text, modelId: 'eleven_v4', languageCode },
      )
  })
for (const [name, run] of Object.entries(jobs)) {
  const path = 'public/audio/' + name + '.mp3'
  if (existsSync(path) || (process.argv.length > 2 && !process.argv.slice(2).includes(name))) continue
  try {
    const response = await run(),
      parts = []
    for await (const bytes of response) parts.push(bytes)
    const audio = Buffer.concat(parts)
    if (audio.length < 500) throw Error('Empty response')
    writeFileSync(path, audio)
    console.log(name, audio.length)
  } catch (e) {
    console.error(name, e.statusCode, e.body?.detail?.status || e.name)
    process.exitCode = 1
    if ([401, 402, 403, 429].includes(e.statusCode)) break
  }
}
