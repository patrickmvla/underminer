import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  integer,
  pgEnum,
  uniqueIndex,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'

// ─── Enums ───────────────────────────────────────────────

export const userRoleEnum = pgEnum('user_role', ['user', 'admin'])
export const memeStatusEnum = pgEnum('meme_status', [
  'pending',
  'approved',
  'rejected',
])

// ─── Users ───────────────────────────────────────────────
// Better Auth generates its own string IDs (not UUIDs)

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  image: text('image'),
  emailVerified: boolean('email_verified').notNull().default(false),
  role: userRoleEnum('role').notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

// ─── Sessions (Better Auth) ─────────────────────────────

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

// ─── Accounts (OAuth providers) ─────────────────────────

export const accounts = pgTable('accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  password: text('password'),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
    withTimezone: true,
  }),
  scope: text('scope'),
  idToken: text('id_token'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

// ─── Verification (Better Auth) ─────────────────────────

export const verifications = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

// ─── Memes ───────────────────────────────────────────────

export const memes = pgTable('memes', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  submittedBy: text('submitted_by')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title'),
  r2Key: text('r2_key').notNull(),
  r2ThumbnailKey: text('r2_thumbnail_key').notNull(),
  blurhash: text('blurhash'),
  ocrText: text('ocr_text'),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  upvoteCount: integer('upvote_count').notNull().default(0),
  commentCount: integer('comment_count').notNull().default(0),
  downloadCount: integer('download_count').notNull().default(0),
  status: memeStatusEnum('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

// ─── Comments ────────────────────────────────────────────

export const comments = pgTable('comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  memeId: uuid('meme_id')
    .notNull()
    .references(() => memes.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  parentId: uuid('parent_id').references((): AnyPgColumn => comments.id, { onDelete: 'set null' }),
  content: text('content').notNull(),
  depth: integer('depth').notNull().default(0),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

// ─── Upvotes ─────────────────────────────────────────────

export const upvotes = pgTable(
  'upvotes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    memeId: uuid('meme_id')
      .notNull()
      .references(() => memes.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('upvotes_meme_user_idx').on(table.memeId, table.userId),
  ],
)

// ─── Downloads ───────────────────────────────────────────

export const downloads = pgTable('downloads', {
  id: uuid('id').primaryKey().defaultRandom(),
  memeId: uuid('meme_id')
    .notNull()
    .references(() => memes.id, { onDelete: 'cascade' }),
  ipHash: text('ip_hash'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// ─── Relations ───────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  memes: many(memes),
  comments: many(comments),
  upvotes: many(upvotes),
}))

export const memesRelations = relations(memes, ({ one, many }) => ({
  author: one(users, { fields: [memes.submittedBy], references: [users.id] }),
  comments: many(comments),
  upvotes: many(upvotes),
  downloads: many(downloads),
}))

export const commentsRelations = relations(comments, ({ one, many }) => ({
  meme: one(memes, { fields: [comments.memeId], references: [memes.id] }),
  user: one(users, { fields: [comments.userId], references: [users.id] }),
  parent: one(comments, { fields: [comments.parentId], references: [comments.id], relationName: 'replies' }),
  replies: many(comments, { relationName: 'replies' }),
}))

export const upvotesRelations = relations(upvotes, ({ one }) => ({
  meme: one(memes, { fields: [upvotes.memeId], references: [memes.id] }),
  user: one(users, { fields: [upvotes.userId], references: [users.id] }),
}))

export const downloadsRelations = relations(downloads, ({ one }) => ({
  meme: one(memes, { fields: [downloads.memeId], references: [memes.id] }),
}))
