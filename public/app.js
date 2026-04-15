const socket = io();

const localVideo = document.getElementById('local-video');
const videoSection = document.getElementById('video-section');
const joinBtn = document.getElementById('join-btn');
const roomInput = document.getElementById('room-id');
const joinContainer = document.getElementById('join-container');
const mediaContainer = document.getElementById('media-container');
const chatBox = document.getElementById('chat-box');
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');

// Controls
const muteAudioBtn = document.getElementById('mute-audio-btn');
const muteVideoBtn = document.getElementById('mute-video-btn');
const groupToggle = document.getElementById('group-toggle');
const groupToggleLabel = document.getElementById('group-toggle-label');
const roomControls = document.getElementById('room-controls');

let localStream;
const peers = {}; // e.g., { socketId: { pc, dataChannel } }
let roomId;
let isAudioMuted = false;
let isVideoMuted = false;

const iceServers = {
    iceServers: [ { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' } ]
};

joinBtn.addEventListener('click', async () => {
    roomId = roomInput.value.trim();
    if (!roomId) return alert("Please enter a room ID");

    // Start local media first so permissions pop up instantly
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        localVideo.srcObject = localStream;
    } catch (error) {
        console.error("Error accessing media devices.", error);
        alert("Camera/Audio setup failed. Ensure you are using HTTPS or localhost.");
        return;
    }

    joinContainer.style.display = 'none';
    mediaContainer.style.display = 'flex';
    socket.emit('join-room', roomId);
});

// Controls Logic
muteAudioBtn.addEventListener('click', () => {
    if (!localStream) return;
    isAudioMuted = !isAudioMuted;
    localStream.getAudioTracks()[0].enabled = !isAudioMuted;
    muteAudioBtn.innerText = isAudioMuted ? 'Unmute Audio' : 'Mute Audio';
    muteAudioBtn.classList.toggle('muted', isAudioMuted);
});

muteVideoBtn.addEventListener('click', () => {
    if (!localStream) return;
    isVideoMuted = !isVideoMuted;
    localStream.getVideoTracks()[0].enabled = !isVideoMuted;
    muteVideoBtn.innerText = isVideoMuted ? 'Start Video' : 'Stop Video';
    muteVideoBtn.classList.toggle('muted', isVideoMuted);
});

groupToggle.addEventListener('change', () => {
    socket.emit('toggle-group', groupToggle.checked);
});

// Socket Events
socket.on('room-full', () => {
    alert("This room is limited to 2 people or group calling is disabled.");
    location.reload();
});

socket.on('room-joined', (data) => {
    roomControls.style.display = 'block';
    groupToggle.checked = data.groupCallEnabled;

    if (data.isInitiator) {
        groupToggle.disabled = false;
        groupToggleLabel.classList.remove('disabled-label');
    }

    // Connect to all users already in the room
    data.existingUsers.forEach(userId => {
        if (data.existingUsers.length >= 2 && !data.groupCallEnabled) {
            groupToggle.disabled = true; // Grey out if more than 2 people already
            groupToggleLabel.classList.add('disabled-label');
        }
        initiatePeerConnection(userId);
    });
});

socket.on('group-toggled', (isEnabled) => {
    groupToggle.checked = isEnabled;
});

// When a new user joins, WAIT for them to send the offer
socket.on('user-joined', (userId) => {
    // We just wait; the new user calls initiatePeerConnection() for us via their room-joined event
    console.log("New user joined:", userId);
});

socket.on('offer', async (payload) => {
    const pc = createPeerConnection(payload.caller);
    
    // Remote sends us a data channel in their offer, wait for 'datachannel' event
    pc.ondatachannel = (event) => setupDataChannel(payload.caller, event.channel);
    
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    
    socket.emit('answer', { target: payload.caller, caller: socket.id, sdp: answer });
});

socket.on('answer', async (payload) => {
    const peer = peers[payload.caller];
    if (peer && peer.pc) {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    }
});

socket.on('ice-candidate', async (payload) => {
    const peer = peers[payload.caller];
    if (peer && peer.pc) {
        try {
            await peer.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } catch (e) {
            console.error('Error adding received ice candidate', e);
        }
    }
});

socket.on('user-disconnected', (userId) => {
    if (peers[userId]) {
        peers[userId].pc.close();
        delete peers[userId];
    }
    const box = document.getElementById(`box-${userId}`);
    if (box) box.remove();
    updateChatInputState();
});

// Helpers
async function initiatePeerConnection(targetUserId) {
    const pc = createPeerConnection(targetUserId);
    
    const dc = pc.createDataChannel('chat');
    setupDataChannel(targetUserId, dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    
    socket.emit('offer', { target: targetUserId, caller: socket.id, sdp: offer });
}

function createPeerConnection(targetUserId) {
    const pc = new RTCPeerConnection(iceServers);
    peers[targetUserId] = { pc }; // Register peer struct

    // Send ICE candidates to specific user
    pc.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit('ice-candidate', { target: targetUserId, caller: socket.id, candidate: event.candidate });
        }
    };

    // Add local tracks to specific peer connection
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    // Handle receiving tracks
    pc.ontrack = (event) => {
        let box = document.getElementById(`box-${targetUserId}`);
        if (!box) {
            box = document.createElement('div');
            box.id = `box-${targetUserId}`;
            box.className = 'video-box';
            
            box.innerHTML = `
                <h3>Peer ${targetUserId.substring(0,4)}</h3>
                <video autoplay playsinline></video>
            `;
            videoSection.appendChild(box);
            const remoteVid = box.querySelector('video');
            remoteVid.srcObject = event.streams[0];
        }
    };

    return pc;
}

// Mesh Data Channel Logic
function setupDataChannel(targetUserId, channel) {
    peers[targetUserId].dataChannel = channel;

    channel.onopen = updateChatInputState;
    channel.onclose = updateChatInputState;

    channel.onmessage = (event) => {
        appendMessage('remote', event.data);
    };
}

function updateChatInputState() {
    // Enable chat if at least one data channel is open
    const isAnyOpen = Object.values(peers).some(p => p.dataChannel && p.dataChannel.readyState === 'open');
    chatInput.disabled = !isAnyOpen;
    sendBtn.disabled = !isAnyOpen;
}

sendBtn.addEventListener('click', sendMessage);
chatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMessage(); });

function sendMessage() {
    const msg = chatInput.value.trim();
    if (!msg) return;

    // Send the message to ALL connected peers
    let sentToAnyone = false;
    Object.values(peers).forEach(peer => {
        if (peer.dataChannel && peer.dataChannel.readyState === 'open') {
            peer.dataChannel.send(msg);
            sentToAnyone = true;
        }
    });

    if (sentToAnyone) {
        appendMessage('local', msg);
        chatInput.value = '';
    }
}

function appendMessage(sender, text) {
    const div = document.createElement('div');
    div.classList.add('message', sender);
    div.textContent = text;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}