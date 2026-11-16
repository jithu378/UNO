import './UMOShuffleCards.css';

/**
 * UMOShuffleCards Component
 *
 * Four custom UMO-inspired playing cards (Red, Blue, Green, Yellow)
 * animating in a continuous, smooth 3D shuffle choreograph.
 * Pure React & CSS with authentic UMO card styling (oval inner frame, number/UMO emblem, glossy reflection).
 */

const CARDS = [
  { id: 'red', color: 'red', label: '7', name: 'UMO Red' },
  { id: 'blue', color: 'blue', label: '3', name: 'UMO Blue' },
  { id: 'green', color: 'green', label: '⇄', name: 'UMO Green' },
  { id: 'yellow', color: 'yellow', label: '5', name: 'UMO Yellow' },
];

export default function UMOShuffleCards() {
  return (
    <div className="umo-shuffle-stage" aria-hidden="true">
      <div className="umo-shuffle-deck">
        {CARDS.map((card, index) => (
          <div
            key={card.id}
            className={`umo-card-slot slot-${index + 1}`}
          >
            <div className={`umo-card umo-card--${card.color}`}>
              <div className="umo-card__inner">
                {/* Corner markers */}
                <span className="umo-card__corner umo-card__corner--top-left">{card.label}</span>
                <span className="umo-card__corner umo-card__corner--bottom-right">{card.label}</span>

                {/* Oval centre with symbol / label */}
                <div className="umo-card__center-oval">
                  <span className="umo-card__center-value">{card.label}</span>
                </div>

                {/* Glossy sheen overlay */}
                <div className="umo-card__gloss" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

