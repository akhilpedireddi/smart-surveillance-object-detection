# Sentinel AI - Python Smart Surveillance

A Flask-based smart surveillance project using a browser dashboard, Python, OpenCV, Pillow, and NumPy.

The deployment uses Python 3.13 (pinned in `.python-version`) for compatible binary wheels.

## Features

- Live webcam monitoring
- Real-time object and person detection through the Python backend
- Vehicle and person counters
- Detection confidence and approximate FPS
- Upload and analyze still images
- Recent activity feed
- Responsive dashboard for desktop and mobile
- Fullscreen camera view

## Run the project

```bash
python -m pip install -r requirements.txt
python run.py
```

Open `http://localhost:5000` in Chrome or Edge and allow camera permission.

The default detector uses OpenCV's built-in HOG people detector, so no model download is required.

## Deploy to Render

1. Push this project to a GitHub repository.
2. In Render, choose **New + → Blueprint** and connect that repository.
3. Render reads `render.yaml` and deploys the Flask web service.
4. Open the HTTPS URL Render provides and allow camera permission.

The free Render service may sleep when idle and take a little time to wake up. Use a paid always-on instance if continuous monitoring is required.

## Project structure

- `index.html` - Application interface
- `styles.css` - Dashboard layout and visual design
- `app.js` - Camera, detection, and activity logic
