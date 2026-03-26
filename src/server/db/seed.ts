import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { nanoid } from 'nanoid'
import { users, memes } from './schema'

const client = postgres(process.env.DATABASE_URL!, { prepare: false })
const db = drizzle(client)

async function seed() {
  console.log('Seeding...')

  // Create test user
  const [user] = await db
    .insert(users)
    .values({
      id: 'seed-user-1',
      email: 'underminer@test.com',
      name: 'The Underminer',
      image: null,
      role: 'admin',
    })
    .onConflictDoNothing()
    .returning()

  const userId = user?.id ?? 'seed-user-1'

  // Seed memes with varied aspect ratios
  const seedMemes = [
    { title: 'When the code works on first try', width: 600, height: 600 },
    { title: 'Me explaining my architecture to the team', width: 800, height: 450 },
    { title: 'The deploy at 4:59 PM on Friday', width: 500, height: 700 },
    { title: 'git push --force', width: 600, height: 400 },
    { title: 'Debugging in production', width: 700, height: 700 },
    { title: 'When someone says "it works on my machine"', width: 600, height: 800 },
    { title: 'The PR that changes 47 files', width: 800, height: 600 },
    { title: 'npm install be like', width: 500, height: 500 },
    { title: 'Tailwind classes go brrr', width: 600, height: 450 },
    { title: 'Serverless cold starts', width: 700, height: 500 },
    { title: 'When the junior pushes to main', width: 600, height: 600 },
    { title: 'The meeting that could have been an email', width: 800, height: 800 },
    { title: 'Refactoring "just one thing"', width: 500, height: 600 },
    { title: 'Stack Overflow copypaste energy', width: 600, height: 500 },
    { title: 'My code vs the code I wrote 6 months ago', width: 700, height: 400 },
    { title: 'Docker compose up and pray', width: 600, height: 700 },
    { title: 'The CSS centering struggle', width: 500, height: 500 },
    { title: 'TypeScript any speedrun', width: 800, height: 500 },
    { title: 'When the tests pass but you changed nothing', width: 600, height: 600 },
    { title: 'README.md: "coming soon"', width: 700, height: 600 },
    { title: 'The 3am hotfix', width: 600, height: 800 },
    { title: 'Code review comments be like', width: 500, height: 450 },
    { title: 'Microservices vs monolith debate', width: 800, height: 700 },
    { title: 'When the API returns 200 but the data is wrong', width: 600, height: 500 },
    { title: 'Merge conflicts on a Monday', width: 700, height: 700 },
  ]

  for (const [i, meme] of seedMemes.entries()) {
    await db
      .insert(memes)
      .values({
        slug: nanoid(11),
        submittedBy: userId,
        title: meme.title,
        r2Key: `seed/meme-${i + 1}.webp`,
        r2ThumbnailKey: `seed/thumb-${i + 1}.webp`,
        blurhash: null,
        ocrText: meme.title,
        width: meme.width,
        height: meme.height,
        upvoteCount: Math.floor(Math.random() * 500),
        commentCount: Math.floor(Math.random() * 50),
        downloadCount: Math.floor(Math.random() * 200),
        status: 'approved',
      })
      .onConflictDoNothing()
  }

  console.log(`Seeded ${seedMemes.length} memes`)
  await client.end()
}

seed().catch(console.error)
