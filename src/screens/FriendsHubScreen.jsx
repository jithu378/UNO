import { useState } from 'react';
import { getProfileAvatarUrl } from '../data/profileAvatars.js';
import './FriendsHubScreen.css';

function CardSymbolPattern() {
  return (
    <div className="friends-hub__pattern" aria-hidden="true">
      <span>⊘</span>
      <span>↻</span>
      <span>+2</span>
      <span>✦</span>
      <span>↻</span>
      <span>+2</span>
    </div>
  );
}

function SectionHeading({ id, children }) {
  return (
    <div className="friends-hub__section-heading">
      <span className="friends-hub__heading-mark" aria-hidden="true" />
      <h2 id={id}>{children}</h2>
    </div>
  );
}

function EmptyState({ kind, title, description, compact = false }) {
  return (
    <div className={`friends-hub__empty-state${compact ? ' friends-hub__empty-state--compact' : ''}`}>
      <span className="friends-hub__empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false">
          {kind === 'search' ? (
            <>
              <circle cx="10.8" cy="10.8" r="6.3" />
              <path d="m15.4 15.4 4.1 4.1" />
            </>
          ) : kind === 'requests' ? (
            <>
              <circle cx="9" cy="8" r="3" />
              <path d="M3.5 19v-1.2A4.8 4.8 0 0 1 8.3 13h1.4a4.8 4.8 0 0 1 4.8 4.8V19zM16 7h5m-2.5-2.5v5" />
            </>
          ) : (
            <>
              <circle cx="9" cy="8" r="3" />
              <path d="M3.5 19v-1.2A4.8 4.8 0 0 1 8.3 13h1.4a4.8 4.8 0 0 1 4.8 4.8V19zM16 11a3 3 0 1 0 0-6" />
            </>
          )}
        </svg>
      </span>
      <div className="friends-hub__empty-copy">
        <p className="friends-hub__empty-title">{title}</p>
        <p className="friends-hub__empty-description">{description}</p>
      </div>
    </div>
  );
}

function FriendAvatar({ person }) {
  const avatarUrl = person.avatarUrl || getProfileAvatarUrl(person.avatarId);

  return (
    <span className="friends-hub__avatar" aria-hidden="true">
      {avatarUrl ? (
        <img src={avatarUrl} alt="" draggable={false} />
      ) : (
        <svg viewBox="0 0 40 40" focusable="false">
          <circle cx="20" cy="14" r="7" />
          <path d="M7.5 34c.8-7.1 5.4-11.2 12.5-11.2S31.7 26.9 32.5 34v1.5h-25z" />
        </svg>
      )}
    </span>
  );
}

function PersonIdentity({ person }) {
  const displayName = person.displayName || person.nickname;
  const username = typeof person.username === 'string'
    ? person.username.trim().replace(/^@/, '')
    : '';
  const playerId = !displayName && !username ? person.playerId : '';

  return (
    <span className="friends-hub__identity">
      {displayName && <span className="friends-hub__display-name">{displayName}</span>}
      {username && <span className="friends-hub__username">@{username}</span>}
      {playerId && <span className="friends-hub__username">{playerId}</span>}
      {typeof person.isOnline === 'boolean' && (
        <span className={`friends-hub__presence${person.isOnline ? ' friends-hub__presence--online' : ''}`}>
          <span aria-hidden="true" />
          {person.isOnline ? 'Online' : 'Offline'}
        </span>
      )}
    </span>
  );
}

function FriendCard({ friend, onInvite, onRemove }) {
  return (
    <li className="friends-hub__person-card">
      <FriendAvatar person={friend} />
      <PersonIdentity person={friend} />
      <div className="friends-hub__person-actions">
        {onInvite && (
          <button type="button" className="friends-hub__action friends-hub__action--invite" onClick={() => onInvite(friend.id || friend.playerId)}>
            Invite
          </button>
        )}
        {onRemove && (
          <button type="button" className="friends-hub__action friends-hub__action--remove" onClick={() => onRemove(friend.id || friend.playerId)}>
            Remove
          </button>
        )}
      </div>
    </li>
  );
}

function RequestCard({ request, direction, onAccept, onReject, onCancel }) {
  return (
    <li className="friends-hub__person-card friends-hub__person-card--request">
      <FriendAvatar person={request} />
      <PersonIdentity person={request} />
      <div className="friends-hub__person-actions">
        {direction === 'incoming' && onAccept && (
          <button type="button" className="friends-hub__action friends-hub__action--invite" onClick={() => onAccept(request.id || request.playerId)}>
            Accept
          </button>
        )}
        {direction === 'incoming' && onReject && (
          <button type="button" className="friends-hub__action friends-hub__action--remove" onClick={() => onReject(request.id || request.playerId)}>
            Reject
          </button>
        )}
        {direction === 'outgoing' && onCancel && (
          <button type="button" className="friends-hub__action friends-hub__action--remove" onClick={() => onCancel(request.id || request.playerId)}>
            Cancel
          </button>
        )}
      </div>
    </li>
  );
}

function RequestGroup({ title, emptyDescription, requests, direction, onAccept, onReject, onCancel }) {
  return (
    <section className="friends-hub__request-group" aria-label={title}>
      <h3>{title}</h3>
      {requests.length ? (
        <ul className="friends-hub__people-list">
          {requests.map((request, index) => (
            <RequestCard
              key={request.id || request.playerId || request.username || `${direction}-${index}`}
              request={request}
              direction={direction}
              onAccept={onAccept}
              onReject={onReject}
              onCancel={onCancel}
            />
          ))}
        </ul>
      ) : (
        <EmptyState kind="requests" title={direction === 'incoming' ? 'No incoming requests' : 'No outgoing requests'} description={emptyDescription} compact />
      )}
    </section>
  );
}

export default function FriendsHubScreen({
  onBack,
  friends = [],
  incomingRequests = [],
  outgoingRequests = [],
  onSearch,
  onAcceptRequest,
  onRejectRequest,
  onCancelRequest,
  onInviteFriend,
  onRemoveFriend,
}) {
  const [searchValue, setSearchValue] = useState('');
  const [searchFeedback, setSearchFeedback] = useState('');
  const visibleFriends = friends.slice(0, 10);

  const handleSearch = (event) => {
    event.preventDefault();
    const query = searchValue.trim();

    if (!query) {
      setSearchFeedback('Enter a username or Player ID to search.');
      return;
    }

    if (!onSearch) {
      setSearchFeedback('Friend search is currently unavailable.');
      return;
    }

    onSearch(query);
  };

  return (
    <main className="friends-hub" aria-label="Friends">
      <CardSymbolPattern />
      <header className="friends-hub__header">
        <button type="button" className="friends-hub__back" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="m14.5 5-7 7 7 7" />
          </svg>
          <span>Back to Home</span>
        </button>
        <h1>Friends</h1>
      </header>

      <div className="friends-hub__content">
        <section className="friends-hub__panel friends-hub__find" aria-labelledby="friends-hub-find-title">
          <SectionHeading id="friends-hub-find-title">Find Friends</SectionHeading>
          <form className="friends-hub__search-form" onSubmit={handleSearch}>
            <label className="visually-hidden" htmlFor="friends-hub-search">Search by username or Player ID</label>
            <div className="friends-hub__search-control">
              <input
                id="friends-hub-search"
                type="text"
                value={searchValue}
                onChange={(event) => {
                  setSearchValue(event.target.value);
                  setSearchFeedback('');
                }}
                placeholder="Enter username or Player ID"
                autoComplete="off"
                spellCheck="false"
              />
              <button type="submit" className="friends-hub__search-button" aria-label="Search">
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <circle cx="10.8" cy="10.8" r="6.3" />
                  <path d="m15.4 15.4 4.1 4.1" />
                </svg>
              </button>
            </div>
          </form>
          <div className="friends-hub__results" aria-live="polite">
            <span className="friends-hub__results-label">Search results</span>
            <EmptyState
              kind="search"
              title={searchFeedback ? 'Search unavailable' : 'Find a player'}
              description={searchFeedback || 'Enter a username or Player ID to get started.'}
            />
          </div>
        </section>

        <section className="friends-hub__panel friends-hub__requests" aria-labelledby="friends-hub-requests-title">
          <SectionHeading id="friends-hub-requests-title">Friend Requests</SectionHeading>
          <div className="friends-hub__request-groups">
            <RequestGroup
              title="Incoming"
              emptyDescription="Requests you receive will appear here."
              requests={incomingRequests}
              direction="incoming"
              onAccept={onAcceptRequest}
              onReject={onRejectRequest}
            />
            <RequestGroup
              title="Outgoing"
              emptyDescription="Requests you send will appear here."
              requests={outgoingRequests}
              direction="outgoing"
              onCancel={onCancelRequest}
            />
          </div>
        </section>

        <section className="friends-hub__panel friends-hub__my-friends" aria-labelledby="friends-hub-my-friends-title">
          <SectionHeading id="friends-hub-my-friends-title">My Friends</SectionHeading>
          {visibleFriends.length ? (
            <ul className="friends-hub__friend-list">
              {visibleFriends.map((friend, index) => (
                <FriendCard
                  key={friend.id || friend.playerId || friend.username || `friend-${index}`}
                  friend={friend}
                  onInvite={onInviteFriend}
                  onRemove={onRemoveFriend}
                />
              ))}
            </ul>
          ) : (
            <EmptyState kind="friends" title="No friends yet" description="Friends you add will appear here." />
          )}
        </section>
      </div>
    </main>
  );
}
