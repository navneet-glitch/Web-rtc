# 🌐 WebRTC Mesh Video & Chat Application

A complete peer-to-peer (P2P) WebRTC application featuring group video calling, audio/video toggling, and real-time text messaging. Built with vanilla JavaScript, Node.js, and Socket.IO for signaling.

---

## 🏗️ Project Structure

```text
C:\Web-rtc
├── package.json       # Project configurations & dependencies
├── server.js          # Node.js backend (Signaling Server)
└── public/            # Frontend assets served to clients
    ├── index.html     # Main UI markup (Video grid, buttons, chat)
    ├── style.css      # Styling for a responsive, dynamic mesh grid
    └── app.js         # Core WebRTC logic, media handling & Socket.IO client
```

---

## 🧠 How WebRTC Works (The Theory)

WebRTC (Web Real-Time Communication) allows browsers to send video, audio, and arbitrary data directly to each other without needing a server in the middle to relay the heavy media files. However, browsers still need a way to find each other. This is called **Signaling**.

### Core Concepts:
1. **Signaling Server:** WebRTC doesn't know how to connect peer A to peer B initially. They use a signaling server (our Node.js/Socket.IO app) to exchange contact info (IP addresses, media formats).
2. **SDP (Session Description Protocol):** A format used to describe media capabilities (e.g., "I support 720p video and Opus audio"). Peers exchange SDP an `Offer` and an `Answer`.
3. **ICE Candidates (Interactive Connectivity Establishment):** Network routing information. Browsers gather their public IP addresses using **STUN servers** (like Google's public STUN) and share this with the other peer to punch through firewalls/NATs.
4. **Peer Connection (`RTCPeerConnection`):** The core WebRTC API that handles the actual P2P streaming.
5. **Data Channels (`RTCDataChannel`):** A side-channel on the Peer Connection used to send text (like our chat) or files P2P.

```mermaid
graph TD
    A[Client A] <-->|1. Signaling via WebSockets: Exchange SDP Offers/Answers & ICE| S(Node.js Signaling Server)
    B[Client B] <-->|1. Signaling via WebSockets| S
    
    A <==>|2. Peer-to-Peer Connection Established| B
    A -.->|3. Media Stream (Audio/Video)| B
    A -.->|4. RTCDataChannel (Text Chat)| B
```

---

## ⚙️ How to Setup WebRTC (Our Logic Breakdown)

Because this app supports **Mesh Topology** (Group Calling), every user creates an independent `RTCPeerConnection` with every *other* user in the room.

### 1. `server.js` - The Signaling Broker
The backend purely pushes messages. It does not touch the video.
* **`rooms` Dictionary:** Stores `rooms[roomId] = { users: Set(), groupCallEnabled: Boolean }`.
* **`join-room` Event:** A user connects. The server checks if the room is locked to 2 people. If not, it adds the user, replies with `room-joined` (listing existing users), and broadcasts `user-joined` to others.
* **`offer` / `answer` / `ice-candidate` Events:** Exact pass-throughs. The server receives data from Peer A targeted at Peer B, and instantly forwards it to Peer B via Socket.IO.

### 2. `public/app.js` - Frontend WebRTC Implementation

There are no formal JavaScript `classes` used; instead, we use modular functions and a `peers` dictionary to manage state.

**Key Variables:**
* `peers = {}`: Maps a user's Socket ID to their connection state: `{ pc: RTCPeerConnection, dataChannel: RTCDataChannel }`.
* `localStream`: Holds your local Camera and Microphone tracks (`MediaStream`).

**Core Initialization Flow:**
1. **Getting Permissions:** Clicking "Join" calls `navigator.mediaDevices.getUserMedia({ video: true, audio: true })`. This requests camera/mic access and attaches the stream to the local screen.
2. **Joining the Protocol:** Emits `socket.emit('join-room', roomId)`. 

**The Connection Flow (Function Logic):**

```mermaid
sequenceDiagram
    participant New User
    participant Existing User
    
    New User->>Server: join-room
    Server-->>New User: existing users list
    New User->>New User: initiatePeerConnection() for each existing user
    New User->>New User: createPeerConnection()
    New User->>Existing User: Sends WebRTC 'Offer'
    Existing User->>Existing User: createPeerConnection()
    Existing User->>New User: Sends WebRTC 'Answer'
    New User->>Existing User: Exchanges ICE Candidates
    Existing User->>New User: Exchanges ICE Candidates
```

* **`initiatePeerConnection(targetUserId)`**: Called by the *joiner* for every user already in the room. It creates a Data Channel, generates an `Offer`, and sends it.
* **`createPeerConnection(targetUserId)`**: The heart of the P2P setup (called by both sides):
  * Instantiates `new RTCPeerConnection(iceServers)`.
  * Adds local media: `localStream.getTracks().forEach(...)`.
  * **Event `onicecandidate`**: When the browser finds a network route, send it to the other user.
  * **Event `ontrack`**: When the remote user's video arrives, dynamically create a new `<video>` HTML element and append it to the grid.
* **`setupDataChannel(targetUserId, channel)`**: Binds event listeners for `onmessage` (to append text to the chat box) and manages the disabled/enabled state of the send button based on connectivity.

**Mute/Video Controls Logic:**
We mute by directly disabling the hardware track:
`localStream.getAudioTracks()[0].enabled = false;` (Mutes Audio)
`localStream.getVideoTracks()[0].enabled = false;` (Stops Video Transmission)

---

## � Quick Setup & Run (Local Machine)

1. **Install Node.js & NPM:** Make sure Node/NPM are installed.
2. **Install Dependencies:** Open the folder `C:\Web-rtc` in your terminal and run:
   ```bash
   npm install
   ```
3. **Start the server:**
   ```bash
   node server.js
   ```
4. **Open in Browser:** Go to `http://localhost:3000` in two different tabs to test locally!

---

## 🚀 How to Setup Ngrok (Easy Multi-Device Testing)

Because WebRTC mandates high security, **browsers block Microphone and Camera access if the URL does not use HTTPS** (unless accessing from `localhost`). To test this app across multiple devices on the same local network, we use **Ngrok** to create a secure tunnel.

### 1. Simple Ngrok Setup:
1. **Download Ngrok:** Go to [ngrok.com/download](https://ngrok.com/download) and download the version for Windows/Mac/Linux.
2. **Install:** You can also install via NPM easily globally: `npm install -g ngrok`. Alternatively, download the zip and extract the `.exe`.
3. **Get an Auth Token:** 
   - Sign up for a free Ngrok account.
   - Go to your Ngrok dashboard, click **"Your Authtoken"** and copy the string.
4. **Authenticate your PC:** Run this command (only needed the very first time):
   ```bash
   ngrok config add-authtoken YOUR_COPIED_TOKEN_HERE
   ```

### 2. Running your App globally via Ngrok:
1. Ensure your node server is running (`node server.js`).
2. Open a **new** terminal window and expose port 3000 to the world:
   ```bash
   ngrok http 3000
   ```
3. Ngrok will output an interface. Look for the secure `Forwarding` URL that starts with HTTPS (e.g., `https://a1b2-c3d4.ngrok-free.app`).
4. **Connect Devices:**
   Open this **HTTPS URL** on your mobile phone, tablet, or another computer anywhere in the world! The browser will securely prompt for Camera and Microphone permissions.

---

## 🔧 Troubleshooting & Common Issues

### ❌ Issue: Browser says "Camera/Microphone Permission Denied"
- **Cause:** You are connecting via a local IP (e.g., `http://192.168.1.10:3000`). Browsers block this on HTTP.
- **Fix:** Always use the `https://...ngrok-free.app` URL to access the site on phones and secondary PCs. `localhost` is the only exception that runs over HTTP.

### ❌ Issue: The Video is Black or Doesn't Load
- **Cause:** Network firewalls or NAT types blocking direct P2P connections.
- **Fix:** Ensure both devices allow browser camera access. Check if you accidentally hit the "Stop Video" button. Our code includes fallback Google STUN servers (`stun:stun.l.google.com:19302`) to bypass 99% of NAT issues, so wait 5-10 seconds for the ICE candidate exchange to resolve.

### ❌ Issue: Ngrok URL says "Bad Gateway" or "Connection Refused"
- **Cause:** The Node.js server (`server.js`) isn't running or crashed, but Ngrok is still open.
- **Fix:** Go back to your first terminal, press `Ctrl + C` to stop the server, and rerun `node server.js`. Refresh your ngrok page.

### ❌ Issue: Ngrok Session Expired
- **Cause:** Free Ngrok sessions timeout after a few hours of inactivity.
- **Fix:** Close the Ngrok terminal (`Ctrl + C`) and restart it using `ngrok http 3000`. You will get a **new** URL, so be sure to share the new URL with your peers!