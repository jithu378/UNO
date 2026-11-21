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

/**
 * Authenticated account representation.
 *
 * This is the only player payload that may contain date of birth. It is used
 * exclusively by routes that identify the player from their own session, never
 * by public player, room, or multiplayer responses.
 */
export function toAccountPlayer(player) {
  if (!player) return null;

  return {
    ...toPublicPlayer(player),
    dob: player.dob ?? null,
  };
}

/** Username availability never reveals who owns an existing username. */
export function toUsernameAvailability(username, available) {
  return {
    username,
    available: Boolean(available),
  };
}
