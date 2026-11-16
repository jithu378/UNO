import { useState } from 'react';
import './FriendsScreen.css';

function RoomArtwork({ type }) {
  return (
    <div className={`room-art room-art--${type}`} aria-hidden="true">
      <span className="room-art__moon" />
      <span className="room-art__house"><span className="room-art__roof" /><span className="room-art__door" /></span>
      <span className="room-art__card room-art__card--one">↺</span>
      <span className="room-art__card room-art__card--two">+2</span>
    </div>
  );
}

export default function FriendsScreen({ onBack }) {
  const [roomId, setRoomId] = useState('');

  return (
    <main className="friends-screen" aria-label="Play with friends">
      <div className="friends-screen__pattern" aria-hidden="true">
        <span>⊘</span><span>↺</span><span>+2</span><span>★</span><span>↺</span><span>★</span><span>⊘</span><span>+2</span>
      </div>
      <header className="friends-header">
        <button type="button" className="friends-back" onClick={onBack} aria-label="Back to home">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7" /></svg>
        </button>
        <h1>Play with friends</h1>
      </header>
      <section className="friends-options" aria-label="Room options">
        <form className="room-card room-card--join" onSubmit={(event) => event.preventDefault()}>
          <RoomArtwork type="join" />
          <div className="room-card__content">
            <p className="room-card__eyebrow">Find your table</p><h2>Join room</h2>
            <label className="room-card__label" htmlFor="room-id">Room ID</label>
            <input id="room-id" className="room-card__input" type="text" value={roomId} onChange={(event) => setRoomId(event.target.value)} autoComplete="off" placeholder="Enter room ID" />
            <button type="submit" className="room-card__button" disabled>Join room</button>
          </div>
        </form>
        <section className="room-card room-card--create" aria-labelledby="create-room-title">
          <RoomArtwork type="create" />
          <div className="room-card__content">
            <p className="room-card__eyebrow">Start a table</p><h2 id="create-room-title">Create room</h2>
            <p className="room-card__copy">Bring your friends together for a fresh game of UMO.</p>
            <button type="button" className="room-card__button" disabled>Create room</button>
          </div>
        </section>
      </section>
    </main>
  );
}
