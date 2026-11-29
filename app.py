import threading
from io import BytesIO

import cv2
import numpy as np
from flask import Flask, jsonify, request, send_from_directory
from PIL import Image

app = Flask(__name__)

model = None
model_lock = threading.Lock()
model_error = None


def get_model():
    global model, model_error
    if model is not None:
        return model

    with model_lock:
        if model is not None:
            return model
        try:
            hog = cv2.HOGDescriptor()
            hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
            model = {"type": "opencv-hog", "detector": hog}
            model_error = None
        except Exception as exc:
            model_error = str(exc)
    return model


@app.route("/")
def index():
    return send_from_directory(".", "index.html")


@app.route("/<path:filename>")
def assets(filename):
    if filename in {"styles.css", "app.js"}:
        return send_from_directory(".", filename)
    return jsonify({"error": "Not found"}), 404


@app.route("/api/status")
def status():
    active_model = get_model()
    return jsonify({
        "ready": active_model is not None,
        "detector": "OpenCV HOG" if active_model is not None else "Unavailable",
        "error": model_error,
    })


@app.route("/api/detect", methods=["POST"])
def detect():
    active_model = get_model()
    if active_model is None:
        return jsonify({"error": "The Python detection model could not be loaded.", "details": model_error}), 503

    file = request.files.get("frame")
    if file is None:
        return jsonify({"error": "No image frame was provided."}), 400

    try:
        image = Image.open(BytesIO(file.read())).convert("RGB")
        frame = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)

        if active_model["type"] == "opencv-hog":
            detections, weights = active_model["detector"].detectMultiScale(
                frame,
                winStride=(8, 8),
                padding=(8, 8),
                scale=1.05,
            )
            predictions = []
            for (x, y, width, height), weight in zip(detections, weights):
                score = min(0.99, max(0.45, float(weight)))
                predictions.append({
                    "class": "person",
                    "score": score,
                    "bbox": [float(x), float(y), float(width), float(height)],
                })
        else:
            predictions = []
    except Exception as exc:
        return jsonify({"error": "Unable to analyze the image.", "details": str(exc)}), 500

    predictions.sort(key=lambda item: item["score"], reverse=True)
    return jsonify({"predictions": predictions})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
