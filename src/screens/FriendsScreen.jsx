import { useState } from 'react';
import './FriendsScreen.css';

const ROOM_CODE_LENGTH = 5;

function RoomArtwork({ variant }) {
  const artwork = {
    join: '/assets/room-house-join.png',
    create: '/assets/room-house-create.png',
  }[variant];

  return (
    <div className={`room-option__art room-option__art--${variant}`} aria-hidden="true">
      <img src={artwork} alt="" draggable="false" />
    </div>
  );
}

export default function FriendsScreen({ onBack }) {
  const [roomCode, setRoomCode] = useState('');

  const handleRoomCodeChange = (event) => {
    setRoomCode(event.target.value.slice(0, ROOM_CODE_LENGTH));
  };

  return (
    <main className="friends-screen" aria-label="Play with friends">
      <div className="friends-screen__pattern" aria-hidden="true">
        <span>⊘</span><span>↺</span><span>+2</span><span>✦</span>
        <span>↺</span><span>✦</span><span>⊘</span><span>+2</span>
        <span>+2</span><span>⊘</span><span>✦</span><span>↺</span>
        <span>✦</span><span>+2</span><span>↺</span><span>⊘</span>
      </div>

      <header className="friends-header">
        <button type="button" className="friends-back" onClick={onBack} aria-label="Back to home">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m14.5 5-7 7 7 7" />
          </svg>
        </button>
        <h1>Play with friends</h1>
      </header>

      <section className="friends-options" aria-label="Room options">
        <section className="room-option room-option--join" aria-label="Join room">
          <RoomArtwork variant="join" />
          <form
            className="room-option__content"
            aria-label="Join a room"
            onSubmit={(event) => event.preventDefault()}
          >
            <label className="room-code__label" htmlFor="room-code-input">Input Room ID:</label>
            <div className="room-code-entry">
              <div className="room-code-entry__slots" aria-hidden="true">
                {Array.from({ length: ROOM_CODE_LENGTH }, (_, index) => (
                  <span
                    className={`room-code-entry__slot${roomCode.length === index ? ' room-code-entry__slot--active' : ''}`}
                    key={index}
                  >
                    {roomCode[index] || ''}
                  </span>
                ))}
              </div>
              <input
                id="room-code-input"
                className="room-code-entry__input"
                type="text"
                value={roomCode}
                onChange={handleRoomCodeChange}
                required
                autoComplete="off"
                autoCapitalize="characters"
                enterKeyHint="done"
                inputMode="text"
                maxLength={ROOM_CODE_LENGTH}
                minLength={ROOM_CODE_LENGTH}
                spellCheck="false"
              />
            </div>
            <button
              type="submit"
              className="room-action room-action--join"
              disabled
              title="Joining rooms is not available yet"
            >
              Join room
            </button>
          </form>
        </section>

        <section className="room-option room-option--create" aria-label="Create room">
          <RoomArtwork variant="create" />
          <div className="room-option__content room-option__content--create">
            <button
              type="button"
              className="room-action room-action--create"
              disabled
              title="Creating rooms is not available yet"
            >
              Create room
            </button>
          </div>
        </section>
      </section>
    </main>
  );
}
