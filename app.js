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

const colors = ["#35d9f0", "#f7d046", "#9d72ff", "#ff7d87"];
const state = {
  tool: "select",
  zoom: 1,
  panX: 0,
  panY: 0,
  mapImage: null,
  mapName: "Aktuelle Karte",
  players: [
    { id: crypto.randomUUID(), name: "Spieler 1", color: colors[0] },
    { id: crypto.randomUUID(), name: "Spieler 2", color: colors[1] },
  ],
  markers: [],
  fixedMarkers: [],
  routes: [],
  activeRoute: null,
  history: [],
  dragging: false,
  dragStart: null,
  pois: [],
  panStart: null,
  liveUrl: "",
  roomId: "",
  eventSource: null,
  livePollTimer: null,
  lastRemoteUpdatedAt: 0,
  applyingRemoteState: false,
};

try {
  const saved = JSON.parse(localStorage.getItem("fortnite-round-planner"));
  if (saved) {
    state.players = saved.players?.length ? saved.players : state.players;
    state.markers = saved.markers || [];
    state.routes = saved.routes || [];
  }
} catch {}

function save() {
  localStorage.setItem("fortnite-round-planner", JSON.stringify({
    players: state.players,
    markers: state.markers,
    routes: state.routes,
  }));
  document.querySelector("#save-status").textContent = "Gespeichert";
  window.clearTimeout(save.timer);
  save.timer = window.setTimeout(() => {
    document.querySelector("#save-status").textContent = "Gespeichert · lokal";
  }, 500);
  syncLiveState();
}

function getLivePath() {
  if (!state.liveUrl || !state.roomId) return null;
  return `${state.liveUrl.replace(/\/$/, "")}/rooms/${encodeURIComponent(state.roomId)}.json`;
}

async function syncLiveState() {
  if (!getLivePath() || state.applyingRemoteState) return;
  const payload = {
    players: state.players,
    markers: state.markers,
    routes: state.routes,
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
}

function connectLive(url, roomId) {
  state.liveUrl = url.replace(/\/$/, "");
  state.roomId = roomId;
  localStorage.setItem("fortnite-round-live", JSON.stringify({
    liveUrl: state.liveUrl,
    roomId: state.roomId,
  }));

  if (state.eventSource) state.eventSource.close();
  if (state.livePollTimer) window.clearInterval(state.livePollTimer);
  const path = getLivePath();
  state.eventSource = new EventSource(path);
  state.eventSource.onopen = () => {
    liveButton.textContent = "Live · verbunden";
  };
  state.eventSource.onerror = () => {
    liveButton.textContent = "Live · getrennt";
  };
  state.eventSource.onmessage = (event) => {
    try {
      const envelope = JSON.parse(event.data);
      if (envelope.path === "/" || envelope.path === "") {
        applyRemoteState(envelope.data);
      }
    } catch {}
  };
  state.livePollTimer = window.setInterval(async () => {
    if (!getLivePath()) return;
    try {
      const response = await fetch(getLivePath(), { cache: "no-store" });
      if (!response.ok) return;
      const remote = await response.json();
      applyRemoteState(remote);
    } catch {}
  }, 2000);
  syncLiveState();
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
    deleteAt(point);
    return;
  }
  if (state.tool === "route") {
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

  state.fixedMarkers.forEach((marker) => {
    ctx.save();
    ctx.translate(marker.x, marker.y);
    ctx.shadowColor = "rgba(0,0,0,.85)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "#35d9f0";
    ctx.fillRect(-11, -9, 22, 18);
    ctx.fillStyle = "#122d35";
    ctx.fillRect(-8, -2, 16, 4);
    ctx.shadowBlur = 0;
    if (marker.count) {
      ctx.font = "bold 11px Segoe UI";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.strokeStyle = "rgba(0,0,0,.8)";
      ctx.lineWidth = 4;
      ctx.strokeText(`${marker.count} Kisten`, 0, 14);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`${marker.count} Kisten`, 0, 14);
    }
    ctx.restore();
  });

  state.pois.forEach((poi) => {
    if (!poi.location) return;
    const x = ((poi.location.x + 131072) / 262144) * canvas.width;
    const y = ((131072 - poi.location.y) / 262144) * canvas.height;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#f7d046";
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.75)";
    ctx.lineWidth = 3;
    ctx.font = "bold 10px Segoe UI";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.strokeText(poi.name, x, y - 7);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(poi.name, x, y - 7);
    ctx.restore();
  });
}

function applyFixedChestMarkers(pois) {
  state.fixedMarkers = [];
  const chestCounts = {
    "Lantern Landing": 45,
    "Nami's Tangerine Grove": 51,
    "Windmill Village": 30,
    "Arlong Park": 38,
    "Rubber Resort": 48,
    "Buggy's Beachhead": 53,
    "Cursed Cavern": 28,
    "Loguetown": 48,
    "Baratie": 51,
    "The $.$. Rocky": 40,
    "Busy Bay": 35,
    "Plunder Port": 31,
    "The Chest": 11,
  };
  pois.forEach((poi) => {
    if (!poi.location) return;
    state.fixedMarkers.push({
      id: `fixed-chest-${poi.id}`,
      x: ((poi.location.x + 131072) / 262144) * canvas.width,
      y: ((131072 - poi.location.y) / 262144) * canvas.height,
      label: "Kisten",
      count: chestCounts[poi.name],
      fixed: true,
    });
  });
}

function loadMapSource(source, name, keepFixedMarkers = false) {
  const image = new Image();
  image.onload = () => {
    state.mapImage = image;
    state.mapName = name;
    if (!keepFixedMarkers) state.fixedMarkers = [];
    mapEmpty.hidden = true;
    mapEmpty.style.display = "none";
    mapEmpty.remove();
    document.querySelector("#map-name").textContent = name;
    renderCanvas();
  };
  image.onerror = () => alert("Die Karte konnte nicht geladen werden.");
  image.src = source;
}

document.querySelector("#map-file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => loadMapSource(reader.result, file.name);
  reader.readAsDataURL(file);
});

document.querySelector("#map-url-button").addEventListener("click", () => {
  const value = document.querySelector("#map-url").value.trim();
  if (!value) return;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    loadMapSource(url.href, url.hostname);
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
  loadMapSource("./assets/map.png", "Aktuelle Fortnite-Karte", true);

  try {
    const response = await fetch("./assets/map.json");
    if (!response.ok) return;
    const payload = await response.json();
    state.pois = payload?.data?.pois || [];
    applyFixedChestMarkers(state.pois);
    renderCanvas();
  } catch {}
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
} else if (state.liveUrl && state.roomId) {
  connectLive(state.liveUrl, state.roomId);
}

renderPlayers();
renderCanvas();
loadCurrentFortniteMap();
