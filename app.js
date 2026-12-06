const canvas = document.querySelector("#map-canvas");
const ctx = canvas.getContext("2d");
const shell = document.querySelector("#canvas-shell");
const mapEmpty = document.querySelector("#map-empty");
const playerList = document.querySelector("#player-list");
const routePlayer = document.querySelector("#route-player");
const zoomLabel = document.querySelector("#zoom-label");
const liveDialog = document.querySelector("#live-dialog");
const liveButton = document.querySelector("#live-button");
const firebaseUrlInput = document.querySelector("#firebase-url");
const roomIdInput = document.querySelector("#room-id");
const DEFAULT_MAP_SOURCE = "./assets/map.png?v=fortnitegg-map";

const colors = ["#35d9f0", "#f7d046", "#9d72ff", "#ff7d87"];
const state = {
  tool: "select",
  zoom: 1,
  panX: 0,
  panY: 0,
  mapImage: null,
  mapSource: DEFAULT_MAP_SOURCE,
  mapLoadToken: 0,
  mapName: "Aktuelle Karte",
  players: [
    { id: crypto.randomUUID(), name: "Spieler 1", color: colors[0] },
    { id: crypto.randomUUID(), name: "Spieler 2", color: colors[1] },
  ],
  markers: [],
  routes: [],
  activeRoute: null,
  history: [],
  dragging: false,
  dragStart: null,
  panStart: null,
  liveUrl: "",
  roomId: "",
  eventSource: null,
  livePollTimer: null,
  liveReady: false,
  liveConnectionId: 0,
  lastRemoteUpdatedAt: 0,
  applyingRemoteState: false,
  playerCode: "",
  activeMapId: "",
  ownerCode: "",
  inviteCode: "",
  mapName: "Aktuelle Fortnite-Karte",
  members: [],
  memberPermissions: {
    addMarkers: true,
    addRoutes: true,
    rename: true,
    delete: false,
  },
  isShared: false,
};

try {
  const saved = JSON.parse(localStorage.getItem("fortnite-round-planner"));
  if (saved) {
    state.players = saved.players?.length ? saved.players : state.players;
    state.markers = saved.markers || [];
    state.routes = saved.routes || [];
  }
} catch {}

function createCode(length = 8) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
}

try {
  state.playerCode = localStorage.getItem("fortnite-player-code") || createCode(10);
  localStorage.setItem("fortnite-player-code", state.playerCode);
} catch {
  state.playerCode = createCode(10);
}

try {
  const activeMapId = localStorage.getItem("fortnite-active-map");
  const activeMap = getSavedMaps().find((map) => map.id === activeMapId);
  if (activeMap) {
    state.activeMapId = activeMap.id;
    state.mapName = activeMap.name || "Meine Map";
    state.mapSource =
      activeMap.mapImage === "./assets/map.png"
        ? DEFAULT_MAP_SOURCE
        : activeMap.mapImage || DEFAULT_MAP_SOURCE;
    state.inviteCode = activeMap.inviteCode || activeMap.id;
    state.ownerCode = activeMap.ownerCode || state.playerCode;
    state.members = activeMap.members || [];
    state.memberPermissions = { ...state.memberPermissions, ...(activeMap.memberPermissions || {}) };
    state.players = activeMap.players?.length ? activeMap.players : state.players;
    state.markers = activeMap.markers || [];
    state.routes = activeMap.routes || [];
    state.isShared = Boolean(activeMap.isShared);
  }
} catch {}

function saveLocalSnapshot() {
  const snapshot = {
    players: state.players,
    markers: state.markers,
    routes: state.routes,
  };
  localStorage.setItem("fortnite-round-planner", JSON.stringify(snapshot));
  saveActiveMap(snapshot);
}

function save() {
  saveLocalSnapshot();
  document.querySelector("#save-status").textContent = "Gespeichert";
  window.clearTimeout(save.timer);
  save.timer = window.setTimeout(() => {
    document.querySelector("#save-status").textContent = "Gespeichert · lokal";
  }, 500);
  syncLiveState();
}

function getSavedMaps() {
  try {
    return JSON.parse(localStorage.getItem("fortnite-map-storage")) || [];
  } catch {
    return [];
  }
}

function saveActiveMap(extra = {}) {
  if (!state.activeMapId) return;
  const maps = getSavedMaps();
  const map = {
    id: state.activeMapId,
    name: state.mapName,
    inviteCode: state.inviteCode,
    ownerCode: state.ownerCode,
    members: state.members,
    memberPermissions: state.memberPermissions,
    mapImage: state.mapSource,
    isShared: state.isShared,
    updatedAt: Date.now(),
    players: state.players,
    markers: state.markers,
    routes: state.routes,
    ...extra,
  };
  const next = [map, ...maps.filter((item) => item.id !== state.activeMapId)];
  try {
    localStorage.setItem("fortnite-map-storage", JSON.stringify(next));
    localStorage.setItem("fortnite-active-map", state.activeMapId);
  } catch (error) {
    document.querySelector("#save-status").textContent =
      error.name === "QuotaExceededError" ? "Map-Speicher voll" : "Map konnte nicht gespeichert werden";
  }
}

function getLivePath() {
  if (!state.liveUrl || !state.roomId) return null;
  return `${state.liveUrl.replace(/\/$/, "")}/rooms/${encodeURIComponent(state.roomId)}.json`;
}

async function syncLiveState() {
  if (!getLivePath() || !state.liveReady || state.applyingRemoteState) return;
  const payload = {
    players: state.players,
    markers: state.markers,
    routes: state.routes,
    mapName: state.mapName,
    ownerCode: state.ownerCode,
    inviteCode: state.inviteCode,
    members: state.members,
    memberPermissions: state.memberPermissions,
    updatedAt: Date.now(),
  };
  try {
    const response = await fetch(getLivePath(), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    document.querySelector("#save-status").textContent = "Live gespeichert";
    liveButton.textContent = "Live · verbunden";
  } catch (error) {
    liveButton.textContent = "Live · Fehler";
  }
}

function applyRemoteState(remote) {
  if (!remote || typeof remote !== "object") return;
  if (remote.updatedAt && remote.updatedAt <= (state.lastRemoteUpdatedAt || 0)) return;
  state.lastRemoteUpdatedAt = remote.updatedAt || Date.now();
  state.applyingRemoteState = true;
  if (Array.isArray(remote.players) && remote.players.length) state.players = remote.players;
  if (Array.isArray(remote.markers)) state.markers = remote.markers;
  if (Array.isArray(remote.routes)) state.routes = remote.routes;
  if (typeof remote.mapName === "string") state.mapName = remote.mapName;
  if (typeof remote.ownerCode === "string") state.ownerCode = remote.ownerCode;
  if (typeof remote.inviteCode === "string") state.inviteCode = remote.inviteCode;
  if (Array.isArray(remote.members)) state.members = remote.members;
  const currentMember = state.members.find((member) => member.code === state.playerCode);
  if (!currentMember && state.ownerCode !== state.playerCode) {
    state.members.push({
      code: state.playerCode,
      name: `Player ${state.playerCode.slice(0, 4)}`,
      joinedAt: Date.now(),
    });
  }
  if (remote.memberPermissions && typeof remote.memberPermissions === "object") {
    state.memberPermissions = { ...state.memberPermissions, ...remote.memberPermissions };
  }
  state.applyingRemoteState = false;
  state.activeRoute = null;
  renderPlayers();
  renderCanvas();
  document.querySelector("#save-status").textContent = "Live aktualisiert";
  localStorage.setItem("fortnite-round-planner", JSON.stringify({
    players: state.players,
    markers: state.markers,
    routes: state.routes,
  }));
  saveActiveMap();
}

function connectLive(url, roomId) {
  state.liveUrl = url.replace(/\/$/, "");
  state.roomId = roomId;
  state.activeMapId = roomId;
  state.inviteCode = roomId;
  state.isShared = true;
  state.liveReady = false;
  state.lastRemoteUpdatedAt = 0;
  const connectionId = ++state.liveConnectionId;
  localStorage.setItem("fortnite-round-live", JSON.stringify({
    liveUrl: state.liveUrl,
    roomId: state.roomId,
  }));

  if (state.eventSource) state.eventSource.close();
  if (state.livePollTimer) window.clearInterval(state.livePollTimer);
  const path = getLivePath();
  state.eventSource = new EventSource(path);
  state.eventSource.onopen = () => {
    if (connectionId !== state.liveConnectionId) return;
    liveButton.textContent = "Live · verbunden";
  };
  state.eventSource.onerror = () => {
    if (connectionId !== state.liveConnectionId) return;
    liveButton.textContent = "Live · getrennt";
  };
  state.eventSource.onmessage = (event) => {
    if (connectionId !== state.liveConnectionId) return;
    try {
      const envelope = JSON.parse(event.data);
      if (envelope.path === "/" || envelope.path === "") {
        applyRemoteState(envelope.data);
        state.liveReady = true;
      }
    } catch {}
  };
  state.livePollTimer = window.setInterval(async () => {
    if (!getLivePath() || connectionId !== state.liveConnectionId) return;
    try {
      const response = await fetch(getLivePath(), { cache: "no-store" });
      if (!response.ok || connectionId !== state.liveConnectionId) return;
      const remote = await response.json();
      if (remote && typeof remote === "object") {
        applyRemoteState(remote);
        state.liveReady = true;
      }
    } catch {}
  }, 2000);
  fetch(path, { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((remote) => {
      if (connectionId !== state.liveConnectionId) return;
      if (remote && typeof remote === "object") applyRemoteState(remote);
      state.liveReady = true;
      if (!remote) syncLiveState();
    })
    .catch(() => {
      if (connectionId === state.liveConnectionId) {
        liveButton.textContent = "Live · Fehler";
      }
    });
}

function disconnectLive() {
  state.liveConnectionId++;
  state.liveReady = false;
  if (state.eventSource) state.eventSource.close();
  if (state.livePollTimer) window.clearInterval(state.livePollTimer);
  state.eventSource = null;
  state.livePollTimer = null;
  state.roomId = "";
  state.isShared = false;
  liveButton.textContent = "Offline";
}

function snapshot() {
  state.history.push(JSON.stringify({
    players: state.players,
    markers: state.markers,
    routes: state.routes,
  }));
  if (state.history.length > 30) state.history.shift();
}

function playerById(id) {
  return state.players.find((player) => player.id === id);
}

function selectedPlayer() {
  return playerById(routePlayer.value) || state.players[0];
}

function renderPlayers() {
  playerList.replaceChildren();
  routePlayer.replaceChildren();
  state.players.forEach((player) => {
    const row = document.createElement("div");
    row.className = "player-row";

    const color = document.createElement("input");
    color.type = "color";
    color.value = player.color;
    color.addEventListener("input", () => {
      player.color = color.value;
      renderCanvas();
      save();
    });

    const name = document.createElement("input");
    name.type = "text";
    name.value = player.name;
    name.addEventListener("input", () => {
      player.name = name.value;
      save();
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-player";
    remove.textContent = "×";
    remove.disabled = state.players.length === 1;
    remove.addEventListener("click", () => {
      snapshot();
      state.players = state.players.filter((item) => item.id !== player.id);
      renderPlayers();
      renderCanvas();
      save();
    });

    row.append(color, name, remove);
    playerList.append(row);

    const option = document.createElement("option");
    option.value = player.id;
    option.textContent = player.name || "Spieler";
    routePlayer.append(option);
  });
}

document.querySelector("#add-player").addEventListener("click", () => {
  snapshot();
  const index = state.players.length;
  state.players.push({
    id: crypto.randomUUID(),
    name: `Spieler ${index + 1}`,
    color: colors[index % colors.length],
  });
  renderPlayers();
  save();
});

document.querySelectorAll(".tool-button").forEach((button) => {
  button.addEventListener("click", () => {
    state.tool = button.dataset.tool;
    state.activeRoute = null;
    document.querySelectorAll(".tool-button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    shell.style.cursor = state.tool === "select" ? "grab" : "crosshair";
  });
});

function applyTransform() {
  canvas.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
  zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
}

function setZoom(nextZoom, focusX = shell.clientWidth / 2, focusY = shell.clientHeight / 2) {
  const oldZoom = state.zoom;
  state.zoom = Math.min(3, Math.max(.5, nextZoom));
  const ratio = state.zoom / oldZoom;
  state.panX = focusX - (focusX - state.panX) * ratio;
  state.panY = focusY - (focusY - state.panY) * ratio;
  applyTransform();
}

document.querySelector("#zoom-in").addEventListener("click", () => setZoom(state.zoom + .15));
document.querySelector("#zoom-out").addEventListener("click", () => setZoom(state.zoom - .15));
shell.addEventListener("wheel", (event) => {
  event.preventDefault();
  const rect = shell.getBoundingClientRect();
  setZoom(state.zoom * (event.deltaY > 0 ? .9 : 1.1), event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * canvas.width / rect.width,
    y: (event.clientY - rect.top) * canvas.height / rect.height,
  };
}

function findMarkerAt(point) {
  return [...state.markers].reverse().find((marker) =>
    Math.hypot(marker.x - point.x, marker.y - point.y) <= 28
  );
}

function distanceToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (!dx && !dy) return Math.hypot(point.x - start.x, point.y - start.y);
  const amount = Math.max(0, Math.min(1,
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)
  ));
  return Math.hypot(
    point.x - (start.x + amount * dx),
    point.y - (start.y + amount * dy)
  );
}

function findRouteAt(point) {
  return [...state.routes].reverse().find((route) => {
    if (route.points.length === 1) {
      return Math.hypot(route.points[0].x - point.x, route.points[0].y - point.y) <= 24;
    }
    for (let index = 1; index < route.points.length; index++) {
      if (distanceToSegment(point, route.points[index - 1], route.points[index]) <= 24) return true;
    }
    return false;
  });
}

function deleteAt(point) {
  const marker = findMarkerAt(point);
  if (marker) {
    state.markers = state.markers.filter((item) => item.id !== marker.id);
  } else {
    const route = findRouteAt(point);
    if (route) {
      state.routes = state.routes.filter((item) => item.id !== route.id);
      if (state.activeRoute?.id === route.id) state.activeRoute = null;
    } else {
      state.history.pop();
      return;
    }
  }
  renderCanvas();
  save();
}

shell.addEventListener("pointerdown", (event) => {
  if (state.tool === "select") {
    const point = canvasPoint(event);
    const marker = findMarkerAt(point);
    if (marker) {
      if (!canPerform("rename")) return;
      const name = prompt("Name für diese Markierung:", marker.label);
      if (name?.trim()) {
        snapshot();
        marker.label = name.trim();
        renderCanvas();
        save();
      }
      return;
    }
    const route = findRouteAt(point);
    if (route) {
      if (!canPerform("rename")) return;
      const name = prompt("Name für diese Route:", route.name || "Route");
      if (name?.trim()) {
        snapshot();
        route.name = name.trim();
        renderCanvas();
        save();
      }
      return;
    }
    state.dragging = true;
    state.panStart = { x: event.clientX - state.panX, y: event.clientY - state.panY };
    shell.setPointerCapture(event.pointerId);
    shell.style.cursor = "grabbing";
    return;
  }

  const point = canvasPoint(event);
  snapshot();
  if (state.tool === "delete") {
    if (!canPerform("delete")) return;
    deleteAt(point);
    return;
  }
  if (state.tool === "route") {
    if (!canPerform("addRoutes")) return;
    if (!state.activeRoute) {
      const player = selectedPlayer();
      const name = prompt("Name für diese Route:", player?.name || "Route");
      state.activeRoute = {
        id: crypto.randomUUID(),
        playerId: player.id,
        name: name?.trim() || player?.name || "Route",
        points: [point],
      };
      state.routes.push(state.activeRoute);
    } else {
      if (!canPerform("addMarkers")) return;
      state.activeRoute.points.push(point);
    }
  } else {
    const marker = {
      id: crypto.randomUUID(),
      type: state.tool,
      x: point.x,
      y: point.y,
      label: state.tool === "spot" ? "Spot" : state.tool === "chest" ? "Kiste" : "Tresor",
      playerId: selectedPlayer()?.id,
    };
    const name = prompt("Name für diese Markierung:", marker.label);
    if (name?.trim()) marker.label = name.trim();
    state.markers.push(marker);
  }
  renderCanvas();
  save();
});

shell.addEventListener("pointermove", (event) => {
  if (!state.dragging) return;
  state.panX = event.clientX - state.panStart.x;
  state.panY = event.clientY - state.panStart.y;
  applyTransform();
});

shell.addEventListener("pointerup", (event) => {
  state.dragging = false;
  shell.style.cursor = state.tool === "select" ? "grab" : "crosshair";
  if (shell.hasPointerCapture(event.pointerId)) shell.releasePointerCapture(event.pointerId);
});

canvas.addEventListener("dblclick", () => {
  if (state.tool === "route") state.activeRoute = null;
});

function drawMarker(marker) {
  const x = marker.x;
  const y = marker.y;
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = "rgba(0,0,0,.8)";
  ctx.shadowBlur = 8;

  if (marker.type === "spot") {
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(12, 12);
    ctx.lineTo(-12, 12);
    ctx.closePath();
    ctx.fillStyle = "#f7d046";
    ctx.fill();
  } else if (marker.type === "chest") {
    ctx.fillStyle = "#35d9f0";
    ctx.fillRect(-9, -8, 18, 16);
    ctx.fillStyle = "#122d35";
    ctx.fillRect(-7, -2, 14, 3);
  } else {
    ctx.beginPath();
    ctx.moveTo(-11, -8);
    ctx.lineTo(11, -8);
    ctx.lineTo(14, 0);
    ctx.lineTo(9, 9);
    ctx.lineTo(-9, 9);
    ctx.lineTo(-14, 0);
    ctx.closePath();
    ctx.fillStyle = "#9d72ff";
    ctx.fill();
  }

  ctx.shadowBlur = 0;
  ctx.font = "bold 11px Segoe UI";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(0,0,0,.75)";
  ctx.lineWidth = 4;
  ctx.strokeText(marker.label, 0, 14);
  ctx.fillText(marker.label, 0, 14);
  ctx.restore();
}

function renderCanvas() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#252e38";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,.05)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += 50) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 50) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
  }
  ctx.restore();

  if (state.mapImage) {
    ctx.drawImage(state.mapImage, 0, 0, canvas.width, canvas.height);
  } else {
    ctx.fillStyle = "rgba(9,14,20,.3)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  state.routes.forEach((route) => {
    if (route.points.length < 1) return;
    const player = playerById(route.playerId);
    ctx.save();
    ctx.strokeStyle = player?.color || "#ffffff";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(route.points[0].x, route.points[0].y);
    route.points.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
    ctx.stroke();
    ctx.setLineDash([]);
    route.points.forEach((point, index) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, index === 0 ? 7 : 4, 0, Math.PI * 2);
      ctx.fillStyle = player?.color || "#ffffff";
      ctx.fill();
    });
    if (route.name && route.points[0]) {
      ctx.font = "bold 11px Segoe UI";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.strokeStyle = "rgba(0,0,0,.75)";
      ctx.lineWidth = 4;
      ctx.strokeText(route.name, route.points[0].x, route.points[0].y - 10);
      ctx.fillStyle = player?.color || "#ffffff";
      ctx.fillText(route.name, route.points[0].x, route.points[0].y - 10);
    }
    ctx.restore();
  });

  state.markers.forEach(drawMarker);

}

function getPersistentMapImage(source, image) {
  if (!source.startsWith("data:image/")) return source;
  const maxDimension = 1600;
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
  const resized = document.createElement("canvas");
  resized.width = Math.max(1, Math.round(image.naturalWidth * scale));
  resized.height = Math.max(1, Math.round(image.naturalHeight * scale));
  resized.getContext("2d").drawImage(image, 0, 0, resized.width, resized.height);
  return resized.toDataURL("image/webp", 0.82);
}

function loadMapSource(source, name) {
  const token = ++state.mapLoadToken;
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      if (token !== state.mapLoadToken) {
        resolve(false);
        return;
      }
      state.mapImage = image;
      state.mapSource = getPersistentMapImage(source, image);
      state.mapName = name;
      mapEmpty.hidden = true;
      mapEmpty.style.display = "none";
      mapEmpty.remove();
      document.querySelector("#map-name").textContent = name;
      renderCanvas();
      resolve(true);
    };
    image.onerror = () => reject(new Error("Das Kartenbild konnte nicht geladen werden."));
    image.src = source;
  });
}

document.querySelector("#map-file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      await loadMapSource(reader.result, file.name);
      save();
    } catch (error) {
      alert(error.message);
    }
  };
  reader.readAsDataURL(file);
});

document.querySelector("#map-url-button").addEventListener("click", () => {
  const value = document.querySelector("#map-url").value.trim();
  if (!value) return;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    loadMapSource(url.href, url.hostname)
      .then(() => save())
      .catch((error) => alert(error.message));
  } catch {
    alert("Bitte eine gültige HTTP/HTTPS-Karten-URL eingeben.");
  }
});

document.querySelector("#undo-button").addEventListener("click", () => {
  if (!state.history.length) return;
  const restored = JSON.parse(state.history.pop());
  state.players = restored.players;
  state.markers = restored.markers;
  state.routes = restored.routes;
  state.activeRoute = null;
  renderPlayers();
  renderCanvas();
  save();
});

document.querySelector("#reset-button").addEventListener("click", () => {
  if (!confirm("Alle Marker und Routen dieses Plans löschen?")) return;
  snapshot();
  state.markers = [];
  state.routes = [];
  state.activeRoute = null;
  renderCanvas();
  save();
});

document.querySelector("#export-button").addEventListener("click", () => {
  const link = document.createElement("a");
  link.download = "fortnite-round-plan.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
});

async function loadCurrentFortniteMap() {
  try {
    await loadMapSource(
      state.mapSource || DEFAULT_MAP_SOURCE,
      state.mapName || "Aktuelle Fortnite-Karte",
    );
  } catch (error) {
    alert(error.message);
  }
}

liveButton.addEventListener("click", () => {
  firebaseUrlInput.value = state.liveUrl;
  roomIdInput.value = state.roomId;
  liveDialog.showModal();
});

document.querySelector("#live-close").addEventListener("click", () => liveDialog.close());

document.querySelector("#live-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!firebaseUrlInput.reportValidity() || !roomIdInput.reportValidity()) return;
  try {
    const url = new URL(firebaseUrlInput.value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
    connectLive(url.href, roomIdInput.value.trim());
    liveDialog.close();
  } catch {
    alert("Bitte eine gültige Firebase-Realtime-Database URL eingeben.");
  }
});

document.querySelector("#copy-room-link").addEventListener("click", async () => {
  const url = new URL(window.location.href);
  const firebaseUrl = firebaseUrlInput.value.trim();
  const roomId = roomIdInput.value.trim();
  if (firebaseUrl) url.searchParams.set("firebase", firebaseUrl);
  if (roomId) url.searchParams.set("room", roomId);
  try {
    await navigator.clipboard.writeText(url.toString());
    document.querySelector("#copy-room-link").textContent = "Kopiert";
    window.setTimeout(() => {
      document.querySelector("#copy-room-link").textContent = "Link kopieren";
    }, 1200);
  } catch {
    prompt("Raum-Link:", url.toString());
  }
});

const liveParams = new URLSearchParams(window.location.search);
try {
  const liveSettings = JSON.parse(localStorage.getItem("fortnite-round-live"));
  if (liveSettings) {
    state.liveUrl = liveSettings.liveUrl || "";
    state.roomId = liveSettings.roomId || "";
  }
} catch {}

const linkedFirebase = liveParams.get("firebase");
const linkedRoom = liveParams.get("room");
if (linkedFirebase && linkedRoom) {
  state.liveUrl = linkedFirebase;
  state.roomId = linkedRoom;
  connectLive(state.liveUrl, state.roomId);
} else if (state.liveUrl && state.isShared && state.activeMapId) {
  connectLive(state.liveUrl, state.inviteCode || state.activeMapId);
} else if (!state.activeMapId) {
  state.activeMapId = createCode(8);
  state.ownerCode = state.playerCode;
  state.inviteCode = state.activeMapId;
}

function isOwner() {
  return !state.ownerCode || state.ownerCode === state.playerCode;
}

function canPerform(action) {
  return isOwner() || Boolean(state.memberPermissions[action]);
}

function renderMapStorage() {
  const container = document.querySelector("#map-storage");
  container.replaceChildren();
  getSavedMaps().forEach((map) => {
    const card = document.createElement("article");
    card.className = "map-card";
    const owned = map.ownerCode === state.playerCode;
    card.innerHTML = `
      <div>
        <strong>${escapeHtml(map.name || "Unbenannte Map")}</strong>
        <span>${owned ? "Eigentümer" : "Mitglied"} · Code ${escapeHtml(map.inviteCode || map.id)}</span>
      </div>
    `;
    const open = document.createElement("button");
    open.type = "button";
    open.className = "icon-button";
    open.textContent = "Öffnen";
    open.addEventListener("click", () => openSavedMap(map));
    const rename = document.createElement("button");
    rename.type = "button";
    rename.className = "icon-button";
    rename.textContent = "Umbenennen";
    rename.disabled = map.ownerCode && map.ownerCode !== state.playerCode;
    rename.addEventListener("click", () => {
      const name = prompt("Neuer Map-Name:", map.name || "Unbenannte Map");
      if (!name?.trim()) return;
      const maps = getSavedMaps();
      const storedMap = maps.find((item) => item.id === map.id);
      if (!storedMap) return;
      storedMap.name = name.trim();
      localStorage.setItem("fortnite-map-storage", JSON.stringify(maps));
      if (state.activeMapId === map.id) {
        state.mapName = storedMap.name;
        document.querySelector("#map-name").textContent = state.mapName;
        saveActiveMap();
        syncLiveState();
      }
      renderMapStorage();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-map";
    remove.textContent = "Löschen";
    remove.addEventListener("click", () => {
      if (!confirm(`Map „${map.name || "Unbenannte Map"}“ aus deiner Storage löschen?`)) return;
      const maps = getSavedMaps().filter((item) => item.id !== map.id);
      localStorage.setItem("fortnite-map-storage", JSON.stringify(maps));
      renderMapStorage();
    });
    card.append(open, rename, remove);
    container.append(card);
  });
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = String(value);
  return element.innerHTML;
}

async function openSavedMap(map) {
  const imageSource =
    map.mapImage === "./assets/map.png" ? DEFAULT_MAP_SOURCE : map.mapImage || DEFAULT_MAP_SOURCE;
  try {
    const loaded = await loadMapSource(imageSource, map.name || "Meine Map");
    if (!loaded) return;
  } catch (error) {
    alert(error.message);
    return;
  }

  state.activeMapId = map.id;
  state.mapName = map.name || "Meine Map";
  state.inviteCode = map.inviteCode || map.id;
  state.ownerCode = map.ownerCode || state.playerCode;
  state.members = map.members || [];
  state.memberPermissions = { ...state.memberPermissions, ...(map.memberPermissions || {}) };
  state.players = map.players?.length ? map.players : state.players;
  state.markers = map.markers || [];
  state.routes = map.routes || [];
  state.activeRoute = null;
  state.history = [];
  state.zoom = 1;
  state.panX = 0;
  state.panY = 0;
  state.isShared = Boolean(map.isShared);
  applyTransform();
  document.querySelector("#map-name").textContent = state.mapName;
  document.querySelector("#maps-dialog").close();
  renderPlayers();
  renderCanvas();
  if (state.isShared && state.liveUrl) {
    saveLocalSnapshot();
    connectLive(state.liveUrl, map.inviteCode || map.id);
  } else {
    disconnectLive();
    saveLocalSnapshot();
  }
}

async function createNewMap() {
  const name = prompt("Name der neuen Map:", "Neue Fortnite-Map");
  if (!name?.trim()) return;
  try {
    await loadMapSource(DEFAULT_MAP_SOURCE, "Aktuelle Fortnite-Karte");
  } catch (error) {
    alert(error.message);
    return;
  }
  state.activeMapId = createCode(8);
  state.inviteCode = state.activeMapId;
  state.ownerCode = state.playerCode;
  state.mapName = name.trim();
  state.mapSource = DEFAULT_MAP_SOURCE;
  state.isShared = false;
  state.players = [{ id: crypto.randomUUID(), name: "Spieler 1", color: colors[0] }];
  state.markers = [];
  state.routes = [];
  state.members = [];
  state.memberPermissions = { addMarkers: true, addRoutes: true, rename: true, delete: false };
  state.history = [];
  state.activeRoute = null;
  state.zoom = 1;
  state.panX = 0;
  state.panY = 0;
  applyTransform();
  disconnectLive();
  document.querySelector("#map-name").textContent = state.mapName;
  renderPlayers();
  renderCanvas();
  saveActiveMap();
  document.querySelector("#maps-dialog").close();
  save();
}

function renderMembers() {
  const container = document.querySelector("#member-list");
  container.replaceChildren();
  const owner = document.createElement("div");
  owner.className = "member-row";
  owner.innerHTML = `<strong>Map-Ersteller</strong><span>${escapeHtml(state.ownerCode || state.playerCode)}${isOwner() ? " · Du" : ""}</span>`;
  container.append(owner);
  state.members.forEach((member) => {
    const row = document.createElement("div");
    row.className = "member-row";
    row.innerHTML = `<strong>${escapeHtml(member.name || "Spieler")}</strong><span>${escapeHtml(member.code)}</span>`;
    if (isOwner()) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-member";
      remove.textContent = "Entfernen";
      remove.addEventListener("click", () => {
        state.members = state.members.filter((item) => item.code !== member.code);
        renderMembers();
        save();
      });
      row.append(remove);
    }
    container.append(row);
  });
  if (isOwner()) {
    const panel = document.createElement("div");
    panel.className = "permission-panel";
    panel.innerHTML = "<strong>Rechte für eingeladene Spieler</strong>";
    [
      ["addMarkers", "Marker setzen"],
      ["addRoutes", "Routen zeichnen"],
      ["rename", "Umbenennen"],
      ["delete", "Löschen"],
    ].forEach(([key, label]) => {
      const row = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(state.memberPermissions[key]);
      checkbox.addEventListener("change", () => {
        state.memberPermissions[key] = checkbox.checked;
        save();
      });
      row.append(checkbox, document.createTextNode(label));
      panel.append(row);
    });
    container.append(panel);
  }
  if (!isOwner()) {
    const permissions = document.createElement("p");
    permissions.className = "permission-note";
    permissions.textContent = `Deine Rechte: ${Object.entries(state.memberPermissions).filter(([, enabled]) => enabled).map(([key]) => key).join(", ") || "Nur ansehen"}`;
    container.append(permissions);
  }
}

document.querySelector("#maps-button").addEventListener("click", () => {
  renderMapStorage();
  document.querySelector("#maps-dialog").showModal();
});
document.querySelector("#maps-close").addEventListener("click", () => document.querySelector("#maps-dialog").close());
document.querySelector("#new-map-button").addEventListener("click", createNewMap);

document.querySelector("#player-button").addEventListener("click", () => {
  document.querySelector("#player-code-input").value = state.playerCode;
  document.querySelector("#invite-code-input").value = state.inviteCode || "";
  renderMembers();
  document.querySelector("#player-dialog").showModal();
});
document.querySelector("#player-close").addEventListener("click", () => document.querySelector("#player-dialog").close());
document.querySelector("#copy-player-code").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(state.playerCode);
    document.querySelector("#copy-player-code").textContent = "Kopiert";
  } catch {
    prompt("Deine Player-ID:", state.playerCode);
  }
});
document.querySelector("#join-map-button").addEventListener("click", () => {
  const code = document.querySelector("#invite-code-input").value.trim().toUpperCase();
  if (!code) return;
  if (!state.liveUrl) {
    liveDialog.showModal();
    roomIdInput.value = code;
  } else {
    connectLive(state.liveUrl, code);
  }
  document.querySelector("#player-dialog").close();
});

renderPlayers();
renderCanvas();
loadCurrentFortniteMap();
