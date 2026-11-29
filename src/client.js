import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  ConnectionState
} from 'livekit-client';

// Application State
let room = null;
let currentRoomName = '';
let myIdentity = '';
let myDisplayName = '';
let isMicEnabled = true;
let isCamEnabled = true;
let isScreenSharing = false;
let callStartTime = null;
let timerInterval = null;
let unreadChatCount = 0;

// Lobby media state
let lobbyStream = null;
let lobbyAudioContext = null;
let lobbyAnalyser = null;
let lobbyAnimFrame = null;

// DOM Elements - Lobby
const lobbyView = document.getElementById('lobby-view');
const lobbyVideoPreview = document.getElementById('lobby-video-preview');
const lobbyAvatarPreview = document.getElementById('lobby-avatar-preview');
const lobbyAvatarInitials = document.getElementById('lobby-avatar-initials');
const lobbyBtnMic = document.getElementById('lobby-btn-mic');
const lobbyBtnCam = document.getElementById('lobby-btn-cam');
const lobbyMicFill = document.getElementById('lobby-mic-fill');
const inputUsername = document.getElementById('input-username');
const inputRoomname = document.getElementById('input-roomname');
const btnRandomName = document.getElementById('btn-random-name');
const btnRandomRoom = document.getElementById('btn-random-room');
const joinForm = document.getElementById('join-form');
const serverUrlDisplay = document.getElementById('server-url-display');

// DOM Elements - Room
const roomView = document.getElementById('room-view');
const roomTitle = document.getElementById('room-title');
const callTimer = document.getElementById('call-timer');
const btnCopyLink = document.getElementById('btn-copy-link');
const videoGrid = document.getElementById('video-grid');
const remoteAudioContainer = document.getElementById('remote-audio-container');
const toastContainer = document.getElementById('toast-container');

// DOM Elements - Sidebar & Controls
const roomSidebar = document.getElementById('room-sidebar');
const tabBtnParticipants = document.getElementById('tab-btn-participants');
const tabBtnChat = document.getElementById('tab-btn-chat');
const panelParticipants = document.getElementById('panel-participants');
const panelChat = document.getElementById('panel-chat');
const participantsList = document.getElementById('participants-list');
const sidebarCount = document.getElementById('sidebar-count');
const btnCloseSidebar = document.getElementById('btn-close-sidebar');
const chatMessages = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatUnreadBadge = document.getElementById('chat-unread-badge');

const btnToggleMic = document.getElementById('btn-toggle-mic');
const btnToggleCam = document.getElementById('btn-toggle-cam');
const btnToggleScreen = document.getElementById('btn-toggle-screen');
const btnToggleParticipants = document.getElementById('btn-toggle-participants');
const btnToggleChat = document.getElementById('btn-toggle-chat');
const btnLeaveCall = document.getElementById('btn-leave-call');

// Name and Room Generators
const sampleNames = [
  'Alex Rivera', 'Taylor Swift', 'Jordan Lee', 'Morgan Blake',
  'Charlie Kim', 'Casey Brooks', 'Riley Vance', 'Sam Chen',
  'Jamie Patel', 'Avery Stone'
];

const sampleRooms = [
  'Team-Sync', 'Design-Critique', 'Daily-Standup',
  'Brainstorming', 'Product-Demo', 'Dev-Hangout'
];

function getRandomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getInitials(name) {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// ============================================================================
// Toast Notification
// ============================================================================
function showToast(message, duration = 3000) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ============================================================================
// Lobby Initialization & Device Preview
// ============================================================================
async function initLobby() {
  // Parse URL query parameters
  const params = new URLSearchParams(window.location.search);
  const roomParam = params.get('room');
  const nameParam = params.get('name');

  inputUsername.value = nameParam || getRandomItem(sampleNames);
  inputRoomname.value = roomParam || getRandomItem(sampleRooms);

  // Fetch server config
  try {
    const res = await fetch('/api/config');
    const config = await res.json();
    if (config.livekitUrl) {
      serverUrlDisplay.textContent = `LiveKit Server: ${config.livekitUrl}`;
    }
  } catch (err) {
    console.warn('Could not load /api/config', err);
  }

  // Fetch active rooms
  await fetchActiveRooms();

  // Start Camera & Mic preview
  await startLobbyPreview();
}

async function fetchActiveRooms() {
  try {
    const res = await fetch('/api/rooms');
    const data = await res.json();
    const container = document.getElementById('active-rooms-container');
    const list = document.getElementById('active-rooms-list');
    if (container && list && data.rooms && data.rooms.length > 0) {
      container.style.display = 'block';
      list.innerHTML = '';
      data.rooms.forEach((r) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary-btn';
        btn.style.fontSize = '0.8rem';
        btn.style.padding = '4px 10px';
        btn.innerHTML = `<strong>${r.name}</strong> (${r.numParticipants} in call)`;
        btn.addEventListener('click', () => {
          inputRoomname.value = r.name;
        });
        list.appendChild(btn);
      });
    } else if (container) {
      container.style.display = 'none';
    }
  } catch (e) {
    // Ignore active room fetch errors
  }
}

async function startLobbyPreview() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera/Microphone access requires HTTPS (or http://localhost).');
    }

    lobbyStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 360 } },
      audio: true,
    });

    lobbyVideoPreview.srcObject = lobbyStream;
    lobbyAvatarPreview.style.display = 'none';

    // Mic meter
    initAudioMeter(lobbyStream);
  } catch (error) {
    console.warn('Could not start lobby camera/mic preview:', error.message || error);
    isCamEnabled = false;
    isMicEnabled = false;
    updateLobbyButtons();
    lobbyAvatarPreview.style.display = 'flex';
    lobbyAvatarInitials.textContent = getInitials(inputUsername.value);
    showToast(error.message || 'Media devices not available');
  }
}

function initAudioMeter(stream) {
  try {
    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) return;

    lobbyAudioContext = new (window.AudioContext || window.webkitAudioContext)();
    lobbyAnalyser = lobbyAudioContext.createAnalyser();
    lobbyAnalyser.fftSize = 64;

    const source = lobbyAudioContext.createMediaStreamSource(new MediaStream([audioTrack]));
    source.connect(lobbyAnalyser);

    const bufferLength = lobbyAnalyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    function updateMeter() {
      if (!isMicEnabled) {
        lobbyMicFill.style.width = '0%';
      } else {
        lobbyAnalyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const average = sum / bufferLength;
        const percentage = Math.min(100, Math.round((average / 128) * 100));
        lobbyMicFill.style.width = `${percentage}%`;
      }
      lobbyAnimFrame = requestAnimationFrame(updateMeter);
    }
    updateMeter();
  } catch (e) {
    console.warn('AudioContext error:', e);
  }
}

function stopLobbyPreview() {
  if (lobbyAnimFrame) {
    cancelAnimationFrame(lobbyAnimFrame);
    lobbyAnimFrame = null;
  }
  if (lobbyAudioContext) {
    lobbyAudioContext.close().catch(() => {});
    lobbyAudioContext = null;
  }
  if (lobbyStream) {
    lobbyStream.getTracks().forEach(t => t.stop());
    lobbyStream = null;
  }
}

function updateLobbyButtons() {
  // Mic
  if (isMicEnabled) {
    lobbyBtnMic.classList.remove('off');
    lobbyBtnMic.querySelector('.icon-mic-on').style.display = 'block';
    lobbyBtnMic.querySelector('.icon-mic-off').style.display = 'none';
  } else {
    lobbyBtnMic.classList.add('off');
    lobbyBtnMic.querySelector('.icon-mic-on').style.display = 'none';
    lobbyBtnMic.querySelector('.icon-mic-off').style.display = 'block';
    lobbyMicFill.style.width = '0%';
  }

  // Cam
  if (isCamEnabled) {
    lobbyBtnCam.classList.remove('off');
    lobbyBtnCam.querySelector('.icon-cam-on').style.display = 'block';
    lobbyBtnCam.querySelector('.icon-cam-off').style.display = 'none';
    lobbyAvatarPreview.style.display = 'none';
    if (lobbyVideoPreview.srcObject) {
      lobbyVideoPreview.style.display = 'block';
    }
  } else {
    lobbyBtnCam.classList.add('off');
    lobbyBtnCam.querySelector('.icon-cam-on').style.display = 'none';
    lobbyBtnCam.querySelector('.icon-cam-off').style.display = 'block';
    lobbyAvatarPreview.style.display = 'flex';
    lobbyAvatarInitials.textContent = getInitials(inputUsername.value);
  }
}

// Lobby event listeners
lobbyBtnMic.addEventListener('click', () => {
  isMicEnabled = !isMicEnabled;
  if (lobbyStream) {
    lobbyStream.getAudioTracks().forEach(t => (t.enabled = isMicEnabled));
  }
  updateLobbyButtons();
});

lobbyBtnCam.addEventListener('click', () => {
  isCamEnabled = !isCamEnabled;
  if (lobbyStream) {
    lobbyStream.getVideoTracks().forEach(t => (t.enabled = isCamEnabled));
  }
  updateLobbyButtons();
});

btnRandomName.addEventListener('click', () => {
  inputUsername.value = getRandomItem(sampleNames);
  lobbyAvatarInitials.textContent = getInitials(inputUsername.value);
});

btnRandomRoom.addEventListener('click', () => {
  inputRoomname.value = getRandomItem(sampleRooms) + '-' + Math.floor(100 + Math.random() * 900);
});

inputUsername.addEventListener('input', () => {
  lobbyAvatarInitials.textContent = getInitials(inputUsername.value);
});

joinForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = inputUsername.value.trim();
  const roomName = inputRoomname.value.trim();
  if (!username || !roomName) return;

  await joinMeeting(roomName, username);
});

// ============================================================================
// Join Meeting & LiveKit Connection
// ============================================================================
async function joinMeeting(roomName, username) {
  const joinBtn = document.getElementById('btn-join-room');
  joinBtn.disabled = true;
  joinBtn.innerHTML = `<span>Connecting to LiveKit...</span>`;

  try {
    currentRoomName = roomName;
    myDisplayName = username;
    myIdentity = 'user-' + Math.random().toString(36).substring(2, 9);

    // 1. Fetch token from backend
    const res = await fetch('/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomName,
        identity: myIdentity,
        name: myDisplayName,
      }),
    });

    if (!res.ok) {
      throw new Error(`Token request failed with status: ${res.status}`);
    }

    const { token, livekitUrl } = await res.json();

    // 2. Stop lobby devices preview so LiveKit can capture devices
    stopLobbyPreview();

    // 3. Create LiveKit Room instance
    room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: {
        resolution: VideoPresets.h720.resolution,
      },
    });

    // 4. Attach LiveKit room events
    setupRoomEvents();

    // 5. Connect to LiveKit server
    await room.connect(livekitUrl, token);

    // 6. Switch to Room View
    lobbyView.style.display = 'none';
    roomView.style.display = 'flex';
    roomTitle.textContent = roomName;

    // 7. Publish initial local camera and microphone
    await room.localParticipant.setCameraEnabled(isCamEnabled);
    await room.localParticipant.setMicrophoneEnabled(isMicEnabled);

    // 8. Render local participant tile and update controls
    renderLocalTile();
    updateControlBarButtons();
    updateParticipantsList();
    updateGridLayout();
    startCallTimer();

    showToast(`Joined room: ${roomName}`);
  } catch (err) {
    console.error('Failed to join meeting:', err);
    alert(`Could not connect to LiveKit server.\n\nError: ${err.message}`);
    joinBtn.disabled = false;
    joinBtn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="5 3 19 12 5 21 5 3"></polygon>
      </svg>
      Join Call
    `;
    startLobbyPreview();
  }
}

// ============================================================================
// Setup Room Events
// ============================================================================
function setupRoomEvents() {
  // Remote participant connects
  room.on(RoomEvent.ParticipantConnected, (participant) => {
    showToast(`${participant.name || participant.identity} joined`);
    renderRemoteTile(participant);
    updateParticipantsList();
    updateGridLayout();
  });

  // Remote participant disconnects
  room.on(RoomEvent.ParticipantDisconnected, (participant) => {
    showToast(`${participant.name || participant.identity} left`);
    removeParticipantTiles(participant.identity);
    updateParticipantsList();
    updateGridLayout();
  });

  // Track Subscribed (remote audio or video track received)
  room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
    if (track.kind === Track.Kind.Video) {
      if (publication.source === Track.Source.ScreenShare) {
        renderScreenShareTile(participant, track);
      } else {
        attachRemoteVideo(participant, track);
      }
    } else if (track.kind === Track.Kind.Audio) {
      attachRemoteAudio(participant, track);
    }
    updateParticipantsList();
    updateGridLayout();
  });

  // Track Unsubscribed
  room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
    track.detach();
    if (publication.source === Track.Source.ScreenShare) {
      removeScreenShareTile(participant.identity);
    } else if (track.kind === Track.Kind.Video) {
      const tile = document.getElementById(`tile-${participant.identity}`);
      if (tile) {
        const placeholder = tile.querySelector('.avatar-placeholder');
        if (placeholder) placeholder.style.display = 'flex';
      }
    }
    updateGridLayout();
  });

  // Track Muted / Unmuted
  room.on(RoomEvent.TrackMuted, (publication, participant) => {
    handleTrackMuteChange(participant, publication, true);
  });

  room.on(RoomEvent.TrackUnmuted, (publication, participant) => {
    handleTrackMuteChange(participant, publication, false);
  });

  // Local Track Published
  room.on(RoomEvent.LocalTrackPublished, (publication) => {
    if (publication.source === Track.Source.ScreenShare) {
      renderLocalScreenShareTile(publication.track);
    } else if (publication.track.kind === Track.Kind.Video) {
      const localTile = document.getElementById('tile-local');
      if (localTile && publication.track) {
        const video = localTile.querySelector('video');
        if (video) publication.track.attach(video);
      }
    }
    updateControlBarButtons();
    updateGridLayout();
  });

  // Local Track Unpublished
  room.on(RoomEvent.LocalTrackUnpublished, (publication) => {
    if (publication.source === Track.Source.ScreenShare) {
      removeScreenShareTile('local');
    }
    updateControlBarButtons();
    updateGridLayout();
  });

  // Active Speakers Changed
  room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    const speakerIds = new Set(speakers.map(s => s.identity));

    // Local tile speaker highlight
    const localTile = document.getElementById('tile-local');
    if (localTile) {
      if (speakerIds.has(room.localParticipant.identity)) {
        localTile.classList.add('speaking');
      } else {
        localTile.classList.remove('speaking');
      }
    }

    // Remote tiles speaker highlight
    room.remoteParticipants.forEach((p) => {
      const tile = document.getElementById(`tile-${p.identity}`);
      if (tile) {
        if (speakerIds.has(p.identity)) {
          tile.classList.add('speaking');
        } else {
          tile.classList.remove('speaking');
        }
      }
    });
  });

  // Data Received (Group Chat)
  room.on(RoomEvent.DataReceived, (payload, participant) => {
    try {
      const decoder = new TextDecoder();
      const messageData = JSON.parse(decoder.decode(payload));
      receiveChatMessage(messageData, false);
    } catch (e) {
      console.warn('Could not parse data channel message:', e);
    }
  });

  // Disconnected
  room.on(RoomEvent.Disconnected, () => {
    cleanupCall();
  });
}

function handleTrackMuteChange(participant, publication, isMuted) {
  const isLocal = participant.identity === room.localParticipant.identity;
  const tileId = isLocal ? 'tile-local' : `tile-${participant.identity}`;
  const tile = document.getElementById(tileId);

  if (publication.kind === Track.Kind.Video) {
    if (tile) {
      const placeholder = tile.querySelector('.avatar-placeholder');
      if (placeholder) {
        placeholder.style.display = isMuted ? 'flex' : 'none';
      }
    }
  } else if (publication.kind === Track.Kind.Audio) {
    if (tile) {
      const micBadge = tile.querySelector('.status-badge-mic');
      if (micBadge) {
        if (isMuted) {
          micBadge.classList.add('muted');
          micBadge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="1" y1="1" x2="23" y2="23"></line><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"></path><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"></path></svg>`;
        } else {
          micBadge.classList.remove('muted');
          micBadge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path></svg>`;
        }
      }
    }
  }

  updateParticipantsList();
}

// ============================================================================
// Video Grid & Tile Management
// ============================================================================
function renderLocalTile() {
  let localTile = document.getElementById('tile-local');
  if (!localTile) {
    localTile = document.createElement('div');
    localTile.id = 'tile-local';
    localTile.className = 'video-tile mirrored';
    localTile.innerHTML = `
      <video autoplay playsinline muted></video>
      <div class="avatar-placeholder" style="display: ${isCamEnabled ? 'none' : 'flex'};">
        <div class="avatar-circle">${getInitials(myDisplayName)}</div>
      </div>
      <div class="tile-overlay">
        <div class="participant-label">
          <span>${myDisplayName} (You)</span>
        </div>
        <div class="tile-indicators">
          <div class="status-badge status-badge-mic ${isMicEnabled ? '' : 'muted'}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
            </svg>
          </div>
        </div>
      </div>
    `;
    videoGrid.appendChild(localTile);
  }

  // Attach local video track if present
  const videoTrack = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
  if (videoTrack) {
    const video = localTile.querySelector('video');
    videoTrack.attach(video);
  }
}

function renderRemoteTile(participant) {
  const tileId = `tile-${participant.identity}`;
  if (document.getElementById(tileId)) return;

  const tile = document.createElement('div');
  tile.id = tileId;
  tile.className = 'video-tile';
  const name = participant.name || participant.identity;

  tile.innerHTML = `
    <video autoplay playsinline></video>
    <div class="avatar-placeholder">
      <div class="avatar-circle">${getInitials(name)}</div>
    </div>
    <div class="tile-overlay">
      <div class="participant-label">
        <span>${name}</span>
      </div>
      <div class="tile-indicators">
        <div class="status-badge status-badge-mic ${participant.isMicrophoneEnabled ? '' : 'muted'}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
          </svg>
        </div>
      </div>
    </div>
  `;
  videoGrid.appendChild(tile);

  // Check if camera track is already subscribed
  const camPub = participant.getTrackPublication(Track.Source.Camera);
  if (camPub && camPub.track) {
    attachRemoteVideo(participant, camPub.track);
  }
}

function attachRemoteVideo(participant, track) {
  const tileId = `tile-${participant.identity}`;
  let tile = document.getElementById(tileId);
  if (!tile) {
    renderRemoteTile(participant);
    tile = document.getElementById(tileId);
  }

  const video = tile.querySelector('video');
  track.attach(video);

  const placeholder = tile.querySelector('.avatar-placeholder');
  if (placeholder) {
    placeholder.style.display = track.isMuted ? 'flex' : 'none';
  }
}

function attachRemoteAudio(participant, track) {
  const audioId = `audio-${participant.identity}`;
  let audioEl = document.getElementById(audioId);
  if (!audioEl) {
    audioEl = document.createElement('audio');
    audioEl.id = audioId;
    audioEl.autoplay = true;
    remoteAudioContainer.appendChild(audioEl);
  }
  track.attach(audioEl);
}

function renderScreenShareTile(participant, track) {
  const tileId = `tile-${participant.identity}-screenshare`;
  let tile = document.getElementById(tileId);
  if (!tile) {
    tile = document.createElement('div');
    tile.id = tileId;
    tile.className = 'video-tile screen-share';
    const name = participant.name || participant.identity;
    tile.innerHTML = `
      <video autoplay playsinline></video>
      <div class="tile-overlay">
        <div class="participant-label">
          <span>🖥️ ${name}'s Screen</span>
        </div>
      </div>
    `;
    videoGrid.appendChild(tile);
  }
  const video = tile.querySelector('video');
  track.attach(video);
  updateGridLayout();
}

function renderLocalScreenShareTile(track) {
  const tileId = `tile-local-screenshare`;
  let tile = document.getElementById(tileId);
  if (!tile) {
    tile = document.createElement('div');
    tile.id = tileId;
    tile.className = 'video-tile screen-share';
    tile.innerHTML = `
      <video autoplay playsinline muted></video>
      <div class="tile-overlay">
        <div class="participant-label">
          <span>🖥️ Your Shared Screen</span>
        </div>
      </div>
    `;
    videoGrid.appendChild(tile);
  }
  const video = tile.querySelector('video');
  track.attach(video);
  updateGridLayout();
}

function removeScreenShareTile(identity) {
  const tileId = `tile-${identity}-screenshare`;
  const tile = document.getElementById(tileId);
  if (tile) tile.remove();
  updateGridLayout();
}

function removeParticipantTiles(identity) {
  const tile = document.getElementById(`tile-${identity}`);
  if (tile) tile.remove();

  const screenTile = document.getElementById(`tile-${identity}-screenshare`);
  if (screenTile) screenTile.remove();

  const audioEl = document.getElementById(`audio-${identity}`);
  if (audioEl) audioEl.remove();
}

function updateGridLayout() {
  const tiles = videoGrid.querySelectorAll('.video-tile');
  const count = tiles.length;

  videoGrid.className = 'video-grid';

  // Check if any screenshare tile exists
  const hasScreenShare = videoGrid.querySelector('.screen-share');
  if (hasScreenShare) {
    // Spotlight mode
    videoGrid.classList.add('has-spotlight');
    return;
  }

  if (count <= 1) {
    videoGrid.classList.add('grid-1');
  } else if (count === 2) {
    videoGrid.classList.add('grid-2');
  } else if (count <= 4) {
    videoGrid.classList.add('grid-4');
  } else if (count <= 6) {
    videoGrid.classList.add('grid-6');
  } else {
    videoGrid.classList.add('grid-many');
  }
}

// ============================================================================
// Participants Drawer & List
// ============================================================================
function updateParticipantsList() {
  if (!room) return;
  const count = 1 + room.remoteParticipants.size;
  sidebarCount.textContent = count;

  participantsList.innerHTML = '';

  // Local participant row
  const localRow = document.createElement('div');
  localRow.className = 'participant-item';
  localRow.innerHTML = `
    <div class="participant-info">
      <div class="participant-avatar">${getInitials(myDisplayName)}</div>
      <div class="participant-details">
        <span class="participant-name-text">${myDisplayName}</span>
        <span class="participant-role">You (Host)</span>
      </div>
    </div>
    <div class="participant-device-status">
      <span>${isMicEnabled ? '🎤' : '🔇'}</span>
      <span>${isCamEnabled ? '📹' : '🚫'}</span>
    </div>
  `;
  participantsList.appendChild(localRow);

  // Remote participants
  room.remoteParticipants.forEach((p) => {
    const pName = p.name || p.identity;
    const row = document.createElement('div');
    row.className = 'participant-item';
    row.innerHTML = `
      <div class="participant-info">
        <div class="participant-avatar">${getInitials(pName)}</div>
        <div class="participant-details">
          <span class="participant-name-text">${pName}</span>
          <span class="participant-role">Participant</span>
        </div>
      </div>
      <div class="participant-device-status">
        <span>${p.isMicrophoneEnabled ? '🎤' : '🔇'}</span>
        <span>${p.isCameraEnabled ? '📹' : '🚫'}</span>
      </div>
    `;
    participantsList.appendChild(row);
  });
}

// ============================================================================
// In-Call Group Chat
// ============================================================================
chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text || !room) return;

  const messageData = {
    sender: myDisplayName,
    text,
    timestamp: Date.now(),
  };

  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(JSON.stringify(messageData));
    await room.localParticipant.publishData(data, { reliable: true });

    receiveChatMessage(messageData, true);
    chatInput.value = '';
  } catch (err) {
    console.error('Failed to send chat message:', err);
    showToast('Failed to send message');
  }
});

function receiveChatMessage(messageData, isMine) {
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${isMine ? 'mine' : 'other'}`;

  const timeStr = new Date(messageData.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  bubble.innerHTML = `
    <div class="bubble-header">
      <span class="sender-name">${isMine ? 'You' : messageData.sender}</span>
      <span class="message-time">${timeStr}</span>
    </div>
    <div class="bubble-content">${escapeHTML(messageData.text)}</div>
  `;

  chatMessages.appendChild(bubble);
  chatMessages.scrollTop = chatMessages.scrollHeight;

  // Unread badge when chat panel is closed
  if (!isMine && (roomSidebar.classList.contains('collapsed') || !panelChat.classList.contains('active'))) {
    unreadChatCount++;
    chatUnreadBadge.textContent = unreadChatCount;
    chatUnreadBadge.style.display = 'flex';
  }
}

function escapeHTML(str) {
  return str.replace(/[&<>'"]/g,
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

// ============================================================================
// Controls: Mic, Camera, Screen Share, Sidebar
// ============================================================================
function updateControlBarButtons() {
  // Mic Button
  if (isMicEnabled) {
    btnToggleMic.classList.remove('off');
    btnToggleMic.querySelector('.icon-mic-on').style.display = 'block';
    btnToggleMic.querySelector('.icon-mic-off').style.display = 'none';
  } else {
    btnToggleMic.classList.add('off');
    btnToggleMic.querySelector('.icon-mic-on').style.display = 'none';
    btnToggleMic.querySelector('.icon-mic-off').style.display = 'block';
  }

  // Camera Button
  if (isCamEnabled) {
    btnToggleCam.classList.remove('off');
    btnToggleCam.querySelector('.icon-cam-on').style.display = 'block';
    btnToggleCam.querySelector('.icon-cam-off').style.display = 'none';
  } else {
    btnToggleCam.classList.add('off');
    btnToggleCam.querySelector('.icon-cam-on').style.display = 'none';
    btnToggleCam.querySelector('.icon-cam-off').style.display = 'block';
  }

  // Screen Share Button
  if (isScreenSharing) {
    btnToggleScreen.classList.add('active-tool');
  } else {
    btnToggleScreen.classList.remove('active-tool');
  }
}

btnToggleMic.addEventListener('click', async () => {
  if (!room) return;
  try {
    isMicEnabled = !isMicEnabled;
    await room.localParticipant.setMicrophoneEnabled(isMicEnabled);
    updateControlBarButtons();

    const localTile = document.getElementById('tile-local');
    if (localTile) {
      const micBadge = localTile.querySelector('.status-badge-mic');
      if (micBadge) {
        if (!isMicEnabled) {
          micBadge.classList.add('muted');
        } else {
          micBadge.classList.remove('muted');
        }
      }
    }
    updateParticipantsList();
  } catch (err) {
    console.error('Mic toggle error:', err);
    showToast('Microphone error: ' + err.message);
  }
});

btnToggleCam.addEventListener('click', async () => {
  if (!room) return;
  try {
    isCamEnabled = !isCamEnabled;
    await room.localParticipant.setCameraEnabled(isCamEnabled);
    updateControlBarButtons();

    const localTile = document.getElementById('tile-local');
    if (localTile) {
      const placeholder = localTile.querySelector('.avatar-placeholder');
      if (placeholder) {
        placeholder.style.display = isCamEnabled ? 'none' : 'flex';
      }
    }
    updateParticipantsList();
  } catch (err) {
    console.error('Cam toggle error:', err);
    showToast('Camera error: ' + err.message);
  }
});

btnToggleScreen.addEventListener('click', async () => {
  if (!room) return;
  try {
    isScreenSharing = !isScreenSharing;
    await room.localParticipant.setScreenShareEnabled(isScreenSharing);
    updateControlBarButtons();
  } catch (err) {
    console.error('Screen share error:', err);
    isScreenSharing = false;
    updateControlBarButtons();
    showToast('Screen share error: ' + err.message);
  }
});

// Sidebar Toggles
btnToggleParticipants.addEventListener('click', () => {
  toggleSidebarTab('participants');
});

btnToggleChat.addEventListener('click', () => {
  toggleSidebarTab('chat');
});

btnCloseSidebar.addEventListener('click', () => {
  roomSidebar.classList.add('collapsed');
  btnToggleParticipants.classList.remove('active-tool');
  btnToggleChat.classList.remove('active-tool');
});

tabBtnParticipants.addEventListener('click', () => switchTab('participants'));
tabBtnChat.addEventListener('click', () => switchTab('chat'));

function toggleSidebarTab(tab) {
  const isCurrentlyOpen = !roomSidebar.classList.contains('collapsed');
  const activeTabIsThis = (tab === 'participants' && panelParticipants.classList.contains('active')) ||
                          (tab === 'chat' && panelChat.classList.contains('active'));

  if (isCurrentlyOpen && activeTabIsThis) {
    roomSidebar.classList.add('collapsed');
    btnToggleParticipants.classList.remove('active-tool');
    btnToggleChat.classList.remove('active-tool');
  } else {
    roomSidebar.classList.remove('collapsed');
    switchTab(tab);
  }
}

function switchTab(tab) {
  if (tab === 'participants') {
    tabBtnParticipants.classList.add('active');
    tabBtnChat.classList.remove('active');
    panelParticipants.classList.add('active');
    panelChat.classList.remove('active');
    btnToggleParticipants.classList.add('active-tool');
    btnToggleChat.classList.remove('active-tool');
  } else {
    tabBtnChat.classList.add('active');
    tabBtnParticipants.classList.remove('active');
    panelChat.classList.add('active');
    panelParticipants.classList.remove('active');
    btnToggleChat.classList.add('active-tool');
    btnToggleParticipants.classList.remove('active-tool');

    // Reset unread badge
    unreadChatCount = 0;
    chatUnreadBadge.textContent = '0';
    chatUnreadBadge.style.display = 'none';
  }
}

// Copy Share Link
btnCopyLink.addEventListener('click', async () => {
  const url = `${window.location.origin}/?room=${encodeURIComponent(currentRoomName)}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast('Meeting link copied to clipboard!');
  } catch (e) {
    prompt('Copy this meeting link:', url);
  }
});

// Leave Call
btnLeaveCall.addEventListener('click', () => {
  if (confirm('Are you sure you want to leave the call?')) {
    cleanupCall();
  }
});

function cleanupCall() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  if (room) {
    room.disconnect();
    room = null;
  }

  isScreenSharing = false;
  videoGrid.innerHTML = '';
  remoteAudioContainer.innerHTML = '';
  chatMessages.innerHTML = '';
  unreadChatCount = 0;
  chatUnreadBadge.style.display = 'none';
  roomSidebar.classList.add('collapsed');

  roomView.style.display = 'none';
  lobbyView.style.display = 'flex';

  document.getElementById('btn-join-room').disabled = false;
  document.getElementById('btn-join-room').innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polygon points="5 3 19 12 5 21 5 3"></polygon>
    </svg>
    Join Call
  `;

  startLobbyPreview();
}

function startCallTimer() {
  callStartTime = Date.now();
  timerInterval = setInterval(() => {
    const elapsedSeconds = Math.floor((Date.now() - callStartTime) / 1000);
    const mins = Math.floor(elapsedSeconds / 60).toString().padStart(2, '0');
    const secs = (elapsedSeconds % 60).toString().padStart(2, '0');
    callTimer.textContent = `${mins}:${secs}`;
  }, 1000);
}

// Start Lobby on page load
window.addEventListener('DOMContentLoaded', () => {
  initLobby();
});
