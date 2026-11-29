const video = document.getElementById("video");
const imagePreview = document.getElementById("imagePreview");
const canvas = document.getElementById("overlay");
const context = canvas.getContext("2d");
const videoStage = document.getElementById("videoStage");
const cameraButton = document.getElementById("cameraButton");
const livePill = document.getElementById("livePill");
const modelStatus = document.getElementById("modelStatus");
const detectorStatus = document.getElementById("detectorStatus");
const detectorDetail = document.getElementById("detectorDetail");
const objectList = document.getElementById("objectList");
const activityList = document.getElementById("activityList");
const personCount = document.getElementById("personCount");
const vehicleCount = document.getElementById("vehicleCount");
const alertCount = document.getElementById("alertCount");
const fpsCount = document.getElementById("fpsCount");
const objectCount = document.getElementById("objectCount");
const confidenceValue = document.getElementById("confidenceValue");
const confidenceBar = document.getElementById("confidenceBar");
const notificationBadge = document.getElementById("notificationBadge");
const toastContainer = document.getElementById("toastContainer");

let stream = null;
let cameraActive = false;
let uploadedImage = null;
let detectionTimer = null;
let alerts = 0;
let frameCount = 0;
let lastFpsTime = performance.now();
let backendBusy = false;
const seenObjects = new Set();

async function loadStatus() {
  try {
    const response = await fetch("/api/status");
    const status = await response.json();
    if (status.ready) {
      modelStatus.textContent = `${status.detector} ready`;
      detectorStatus.textContent = "Python detector ready";
      showToast("Python OpenCV detector ready");
    } else {
      modelStatus.textContent = "Model unavailable";
      detectorStatus.textContent = "Detection unavailable";
      detectorDetail.textContent = "Check Python model installation";
    }
  } catch (error) {
    modelStatus.textContent = "Backend unavailable";
    detectorStatus.textContent = "Server disconnected";
  }
}

async function toggleCamera() {
  if (cameraActive) {
    stopCamera();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast("Camera access is not supported by this browser");
    return;
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = stream;
    await video.play();
    cameraActive = true;
    uploadedImage = null;
    videoStage.classList.remove("image-on");
    imagePreview.removeAttribute("src");
    videoStage.classList.add("camera-on");
    livePill.classList.add("live");
    livePill.innerHTML = "<i></i> LIVE";
    cameraButton.classList.add("stop");
    cameraButton.querySelector("span").textContent = "Stop Camera";
    document.querySelector(".pulse-dot").classList.add("active");
    detectorStatus.textContent = "Scanning in real time";
    detectorDetail.textContent = "Python OpenCV processing";
    resizeCanvas();
    detectionTimer = setInterval(analyzeCameraFrame, 700);
  } catch (error) {
    showToast(error.name === "NotAllowedError"
      ? "Camera permission was denied"
      : "Unable to access the camera");
  }
}

function stopCamera() {
  cameraActive = false;
  if (detectionTimer) clearInterval(detectionTimer);
  detectionTimer = null;
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  videoStage.classList.remove("camera-on");
  videoStage.classList.remove("image-on");
  imagePreview.removeAttribute("src");
  livePill.classList.remove("live");
  livePill.innerHTML = "<i></i> OFFLINE";
  cameraButton.classList.remove("stop");
  cameraButton.querySelector("span").textContent = "Start Camera";
  document.querySelector(".pulse-dot").classList.remove("active");
  detectorStatus.textContent = "Detector ready";
  detectorDetail.textContent = "Start camera or upload an image";
  context.clearRect(0, 0, canvas.width, canvas.height);
  fpsCount.textContent = "0";
}

function resizeCanvas() {
  const rect = videoStage.getBoundingClientRect();
  canvas.width = rect.width * window.devicePixelRatio;
  canvas.height = rect.height * window.devicePixelRatio;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
}

function frameToBlob(source, quality = 0.82) {
  const capture = document.createElement("canvas");
  const maxWidth = 960;
  const scale = source.videoWidth ? Math.min(1, maxWidth / source.videoWidth) : 1;
  capture.width = source.videoWidth ? source.videoWidth * scale : source.naturalWidth;
  capture.height = source.videoHeight ? source.videoHeight * scale : source.naturalHeight;
  capture.getContext("2d").drawImage(source, 0, 0, capture.width, capture.height);
  return new Promise(resolve => capture.toBlob(resolve, "image/jpeg", quality));
}

async function analyzeCameraFrame() {
  if (!cameraActive || backendBusy || video.readyState < 2) return;
  backendBusy = true;
  try {
    const blob = await frameToBlob(video);
    await analyzeBlob(blob);
  } catch (error) {
    detectorDetail.textContent = "Python processing paused";
  } finally {
    backendBusy = false;
  }

  frameCount++;
  const now = performance.now();
  if (now - lastFpsTime >= 1000) {
    fpsCount.textContent = String(frameCount);
    frameCount = 0;
    lastFpsTime = now;
  }
}

async function analyzeBlob(blob) {
  const form = new FormData();
  form.append("frame", blob, "frame.jpg");
  const response = await fetch("/api/detect", { method: "POST", body: form });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Detection failed");
  drawPredictions(result.predictions || []);
  updateResults(result.predictions || []);
}

function drawPredictions(predictions) {
  const rect = videoStage.getBoundingClientRect();
  context.clearRect(0, 0, rect.width, rect.height);
  predictions.forEach(prediction => {
    if (prediction.score < 0.45) return;
    const [x, y, width, height] = scaleBox(prediction.bbox, rect);
    const color = prediction.class === "person" ? "#9d8cff" : "#45b7cf";
    context.strokeStyle = color;
    context.lineWidth = 2;
    context.fillStyle = color;
    context.strokeRect(x, y, width, height);
    context.fillStyle = "rgba(8,12,24,.88)";
    const label = `${prediction.class} ${Math.round(prediction.score * 100)}%`;
    context.font = "600 11px DM Sans";
    const labelWidth = context.measureText(label).width + 14;
    context.fillRect(x, Math.max(0, y - 24), labelWidth, 22);
    context.fillStyle = color;
    context.fillText(label, x + 7, Math.max(13, y - 9));
  });
}

function scaleBox(box, rect) {
  const sourceWidth = uploadedImage ? uploadedImage.naturalWidth : video.videoWidth;
  const sourceHeight = uploadedImage ? uploadedImage.naturalHeight : video.videoHeight;
  if (!sourceWidth || !sourceHeight) return box;
  const sourceRatio = sourceWidth / sourceHeight;
  const stageRatio = rect.width / rect.height;
  let renderedWidth = rect.width;
  let renderedHeight = rect.height;
  let offsetX = 0;
  let offsetY = 0;
  if (sourceRatio > stageRatio) {
    renderedHeight = rect.width / sourceRatio;
    offsetY = (rect.height - renderedHeight) / 2;
  } else {
    renderedWidth = rect.height * sourceRatio;
    offsetX = (rect.width - renderedWidth) / 2;
  }
  const [x, y, width, height] = box;
  return [
    offsetX + x * renderedWidth / sourceWidth,
    offsetY + y * renderedHeight / sourceHeight,
    width * renderedWidth / sourceWidth,
    height * renderedHeight / sourceHeight
  ];
}

function updateResults(predictions) {
  const visible = predictions.filter(item => item.score >= 0.45);
  const people = visible.filter(item => item.class === "person").length;
  const vehicles = visible.filter(item => ["car", "truck", "bus", "motorcycle", "bicycle"].includes(item.class)).length;
  personCount.textContent = people;
  vehicleCount.textContent = vehicles;
  objectCount.textContent = visible.length;
  const average = visible.length
    ? visible.reduce((sum, item) => sum + item.score, 0) / visible.length
    : null;
  if (average) {
    const percent = Math.round(average * 100);
    confidenceValue.textContent = `${percent}%`;
    confidenceBar.style.width = `${percent}%`;
  } else {
    confidenceValue.textContent = "--";
    confidenceBar.style.width = "0";
  }
  if (!visible.length) {
    objectList.innerHTML = `<div class="object-empty"><div class="radar-icon"><span></span></div><p>No objects detected</p></div>`;
    return;
  }
  objectList.innerHTML = visible.slice(0, 8).map(item => `
    <div class="object-row">
      <span class="object-dot"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 5v14M5 12h14"/></svg></span>
      <span class="object-name"><strong>${escapeHtml(item.class)}</strong><small>Python OpenCV detection</small></span>
      <span class="object-score">${Math.round(item.score * 100)}%</span>
    </div>
  `).join("");
  visible.forEach(item => {
    if (seenObjects.has(item.class)) return;
    seenObjects.add(item.class);
    addActivity(item.class, Math.round(item.score * 100));
  });
  if (people > 0 && uploadedImage) createPersonAlert(people);
}

function addActivity(className, score) {
  const empty = activityList.querySelector(".empty-state");
  if (empty) empty.remove();
  const item = document.createElement("div");
  item.className = "activity-item";
  item.innerHTML = `
    <span class="activity-thumb"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 5v14M5 12h14"/></svg></span>
    <span><strong>${escapeHtml(className)} detected</strong><small>${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })} · ${score}% confidence</small></span>
  `;
  activityList.prepend(item);
  while (activityList.children.length > 5) activityList.lastElementChild.remove();
}

function createPersonAlert(count) {
  alerts++;
  alertCount.textContent = alerts;
  notificationBadge.textContent = alerts;
  showToast(`${count} person${count > 1 ? "s" : ""} detected in the uploaded image`);
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `<i></i><span>${escapeHtml(message)}</span>`;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);
}

cameraButton.addEventListener("click", toggleCamera);

document.getElementById("imageUpload").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  if (cameraActive) stopCamera();
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = async () => {
    uploadedImage = image;
    imagePreview.src = url;
    videoStage.classList.add("camera-on");
    videoStage.classList.add("image-on");
    livePill.classList.remove("live");
    livePill.innerHTML = "<i></i> IMAGE";
    detectorStatus.textContent = "Analyzing image";
    detectorDetail.textContent = file.name;
    resizeCanvas();
    try {
      await analyzeBlob(file);
    } catch (error) {
      showToast(error.message);
      detectorStatus.textContent = "Analysis failed";
    }
  };
  image.src = url;
  event.target.value = "";
});

document.getElementById("clearEvents").addEventListener("click", () => {
  activityList.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="9"/></svg><span>No activity detected</span></div>`;
  seenObjects.clear();
});

document.getElementById("fullscreenButton").addEventListener("click", () => {
  if (!document.fullscreenElement) videoStage.requestFullscreen?.();
  else document.exitFullscreen?.();
});

window.addEventListener("resize", () => {
  if (cameraActive || uploadedImage) resizeCanvas();
});

document.querySelectorAll(".nav-item").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
  });
});

loadStatus();
