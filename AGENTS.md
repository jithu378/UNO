# UMO Agent Development Guidelines

This document is the central development guide for all coding agents working on UMO, including Antigravity, OpenAI Codex, and GitHub Copilot. Follow it together with the user's task and any more specific instructions in the files being changed.

## 1. Project Identity

- **Project:** UMO
- **Developer/brand:** JB Devs
- **Category:** Mobile-first multiplayer card game
- **Application type:** Progressive Web App (PWA)

Treat mobile as UMO's primary platform while ensuring the experience remains usable on larger screens.

## 2. Technology and Project Status

### Current frontend

- React and JavaScript with JSX
- Vite
- HTML5 and CSS3
- Vite PWA Plugin
- React Bits may be used selectively where appropriate, but is not currently a project dependency

Use the existing stack and patterns. Do not add a dependency or introduce a new framework without a task-specific need.

### Planned backend

- Node.js
- Express.js
- Socket.IO
- MongoDB Atlas

These are planned technologies, not part of the current application stack. Do not install or implement them until their development milestone begins and the task calls for it.

## 3. Repository Orientation and Commands

The current project is a Vite frontend. Common locations include:

- `src/`: application entry points, screens, components, styles, and utilities
- `public/`: static assets, including branding and PWA icons
- `index.html`: HTML entry point
- `vite.config.js`: Vite and PWA configuration
- `eslint.config.js`: JavaScript and React lint configuration
- `package.json` and `package-lock.json`: scripts and dependency manifests

Use the package scripts already defined:

- `npm run dev` — start the Vite development server
- `npm run build` — create a production build in `dist/`
- `npm run preview` — preview a production build
- `npm run lint` — lint JavaScript and JSX files

There is currently no test script defined in `package.json`. Do not claim tests were run when they were not; report the commands actually used and any validation that remains.

## 4. Mobile-First Development

- Prioritize mobile UI, interaction, and performance.
- Support a range of screen sizes; check both mobile and desktop layouts for UI changes.
- Keep controls touch-friendly, with clear states and practical hit areas.
- Prevent unintended horizontal overflow.
- Do not make functionality available only through hover. Support touch and keyboard interaction as appropriate.
- Keep animations purposeful and efficient on mobile devices.
- Respect `prefers-reduced-motion`; do not make essential information depend on animation.
- Preserve readable text, visible focus, and sufficient contrast.

### Landscape Gameplay Requirement

- UMO's actual card gameplay must be designed primarily for landscape orientation on mobile devices.
- When the player enters actual gameplay, the game must automatically request landscape orientation via the Screen Orientation API (`screen.orientation.lock('landscape')`), switching automatically where supported without asking the player to rotate manually.
- When exiting gameplay, release the orientation lock and restore normal orientation behavior.
- In browsers or web contexts where automatic orientation locking is restricted or unsupported (e.g. mobile Safari, non-fullscreen browser tabs without permission), display a polished, minimal UMO-themed rotate-device instruction asking the player to turn their phone sideways.
- The rotate-device instruction must disappear automatically the moment landscape orientation is detected.
- Support landscape layouts across different mobile screen sizes and aspect ratios.
- Do not simply stretch or scale a portrait layout to fit landscape.
- All gameplay elements, cards, player positions, controls, and animations must be designed specifically for landscape.
- Do not assume orientation locking works in every browser. Provide the rotate-device screen as a fallback.
- Never crash, reject unhandled promises, or block normal navigation, splash, loading, onboarding, or menus because of orientation.

### Screen Orientation Behavior Matrix

- **Splash screen:** Responsive to device orientation.
- **Loading screen:** Responsive to device orientation.
- **DOB/onboarding:** Usable in portrait and landscape.
- **Home screen and menus:** Responsive to both orientations.
- **Actual card gameplay:** Landscape-first and requires landscape orientation on mobile.

## 5. No Dummy Content

This is a strict, player-facing product requirement. Do not display:

- Development phase labels, milestone completion messages, or developer notes
- Placeholder buttons or unfinished features
- Fake player profiles, statistics, match history, rewards, currencies, or online counts
- Simulated multiplayer activity presented as real
- Artificial loading progress presented as actual progress

Every visible feature must have real functionality. If a feature is not implemented, do not expose it in the player-facing application. Temporary test data may be used only in isolated development or testing environments and must never leak into production.

## 6. Code Quality and Change Scope

- Inspect relevant existing files and understand their behavior before editing.
- Make the smallest change that fully satisfies the task; avoid unrelated redesigns and cleanup.
- Preserve existing functionality unless a requested change requires otherwise. Explain any intentional behavior change.
- Prefer clear, maintainable JavaScript, meaningful names, and reusable components where they improve consistency.
- Keep responsibilities separated and avoid unnecessary duplication, dependencies, abstractions, and React re-renders.
- Remove code only when it is genuinely unused and within the task's scope.
- Handle errors explicitly; do not hide failures behind silent or success-shaped fallbacks.
- Clean up timers, event listeners, subscriptions, and other resources when their owning component or operation ends.
- Follow the existing ESLint and formatting conventions.

## 7. UI and Design System

- Maintain UMO's consistent visual identity across screens.
- Reuse centralized CSS custom properties, shared components, typography, spacing, and color conventions where available.
- Keep buttons, dropdowns, dialogs, and notifications consistent in appearance and behavior.
- Use custom dropdowns where appropriate to the existing design and interaction needs.
- Aim for a polished interface without excessive effects.
- Use React Bits selectively; do not install components simply because they are available.

## 8. Images and Assets

- Use approved JB Devs and UMO branding assets already in the project where appropriate.
- Preserve image aspect ratios and use transparent logo assets when available.
- Prefer CSS for suitable backgrounds and decorative effects.
- Do not use flattened screenshots as substitutes for interactive interfaces.
- Optimize assets and avoid unnecessary duplicate files.
- Keep public assets and application source under version control; do not add ignore rules that hide them.

## 9. Storage and Data

Choose storage according to the data's purpose:

- **MongoDB Atlas:** persistent, shared cloud data when backend development begins
- **localStorage:** small, non-sensitive local preferences or onboarding state
- **IndexedDB:** larger structured local data or cached assets
- **React state:** transient interface state
- **Server memory:** authoritative active multiplayer sessions when multiplayer server development begins

Do not store sensitive information unnecessarily. Client-side storage is not secure authentication, authorization, or age verification. Validate security-sensitive decisions on a trusted server when the backend milestone makes that possible.

## 10. Multiplayer and Game Logic

Apply these requirements when multiplayer development begins:

- The server is authoritative for shared game state and outcomes.
- Validate important game actions and rules on the server; do not trust client-submitted state.
- Keep game rules and state transitions separate from UI components.
- Keep state consistent across players and prevent invalid actions or duplicate submissions.
- Plan for disconnects, reconnects, and session cleanup.
- Do not represent local simulations or test fixtures as live multiplayer activity.

Do not implement the planned backend before its development milestone begins.

## 11. PWA Requirements

- Keep the web app manifest valid and aligned with the application identity.
- Use the appropriate supplied application icons and preserve their intended purposes.
- Configure service-worker caching deliberately. Do not cache sensitive or dynamic game data.
- Review the effect on updates and installed app behavior when changing PWA or caching configuration.
- Keep the installation experience clear and usable.
- Do not promise offline multiplayer functionality.

## 12. Storage, Secrets, and Git

- Never commit environment secrets or credentials.
- Do not commit `node_modules/` or generated production build output such as `dist/`.
- Preserve `package-lock.json`; update it consistently when dependency changes are required.
- Keep source code, public assets, and project configuration tracked.
- Review the complete diff before committing and avoid overwriting existing or unrelated work.
- Use meaningful commit messages when asked to create a commit.
- Keep the main branch stable.

## 13. Development Workflow

For each task:

1. Read this `AGENTS.md` and any more specific applicable project instructions.
2. Inspect relevant files, configuration, and existing functionality before editing.
3. Confirm the requested scope and avoid unrelated modifications.
4. Implement the change using established project patterns.
5. Review the diff for unintended changes and remove unnecessary code introduced by the task.
6. Run the relevant lint, build, and/or tests available in the project.
7. Report the files changed, validation performed, and any remaining issues honestly.

Do not have multiple agents modify the same files simultaneously. When working with other agents, define separate, non-overlapping scopes and review the combined changes before completion.
