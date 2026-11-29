# Custom Meet - Group Video Calling App

A modern, responsive group video calling web application powered by **LiveKit** and **Node.js**.

---

## 🚀 Features

- **Pre-Call Lobby**:
  - Live local camera & microphone test preview
  - Real-time animated microphone audio level meter
  - Quick camera and microphone toggles before joining
  - Random name and room name generator buttons
  - Active rooms detector to jump into running meetings
- **Group Video Grid**:
  - Dynamic responsive grid that automatically optimizes layout for 1, 2, 3, 4, 6, or many participants
  - Mirrored local video view
  - Dynamic avatar fallback placeholder when a participant disables their camera
  - Active speaker highlight with glowing indicator border
  - Mute/Unmute microphone status badges
- **Controls & Collaboration**:
  - Toggle Microphone (Mute / Unmute)
  - Toggle Camera (Video On / Off)
  - Screen Sharing (One-click screen/window/tab share with spotlight view)
  - Copy Meeting Invite Link (shareable URL with room auto-fill)
  - Real-time in-call group chat over LiveKit data channels
  - Collapsible participants drawer with participant count and status
  - Clean call leave / disconnect with automatic resource cleanup
- **LiveKit Server Integration**:
  - Seamless connection to local `livekit-server --dev` (`ws://localhost:7880`)
  - JWT token generation endpoint via `livekit-server-sdk`
  - Active room inspection via LiveKit `RoomServiceClient`

---

## 🛠️ Project Structure

```
Custom Meet/
├── .env                  # LiveKit URL and credentials (defaults for dev server)
├── package.json          # Dependencies and npm scripts
├── server.js             # Express backend for tokens and static serving
├── src/
│   └── client.js         # Frontend LiveKit client and UI interaction logic
└── public/
    ├── index.html        # Clean, modern meeting UI
    ├── styles.css        # Responsive dark-theme styling
    ├── bundle.js         # Compiled LiveKit browser bundle
    └── bundle.js.map     # Source map
```

---

## 🏃 Getting Started

### 1. Ensure LiveKit Dev Server is Running

You already have the LiveKit dev server running:
```bash
livekit-server --dev
```
*Default port: `7880` (`ws://localhost:7880`), API Key: `devkey`, API Secret: `secret`*

### 2. Start the Custom Meet Node.js App

From the project directory:
```bash
npm start
```
*The app will be running at [http://localhost:3000](http://localhost:3000)*

### 3. Testing Group Video Calling

1. Open [http://localhost:3000](http://localhost:3000) in your web browser.
2. Enter your name (or use the 🎲 button) and choose a room name (e.g. `Dev-Standup`).
3. Click **"Join Call"**.
4. Open a second browser tab (or an Incognito window) at [http://localhost:3000](http://localhost:3000).
5. Enter another name (e.g. `Jordan`) and join the same room name (`Dev-Standup`).
6. **You will immediately see both participants connected in real time!**
   - Both video feeds stream seamlessly
   - Speak to see the active speaker glowing border
   - Try toggling mute/unmute or camera
   - Send chat messages in the in-call chat tab
   - Share your screen to test the spotlight layout

---

## ⚙️ Configuration (.env)

| Variable | Default Value | Description |
|---|---|---|
| `PORT` | `3000` | Port for the Node.js web server |
| `LIVEKIT_URL` | `ws://localhost:7880` | LiveKit server WebSocket endpoint |
| `LIVEKIT_API_KEY` | `devkey` | LiveKit API Key (default for dev server) |
| `LIVEKIT_API_SECRET` | `secret` | LiveKit API Secret (default for dev server) |

---

## 📦 Scripts

- `npm start`: Starts the Express web server.
- `npm run dev`: Starts the server with Node watch mode.
- `npm run build`: Rebuilds the frontend bundle using `esbuild`.
