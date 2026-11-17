function toIsoString(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Public player representation.
 *
 * Deliberately allowlisted: internal MongoDB fields, session data, match
 * statistics, and username-change counters never leave the server here.
 */
export function toPublicPlayer(player) {
  if (!player) return null;

  return {
    playerId: player.playerId,
    username: player.username ?? null,
    displayName: player.displayName,
    avatarId: player.avatarId,
    createdAt: toIsoString(player.createdAt),
  };
}

/** Username availability never reveals who owns an existing username. */
export function toUsernameAvailability(username, available) {
  return {
    username,
    available: Boolean(available),
  };
}
