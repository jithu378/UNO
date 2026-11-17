import mongoose from 'mongoose';

/**
 * Opaque, server-side sessions.
 *
 * Only a SHA-256 hash of the token is stored. `tokenHash` is `select: false` so
 * it can never leak through accidental serialization. Anonymous sessions carry
 * an `expiresAt` date for TTL cleanup; player sessions have `expiresAt: null`
 * and are never removed by inactivity.
 */
const sessionSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    playerObjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Player',
      default: null,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'sessions',
    toJSON: {
      transform: (_document, value) => {
        // Defense in depth: even a session document must never serialize its
        // token hash. `select: false` already keeps it out of queries.
        delete value.tokenHash;
        return value;
      },
    },
  },
);

// TTL cleanup for abandoned anonymous sessions only. Documents with a null or
// missing expiresAt (player sessions) are never expired by MongoDB.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = mongoose.models.Session ?? mongoose.model('Session', sessionSchema);
